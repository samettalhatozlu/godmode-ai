"""
Ses transkripsiyonu iki motorla yapılır:

- WhisperKit (Apple CoreML): ffmpeg ile 16 kHz mono dönüşüm, ardından Türkçe konuşma tanıma. Ses cihaz dışına
  gönderilmez. macOS'ta whisperkit-cli, ffmpeg ve model kuruluysa kullanılır.
- Groq Whisper (whisper-large-v3-turbo): Linux sunucularda ve bulutta. ffmpeg varsa ses mono 16 kHz, 32 kbps MP3'e
  sıkıştırılır (bir saatlik kayıt yaklaşık 15 MB); Groq'un 25 MB sınırı bu sayede aşılmaz.

SPEECH_TO_TEXT ayarı: auto (önce WhisperKit, yoksa Groq), local (yalnızca WhisperKit), groq (yalnızca Groq).
Segment güven skoru, Whisper'ın ortalama log olasılığından hesaplanır.
"""

import glob
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import time
import uuid
from datetime import datetime
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from ..config import GROQ_STT_MODEL, RECORDINGS_DIR, SPEECH_TO_TEXT, WHISPERKIT_MODEL, WHISPERKIT_MODELS_DIR

GROQ_STT_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
GROQ_STT_MAX_BYTES = 25 * 1024 * 1024
# ffmpeg yoksa dosya olduğu gibi gönderilir; Groq'un kabul ettiği biçimler
GROQ_FORMATS = {"flac": "audio/flac", "mp3": "audio/mpeg", "mp4": "video/mp4", "mpeg": "audio/mpeg", "mpga": "audio/mpeg", "m4a": "audio/mp4",
                "ogg": "audio/ogg", "opus": "audio/ogg", "wav": "audio/wav", "webm": "audio/webm"}
ENGINE_LABELS = {"local": "WhisperKit (bu bilgisayarda)", "groq": f"Groq Whisper ({GROQ_STT_MODEL}, bulutta)"}


class TranscriptionError(RuntimeError):
    pass


def resolve_model_path():
    preferred = os.path.join(WHISPERKIT_MODELS_DIR, WHISPERKIT_MODEL)
    if os.path.isdir(preferred):
        return preferred
    candidates = sorted(glob.glob(os.path.join(WHISPERKIT_MODELS_DIR, "openai_whisper-*")))
    return candidates[-1] if candidates else None


def tooling_status() -> dict:
    return {"whisperkit": shutil.which("whisperkit-cli"), "ffmpeg": shutil.which("ffmpeg"), "model": resolve_model_path()}


def active_engine(tools: dict = None):
    """Kullanılacak motoru döndürür: "local", "groq" ya da hiçbiri hazır değilse None."""
    tools = tools or tooling_status()
    if SPEECH_TO_TEXT in ("auto", "local") and tools["whisperkit"] and tools["ffmpeg"] and tools["model"]:
        return "local"
    if SPEECH_TO_TEXT in ("auto", "groq") and os.getenv("GROQ_API_KEY"):
        return "groq"
    return None


def clean_whisper_text(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<\|[^|]*\|>", "", text or "")).strip()


def _segment(seg: dict, logprob_key: str) -> dict:
    return {
        "speaker": "Konuşmacı",
        "start": round(float(seg.get("start", 0.0)), 2),
        "end": round(float(seg.get("end", 0.0)), 2),
        "text": clean_whisper_text(seg.get("text", "")),
        "confidence": round(math.exp(float(seg.get(logprob_key, 0.0) or 0.0)), 3),
    }


def _transcribe_local(stored_path: str, tools: dict) -> list:
    with tempfile.TemporaryDirectory() as tmp:
        wav_path = os.path.join(tmp, "audio.wav")
        conv = subprocess.run([tools["ffmpeg"], "-y", "-loglevel", "error", "-i", stored_path, "-ar", "16000", "-ac", "1", wav_path],
                              capture_output=True, text=True, timeout=600)
        if conv.returncode != 0:
            raise TranscriptionError(f"Ses dosyası dönüştürülemedi: {conv.stderr.strip()[:300]}")
        report_dir = os.path.join(tmp, "report")
        os.makedirs(report_dir)
        proc = subprocess.run(
            [tools["whisperkit"], "transcribe", "--audio-path", wav_path, "--model-path", tools["model"], "--language", "tr",
             "--report", "--report-path", report_dir],
            capture_output=True, text=True, timeout=1800,
        )
        reports = glob.glob(os.path.join(report_dir, "*.json"))
        if proc.returncode != 0 or not reports:
            raise TranscriptionError(f"Yazıya dökme başarısız: {(proc.stderr or proc.stdout).strip()[:300]}")
        with open(reports[0], encoding="utf-8") as f:
            report = json.load(f)
    return [_segment(seg, "avgLogprob") for seg in report.get("segments", [])]


def _multipart(fields: dict, file_field: str, filename: str, content: bytes, content_type: str):
    boundary = f"----GodModeAI{uuid.uuid4().hex}"
    parts = []
    for name, value in fields.items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode("utf-8"))
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'
                 f"Content-Type: {content_type}\r\n\r\n".encode("utf-8") + content + b"\r\n")
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def _transcribe_groq(stored_path: str, tools: dict) -> list:
    with tempfile.TemporaryDirectory() as tmp:
        upload_path, content_type = stored_path, "application/octet-stream"
        if not tools["ffmpeg"]:
            ext = os.path.splitext(stored_path)[1].lower().lstrip(".")
            if ext not in GROQ_FORMATS:
                raise TranscriptionError(f"Bu dosya biçimi ({ext or 'bilinmiyor'}) sunucuda ffmpeg olmadan yazıya dökülemez. "
                                         f"{', '.join(sorted(GROQ_FORMATS))} biçimlerinden birini yükleyin ya da sunucuya ffmpeg kurun.")
            content_type = GROQ_FORMATS[ext]
        else:
            # Mono 16 kHz 32 kbps MP3: konuşma için yeterli kalite, dosya boyutu ve yükleme süresi küçülür
            upload_path, content_type = os.path.join(tmp, "audio.mp3"), "audio/mpeg"
            conv = subprocess.run([tools["ffmpeg"], "-y", "-loglevel", "error", "-i", stored_path, "-vn", "-ac", "1", "-ar", "16000",
                                   "-b:a", "32k", upload_path], capture_output=True, text=True, timeout=900)
            if conv.returncode != 0:
                raise TranscriptionError(f"Ses dosyası dönüştürülemedi: {conv.stderr.strip()[:300]}")
        size = os.path.getsize(upload_path)
        if size > GROQ_STT_MAX_BYTES:
            hint = "Kaydı daha kısa parçalara bölüp ayrı ayrı yükleyin." if tools["ffmpeg"] else "Sunucuya ffmpeg kurulursa ses otomatik sıkıştırılır."
            raise TranscriptionError(f"Kayıt bulutta yazıya dökmek için çok büyük ({size // (1024 * 1024)} MB, sınır 25 MB). {hint}")
        with open(upload_path, "rb") as f:
            content = f.read()
    body, ctype = _multipart({"model": GROQ_STT_MODEL, "language": "tr", "response_format": "verbose_json", "temperature": "0"},
                             "file", os.path.basename(upload_path), content, content_type)
    req = Request(GROQ_STT_URL, data=body, headers={"Authorization": f"Bearer {os.getenv('GROQ_API_KEY', '')}", "Content-Type": ctype,
                                                     "User-Agent": "GodModeAI/1.0"})
    try:
        with urlopen(req, timeout=900) as res:
            report = json.loads(res.read().decode("utf-8"))
    except HTTPError as e:
        detail = e.read().decode("utf-8", "ignore")[:200]
        if e.code == 429:
            raise TranscriptionError("Groq'un ses yazıya dökme kotası doldu; bir süre sonra yeniden deneyin.") from e
        raise TranscriptionError(f"Groq Whisper HTTP {e.code}: {detail}") from e
    except (URLError, OSError) as e:
        raise TranscriptionError("Groq Whisper sunucusuna erişilemedi.") from e
    segments = [_segment(seg, "avg_logprob") for seg in report.get("segments") or []]
    if not segments and report.get("text"):
        segments = [{"speaker": "Konuşmacı", "start": 0.0, "end": float(report.get("duration") or 0.0),
                     "text": clean_whisper_text(report["text"]), "confidence": 1.0}]
    return segments


def transcribe_audio(file_bytes: bytes, original_name: str) -> dict:
    tools = tooling_status()
    engine = active_engine(tools)
    if not engine:
        return {"status": "error", "message": "Ses kaydını yazıya dökmek için bu bilgisayarda WhisperKit ve ffmpeg (brew install whisperkit-cli ffmpeg) "
                                               "ya da .env dosyasında GROQ_API_KEY gerekir."}

    os.makedirs(RECORDINGS_DIR, exist_ok=True)
    safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", os.path.basename(original_name or "kayit"))[-80:] or "kayit"
    stored_path = os.path.join(RECORDINGS_DIR, f"{datetime.now().strftime('%Y%m%d_%H%M%S')}_{safe_name}")
    with open(stored_path, "wb") as f:
        f.write(file_bytes)

    started = time.time()
    try:
        raw = _transcribe_local(stored_path, tools) if engine == "local" else _transcribe_groq(stored_path, tools)
    except TranscriptionError as e:
        return {"status": "error", "message": str(e)}
    segments = [s for s in raw if s["text"]]
    return {
        "status": "success",
        "segments": segments,
        "text": "\n".join(s["text"] for s in segments),
        "duration_sec": round(max((s["end"] for s in segments), default=0.0), 1),
        "engine": engine,
        "engine_label": ENGINE_LABELS[engine],
        "model": os.path.basename(tools["model"]) if engine == "local" else GROQ_STT_MODEL,
        "elapsed_sec": round(time.time() - started, 1),
        "source_file": "/data/recordings/" + os.path.basename(stored_path),
    }

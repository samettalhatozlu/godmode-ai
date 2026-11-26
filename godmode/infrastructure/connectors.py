"""
Toplantı platformu bağlayıcıları (adaptör deseni).

Her şirket kullandığı platformu .env dosyasındaki kimlik bilgileriyle bağlar; sistemin geri kalanı değişmez.
Bir bağlayıcı yalnızca üç iş yapar:
1. health(): kimlik bilgisinin geçerli olup olmadığını gerçek bir API isteğiyle sınar
2. list_items(): içe aktarılabilecek toplantı transkriptlerini listeler
3. fetch(item_id): seçilen toplantının konuşmacı ve zaman damgalı segmentlerini döndürür

Yeni bir platform eklemek için MeetingSourceConnector sınıfından türetip CONNECTORS sözlüğüne kaydetmek yeterlidir.
Google Meet ve Microsoft Teams bağlayıcıları ilgili resmi REST API belgelerine göre yazılmıştır ve şirketin OAuth erişim
belirteci ile çalışır.
"""

import json
import os
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen


class ConnectorError(RuntimeError):
    pass


def _iso_to_seconds(value: str, origin: float) -> float:
    """RFC 3339 zaman damgasını toplantı başlangıcına göre saniyeye çevirir."""
    if not value:
        return 0.0
    from datetime import datetime
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    return max(0.0, stamp - origin)


class MeetingSourceConnector:
    key = ""
    name = ""
    description = ""
    required_env = ()
    docs_url = ""
    api_base = ""

    def is_configured(self) -> bool:
        return all(os.getenv(v, "") for v in self.required_env)

    def describe(self) -> dict:
        return {
            "key": self.key,
            "name": self.name,
            "description": self.description,
            "required_env": list(self.required_env),
            "configured": self.is_configured(),
            "docs_url": self.docs_url,
        }

    def _request(self, url: str, accept_json: bool = True):
        if not self.is_configured():
            raise ConnectorError(f"{self.name} bağlı değil. .env dosyasına {', '.join(self.required_env)} değerlerini ekleyin.")
        req = Request(url, headers={"Authorization": f"Bearer {self.token()}", "User-Agent": "GodModeAI/1.0"})
        try:
            with urlopen(req, timeout=20) as res:
                body = res.read()
        except HTTPError as e:
            raise ConnectorError(f"{self.name} API HTTP {e.code} döndürdü. Erişim belirtecinin süresi dolmuş veya yetkisi eksik olabilir.") from e
        except (URLError, OSError) as e:
            raise ConnectorError(f"{self.name} API'sine erişilemedi.") from e
        return json.loads(body.decode("utf-8")) if accept_json else body.decode("utf-8")

    def token(self) -> str:
        return os.getenv(self.required_env[0], "")

    def health(self) -> dict:
        if not self.is_configured():
            return {"status": "unconfigured", "detail": f"Bağlamak için .env dosyasına {', '.join(self.required_env)} ekleyin."}
        started = time.time()
        try:
            self.probe()
            return {"status": "connected", "latency_ms": int((time.time() - started) * 1000), "detail": f"{self.name} hesabı bağlı."}
        except ConnectorError as e:
            return {"status": "error", "detail": str(e)}

    def probe(self):
        raise NotImplementedError

    def list_items(self, limit: int = 20) -> list:
        raise NotImplementedError

    def fetch(self, item_id: str) -> dict:
        raise NotImplementedError


class LocalUploadConnector(MeetingSourceConnector):
    key = "local_upload"
    name = "Yerel kayıt yükleme"
    description = "Ses veya video dosyası arayüzden yüklenir ve WhisperKit ile cihaz üzerinde yazıya dökülür. Ek ayar gerektirmez."

    def is_configured(self) -> bool:
        return True

    def health(self) -> dict:
        from .whisper import GROQ_STT_MODEL, active_engine, tooling_status
        tools = tooling_status()
        engine = active_engine(tools)
        if engine == "local":
            return {"status": "connected", "detail": f"WhisperKit {os.path.basename(tools['model'])} ve ffmpeg hazır : ses bu bilgisayarda yazıya dökülür."}
        if engine == "groq":
            note = "ffmpeg ile sıkıştırılır" if tools["ffmpeg"] else "ffmpeg yok, 25 MB altındaki dosyalar yüklenebilir"
            return {"status": "connected", "detail": f"Groq Whisper ({GROQ_STT_MODEL}) : ses bulutta yazıya dökülür, {note}."}
        return {"status": "unconfigured", "detail": "Ses yüklemek için macOS'ta WhisperKit ve ffmpeg ya da .env dosyasında GROQ_API_KEY gerekir."}

    def list_items(self, limit: int = 20) -> list:
        return []


class GoogleMeetConnector(MeetingSourceConnector):
    """Google Meet REST API v2: conferenceRecords ve transcripts.entries kaynakları."""
    key = "google_meet"
    name = "Google Meet"
    description = "Google Workspace toplantılarının Meet tarafından üretilen transkriptlerini içe aktarır."
    required_env = ("GOOGLE_MEET_ACCESS_TOKEN",)
    docs_url = "https://developers.google.com/meet/api/guides/overview"
    api_base = "https://meet.googleapis.com/v2"

    def probe(self):
        self._request(f"{self.api_base}/conferenceRecords?pageSize=1")

    def list_items(self, limit: int = 20) -> list:
        data = self._request(f"{self.api_base}/conferenceRecords?pageSize={limit}")
        items = []
        for record in data.get("conferenceRecords", []):
            transcripts = self._request(f"{self.api_base}/{record['name']}/transcripts").get("transcripts", [])
            for t in transcripts:
                items.append({
                    "id": t["name"],
                    "title": f"Google Meet toplantısı : {record.get('startTime', '')[:16].replace('T', ' ')}",
                    "started_at": record.get("startTime"),
                    "kind": "transcript",
                })
        return items

    def fetch(self, item_id: str) -> dict:
        record_name = item_id.split("/transcripts/")[0]
        record = self._request(f"{self.api_base}/{record_name}")
        origin = _iso_to_seconds(record.get("startTime"), 0.0)
        participants = {}
        segments, page_token = [], ""
        while True:
            url = f"{self.api_base}/{item_id}/entries?pageSize=100" + (f"&pageToken={quote(page_token)}" if page_token else "")
            data = self._request(url)
            for entry in data.get("transcriptEntries", []):
                pid = entry.get("participant", "")
                if pid not in participants:
                    try:
                        p = self._request(f"{self.api_base}/{pid}")
                        participants[pid] = (p.get("signedinUser") or p.get("anonymousUser") or {}).get("displayName", "Katılımcı")
                    except ConnectorError:
                        participants[pid] = "Katılımcı"
                segments.append({
                    "speaker": participants[pid],
                    "start": _iso_to_seconds(entry.get("startTime"), origin),
                    "end": _iso_to_seconds(entry.get("endTime"), origin),
                    "text": entry.get("text", ""),
                })
            page_token = data.get("nextPageToken", "")
            if not page_token:
                break
        return {"title": f"Google Meet toplantısı : {record.get('startTime', '')[:10]}", "segments": segments}


class MicrosoftTeamsConnector(MeetingSourceConnector):
    """Microsoft Graph API: çevrim içi toplantı transkriptleri (WebVTT)."""
    key = "ms_teams"
    name = "Microsoft Teams"
    description = "Microsoft 365 hesabındaki Teams toplantılarının transkriptlerini Microsoft Graph üzerinden içe aktarır."
    required_env = ("MS_GRAPH_ACCESS_TOKEN", "MS_GRAPH_USER_ID")
    docs_url = "https://learn.microsoft.com/graph/api/resources/calltranscript"
    api_base = "https://graph.microsoft.com/v1.0"

    def user(self) -> str:
        return os.getenv("MS_GRAPH_USER_ID", "")

    def probe(self):
        self._request(f"{self.api_base}/users/{quote(self.user())}")

    def list_items(self, limit: int = 20) -> list:
        user = quote(self.user())
        url = f"{self.api_base}/users/{user}/onlineMeetings/getAllTranscripts(meetingOrganizerUserId='{user}')?$top={limit}"
        items = []
        for t in self._request(url).get("value", []):
            items.append({
                "id": f"{t.get('meetingId')}|{t.get('id')}",
                "title": f"Teams toplantısı : {str(t.get('createdDateTime', ''))[:16].replace('T', ' ')}",
                "started_at": t.get("createdDateTime"),
                "kind": "transcript",
            })
        return items

    def fetch(self, item_id: str) -> dict:
        meeting_id, transcript_id = item_id.split("|", 1)
        vtt = self._request(
            f"{self.api_base}/users/{quote(self.user())}/onlineMeetings/{quote(meeting_id)}/transcripts/{quote(transcript_id)}/content?$format=text/vtt",
            accept_json=False,
        )
        return {"title": "Teams toplantısı", "segments": parse_webvtt(vtt)}


def parse_webvtt(vtt: str) -> list:
    """Teams WebVTT transkriptini (<v Konuşmacı>metin</v>) segment listesine çevirir."""
    def to_sec(ts: str) -> float:
        h, m, s = ts.replace(",", ".").split(":")
        return int(h) * 3600 + int(m) * 60 + float(s)

    segments = []
    for block in re.split(r"\n\s*\n", vtt or ""):
        times = re.search(r"(\d{2}:\d{2}:\d{2}[.,]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[.,]\d{3})", block)
        if not times:
            continue
        text_lines = block.split("\n")[block.split("\n").index(next(l for l in block.split("\n") if "-->" in l)) + 1:]
        text = " ".join(text_lines).strip()
        voice = re.match(r"<v ([^>]+)>(.*?)(</v>)?$", text, flags=re.S)
        speaker, content = (voice.group(1), voice.group(2)) if voice else ("Konuşmacı", text)
        content = re.sub(r"<[^>]+>", "", content).strip()
        if content:
            segments.append({"speaker": speaker.strip(), "start": to_sec(times.group(1)), "end": to_sec(times.group(2)), "text": content})
    return segments


CONNECTORS = {c.key: c for c in (LocalUploadConnector(), GoogleMeetConnector(), MicrosoftTeamsConnector())}

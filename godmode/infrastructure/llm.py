"""
Dil modeli sağlayıcıları için ortak istemci ve otomatik geçiş zinciri.

- Groq Cloud: hızlı bulut çıkarımı. Dakikalık sınıra takılınca kısa süre beklenir; günlük kota dolunca beklenmez.
- OpenRouter: tek anahtarla birçok model; ":free" ile biten modeller ücretsizdir. Bir model yoğunsa sıradaki denenir.
- Ollama: model şirket içinde çalışır, veri cihaz dışına çıkmaz.

complete() fonksiyonu tercih edilen sağlayıcıdan başlar; kota dolması, hız sınırı veya erişim sorunu olursa önce
Groq'un diğer modelleri, sonra OpenRouter'ın ücretsiz modelleri denenir. Küçük yerel modelin çıktısı rapor kalitesini
düşürdüğü için Ollama'ya otomatik geçilmez; yalnızca kullanıcı seçerse kullanılır ve o zaman buluta hiç çıkılmaz.
"""

import json
import os
import re
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from ..config import (
    GROQ_BRIEF_MODEL,
    GROQ_FALLBACK_MODELS,
    GROQ_MODEL,
    LLM_TIMEOUT_SEC,
    OLLAMA_BASE_URL,
    OLLAMA_MODEL,
    OPENROUTER_FALLBACK_MODELS,
    OPENROUTER_MODEL,
)

PROVIDERS = ("groq", "openrouter", "ollama")
FALLBACK_ORDER = ("groq", "openrouter")
# OpenRouter'ın ücretsiz modelleri hesap başına ortak bir günlük istek sınırını paylaşır
OPENROUTER_FREE_KEY = "openrouter:free"
# Dakikalık sınırda önerilen bekleme bu süreden uzunsa beklemek yerine diğer sağlayıcıya geçilir.
# Sohbette kullanıcı bekletilmez; arka planda üretilen karar raporlarında bir dakikalık bekleme kabul edilir.
MAX_RATE_LIMIT_WAIT_SEC = {"chat": 25, "brief": 75}
# Günlük kotası dolan sağlayıcı/model bu süre boyunca hiç denenmez
QUOTA_COOLDOWN_SEC = 30 * 60
DAILY_LIMIT_MARKERS = ("per day", "per-day", "TPD", "RPD", "daily")

_free_models_cache = {"at": 0.0, "models": []}
_exhausted = {}
_exhausted_lock = threading.Lock()


class LLMError(RuntimeError):
    def __init__(self, message: str, fallback: bool = True, retry_after: float = None):
        super().__init__(message)
        # fallback: başka bir sağlayıcı veya modelle denemenin anlamlı olup olmadığı
        self.fallback = fallback
        # retry_after: dakikalık sınır gibi geçici durumlarda kaç saniye sonra yeniden denenebileceği
        self.retry_after = retry_after


def default_model(provider: str, purpose: str = "chat") -> str:
    if provider == "groq":
        return GROQ_BRIEF_MODEL if purpose == "brief" else GROQ_MODEL
    return {"openrouter": OPENROUTER_MODEL, "ollama": OLLAMA_MODEL}[provider]


def api_key_for(provider: str, override: str = "") -> str:
    env = {"groq": "GROQ_API_KEY", "openrouter": "OPENROUTER_API_KEY"}.get(provider)
    return (override or "").strip() or (os.getenv(env, "") if env else "")


def is_configured(provider: str) -> bool:
    return provider == "ollama" or bool(api_key_for(provider))


def _mark_exhausted(key: str, seconds: float = QUOTA_COOLDOWN_SEC) -> None:
    with _exhausted_lock:
        _exhausted[key] = time.time() + seconds


def _is_exhausted(key: str) -> bool:
    with _exhausted_lock:
        return _exhausted.get(key, 0) > time.time()


def _is_free_openrouter(model: str) -> bool:
    return model.endswith(":free") or model == "openrouter/free"


def exhausted_until(key: str) -> float:
    """Kotası dolan anahtarın yeniden denenebileceği zaman (epoch saniye); dolmamışsa 0."""
    with _exhausted_lock:
        until = _exhausted.get(key, 0)
    return until if until > time.time() else 0


def _post_json(url: str, payload: dict, headers: dict, timeout: int) -> dict:
    req = Request(url, data=json.dumps(payload).encode("utf-8"), headers={"Content-Type": "application/json", "User-Agent": "GodModeAI/1.0", **headers})
    with urlopen(req, timeout=timeout) as res:
        return json.loads(res.read().decode("utf-8"))


def chat(provider: str, messages: list, model: str = None, max_tokens: int = 1800, temperature: float = 0.3,
         json_mode: bool = False, api_key: str = "", timeout: int = LLM_TIMEOUT_SEC, reasoning_effort: str = None,
         max_wait: float = MAX_RATE_LIMIT_WAIT_SEC["chat"]) -> str:
    """Tek bir sağlayıcı ve modele istek gönderir; yanıt metnini döndürür ya da LLMError fırlatır."""
    if provider not in PROVIDERS:
        raise LLMError(f"Bilinmeyen sağlayıcı: {provider}", fallback=False)
    model = model or default_model(provider)

    if provider == "ollama":
        payload = {"model": model, "messages": messages, "stream": False, "options": {"temperature": temperature, "num_ctx": 16384}}
        if json_mode:
            payload["format"] = "json"
        try:
            return _post_json(f"{OLLAMA_BASE_URL}/api/chat", payload, {}, timeout * 10)["message"]["content"]
        except (URLError, OSError) as e:
            raise LLMError(f"Ollama sunucusuna erişilemedi ({OLLAMA_BASE_URL}).") from e

    key = api_key_for(provider, api_key)
    if not key:
        raise LLMError(f"{provider} için API anahtarı tanımlı değil.")
    url = "https://api.groq.com/openai/v1/chat/completions" if provider == "groq" else "https://openrouter.ai/api/v1/chat/completions"
    headers = {"Authorization": f"Bearer {key}"}
    if provider == "openrouter":
        headers["X-Title"] = "GodMode AI"
    payload = {"model": model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
    if json_mode:
        payload["response_format"] = {"type": "json_object"}
    if reasoning_effort and provider == "groq" and model.startswith("openai/gpt-oss"):
        payload["reasoning_effort"] = reasoning_effort

    json_failures = rate_limits = 0
    while True:
        try:
            data = _post_json(url, payload, headers, timeout)
            content = ((data.get("choices") or [{}])[0].get("message") or {}).get("content")
            if not content:
                raise LLMError(f"{provider} {model} boş yanıt döndürdü.")
            return content
        except HTTPError as e:
            body = e.read().decode("utf-8", "ignore")
            if e.code == 400 and json_mode and json_failures < 3 and ("json" in body.lower() or "response_format" in body):
                # Geçersiz JSON veya desteklenmeyen JSON modu: sıcaklık değiştirilerek yeniden denenir, son denemede JSON modu kapatılır
                json_failures += 1
                payload["temperature"] = min(1.0, payload["temperature"] + 0.2)
                if json_failures == 3:
                    payload.pop("response_format", None)
                continue
            if e.code == 429:
                wait = re.search(r"try again in (?:(\d+)m)?([\d.]+)s", body)
                wait_sec = (int(wait.group(1) or 0) * 60 + float(wait.group(2))) if wait else None
                daily = any(marker in body for marker in DAILY_LIMIT_MARKERS)
                if not daily and wait_sec is not None and wait_sec <= max_wait and rate_limits < 6:
                    rate_limits += 1
                    time.sleep(wait_sec + 1)
                    continue
                if daily:
                    # Sağlayıcının bildirdiği sıfırlanma zamanı varsa o ana kadar, yoksa 30 dakika boyunca denenmez
                    reset = re.search(r'"X-RateLimit-Reset"\s*:\s*"?(\d{13})', body)
                    cooldown = int(reset.group(1)) / 1000 - time.time() if reset else (wait_sec or QUOTA_COOLDOWN_SEC)
                    shared = provider == "openrouter" and _is_free_openrouter(model)
                    _mark_exhausted(OPENROUTER_FREE_KEY if shared else f"{provider}:{model}", max(60, cooldown))
                elif provider == "groq":
                    # Dakikalık sınır: model 30 dakika değil, yalnızca önerilen bekleme süresi kadar atlanır
                    _mark_exhausted(f"{provider}:{model}", (wait_sec or 60) + 1)
                raise LLMError(f"{provider} {model} {'günlük kotasını doldurdu' if daily else 'hız sınırına ulaştı'}.",
                               retry_after=None if daily else (wait_sec or 60)) from e
            if e.code in (413, 402, 404, 502, 503):
                raise LLMError(f"{provider} {model} bu isteği karşılayamadı (HTTP {e.code}).") from e
            raise LLMError(f"{provider} HTTP {e.code}: {body[:200]}") from e
        except (URLError, OSError) as e:
            raise LLMError(f"{provider} sunucusuna erişilemedi.") from e


def candidates(preferred: str, purpose: str = "chat", model: str = None) -> list:
    """Denenecek (sağlayıcı, model) sırasını döndürür."""
    if preferred == "ollama":
        # Gizlilik tercihi: yerel model seçildiyse bulut sağlayıcılarına asla geçilmez
        return [("ollama", model or OLLAMA_MODEL)]
    order = [preferred] + [p for p in FALLBACK_ORDER if p != preferred]
    result = []
    for provider in order:
        if provider not in FALLBACK_ORDER or not is_configured(provider):
            continue
        first = model if (model and provider == preferred) else None
        if provider == "openrouter":
            models = [first, OPENROUTER_MODEL] + OPENROUTER_FALLBACK_MODELS
        else:
            models = [first, default_model(provider, purpose)] + GROQ_FALLBACK_MODELS
        result += [(provider, m) for m in dict.fromkeys(models) if m]
    return [(p, m) for p, m in result if _available(p, m)]


def _available(provider: str, model: str) -> bool:
    if _is_exhausted(f"{provider}:{model}"):
        return False
    return not (provider == "openrouter" and _is_free_openrouter(model) and _is_exhausted(OPENROUTER_FREE_KEY))


def complete(messages: list, preferred: str = "groq", purpose: str = "chat", model: str = None, max_tokens: int = 1800,
             temperature: float = 0.3, json_mode: bool = False, api_key: str = "", timeout: int = LLM_TIMEOUT_SEC,
             reasoning_effort: str = None) -> dict:
    """Tercih edilen sağlayıcıdan başlayarak çalışan ilk modelin yanıtını döndürür: {text, provider, model, skipped}.

    Arka planda üretilen raporlarda bütün modeller yalnızca dakikalık sınıra takıldıysa en kısa bekleme süresi kadar
    beklenip zincir yeniden denenir; sohbette kullanıcı bekletilmez.
    """
    skipped = []
    rounds = 4 if purpose == "brief" else 1
    for round_no in range(rounds):
        waits = []
        for provider, model_name in candidates(preferred, purpose, model):
            if not _available(provider, model_name):
                continue  # aynı tur içinde ortak günlük sınırı dolan modeller yeniden denenmez
            try:
                text = chat(provider, messages, model=model_name, max_tokens=max_tokens, temperature=temperature, json_mode=json_mode,
                            api_key=api_key if provider == preferred else "", timeout=timeout, reasoning_effort=reasoning_effort,
                            max_wait=MAX_RATE_LIMIT_WAIT_SEC.get(purpose, MAX_RATE_LIMIT_WAIT_SEC["chat"]))
                return {"text": text, "provider": provider, "model": model_name, "skipped": skipped}
            except LLMError as e:
                skipped.append(f"{provider}:{model_name} ({e})")
                if e.retry_after:
                    waits.append(e.retry_after)
                if not e.fallback:
                    waits = []
                    break
        if not waits or round_no == rounds - 1:
            break
        time.sleep(min(90.0, min(waits)) + 1)
    raise LLMError("Hiçbir yapay zeka sağlayıcısına ulaşılamadı: " + "; ".join(skipped) if skipped else "Yapay zeka sağlayıcısı tanımlı değil.")


def strip_reasoning(text: str) -> str:
    """Bazı akıl yürütme modellerinin döndürdüğü <think> bloklarını yanıttan ayıklar."""
    return re.sub(r"<think>.*?</think>", "", text or "", flags=re.S).strip()


def parse_json(text: str) -> dict:
    text = strip_reasoning(text)
    match = re.search(r"\{.*\}", text, flags=re.S)
    return json.loads(match.group(0) if match else text)


def list_openrouter_free_models() -> list:
    """OpenRouter'daki ücretsiz metin modellerini listeler (herkese açık uç nokta, 1 saat önbellek)."""
    if time.time() - _free_models_cache["at"] < 3600 and _free_models_cache["models"]:
        return _free_models_cache["models"]
    req = Request("https://openrouter.ai/api/v1/models", headers={"User-Agent": "GodModeAI/1.0"})
    with urlopen(req, timeout=10) as res:
        data = json.loads(res.read().decode("utf-8")).get("data", [])
    preferred = [OPENROUTER_MODEL] + OPENROUTER_FALLBACK_MODELS
    models = []
    for m in data:
        pricing = m.get("pricing", {})
        outputs = (m.get("architecture") or {}).get("output_modalities") or ["text"]
        if str(pricing.get("prompt")) == "0" and str(pricing.get("completion")) == "0" and "text" in outputs:
            models.append({"id": m["id"], "name": m.get("name", m["id"]), "context_length": m.get("context_length")})
    models.sort(key=lambda m: (preferred.index(m["id"]) if m["id"] in preferred else len(preferred), -(m["context_length"] or 0)))
    _free_models_cache.update(at=time.time(), models=models)
    return models

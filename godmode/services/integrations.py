"""Entegrasyon Merkezi: dil modelleri, yerel servisler ve toplantı platformları için gerçek bağlantı testleri."""

import json
import os
import socket
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from ..config import GROQ_MODEL, OLLAMA_BASE_URL, OLLAMA_MODEL, OPENROUTER_MODEL
from ..infrastructure import llm
from ..infrastructure.connectors import CONNECTORS
from . import graph


def _timed_get(url, headers=None, timeout=4):
    started = time.time()
    req = Request(url, headers={"User-Agent": "GodModeAI/1.0", **(headers or {})})
    try:
        with urlopen(req, timeout=timeout) as res:
            return res.status, res.read(), int((time.time() - started) * 1000)
    except HTTPError as e:
        return e.code, b"", int((time.time() - started) * 1000)


def check_groq():
    key = os.getenv("GROQ_API_KEY", "")
    if not key:
        return {"status": "unconfigured", "detail": ".env dosyasına GROQ_API_KEY ekleyin (console.groq.com)."}
    code, body, ms = _timed_get("https://api.groq.com/openai/v1/models", {"Authorization": f"Bearer {key}"})
    if code == 200:
        models = [m["id"] for m in json.loads(body).get("data", [])]
        return {"status": "connected", "latency_ms": ms, "detail": f"Anahtar geçerli : {GROQ_MODEL} {'kullanılabilir' if GROQ_MODEL in models else 'listede yok'}"}
    return {"status": "error", "latency_ms": ms, "detail": f"Groq HTTP {code} döndürdü; anahtar geçersiz olabilir."}


def check_openrouter():
    free = llm.list_openrouter_free_models()
    key = os.getenv("OPENROUTER_API_KEY", "")
    if not key:
        return {"status": "unconfigured", "detail": f"{len(free)} ücretsiz model hazır. Kullanmak için openrouter.ai üzerinden ücretsiz anahtar alıp .env dosyasına OPENROUTER_API_KEY ekleyin.",
                "free_models": [m["id"] for m in free[:10]]}
    code, body, ms = _timed_get("https://openrouter.ai/api/v1/auth/key", {"Authorization": f"Bearer {key}"})
    if code == 200:
        free_tier = json.loads(body).get("data", {}).get("is_free_tier")
        limit_note = " : ücretsiz hesap, günde 50 istek (10 kredi ile 1.000)" if free_tier else ""
        reset_at = llm.exhausted_until(llm.OPENROUTER_FREE_KEY)
        if reset_at:
            return {"status": "error", "latency_ms": ms, "free_models": [m["id"] for m in free[:10]],
                    "detail": f"Anahtar geçerli ama bugünkü ücretsiz istek hakkı doldu; {datetime.fromtimestamp(reset_at).strftime('%H:%M')} itibarıyla yenilenir. Bu sürede Groq kullanılır{limit_note}."}
        return {"status": "connected", "latency_ms": ms, "detail": f"Anahtar geçerli : varsayılan model {OPENROUTER_MODEL} : {len(free)} ücretsiz model{limit_note}",
                "free_models": [m["id"] for m in free[:10]]}
    return {"status": "error", "latency_ms": ms, "detail": f"OpenRouter HTTP {code} döndürdü; anahtar geçersiz olabilir."}


def check_ollama():
    try:
        code, body, ms = _timed_get(f"{OLLAMA_BASE_URL}/api/tags", timeout=3)
    except (URLError, OSError):
        if os.environ.get("OLLAMA_BASE_URL", "").rstrip("/") in ("", "http://localhost:11434", "http://127.0.0.1:11434"):
            # Bulut sunucusunda yerel model beklenmez; bu bir hata değil, kurulmamış isteğe bağlı bir modüldür
            return {"status": "unconfigured", "detail": "Bu sunucuda Ollama kurulu değil. Gizli toplantılar için şirket içi kurulumda kullanılabilir."}
        raise
    if code != 200:
        return {"status": "error", "latency_ms": ms, "detail": f"Ollama HTTP {code} döndürdü."}
    models = [m["name"] for m in json.loads(body).get("models", [])]
    ok = OLLAMA_MODEL in models
    return {"status": "connected" if ok else "error", "latency_ms": ms,
            "detail": f"{len(models)} yerel model : {OLLAMA_MODEL} {'yüklü' if ok else 'yüklü değil (ollama pull ' + OLLAMA_MODEL + ')'}"}


def check_neo4j():
    state = graph.status()
    if not state["configured"]:
        return {"status": "unconfigured", "detail": "Neo4j parolası tanımlı değil (.env: NEO4J_PASSWORD). Grafik sorguları şimdilik uygulamanın Python motoruyla yanıtlanıyor."}
    if not state["reachable"]:
        return {"status": "unreachable", "detail": f"{state.get('detail', 'Neo4j çalışmıyor.')} Grafik sorguları Python motoruyla yanıtlanıyor; Neo4j açıldığında grafik otomatik eşitlenir."}
    sync_note = "Python motoruyla eşit" if state["in_sync"] else f"eşitleme bekliyor (beklenen {state['expected_nodes']} düğüm, {state['expected_edges']} kenar)"
    return {"status": "connected" if state["in_sync"] else "error", "latency_ms": state["latency_ms"],
            "detail": f"Neo4j {state['version']} {state['edition']} : {state['nodes']} düğüm, {state['edges']} kenar : {sync_note}"}


def check_jira():
    base = os.getenv("JIRA_BASE_URL", "").rstrip("/")
    if not base:
        return {"status": "unconfigured", "detail": "JIRA_BASE_URL tanımlı değil. Görevler şimdilik Markdown tablosu olarak kopyalanabilir."}
    try:
        code, body, ms = _timed_get(f"{base}/rest/api/3/serverInfo")
    except (URLError, OSError):
        return {"status": "unreachable", "detail": f"{base} adresine erişilemiyor."}
    if code == 200:
        info = json.loads(body)
        return {"status": "connected", "latency_ms": ms, "detail": f"{info.get('serverTitle', 'Jira')} : sürüm {info.get('version', '?')}"}
    return {"status": "error", "latency_ms": ms, "detail": f"Jira HTTP {code} döndürdü."}


CHECKS = {
    "groq": check_groq,
    "openrouter": check_openrouter,
    "ollama": check_ollama,
    "whisper": lambda: CONNECTORS["local_upload"].health(),
    "google_meet": lambda: CONNECTORS["google_meet"].health(),
    "ms_teams": lambda: CONNECTORS["ms_teams"].health(),
    "jira": check_jira,
    "neo4j": check_neo4j,
}


def run_integration_checks(only: str = None) -> dict:
    keys = [k for k in CHECKS if not only or k == only]

    def safe(key):
        try:
            return key, CHECKS[key]()
        except (URLError, socket.timeout, TimeoutError, OSError, ValueError) as e:
            return key, {"status": "unreachable", "detail": f"Bağlantı kurulamadı: {getattr(e, 'reason', e)}"}

    with ThreadPoolExecutor(max_workers=len(keys)) as pool:
        results = dict(pool.map(safe, keys))
    return {"checked_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "integrations": results}


_ollama_cache = {"at": 0.0, "ok": False}


def ollama_available() -> bool:
    """Ollama'nın bu sunucudan erişilebilir olup olmadığı (1 dakika önbellekli, kısa zaman aşımı)."""
    if time.time() - _ollama_cache["at"] > 60:
        try:
            code, _, _ = _timed_get(f"{OLLAMA_BASE_URL}/api/tags", timeout=0.6)
            _ollama_cache["ok"] = code == 200
        except (URLError, OSError):
            _ollama_cache["ok"] = False
        _ollama_cache["at"] = time.time()
    return _ollama_cache["ok"]


def runtime_capabilities() -> dict:
    """Arayüzün yalnızca çalışabilecek seçenekleri göstermesi için hangi motorların hazır olduğunu bildirir."""
    from ..infrastructure.whisper import active_engine
    return {
        "providers": {"groq": llm.is_configured("groq"), "openrouter": llm.is_configured("openrouter"), "ollama": ollama_available()},
        "speech_to_text": active_engine(),
        "neo4j": graph.status().get("reachable", False),
    }

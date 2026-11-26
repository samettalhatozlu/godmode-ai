"""
Uygulama yapılandırması: dizinler, ortam değişkenleri ve model sabitleri.

Proje kökündeki .env dosyası içe aktarma sırasında okunur; ortamda tanımlı değişkenler ezilmez.
"""

import os

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_env_file(path: str) -> None:
    """KEY=VALUE satırlarından oluşan .env dosyasını okur; ortamda zaten tanımlı değişkenleri ezmez."""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as env_file:
        for raw_line in env_file:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_env_file(os.path.join(PROJECT_ROOT, ".env"))

# ---------- Dizinler ----------
DATA_DIR = os.path.join(PROJECT_ROOT, "data")
DB_PATH = os.getenv("GODMODE_DB_PATH", os.path.join(DATA_DIR, "godmode.db"))
# Kullanıcı hesapları ayrı ve depoya eklenmeyen bir veritabanında tutulur
AUTH_DB_PATH = os.getenv("GODMODE_AUTH_DB_PATH", os.path.join(DATA_DIR, "auth.db"))
DATASETS_DIR = os.path.join(DATA_DIR, "datasets")
TRANSCRIPTS_DIR = os.path.join(DATA_DIR, "transcripts")
BRIEFS_DIR = os.path.join(DATA_DIR, "decision_briefs")
RECORDINGS_DIR = os.path.join(DATA_DIR, "recordings")
WEB_DIR = os.path.join(PROJECT_ROOT, "web")

# ---------- Sunucu ----------
PORT = int(os.getenv("PORT", "8080"))
MAX_UPLOAD_BYTES = 300 * 1024 * 1024

# ---------- Oturum ----------
SESSION_COOKIE = "godmode_session"
SESSION_HOURS = 12
REMEMBER_ME_DAYS = 30
LOGIN_MAX_FAILURES = 5
LOGIN_LOCK_MINUTES = 5
# Bulutta HTTPS arkasında çerez "Secure" işaretlenir (auto: X-Forwarded-Proto https ise). Uygulama başka bir sitenin
# içinde (iframe) açılacaksa GODMODE_COOKIE_SAMESITE=None kullanılır; bu durumda çerez Secure ve Partitioned olur.
COOKIE_SECURE = os.getenv("GODMODE_COOKIE_SECURE", "auto").lower()
COOKIE_SAMESITE = os.getenv("GODMODE_COOKIE_SAMESITE", "Strict").capitalize()
# Ters vekil sunucu (proxy) arkasında yazma isteklerine izin verilen ek alan adları (virgülle)
ALLOWED_HOSTS = [h.strip().lower() for h in os.getenv("GODMODE_ALLOWED_HOSTS", "").split(",") if h.strip()]

# ---------- LLM sağlayıcıları ----------
GROQ_MODEL = os.getenv("GROQ_MODEL", "qwen/qwen3.8-27b")
# Karar raporu üretimi uzun JSON çıktısı gerektirir; Groq ücretsiz katmanında qwen modeli dakikada yalnızca
# 1.000 çıktı token'ına izin verdiği için raporlar daha yüksek çıktı sınırlı gpt-oss-120b ile üretilir.
GROQ_BRIEF_MODEL = os.getenv("GROQ_BRIEF_MODEL", "openai/gpt-oss-120b")
# Groq'ta her modelin dakikalık ve günlük kotası ayrıdır; ana model sınıra takılırsa önce bunlar denenir
GROQ_FALLBACK_MODELS = [m.strip() for m in os.getenv("GROQ_FALLBACK_MODELS", "openai/gpt-oss-120b,openai/gpt-oss-20b").split(",") if m.strip()]
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "nvidia/nemotron-3-ultra-550b-a55b:free")
# Varsayılan OpenRouter modeli yoğunsa sırayla denenecek ücretsiz modeller
OPENROUTER_FALLBACK_MODELS = [m.strip() for m in os.getenv(
    "OPENROUTER_FALLBACK_MODELS", "nvidia/nemotron-3.5-super-vl:free,google/gemma-4-31b-it:free,openrouter/free"
).split(",") if m.strip()]
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:7b")
LLM_TIMEOUT_SEC = 60

# ---------- Bilgi grafiği veritabanı (Neo4j) ----------
NEO4J_HTTP_URL = os.getenv("NEO4J_HTTP_URL", "http://localhost:7474").rstrip("/")
NEO4J_URI = os.getenv("NEO4J_URI", "bolt://localhost:7687")
NEO4J_USER = os.getenv("NEO4J_USER", "neo4j")
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD", "")
NEO4J_DATABASE = os.getenv("NEO4J_DATABASE", "neo4j")

# ---------- Yerel ses transkripsiyonu ----------
WHISPERKIT_MODELS_DIR = os.path.expanduser(
    os.getenv("WHISPERKIT_MODELS_DIR", "~/Documents/huggingface/models/argmaxinc/whisperkit-coreml")
)
WHISPERKIT_MODEL = os.getenv("WHISPERKIT_MODEL", "openai_whisper-small")
# Ses yazıya dökme motoru: auto (önce bu bilgisayardaki WhisperKit, yoksa Groq Whisper), local ya da groq
SPEECH_TO_TEXT = os.getenv("SPEECH_TO_TEXT", "auto").lower()
GROQ_STT_MODEL = os.getenv("GROQ_STT_MODEL", "whisper-large-v3-turbo")

# ---------- Karar bilimi sabitleri ----------
# Sabit tohum değeri ile tekrarlanabilir bilimsel sonuçlar
RANDOM_SEED = 42

# Sürümlenmiş kanonik veri setleri (model eğitimi ve doğrulaması yalnızca bu kayıtlar üzerinde yapılır)
CANONICAL_COMMITMENT_CSV = "kurumsal_taahhut_ve_risk_veriseti_n120.csv"
CANONICAL_HR_CSV = "ik_mulakat_ve_elde_tutma_veriseti_n85.csv"
CANONICAL_COMMITMENT_N = 120
CANONICAL_HR_N = 85

# Türkçe konuşma hızı yaklaşık 140 kelime/dakika (zaman damgası olmayan metin transkriptleri için)
SPEECH_SECONDS_PER_WORD = 0.43

# Asistan bağlamına alınacak kesitin içermesi gereken farklı sorgu terimi oranı
RAG_MIN_COVERAGE = 0.3

# Gerçek kayıtlardan üretilen toplantılar (WhisperKit transkriptleri)
REAL_MEDIA_EXTENSIONS = (".mp4", ".mp3", ".m4a", ".wav", ".mov")
# Mülakat toplantısı: İK karar modülünün kullandığı tek gerçek mülakat kaydı
INTERVIEW_MEETING_ID = 2

"""
HTTP sunucusu: web/ arayüzünü sunar ve REST uç noktalarını servis katmanına yönlendirir.

Python standart kütüphanesiyle çalışır (ThreadingHTTPServer); uzun süren karar raporu üretimi arka plan
iş parçacığında yürütülür ve arayüz /api/v1/jobs/{id} ile ilerlemeyi izler.
"""

import http.server
import json
import mimetypes
import os
import re
import sys
import threading
import time
import uuid
from http.cookies import SimpleCookie
from urllib.parse import parse_qs, unquote, urlparse

from .. import AUTHOR, PRODUCT_NAME, PROJECT_TITLE, __version__
from ..config import ALLOWED_HOSTS, COOKIE_SAMESITE, COOKIE_SECURE, DB_PATH, MAX_UPLOAD_BYTES, PORT, SESSION_COOKIE, WEB_DIR
from ..domain.mcdm import run_ahp_and_topsis_analysis
from ..infrastructure import llm
from ..infrastructure.connectors import ConnectorError
from ..infrastructure.database import ensure_database
from ..infrastructure.datasets import get_csv_dataset_content
from ..infrastructure.whisper import transcribe_audio
from ..infrastructure import auth_store
from ..services import auth, briefs, graph
from ..services.analytics import get_decision_bundle
from ..services.assistant import answer_chat
from ..services.integrations import run_integration_checks, runtime_capabilities
from ..services.meetings import (
    build_commitments,
    build_overview,
    get_meeting_detail,
    get_transcript,
    import_from_connector,
    ingest_meeting,
    list_connector_items,
    list_connectors,
    list_meetings,
)
from ..services.retrieval import TranscriptIndex

STATE = {"index": None}
JOBS = {}
# Oturum açmadan erişilebilen uç noktalar
PUBLIC_API = {("GET", "/api/v1/health"), ("GET", "/api/v1/auth/me"), ("POST", "/api/v1/auth/login")}


def start_brief_job(meeting_id: int, provider: str) -> str:
    job_id = uuid.uuid4().hex[:12]
    JOBS[job_id] = {"status": "running", "meeting_id": meeting_id, "provider": provider, "progress": "Transkript hazırlanıyor", "started": time.time()}

    def run():
        try:
            record = briefs.analyze_meeting(meeting_id, provider=provider, progress=lambda m: JOBS[job_id].update(progress=m))
            JOBS[job_id].update(status="done", progress="Rapor hazır", evidence_verified_pct=record["evidence_verified_pct"])
        except (llm.LLMError, ValueError, KeyError) as e:
            JOBS[job_id].update(status="error", progress=str(e))

    threading.Thread(target=run, daemon=True).start()
    return job_id


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = f"GodModeAI/{__version__}"

    def log_message(self, fmt, *args):
        request_line = args[0] if args and isinstance(args[0], str) else ""
        if "/api/" in request_line or fmt.startswith("code"):
            sys.stderr.write("%s %s %s\n" % (self.log_date_time_string(), fmt % args, self.path if fmt.startswith("code") else ""))

    # ---------- yardımcılar ----------
    def send_json(self, payload, status=200, cookie=None):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if cookie is not None:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(body)

    def session_token(self) -> str:
        cookie = SimpleCookie(self.headers.get("Cookie", ""))
        return cookie[SESSION_COOKIE].value if SESSION_COOKIE in cookie else ""

    def is_https(self) -> bool:
        return self.headers.get("X-Forwarded-Proto", "").split(",")[0].strip().lower() == "https"

    def session_cookie(self, token: str, max_age: int) -> str:
        samesite = COOKIE_SAMESITE if COOKIE_SAMESITE in ("Strict", "Lax", "None") else "Strict"
        secure = samesite == "None" or COOKIE_SECURE in ("1", "true", "yes") or (COOKIE_SECURE == "auto" and self.is_https())
        cookie = f"{SESSION_COOKIE}={token}; Max-Age={max_age}; Path=/; HttpOnly; SameSite={samesite}"
        if secure:
            cookie += "; Secure"
        if samesite == "None":
            cookie += "; Partitioned"
        return cookie

    def authorize(self, method: str, path: str):
        """Korunan uç noktalarda oturumu doğrular; yetkisizse 401 yanıtı gönderip None döndürür."""
        self.user = auth.current_user(self.session_token())
        if (method, path) in PUBLIC_API or self.user:
            return True
        self.send_json({"status": "error", "message": "Oturum açmanız gerekiyor.", "auth_required": True}, 401)
        return False

    def same_origin(self) -> bool:
        """Başka sitelerden gönderilen yazma isteklerini reddeder (CSRF koruması)."""
        origin = self.headers.get("Origin")
        if not origin:
            return True
        # Bulutta ters vekil sunucu Host başlığını değiştirebilir; X-Forwarded-Host ve izinli alan adları da kabul edilir
        allowed = {self.headers.get("Host", "").lower(), self.headers.get("X-Forwarded-Host", "").split(",")[0].strip().lower(), *ALLOWED_HOSTS}
        return urlparse(origin).netloc.lower() in allowed - {""}

    def handle_auth_post(self, path: str, data: dict) -> bool:
        try:
            if path == "/api/v1/auth/login":
                ip = self.client_address[0] if self.client_address else ""
                token, max_age, user = auth.login(data.get("username", ""), data.get("password", ""), bool(data.get("remember")), ip)
                self.send_json({"status": "success", "user": user}, 200, self.session_cookie(token, max_age))
            elif path == "/api/v1/auth/logout":
                auth.logout(self.session_token())
                self.send_json({"status": "success"}, 200, self.session_cookie("", 0))
            elif path == "/api/v1/auth/password":
                auth.change_password(self.user, data.get("current_password", ""), data.get("new_password", ""), self.session_token())
                self.send_json({"status": "success", "message": "Şifreniz değiştirildi."})
            elif path == "/api/v1/users":
                user = auth.create_user(self.user, data.get("full_name", ""), data.get("username", ""), data.get("password", ""), data.get("role", "user"))
                self.send_json({"status": "success", "user": user})
            elif m := re.fullmatch(r"/api/v1/users/(\d+)/status", path):
                self.send_json({"status": "success", "user": auth.set_user_active(self.user, int(m.group(1)), bool(data.get("active")))})
            else:
                return False
        except auth.AuthError as e:
            self.send_json({"status": "error", "message": str(e)}, e.status)
        return True

    def read_json(self):
        length = int(self.headers.get("Content-Length", 0))
        if not length:
            return {}
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            return {}

    def serve_static(self, rel_path):
        rel_path = rel_path.lstrip("/") or "index.html"
        full_path = os.path.realpath(os.path.join(WEB_DIR, rel_path))
        if not full_path.startswith(os.path.realpath(WEB_DIR) + os.sep) or not os.path.isfile(full_path):
            full_path = os.path.join(WEB_DIR, "index.html") if "." not in os.path.basename(rel_path) else None
        if not full_path:
            self.send_json({"status": "error", "message": "Dosya bulunamadı."}, 404)
            return
        ctype = mimetypes.guess_type(full_path)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json", "image/svg+xml"):
            ctype += "; charset=utf-8"
        with open(full_path, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    # ---------- GET ----------
    def do_HEAD(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path, query = parsed.path, parse_qs(parsed.query)
        q = lambda name, default="": query.get(name, [default])[0]

        if not path.startswith("/api/"):
            self.serve_static(unquote(path))
            return
        if not self.authorize("GET", path):
            return
        if path == "/api/v1/auth/me":
            if self.user:
                self.send_json({"status": "success", "user": self.user})
            else:
                self.send_json({"status": "error", "auth_required": True, "has_users": auth_store.count_users() > 0}, 401)
        elif path == "/api/v1/users":
            try:
                self.send_json({"users": auth.list_users(self.user)})
            except auth.AuthError as e:
                self.send_json({"status": "error", "message": str(e)}, e.status)
        elif path == "/api/v1/health":
            self.send_json({"status": "healthy", "product": PRODUCT_NAME, "project_title": PROJECT_TITLE, "author": AUTHOR,
                            "version": __version__, "indexed_segments": len(STATE["index"].segments)})
        elif path == "/api/v1/overview":
            self.send_json(build_overview(get_decision_bundle(DB_PATH)))
        elif path == "/api/v1/meetings":
            self.send_json({"meetings": list_meetings()})
        elif path == "/api/v1/commitments":
            self.send_json(build_commitments(get_decision_bundle(DB_PATH)))
        elif path == "/api/v1/analytics/decision-science":
            self.send_json(get_decision_bundle(DB_PATH, scenario_key=q("scenario", "strategic_investment")))
        elif path == "/api/v1/runtime":
            self.send_json(runtime_capabilities())
        elif path == "/api/v1/graph/status":
            self.send_json(graph.status())
        elif path == "/api/v1/graph/impact":
            try:
                self.send_json(graph.impact(q("node"), q("direction", "out"), int(q("hops", "3") or 3)))
            except ValueError as e:
                self.send_json({"status": "error", "message": str(e)}, 400)
        elif path == "/api/v1/search":
            self.send_json({"query": q("q"), "hits": STATE["index"].search(q("q"), top_k=int(q("k", "10")))})
        elif path == "/api/v1/integrations/health":
            self.send_json(run_integration_checks(q("only") or None))
        elif path == "/api/v1/connectors":
            self.send_json({"connectors": list_connectors()})
        elif path == "/api/v1/llm/openrouter-models":
            try:
                self.send_json({"models": llm.list_openrouter_free_models()})
            except OSError:
                self.send_json({"models": [], "message": "OpenRouter model listesine erişilemedi."})
        elif path == "/api/v1/datasets/download":
            filename, content = get_csv_dataset_content(DB_PATH, dataset_type=q("type", "commitments"))
            body = content.encode("utf-8-sig")
            self.send_response(200)
            self.send_header("Content-Type", "text/csv; charset=utf-8")
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif m := re.fullmatch(r"/api/v1/meetings/(\d+)", path):
            detail = get_meeting_detail(int(m.group(1)))
            self.send_json(detail if detail else {"status": "error", "message": "Toplantı bulunamadı."}, 200 if detail else 404)
        elif m := re.fullmatch(r"/api/v1/meetings/(\d+)/transcript", path):
            self.send_json({"segments": get_transcript(int(m.group(1)), q("q"))})
        elif m := re.fullmatch(r"/api/v1/jobs/([0-9a-f]+)", path):
            job = JOBS.get(m.group(1))
            self.send_json(job if job else {"status": "error", "message": "İş bulunamadı."}, 200 if job else 404)
        elif m := re.fullmatch(r"/api/v1/connectors/([a-z_]+)/items", path):
            try:
                self.send_json({"items": list_connector_items(m.group(1))})
            except ConnectorError as e:
                self.send_json({"status": "error", "message": str(e)}, 400)
        else:
            self.send_json({"status": "error", "message": "Uç nokta bulunamadı."}, 404)

    # ---------- POST ----------
    def do_POST(self):
        path = urlparse(self.path).path
        if not self.same_origin():
            self.send_json({"status": "error", "message": "İzin verilmeyen kaynak."}, 403)
            return
        if not self.authorize("POST", path):
            return

        if path == "/api/v1/meetings/transcribe":
            length = int(self.headers.get("Content-Length", 0))
            if not length or length > MAX_UPLOAD_BYTES:
                self.send_json({"status": "error", "message": "Ses dosyası boş veya 300 MB sınırını aşıyor."}, 400)
                return
            result = transcribe_audio(self.rfile.read(length), unquote(self.headers.get("X-File-Name", "kayit")))
            self.send_json(result, 200 if result["status"] == "success" else 500)
            return

        data = self.read_json()
        if path.startswith(("/api/v1/auth/", "/api/v1/users")) and self.handle_auth_post(path, data):
            return
        if path == "/api/v1/meetings/ingest":
            result = ingest_meeting(data)
            if result["status"] == "success":
                STATE["index"].rebuild()
            self.send_json(result, 200 if result["status"] == "success" else 400)
        elif m := re.fullmatch(r"/api/v1/meetings/(\d+)/brief", path):
            provider = data.get("provider", "groq")
            if provider not in llm.PROVIDERS:
                self.send_json({"status": "error", "message": "Geçersiz sağlayıcı."}, 400)
                return
            self.send_json({"status": "started", "job_id": start_brief_job(int(m.group(1)), provider)})
        elif path == "/api/v1/analytics/decision-science":
            ahp = run_ahp_and_topsis_analysis(scenario_key=data.get("scenario", "strategic_investment"), custom_weights=data.get("custom_weights"))
            self.send_json({"ahp_topsis": ahp})
        elif path == "/api/v1/graph/sync":
            try:
                self.send_json({"status": "success", **graph.sync()})
            except graph.GraphStoreError as e:
                self.send_json({"status": "error", "message": str(e)}, 503)
        elif path == "/api/v1/chat":
            result = answer_chat(data, STATE["index"])
            self.send_json(result, 200 if result["status"] == "success" else 400)
        elif m := re.fullmatch(r"/api/v1/connectors/([a-z_]+)/import", path):
            try:
                result = import_from_connector(m.group(1), data.get("item_id", ""), data)
                STATE["index"].rebuild()
                self.send_json(result, 200 if result["status"] == "success" else 400)
            except ConnectorError as e:
                self.send_json({"status": "error", "message": str(e)}, 400)
        else:
            self.send_json({"status": "error", "message": "Uç nokta bulunamadı."}, 404)


class ThreadingServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    # Tarayıcı sayfa açılışında JS modüllerini aynı anda ister; varsayılan bekleme kuyruğu (5) dolunca
    # macOS bağlantıyı reddeder ve bir modül yüklenemediği için sayfa boş kalır.
    request_queue_size = 128


def _sync_graph_quietly() -> None:
    try:
        result = graph.ensure_synced()
        if result.get("synced_now"):
            print(f"Bilgi grafiği Neo4j'ye yazıldı: {result['nodes']} düğüm, {result['edges']} kenar.")
    except graph.GraphStoreError as e:
        print(f"Neo4j eşitlemesi atlandı: {e}")


def bootstrap_users() -> None:
    """Bulut kurulumunda kullanıcı veritabanı boş başlar; ilk hesaplar ortam değişkenlerinden (gizli ayarlar) oluşturulur.

    GODMODE_ADMIN_USERNAME / GODMODE_ADMIN_NAME / GODMODE_ADMIN_PASSWORD : yönetici hesabı
    GODMODE_VIEWER_USERNAME / GODMODE_VIEWER_NAME / GODMODE_VIEWER_PASSWORD : ek kullanıcı (yönetici yetkisi olmayan)
    Hesap zaten varsa dokunulmaz; şifreler hiçbir yere yazdırılmaz.
    """
    for prefix, role in (("GODMODE_ADMIN", "admin"), ("GODMODE_VIEWER", "user")):
        username, password = os.getenv(f"{prefix}_USERNAME", "").strip(), os.getenv(f"{prefix}_PASSWORD", "")
        if not username or not password or auth_store.find_user_by_username(auth.normalize_username(username)):
            continue
        try:
            auth.create_user(None, os.getenv(f"{prefix}_NAME", username).strip() or username, username, password, role=role, created_by_cli=True)
            print(f"Kullanıcı oluşturuldu: {username} ({auth.ROLES[role]})")
        except auth.AuthError as e:
            print(f"Kullanıcı oluşturulamadı ({username}): {e}")


def serve(port: int = PORT) -> None:
    ensure_database(DB_PATH)
    STATE["index"] = TranscriptIndex(DB_PATH)
    bootstrap_users()
    print("=" * 72)
    print(f"{PRODUCT_NAME} : {PROJECT_TITLE}")
    print(f"İndekslenen segment: {len(STATE['index'].segments)} : Arayüz: http://localhost:{port}")
    if auth_store.count_users() == 0:
        print('Henüz kullanıcı yok. İlk yöneticiyi oluşturun: python3 -m godmode create-user --admin --name "Ad Soyad" --username kullanici')
    print("=" * 72)
    # Bilgi grafiği Neo4j'de eksik ya da eskiyse arka planda yeniden yazılır; Neo4j yoksa Python motoru kullanılır
    threading.Thread(target=_sync_graph_quietly, daemon=True).start()
    with ThreadingServer(("", port), Handler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nSunucu kapatıldı.")

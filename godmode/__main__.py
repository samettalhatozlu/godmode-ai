"""
Komut satırı girişi.

  python3 -m godmode                      Uygulamayı http://localhost:8080 adresinde başlatır
  python3 -m godmode briefs 1 2 3 4       Gerçek kayıtlar için karar raporlarını yeniden üretir
  python3 -m godmode briefs 2 --provider ollama
  python3 -m godmode export               Kanonik veri setlerini ve analiz CSV dosyalarını dışa aktarır
  python3 -m godmode create-user --admin --name "Ad Soyad" --username kullanici
                                          Kullanıcı oluşturur (şifre gizli olarak sorulur)
"""

import argparse
import getpass
import sys

from .config import DB_PATH, PORT


def main():
    parser = argparse.ArgumentParser(prog="python3 -m godmode", description="GodMode AI : toplantı sonrası karar destek sistemi")
    sub = parser.add_subparsers(dest="command")
    serve = sub.add_parser("serve", help="Web uygulamasını başlatır")
    serve.add_argument("--port", type=int, default=PORT)
    brief = sub.add_parser("briefs", help="Toplantı karar raporlarını üretir")
    brief.add_argument("meeting_ids", nargs="*", type=int, default=[1, 2, 3, 4])
    brief.add_argument("--provider", default="groq", choices=["groq", "openrouter", "ollama"])
    sub.add_parser("export", help="Veri setlerini dışa aktarır")
    user = sub.add_parser("create-user", help="Kullanıcı oluşturur (ilk yönetici hesabı için)")
    user.add_argument("--name", required=True, help="Ad soyad")
    user.add_argument("--username", required=True, help="Giriş için kullanıcı adı")
    user.add_argument("--admin", action="store_true", help="Yönetici yetkisi verir")
    user.add_argument("--password-stdin", action="store_true", help="Şifreyi standart girişten okur")
    args = parser.parse_args()

    if args.command == "briefs":
        from .infrastructure.database import ensure_database
        from .infrastructure.llm import LLMError
        from .services.briefs import analyze_meeting
        ensure_database(DB_PATH)
        for meeting_id in args.meeting_ids:
            try:
                rec = analyze_meeting(meeting_id, provider=args.provider, progress=lambda m, i=meeting_id: print(f"  #{i} {m}", flush=True))
            except LLMError as e:
                print(f"Toplantı #{meeting_id}: rapor üretimi durdu. {e}")
                print("Tamamlanan bölümler saklandı; kota yenilendiğinde aynı komut kaldığı yerden devam eder.")
                sys.exit(1)
            print(f"Toplantı #{meeting_id}: {rec['model']} : {rec['latency_sec']} sn : kanıt doğrulama %{rec['evidence_verified_pct']}")
    elif args.command == "create-user":
        from .services.auth import AuthError, create_user
        if args.password_stdin:
            password = sys.stdin.readline().rstrip("\n")
        else:
            password = getpass.getpass("Şifre: ")
            if password != getpass.getpass("Şifre (tekrar): "):
                sys.exit("Şifreler eşleşmiyor.")
        try:
            created = create_user(None, args.name, args.username, password, "admin" if args.admin else "user", created_by_cli=True)
        except AuthError as e:
            sys.exit(f"Kullanıcı oluşturulamadı: {e}")
        print(f"Kullanıcı oluşturuldu: {created['full_name']} ({created['username']}, {created['role_label']})")
    elif args.command == "export":
        from .infrastructure.database import ensure_database
        ensure_database(DB_PATH)
        print("Veri setleri data/datasets/ altına aktarıldı.")
    else:
        from .api.server import serve as run_server
        run_server(getattr(args, "port", PORT))


if __name__ == "__main__":
    main()

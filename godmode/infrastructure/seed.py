"""
Veritabanı tohum verisi: 16 toplantı, katılımcılar ve transkript segmentleri.

- Toplantı #1-#4: gerçek kayıtlar (TÜYİD 2023, 2024, 2025 CEO panelleri ve .NET geliştirici mülakatı).
  Segmentler data/transcripts/ altındaki WhisperKit çıktılarından okunur ve KVKK maskelemesinden geçirilir.
  Bu toplantıların karar raporları elle yazılmaz; gerçek transkriptten LLM ile üretilir (services/briefs.py).
- Toplantı #5-#16: kurumsal süreçleri temsil eden kısa vaka senaryoları. Rol analizleri elle hazırlanmış
  örneklerdir ve veritabanında "vaka_senaryosu" kaynağıyla etiketlenir.
"""

import json
import os
import re
import sqlite3

from ..config import DATA_DIR, DB_PATH, TRANSCRIPTS_DIR
from ..domain.privacy import apply_kvkk_masking

CASE_SCENARIO_PROVIDER = "vaka_senaryosu"
CASE_SCENARIO_MODEL = "elle hazırlanmış örnek analiz"


PANEL_MODERATOR = "Moderatör"
PANEL_SPEAKERS = "Panelistler"


def clean_whisper_text(raw_text: str) -> str:
    """Whisper özel tokenlarını ve zaman damgalarını temizler."""
    t = re.sub(r"<\|[0-9.]+\|>", "", raw_text)
    t = re.sub(r"<\|startoftranscript\|>|<\|tr\|>|<\|transcribe\|>|<\|notimestamps\|>|<\|nospeech\|>|<\|[a-z0-9_.]+\|>", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t


def load_real_transcript(filename: str, default_speaker: str = "Konuşmacı", speaker_pattern: str = None) -> list:
    """WhisperKit JSON dosyasından zaman damgalı segmentleri okur ve KVKK maskelemesi uygular."""
    path = os.path.join(TRANSCRIPTS_DIR, filename)
    if not os.path.exists(path):
        # Tam transkript dağıtılmaz; varsa yalnızca zaman ve rol bilgisi (metinsiz) yüklenir
        timing = os.path.join(os.path.dirname(TRANSCRIPTS_DIR), "timings", filename.replace(".json", ".timing.json"))
        if not os.path.exists(timing):
            return []
        with open(timing, "r", encoding="utf-8") as f:
            return [{"speaker": s["speaker"], "start": s["start"], "end": s["end"], "text": "", "confidence": s["confidence"]}
                    for s in json.load(f).get("segments", [])]
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        raw_segments = data.get("segments", [])
        cleaned = []
        for idx, s in enumerate(raw_segments):
            raw_t = s.get("text", "")
            t = clean_whisper_text(raw_t)
            if len(t) <= 2:
                continue
            masked_t, _ = apply_kvkk_masking(t, anonymize_speakers=True)

            # Konuşmacı belirleme mantığı
            speaker = default_speaker
            start_t = round(float(s.get("start", 0)), 2)
            end_t = round(float(s.get("end", 0)), 2)

            if speaker_pattern == "interview":
                # İsmail mülakatı: İlk 185 saniye giriş ve iş ilanı sunumu (Mülakatçı)
                if start_t < 185.0:
                    speaker = "Teknoloji Lideri (Mülakatçı)"
                else:
                    # Soru ve kısa onaylar mülakatçı, uzun açıklamalar aday İsmail
                    if masked_t.startswith("-") or "?" in masked_t or len(masked_t) < 40 and idx % 2 == 1:
                        speaker = "Teknoloji Lideri (Mülakatçı)"
                    else:
                        speaker = "Aday (İsmail)"
            elif speaker_pattern in ("tuyid2025", "tuyid2024", "tuyid2023"):
                # Ses tabanlı konuşmacı ayrıştırması yoktur: açılış bölümü ve soru içeren parçalar moderatöre, diğerleri
                # panelistlere verilir. Alıntılar hiçbir zaman belirli bir kişiye atfedilmez; katılımcı adları yalnızca
                # toplantı açıklamasında, TÜYİD'in resmi programına dayanarak yer alır.
                opening = {"tuyid2025": 120.0, "tuyid2024": 90.0, "tuyid2023": 80.0}[speaker_pattern]
                speaker = PANEL_MODERATOR if start_t < opening or "?" in masked_t else PANEL_SPEAKERS

            conf = round(min(0.99, max(0.85, 1.0 + float(s.get("avgLogprob", -0.2)))), 2)
            cleaned.append({
                "speaker": speaker,
                "start": start_t,
                "end": end_t,
                "text": masked_t,
                "confidence": conf,
            })
        return cleaned
    except Exception as e:
        print(f"Uyarı: {filename} okunamadı: {e}")
        return []


def populate_database(db_path: str = DB_PATH):
    os.makedirs(DATA_DIR, exist_ok=True)
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    # Recreate tables to ensure clean schema
    cursor.executescript("""
    DROP TABLE IF EXISTS analyses;
    DROP TABLE IF EXISTS transcript_segments;
    DROP TABLE IF EXISTS meeting_participants;
    DROP TABLE IF EXISTS meetings;
    DROP TABLE IF EXISTS users;
    DROP TABLE IF EXISTS chat_messages;

    CREATE TABLE meetings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT,
        department TEXT NOT NULL,
        date DATETIME NOT NULL,
        duration_sec INTEGER NOT NULL,
        file_path TEXT,
        status TEXT NOT NULL DEFAULT 'analyzed',
        privacy_mode TEXT NOT NULL DEFAULT 'cloud',
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE meeting_participants (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        meeting_id INTEGER REFERENCES meetings(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        talk_time_sec REAL DEFAULT 0
    );

    CREATE TABLE transcript_segments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        meeting_id INTEGER REFERENCES meetings(id) ON DELETE CASCADE,
        speaker TEXT NOT NULL,
        start_time REAL NOT NULL,
        end_time REAL NOT NULL,
        text TEXT NOT NULL,
        confidence REAL NOT NULL
    );

    CREATE TABLE analyses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        meeting_id INTEGER REFERENCES meetings(id) ON DELETE CASCADE,
        persona_type TEXT NOT NULL,
        result_json TEXT NOT NULL,
        llm_provider TEXT NOT NULL,
        model_name TEXT,
        latency_ms INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    """)

    # Kullanıcı hesapları bu veritabanında tutulmaz; ayrı auth.db içinde yalnızca şifre özetiyle saklanır.

    # 2. Gerçek Multimedya Kaynaklarını Yükle
    tuyid2025_segs = load_real_transcript("tuyid_zirve_2025_ceo_paneli.json", speaker_pattern="tuyid2025")
    ismail_segs = load_real_transcript("senior_yazilimci_mulakati_ismail.json", speaker_pattern="interview")
    tuyid2024_segs = load_real_transcript("tuyid_zirve_2024_ceo_paneli.json", speaker_pattern="tuyid2024")
    tuyid2023_segs = load_real_transcript("tuyid_zirve_2023_ceo_gozuyle.json", speaker_pattern="tuyid2023")

    # 16 Adet Toplantı Kataloğu
    meetings = [
        # 1. GERÇEK KAYIT: TÜYİD 2025 Panel 1 "Liderler Gözünden"
        {
            "title": "TÜYİD Zirve 2025 Panel 1 : Liderler Gözünden",
            "desc": "TÜYİD Yatırımcı İlişkileri Zirvesi 2025, Panel 1 \"Liderler Gözünden\": moderatör Aslı Selçuk; panelistler Arzu Aslan Kesimer, Kıvanç Zaimler (Sabancı Holding CEO) ve Serkan Kaptan (TAV CEO). Yatırımcı ilişkilerinin stratejik önemi, şeffaflık, dijital dönüşüm ve yapay zeka konuşuldu. Konuşmacı ayrıştırması yapılmadığı için alıntılar kişilere değil, moderatör ve panelist rollerine bağlanır. Kayıt: TÜYİD YouTube kanalı (youtube.com/watch?v=C-29Aw8QhJI).",
            "dept": "Üst Yönetim ve Yatırımcı İlişkileri",
            "date": "2025-12-12 09:30:00",
            "duration": 3032,
            "privacy": "cloud",
            "file_path": "/data/Tüyid Zirve 2025 Oturum 1  CEO Paneli.mp4",
            # Katılımcılar TÜYİD'in resmi programından (tuyid.org/tr/show.php?id=272); konuşma süreleri ölçülmediği için 0
            "participants": [
                ("Aslı Selçuk", "Moderatör, Aslı Selçuk Danışmanlık Kurucu CEO", 0),
                ("Arzu Aslan Kesimer", "Armada Gıda, Akkim Kimya ve Yataş Grup Bağımsız Yönetim Kurulu Üyesi", 0),
                ("Kıvanç Zaimler", "Sabancı Holding CEO", 0),
                ("Serkan Kaptan", "TAV CEO", 0),
            ],
            "real_segments": tuyid2025_segs,
        },

        # 2. GERÇEK KAYIT: Tech Buddy "Senior Yazılımcı Mülakatı #3" (gönüllü adayla deneme mülakatı)
        {
            "title": "Kıdemli Backend Geliştirici Teknik Mülakatı : Aday İsmail",
            "desc": "Tech Buddy YouTube kanalının gönüllü katılımcılarla yaptığı deneme mülakatları serisinden \"Senior Yazılımcı Mülakatı #3\" (28 Ocak 2023, youtube.com/watch?v=rOk38shlPx4). Kıdemli backend geliştirici pozisyonu için kurgulanan 59 dakikalık mülakatta .NET, mikroservisler, asenkron G/Ç, Redis ve STAR yetkinlikleri konuşuldu. Kimlik ve iletişim bilgileri maskelenir; aday yalnızca ilk adıyla anılır.",
            "dept": "İnsan Kaynakları ve Yazılım Mühendisliği",
            "date": "2023-01-28 00:00:00",  # YouTube yayın tarihi; kaydın yapıldığı gün bilinmiyor
            "duration": 3542,
            "privacy": "local",
            "file_path": "/data/Senior Yazılımcı Mülakatı #3.mp3",
            "participants": [
                ("İsmail", "Kıdemli Backend Geliştirici Adayı", 0),
                ("Teknoloji Lideri", "Mülakatçı ve Değerlendirici", 0),
            ],
            "real_segments": ismail_segs,
        },

        # 3. GERÇEK KAYIT: TÜYİD 2024 CEO Paneli
        {
            "title": "TÜYİD Zirve 2024 Oturum 1 : CEO Paneli",
            "desc": "TÜYİD Yatırımcı İlişkileri Zirvesi 2024, Oturum 1 \"CEO Paneli\": moderatör Özge Bulut Maraşlı; panelistler Çağlar Göğüş (Doğan Holding CEO), Gamze Cizreli (Big Chefs Kurucu Ortak) ve Güven Özyurt (Ford Otosan Lider). Yatırımcı ilişkilerinin yönetim kurulundaki rolü, dijitalleşme, yapay zeka ve sürdürülebilirlik konuşuldu. Konuşmacı ayrıştırması yapılmadığı için alıntılar kişilere değil, moderatör ve panelist rollerine bağlanır. Kayıt: TÜYİD YouTube kanalı (youtube.com/watch?v=5hH_l68dVeI).",
            "dept": "Yönetim Kurulu ve Risk Yönetimi",
            "date": "2024-12-12 09:30:00",  # zirve 12 Aralık 2024 (DHA haberi ve video yayın zamanı)
            "duration": 3578,
            "privacy": "cloud",
            "file_path": "/data/Tüyid Zirve 2024 Oturum 1  CEO Paneli.mp4",
            # Katılımcılar TÜYİD'in resmi programından (tuyid.org/tr/show.php?id=264); konuşma süreleri ölçülmediği için 0
            "participants": [
                ("Özge Bulut Maraşlı", "Moderatör, Bağımsız Yönetim Kurulu Üyesi", 0),
                ("Çağlar Göğüş", "Doğan Holding CEO", 0),
                ("Gamze Cizreli", "Big Chefs Kurucu Ortak", 0),
                ("Güven Özyurt", "Ford Otosan Lider", 0),
            ],
            "real_segments": tuyid2024_segs,
        },

        # 4. GERÇEK KAYIT: TÜYİD 2023 CEO Gözüyle
        {
            "title": "TÜYİD Zirve 2023 Oturum 1 : CEO Gözüyle",
            "desc": "TÜYİD Yatırımcı İlişkileri Zirvesi 2023, Oturum 1 \"CEO Gözüyle\": moderatör Nursel İlgen (Koç Holding); panelistler Can Çaka (Anadolu Efes CEO), Görkem Elverici (Şişecam CEO), Mahmut Ünlü (ÜNLÜ & Co CEO), Recep Baştuğ (Garanti BBVA CEO) ve Sitare Sezgin (Teknosa CEO). Dijitalleşme, sürdürülebilirlik, tüketici eğilimleri ve belirsizlikte risk yönetimi konuşuldu. Konuşmacı ayrıştırması yapılmadığı için alıntılar kişilere değil, moderatör ve panelist rollerine bağlanır. Kayıt: TÜYİD YouTube kanalı (youtube.com/watch?v=VCrk2Eesh50).",
            "dept": "Üst Yönetim ve Finans",
            "date": "2023-12-12 10:30:00",
            "duration": 3673,
            "privacy": "cloud",
            "file_path": "/data/TÜYİD Zirve 2023 Oturum 1_ CEO Gözüyle.mp4",
            # Katılımcılar TÜYİD'in resmi programından (tuyid.org/tr/show.php?id=263); konuşma süreleri ölçülmediği için 0
            "participants": [
                ("Nursel İlgen", "Moderatör, Koç Holding Yatırımcı İlişkileri Koordinatörü", 0),
                ("Can Çaka", "Anadolu Efes CEO", 0),
                ("Görkem Elverici", "Şişecam CEO", 0),
                ("Mahmut Ünlü", "ÜNLÜ & Co Yönetim Kurulu Başkanı ve CEO", 0),
                ("Recep Baştuğ", "Garanti BBVA Yönetim Kurulu Üyesi ve CEO", 0),
                ("Sitare Sezgin", "Teknosa CEO", 0),
            ],
            "real_segments": tuyid2023_segs,
        },

        # 5. Çevik Toplantı: Sprint 25 Planlama (IEEE TSE Choetkiertikul et al., 2019 kıyaslamalı)
        {
            "title": "Sprint 25 Planlama ve Mimari Uyum Toplantısı",
            "desc": "Ödeme altyapısı refaktörü, mobil API gecikmeleri ve veritabanı ölçekleme kararları.",
            "dept": "Yazılım Mühendisliği",
            "date": "2026-03-10 10:00:00",
            "duration": 2100,
            "privacy": "cloud",
            "participants": [
                ("Ahmet Yılmaz", "Tech Lead", 950),
                ("Canan Kaya", "Backend Geliştirici", 620),
                ("Zeynep Arslan", "Ürün Yöneticisi", 530),
            ],
            "dialogue": [
                ("Ahmet Yılmaz", 0, 45, "Sprint 25 planlama toplantımıza başlıyoruz. Önceliğimiz ödeme sistemi entegrasyonu ve API gecikmelerini düşürmek."),
                ("Canan Kaya", 46, 120, "Ödeme servisindeki yanıt süreleri 400 milisaniyeye kadar yükseldi. Redis önbellek katmanı için prototip hazırladım."),
                ("Zeynep Arslan", 121, 195, "Bu gecikme sepet terk oranlarını yüzde on iki artırdı. Perşembe gününe kadar test ortamında doğrulanması şart."),
                ("Ahmet Yılmaz", 196, 270, "Taahhüt ediyorum, Redis mimarisi çarşamba akşamı hazır olacak ve yük testlerini başlatacağız."),
                ("Canan Kaya", 271, 350, "Mobil ekip için Swagger dokümantasyonunu da güncelleyip yarın öğleden sonra teslim edeceğim."),
            ],
            "patron": {
                "critical_risks": [
                    {"title": "Ödeme Servisi Yanıt Süresi Gecikmesi", "severity": "YUKSEK", "cost_impact": "Aylık tahmini 120.000 TL sepet terk kaybı", "mitigation": "Redis önbellek mimarisi çarşambaya kadar devreye alınacak"},
                    {"title": "Mobil API Bağımlılığı", "severity": "ORTA", "cost_impact": "Sürüm çıkışında 3 günlük sarkma", "mitigation": "Swagger sözleşmesi yarın teslim edilecek"}
                ],
                "commitments": [
                    {"person": "Ahmet Yılmaz", "task": "Redis önbellek mimarisinin tamamlanması", "deadline": "Çarşamba 18:00", "status": "Devam Ediyor"},
                    {"person": "Canan Kaya", "task": "Mobil API sözleşme dokümantasyonu teslimi", "deadline": "Salı 14:00", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": [
                    {"source_team": "Mobil Ekip", "target_team": "Backend Ekibi", "blocker": "Ödeme API sözleşmesi onayı bekleniyor", "status": "Kritik Yol"}
                ]
            },
            "clevel": {
                "tldr": "Sprint 25 kapsamında ödeme servisindeki 400ms gecikme problemi tespit edildi ve Redis önbellek mimarisiyle çarşamba akşamına kadar çözülmesi kararlaştırıldı. Mobil API bağımlılığı yarın kapatılacak.",
                "strategic_decisions": [
                    "Ödeme altyapısında Redis önbellek mimarisine kesin geçiş kararı alındı.",
                    "Mobil sürüm yayın takvimi ödeme entegrasyonu ile senkronize edildi."
                ],
                "pending_approvals": [
                    "Ekstra Redis önbellek sunucusu bütçesi için CTO onayı bekleniyor."
                ]
            },
            "teamlead": {
                "tasks": [
                    {"title": "Redis önbellek katmanı implementasyonu", "assignee": "Ahmet Yılmaz", "deadline": "Çarşamba", "priority": "En Yüksek", "is_blocker": True},
                    {"title": "Mobil API Swagger dokümantasyonunun hazırlanması", "assignee": "Canan Kaya", "deadline": "Salı", "priority": "Yüksek", "is_blocker": False},
                    {"title": "Sepet terk analitiği telemetri takibi", "assignee": "Deniz Aydın", "deadline": "Cuma", "priority": "Orta", "is_blocker": False}
                ]
            }
        },

        # 6. Finans: Q2 Finansal Bütçe
        {
            "title": "Q2 Finansal Bütçe ve Nakit Akışı İncelemesi",
            "desc": "Departman bütçe talepleri, yazılım lisans maliyetleri ve nakit rezerv projeksiyonları.",
            "dept": "Finans Direktörlüğü",
            "date": "2026-03-11 14:00:00",
            "duration": 2700,
            "privacy": "local",
            "participants": [
                ("Kemal Şahin", "Finans Direktörü (CFO)", 1400),
                ("Ayşe Demir", "Genel Müdür (CEO)", 850),
                ("Deniz Aydın", "İş Analisti", 450),
            ],
            "dialogue": [
                ("Kemal Şahin", 0, 50, "Q2 bütçe planlamasında bulut sunucu maliyetlerimizin yüzde yirmi beş arttığını gözlemliyoruz."),
                ("Ayşe Demir", 51, 115, "Bu artışın temel sebebi nedir? Hangi servisler optimize edilmeli?"),
                ("Kemal Şahin", 116, 190, "Özellikle test ortamlarında açık unutulan GPU sanal makineleri ciddi bir fatura oluşturdu."),
                ("Deniz Aydın", 191, 265, "FinOps politikası gereği mesai saatleri dışında test makinelerini otomatik kapatan bir cron mekanizması kurabiliriz."),
                ("Kemal Şahin", 266, 340, "Harika bir öneri. Bu adım aylık yaklaşık kırk bin liralık tasarruf sağlayacaktır."),
            ],
            "patron": {
                "critical_risks": [
                    {"title": "Kontrolsüz Bulut Maliyeti Artışı", "severity": "YUKSEK", "cost_impact": "Çeyreklik 120.000 TL gereksiz bulut faturası", "mitigation": "Otomatik mesai dışı kapatma betiği devreye alınacak"}
                ],
                "commitments": [
                    {"person": "Deniz Aydın", "task": "FinOps otomatik kaynak kapatma betiğinin kurulumu", "deadline": "Pazartesi", "status": "Planlandı"},
                    {"person": "Kemal Şahin", "task": "Q2 revize bütçe tablosunun yönetim kuruluna sunumu", "deadline": "Cuma", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": [
                    {"source_team": "Finans", "target_team": "DevOps", "blocker": "AWS bütçe alarm limitlerinin tanımlanması", "status": "Normal"}
                ]
            },
            "clevel": {
                "tldr": "Q2 bütçe incelemesinde bulut giderlerindeki yüzde 25 artış incelendi. Mesai saatleri dışında otomatik kapatma politikası ile aylık 40.000 TL tasarruf öngörüldü. Revize bütçe cuma günü onaylanacak.",
                "strategic_decisions": [
                    "Şirket genelinde zorunlu FinOps kuralları ve kaynak etiketleme standardı yürürlüğe girdi."
                ],
                "pending_approvals": [
                    "Q2 revize operasyonel bütçe onayı CEO imzasında bekliyor."
                ]
            },
            "teamlead": {
                "tasks": [
                    {"title": "AWS kaynakları için otomatik durdurma otomasyonu", "assignee": "Deniz Aydın", "deadline": "Pazartesi", "priority": "Yüksek", "is_blocker": False},
                    {"title": "Birim maliyet analiz raporu", "assignee": "Kemal Şahin", "deadline": "Perşembe", "priority": "Orta", "is_blocker": False}
                ]
            }
        },

        # 7. İK: Kıdemli Ürün Yöneticisi Mülakatı (Selin Yılmaz)
        {
            "title": "Kıdemli Ürün Yöneticisi Aday Mülakatı : Selin Yılmaz",
            "desc": "Aday Selin Yılmaz ile ürün vizyonu, B2B SaaS deneyimi ve STAR analizi mülakatı.",
            "dept": "İnsan Kaynakları",
            "date": "2026-03-12 11:30:00",
            "duration": 2400,
            "privacy": "local",
            "participants": [
                ("Burak Özkan", "İK Lideri", 800),
                ("Zeynep Arslan", "Ürün Direktörü", 600),
                ("Selin Yılmaz", "Aday", 1000),
            ],
            "dialogue": [
                ("Burak Özkan", 0, 40, "Selin Hanım mülakatımıza hoş geldiniz. Bize önceki şirketinizdeki dönüşüm projesini anlatır mısınız?"),
                ("Selin Yılmaz", 41, 130, "Eski monolitik ürün yapısında kullanıcı kaybı yüzde kırka ulaşmıştı. Durum analizi yaparak mikro-ön yüz mimarisine geçtik."),
                ("Zeynep Arslan", 131, 185, "Bu süreçte paydaş direncini nasıl yönettiniz?"),
                ("Selin Yılmaz", 186, 275, "Haftalık şeffaf demo seansları ve net KPI göstergeleri ile tüm paydaşları sürece dahil ettim. Sonuçta terk oranı yüzde on beşe düştü."),
            ],
            "hr": {
                "candidate_name": "Selin Yılmaz",
                "star_scores": {"Durum": 4.8, "Görev": 4.7, "Eylem": 4.9, "Sonuç": 5.0},
                "talk_ratio": 74,
                "recommendation": "Son Derece Olumlu : Teklif Aşamasına Geçilmeli",
                "strengths": ["Yüksek analitik düşünme", "Güçlü paydaş yönetimi", "Veri odaklı karar alma"],
                "areas_for_growth": ["Teknik altyapı detaylarına aşırı odaklanma eğilimi"]
            },
            "patron": {
                "critical_risks": [],
                "commitments": [
                    {"person": "Burak Özkan", "task": "Selin Yılmaz için referans kontrollerinin tamamlanması", "deadline": "Cuma 15:00", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "Kıdemli ürün yöneticisi adayı Selin Yılmaz mülakatında STAR skoru 4.85/5 olarak ölçüldü. Referans kontrolleri akabinde teklif yapılması öneriliyor.",
                "strategic_decisions": ["Ürün yönetimi ekibinin genişletilmesi ve B2B odaklı lider istihdamı."],
                "pending_approvals": ["Kıdemli ürün yöneticisi teklif paketi onayı."]
            },
            "teamlead": {
                "tasks": [
                    {"title": "İK teklif mektubunun iletilmesi", "assignee": "Burak Özkan", "deadline": "Pazartesi", "priority": "Orta", "is_blocker": False}
                ]
            }
        },

        # 8. Ürün: Mobil Uygulama Kullanıcı Deneyimi
        {
            "title": "Mobil Uygulama Kullanıcı Deneyimi ve AB Testleri",
            "desc": "Yeni sepet deneyimi, tek tıkla ödeme dönüşüm oranları ve mikro-animasyon geri bildirimleri.",
            "dept": "Ürün Yönetimi",
            "date": "2026-03-12 15:00:00",
            "duration": 1800,
            "privacy": "cloud",
            "participants": [
                ("Zeynep Arslan", "Ürün Yöneticisi", 800),
                ("Ahmet Yılmaz", "Tech Lead", 600),
                ("Canan Kaya", "Backend Geliştirici", 400),
            ],
            "dialogue": [
                ("Zeynep Arslan", 0, 45, "A/B testlerimizde tek tıkla ödeme butonunun dönüşüm oranını yüzde sekiz artırdığını gördük."),
                ("Ahmet Yılmaz", 46, 110, "iOS tarafında kararlılık yüzde doksan dokuz nokta sekiz. Ancak Android eski sürümlerde bir render takılması var."),
                ("Canan Kaya", 111, 165, "Backend servisleri tarafında ilave yük oluşmadı, yanıt süreleri stabil."),
                ("Zeynep Arslan", 166, 220, "O halde kademeli dağıtımı yüzde yüze çıkarabiliriz."),
            ],
            "patron": {
                "critical_risks": [],
                "commitments": [
                    {"person": "Ahmet Yılmaz", "task": "Android render takılması için yama yayınlanması", "deadline": "Perşembe", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "Mobil tek tıkla ödeme A/B testi %8 ciro artışı sağladı. Dağıtım oranı cuma günü %100'e çıkarılacak.",
                "strategic_decisions": ["Tek tıkla ödeme varsayılan satın alma akışı haline getirildi."],
                "pending_approvals": []
            },
            "teamlead": {
                "tasks": [
                    {"title": "Feature flag kademeli dağıtım oranının yüzde yüze çıkarılması", "assignee": "Ahmet Yılmaz", "deadline": "Cuma", "priority": "Yüksek", "is_blocker": False}
                ]
            }
        },

        # 9. Siber Güvenlik: ISO 27001 Denetimi
        {
            "title": "Bilgi Güvenliği ve ISO 27001 Denetim Hazırlığı",
            "desc": "Veri şifreleme standartları, erişim yetki matrisleri ve dış sızma testi bulguları.",
            "dept": "Siber Güvenlik",
            "date": "2026-03-13 09:30:00",
            "duration": 2400,
            "privacy": "local",
            "participants": [
                ("Elif Yıldız", "Güvenlik Mimarı", 1200),
                ("Ahmet Yılmaz", "Tech Lead", 700),
                ("Deniz Aydın", "İş Analisti", 500),
            ],
            "dialogue": [
                ("Elif Yıldız", 0, 50, "Önümüzdeki ay ISO 27001 gözetim denetimimiz var. S3 kovalarındaki şifreleme ve erişim loglarını gözden geçirmeliyiz."),
                ("Ahmet Yılmaz", 51, 120, "Tüm veritabanı yedekleri KMS üzerinde AES-256 ile şifrelendi."),
                ("Deniz Aydın", 121, 190, "Erişim yetki matrisinde rol bazlı yetkilendirme eksiksiz tanımlandı."),
            ],
            "patron": {
                "critical_risks": [
                    {"title": "Şifrelenmemiş Eski Yedek Kalıntısı", "severity": "YUKSEK", "cost_impact": "ISO 27001 denetiminde majör uygunsuzluk", "mitigation": "Otomatik tarama betiği ile eski kovalar silinecek"}
                ],
                "commitments": [
                    {"person": "Elif Yıldız", "task": "KMS anahtar rotasyonu periyodunun güncellenmesi", "deadline": "Pazartesi", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "ISO 27001 denetimi öncesi tüm yedekler KMS ile şifrelendi. Eski kova kalıntıları haftasonu temizlenerek tam uyum sağlanacak.",
                "strategic_decisions": ["Tüm kurumsal verilerde sıfır güven (Zero Trust) mimarisine geçiş onaylandı."],
                "pending_approvals": []
            },
            "teamlead": {
                "tasks": [
                    {"title": "AWS KMS anahtar rotasyonu periyodunun 90 güne ayarlanması", "assignee": "Elif Yıldız", "deadline": "Pazartesi", "priority": "Kritik", "is_blocker": True}
                ]
            }
        },

        # 10. Satış: Kurumsal Satış Boru Hattı
        {
            "title": "Kurumsal Müşteri Satış Değerlendirme ve Boru Hattı",
            "desc": "Büyük banka entegrasyonu, yerel kurulum talepleri ve SLA sözleşme koşulları.",
            "dept": "Satış ve İş Geliştirme",
            "date": "2026-03-13 14:00:00",
            "duration": 2100,
            "privacy": "cloud",
            "participants": [
                ("Kemal Arslan", "Kurumsal Satış Direktörü", 1100),
                ("Ayşe Demir", "Genel Müdür", 600),
                ("Ahmet Yılmaz", "Tech Lead", 400),
            ],
            "dialogue": [
                ("Kemal Arslan", 0, 45, "Özel bir katılım bankası GodMode AI yerel kurulumu için yıllık 1.8 milyon TL bütçe ayırdı."),
                ("Ayşe Demir", 46, 105, "Yerel kurulum için donanım gereksinimlerini karşılayabiliyorlar mı?"),
                ("Ahmet Yılmaz", 106, 175, "Şirket içi GPU kümesinde Ollama ve Whisper modellerimiz konteynerize edildi, kuruluma hazırız."),
            ],
            "patron": {
                "critical_risks": [],
                "commitments": [
                    {"person": "Kemal Arslan", "task": "Banka güvenlik ekibi için yerel PoC kurulum kılavuzu iletimi", "deadline": "Salı", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "Özel bir katılım bankası ile 1.8M TL değerinde yerel kurulum sözleşmesi imza aşamasına geldi.",
                "strategic_decisions": ["Finans sektörü için yerel hibrit lisanslama modelinin onaylanması."],
                "pending_approvals": ["Banka SLA taahhüt belgesinin imzalanması."]
            },
            "teamlead": {
                "tasks": [
                    {"title": "Banka güvenlik ekibi için yerel PoC kurulum kılavuzu", "assignee": "Ahmet Yılmaz", "deadline": "Salı", "priority": "Yüksek", "is_blocker": False}
                ]
            }
        },

        # 11. Müşteri Başarısı: NPS Değerlendirmesi
        {
            "title": "Müşteri Başarı Ekibi Haftalık Tıkanıklık ve NPS Değerlendirmesi",
            "desc": "Kullanıcı onboarding drop-off oranları, destek biletleri ve kurumsal NPS skoru.",
            "dept": "Müşteri Başarısı",
            "date": "2026-03-16 10:00:00",
            "duration": 1800,
            "privacy": "cloud",
            "participants": [
                ("Deniz Korkmaz", "Müşteri Başarı Müdürü", 900),
                ("Zeynep Arslan", "Ürün Yöneticisi", 550),
                ("Deniz Aydın", "İş Analisti", 350),
            ],
            "dialogue": [
                ("Deniz Korkmaz", 0, 45, "Kurumsal NPS skorumuz geçen aya göre 6 puan artarak 68'e ulaştı."),
                ("Zeynep Arslan", 46, 100, "En çok hangi özelliğimiz olumlu puan aldı?"),
                ("Deniz Korkmaz", 101, 160, "C-Level yöneticiler 3 cümlelik yönetici özetinin toplantı biter bitmez gelmesinden çok memnun."),
                ("Deniz Aydın", 161, 210, "Toplantı transkriptindeki taahhütlerin otomatik Jira görevine dönüşmesi de ekip liderlerinin favorisi."),
            ],
            "patron": {
                "critical_risks": [],
                "commitments": [
                    {"person": "Deniz Korkmaz", "task": "NPS anket raporunun PDF olarak patron paneline bağlanması", "deadline": "Çarşamba", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "NPS skoru 68'e yükseldi. C-Level TL;DR özeti ve Jira görev entegrasyonu en yüksek memnuniyeti sağladı.",
                "strategic_decisions": ["Müşteri başarı ekibine 1 yeni destek uzmanı tahsis edilmesi."],
                "pending_approvals": []
            },
            "teamlead": {
                "tasks": [
                    {"title": "Toplantı detay sayfasına PDF indir butonu entegrasyonu", "assignee": "Ahmet Yılmaz", "deadline": "Perşembe", "priority": "Orta", "is_blocker": False}
                ]
            }
        },

        # 12. FinOps: Bulut Maliyet Optimizasyonu
        {
            "title": "Bulut Altyapısı Maliyet Optimizasyonu ve FinOps",
            "desc": "Kullanılmayan snapshot temizliği, Spot instance geçişi ve AWS Savings Plans analizi.",
            "dept": "Altyapı ve FinOps",
            "date": "2026-03-16 14:30:00",
            "duration": 2100,
            "privacy": "local",
            "participants": [
                ("Deniz Aydın", "İş Analisti (FinOps)", 1050),
                ("Kemal Şahin", "Finans Direktörü", 650),
                ("Canan Kaya", "Backend Geliştirici", 400),
            ],
            "dialogue": [
                ("Deniz Aydın", 0, 50, "FinOps incelememizde 6 aydan eski 142 adet EBS snapshot tespit ettik. Bunları arşivlemek aylık 18.000 TL tasarruf sağlayacak."),
                ("Kemal Şahin", 51, 110, "Yıllık bazda 200 bin liranın üzerinde bir kazanç demek. Hemen aksiyon alalım."),
                ("Canan Kaya", 111, 165, "Geliştirme ortamındaki Redis kümesini de spot nodelara taşıyabiliriz."),
            ],
            "patron": {
                "critical_risks": [],
                "commitments": [
                    {"person": "Deniz Aydın", "task": "Kullanılmayan snapshot temizleme scriptinin çalıştırılması", "deadline": "Salı 18:00", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "EBS snapshot temizliği ve Spot geçişi ile yıllık 216.000 TL bulut tasarrufu planlandı.",
                "strategic_decisions": ["AWS 1 yıllık Compute Savings Plan taahhüdü verilmesi."],
                "pending_approvals": ["Savings plan bütçe tahsis onayı."]
            },
            "teamlead": {
                "tasks": [
                    {"title": "EBS kullanılmayan snapshot temizlik betiği", "assignee": "Deniz Aydın", "deadline": "Salı", "priority": "Yüksek", "is_blocker": False}
                ]
            }
        },

        # 13. Veri: Veri Ambarı Modernizasyonu
        {
            "title": "Veri Ambarı ve İş Zekası Modernizasyon Projesi",
            "desc": "ClickHouse geçişi, dbt veri modelleri ve gerçek zamanlı iş zekası panelleri.",
            "dept": "Veri Bilimi ve İş Zekası",
            "date": "2026-03-17 11:00:00",
            "duration": 2400,
            "privacy": "cloud",
            "participants": [
                ("Murat Kaya", "Kıdemli Veri Bilimci", 1100),
                ("Kemal Şahin", "Finans Direktörü", 750),
                ("Ahmet Yılmaz", "Tech Lead", 550),
            ],
            "dialogue": [
                ("Murat Kaya", 0, 50, "Eski PostgreSQL analitik sorguları 45 saniyede dönüyordu. ClickHouse PoC ortamında aynı sorgu 0.2 saniyede sonuçlanıyor."),
                ("Kemal Şahin", 51, 110, "Finans raporlama panellerinde anlık yenileme yapabilecek miyiz?"),
                ("Murat Kaya", 111, 170, "Kesinlikle. ETL boru hattı Kafka üzerinden saniyede 10 bin olayı ambarımıza yazabilecek kapasitede."),
            ],
            "patron": {
                "critical_risks": [],
                "commitments": [
                    {"person": "Murat Kaya", "task": "ClickHouse üretim kümesinin yayına alınması", "deadline": "Cuma", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "ClickHouse ambar geçişi ile finansal analiz sorguları 45 saniyeden 0.2 saniyeye indirildi. Cuma günü canlıya geçiliyor.",
                "strategic_decisions": ["Tüm analitik iş yüklerinin ClickHouse ambarına konsolide edilmesi."],
                "pending_approvals": []
            },
            "teamlead": {
                "tasks": [
                    {"title": "ETL kuyruk performans loglarının izlenmesi", "assignee": "Murat Kaya", "deadline": "Çarşamba", "priority": "Orta", "is_blocker": False}
                ]
            }
        },

        # 14. Pazarlama: B2B Lansman
        {
            "title": "Pazarlama Kampanyası Lansmanı ve Büyüme Metrikleri",
            "desc": "LinkedIn B2B reklamları, organik içerik hunisi ve kurumsal demo talep dönüşümleri.",
            "dept": "Büyüme ve Pazarlama",
            "date": "2026-03-17 15:00:00",
            "duration": 1800,
            "privacy": "cloud",
            "participants": [
                ("Seda Aydın", "Pazarlama Lideri", 950),
                ("Ayşe Demir", "Genel Müdür", 550),
                ("Zeynep Arslan", "Ürün Yöneticisi", 300),
            ],
            "dialogue": [
                ("Seda Aydın", 0, 45, "B2B SaaS lansman kampanyamızda LinkedIn üzerinden 140 nitelikli kurumsal demo talebi topladık."),
                ("Ayşe Demir", 46, 100, "Müşteri edinme maliyeti (CAC) hedeflerimiz dahilinde mi?"),
                ("Seda Aydın", 101, 155, "Hedeflediğimiz 250 doların altında, şu an 190 dolar seviyesindeyiz."),
            ],
            "patron": {
                "critical_risks": [],
                "commitments": [
                    {"person": "Seda Aydın", "task": "Q2 pazarlama hunisi dönüşüm raporu teslimi", "deadline": "Pazartesi", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "B2B pazarlama lansmanında 140 nitelikli kurumsal demo toplandı. Müşteri edinme maliyeti hedeflenenin %24 altında gerçekleşti.",
                "strategic_decisions": ["Pazarlama bütçesinin LinkedIn ve Google B2B kanallarına yoğunlaştırılması."],
                "pending_approvals": []
            },
            "teamlead": {
                "tasks": [
                    {"title": "İndirilebilir kurumsal beyaz bülten (whitepaper) yayını", "assignee": "Seda Aydın", "deadline": "Cuma", "priority": "Orta", "is_blocker": False}
                ]
            }
        },

        # 15. Hukuk: KVKK Uyum Değerlendirmesi
        {
            "title": "Hukuk ve KVKK Sözleşme Değerlendirme Oturumu",
            "desc": "Ses kayıtlarının saklanma süreleri, açık rıza metinleri ve veri işleyen sözleşmeleri.",
            "dept": "Hukuk ve Uyum",
            "date": "2026-03-18 10:30:00",
            "duration": 2100,
            "privacy": "local",
            "participants": [
                ("Av. Selim Barın", "Hukuk Müşaviri", 1100),
                ("Elif Yıldız", "Siber Güvenlik Mimarı", 600),
                ("Deniz Aydın", "İş Analisti", 400),
            ],
            "dialogue": [
                ("Av. Selim Barın", 0, 50, "Toplantı ses kayıtlarının 6698 sayılı KVKK kapsamında işlenmesinde açık rıza ve aydınlatma yükümlülüğü tam olmalıdır."),
                ("Elif Yıldız", 51, 110, "GodMode AI sisteminde ses kayıtları transkript çıkarıldıktan sonra 90 gün içinde otomatik kriptografik imha ediliyor."),
                ("Deniz Aydın", 111, 175, "Kişisel veriler metin seviyesinde otomatik regex maskelemesinden geçirilerek saklanıyor."),
            ],
            "patron": {
                "critical_risks": [],
                "commitments": [
                    {"person": "Av. Selim Barın", "task": "Kurumsal veri işleme envanterinin güncellenmesi", "deadline": "Cuma", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "KVKK uyum oturumunda 90 günlük ses imha politikası ve otomatik metin maskelemesi hukuken onaylandı.",
                "strategic_decisions": ["Kurumsal veri güvenliği politikasına 90 günlük imha kuralının eklenmesi."],
                "pending_approvals": []
            },
            "teamlead": {
                "tasks": [
                    {"title": "Otomatik ses imha job konfigürasyonu", "assignee": "Elif Yıldız", "deadline": "Perşembe", "priority": "Yüksek", "is_blocker": False}
                ]
            }
        },

        # 16. Üst Yönetim: C-Level Stratejik OKR
        {
            "title": "C-Level Aylık Stratejik Hizalanma ve OKR Değerlendirmesi",
            "desc": "Şirket geneli hedefler, kilit sonuçlar, teknik borç oranı ve pazar genişleme planları.",
            "dept": "Üst Yönetim",
            "date": "2026-03-18 14:00:00",
            "duration": 3000,
            "privacy": "local",
            "participants": [
                ("Ayşe Demir", "Genel Müdür (CEO)", 1200),
                ("Kemal Şahin", "Finans Direktörü (CFO)", 950),
                ("Ahmet Yılmaz", "Teknoloji Lideri (CTO)", 850),
            ],
            "dialogue": [
                ("Ayşe Demir", 0, 50, "Q1 OKR gerçekleşme oranımız yüzde seksen sekiz seviyesinde. Karlılık ve büyüme dengemiz son derece sağlıklı."),
                ("Kemal Şahin", 51, 110, "FinOps tasarruflarımız ve kurumsal banka sözleşmelerimiz nakit akışımızı güçlendirdi."),
                ("Ahmet Yılmaz", 111, 175, "Teknik borç oranımızı yüzde on sekize indirdik. Sprint teslim hızımız yüzde yirmi dört arttı."),
            ],
            "patron": {
                "critical_risks": [],
                "commitments": [
                    {"person": "Ayşe Demir", "task": "Yönetim kurulu çeyreklik yatırım sunumunun hazırlanması", "deadline": "Pazartesi", "status": "Devam Ediyor"}
                ],
                "cross_team_dependencies": []
            },
            "clevel": {
                "tldr": "Şirket geneli OKR gerçekleşme oranı %88 olarak tamamlandı. Teknik borç %18'e indirildi ve sermaye karlılığı korundu.",
                "strategic_decisions": [
                    "Q2 döneminde kurumsal karar destek ve yapay zeka Ar-Ge yatırımlarının artırılması.",
                    "Yurt dışı SaaS açılımı için hazırlıkların başlatılması."
                ],
                "pending_approvals": [
                    "Ar-Ge bütçe genişleme paketinin yönetim kurulu onayına sunulması."
                ]
            },
            "teamlead": {
                "tasks": [
                    {"title": "Teknik borç metriklerinin raporlanması", "assignee": "Ahmet Yılmaz", "deadline": "Cuma", "priority": "Düşük", "is_blocker": False}
                ]
            }
        },
    ]

    for m in meetings:
        file_path = m.get("file_path") or f"/recordings/{m['title'].lower().replace(' ', '_').replace(':', '')}.wav"
        cursor.execute(
            """
            INSERT INTO meetings (title, description, department, date, duration_sec, file_path, status, privacy_mode, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                m["title"],
                m["desc"],
                m["dept"],
                m["date"],
                m["duration"],
                file_path,
                "analyzed",
                m["privacy"],
                1,
            ),
        )
        meeting_id = cursor.lastrowid

        # Katılımcılar
        for p in m["participants"]:
            cursor.execute(
                "INSERT INTO meeting_participants (meeting_id, name, role, talk_time_sec) VALUES (?, ?, ?, ?)",
                (meeting_id, p[0], p[1], p[2]),
            )

        # Transkript Segmentleri (Gerçek transkript varsa doğrudan yükle, yoksa fallback diyalogları kullan)
        if "real_segments" in m and m["real_segments"]:
            for seg in m["real_segments"]:
                cursor.execute(
                    "INSERT INTO transcript_segments (meeting_id, speaker, start_time, end_time, text, confidence) VALUES (?, ?, ?, ?, ?, ?)",
                    (meeting_id, seg["speaker"], seg["start"], seg["end"], seg["text"], seg["confidence"]),
                )
        elif "dialogue" in m:
            for s in m["dialogue"]:
                masked_t, _ = apply_kvkk_masking(s[3], anonymize_speakers=True)
                cursor.execute(
                    "INSERT INTO transcript_segments (meeting_id, speaker, start_time, end_time, text, confidence) VALUES (?, ?, ?, ?, ?, ?)",
                    (meeting_id, s[0], float(s[1]), float(s[2]), masked_t, 0.96),
                )
        elif "fallback_dialogue" in m:
            for s in m["fallback_dialogue"]:
                masked_t, _ = apply_kvkk_masking(s[3], anonymize_speakers=True)
                cursor.execute(
                    "INSERT INTO transcript_segments (meeting_id, speaker, start_time, end_time, text, confidence) VALUES (?, ?, ?, ?, ?, ?)",
                    (meeting_id, s[0], float(s[1]), float(s[2]), masked_t, 0.96),
                )

        # Rol analizleri: yalnızca vaka senaryoları için elle hazırlanmış örnekler eklenir
        if not m.get("real_segments"):
            for persona in ("patron", "clevel", "teamlead", "hr"):
                if persona in m:
                    cursor.execute(
                        "INSERT INTO analyses (meeting_id, persona_type, result_json, llm_provider, model_name, latency_ms) VALUES (?, ?, ?, ?, ?, ?)",
                        (meeting_id, persona, json.dumps(m[persona], ensure_ascii=False), CASE_SCENARIO_PROVIDER, CASE_SCENARIO_MODEL, 0),
                    )

    conn.commit()
    conn.close()

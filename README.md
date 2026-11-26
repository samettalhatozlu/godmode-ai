<p align="center">
  <img src="web/assets/logo.svg" width="72" alt="GodMode AI logosu">
</p>

<h1 align="center">GodMode AI</h1>

<p align="center">
  <strong>Toplantıdan karara: her önerisi kanıta bağlı yapay zeka karar desteği.</strong><br>
  Toplantı kayıtlarını yönetici, insan kaynakları ve ekip lideri için rol bazlı karar raporlarına dönüştürür;
  bu raporları AHP, TOPSIS, Monte Carlo simülasyonu, Random Forest ve bilgi grafiğiyle destekler.
</p>

<p align="center">
  <img alt="Python" src="https://img.shields.io/badge/python-3.9%2B-3776AB?logo=python&logoColor=white">
  <img alt="Bağımlılık" src="https://img.shields.io/badge/ek%20bağımlılık-yok-success">
  <img alt="Testler" src="https://img.shields.io/badge/testler-11%20başarılı-success">
  <img alt="Lisans" src="https://img.shields.io/badge/lisans-MIT-blue">
</p>

<p align="center">
  <img src="docs/images/01-overview.png" alt="GodMode AI genel bakış ekranı" width="900">
</p>

## Neden?

Kararların büyük bölümü toplantılarda alınır; ancak toplantı bittiğinde hangi seçeneğin neden seçildiği, kimin hangi işi
üstlendiği ve hangi risklerin dile getirildiği çoğu zaman unutulur. Dil modelleri bir toplantıyı özetleyebilir, fakat
söylenenlere dayandırılamayan bir özete yönetici güvenip karar veremez.

GodMode AI bu iki sorunu birlikte çözer: her öneri toplantıdan birebir bir alıntıya bağlanır, sunucu her alıntıyı
transkriptte arayarak doğrular ve sayısal karar modelleri konuşulanları önceliklere, finansal etkiye ve teslim riskine dönüştürür.

## Öne çıkanlar

- **Bir toplantı, üç rapor.** Yönetici raporu (kararlar, riskler, finansal etki), İK raporu (STAR mülakat puanlaması ve
  teklif önerisi) ve ekip lideri raporu (görevler, sorumlular, gecikme riski).
- **Doğrulanabilir kanıt.** Dil modeli her maddeye birebir alıntı ve zaman damgası eklemek zorundadır; transkriptte
  bulunamayan alıntılar işaretlenir. Alıntıya tıklandığında kaydın o anına gidilir.
- **Yalnızca metin değil, karar bilimi.** Tutarlılık kontrollü AHP, TOPSIS ile çapraz doğrulama, ağırlık duyarlılığı,
  stres senaryolu 10.000 denemelik Monte Carlo simülasyonu, Random Forest gecikme modeli ve merkezilik ölçüleriyle çok
  adımlı etki yollarını gösteren bilgi grafiği.
- **Gizlilik öncelikli tasarım.** Konuşma tanıma cihaz üzerinde yapılır (WhisperKit); kimlik numarası, telefon, IBAN ve
  e-posta adresi kaydedilmeden önce otomatik olarak gizlenir. Gizli toplantılar için yerel dil modeli (Ollama) seçilebilir.
- **Ek bağımlılık yok.** Sunucu yalnızca Python standart kütüphanesini, arayüz ise sade JavaScript modüllerini ve elle
  yazılmış SVG grafikleri kullanır. Derleme adımı yoktur.
- **Şirketlere hazır.** Google Meet ve Microsoft Teams bağlayıcıları, Neo4j bilgi grafiği, Jira'ya aktarım,
  rol bazlı yetkilendirme ve Docker imajı.

## Ekran görüntüleri

| Toplantı karar raporu | İK mülakat kararı |
| :---: | :---: |
| <img src="docs/images/02-meeting-report.png" alt="Doğrulanmış alıntılarla toplantı raporu"> | <img src="docs/images/03-hr-interview.png" alt="STAR mülakat puanlaması"> |
| **AHP ve TOPSIS ile önceliklendirme** | **Monte Carlo ile risk ve finansal etki** |
| <img src="docs/images/04-ahp-topsis.png" alt="AHP ve TOPSIS"> | <img src="docs/images/05-risk-monte-carlo.png" alt="Monte Carlo simülasyonu"> |
| **Bilgi grafiği** | **Ekip lideri görevleri ve gecikme riski** |
| <img src="docs/images/06-knowledge-graph.png" alt="Bilgi grafiği"> | <img src="docs/images/07-team-lead.png" alt="Ekip lideri ekranı"> |
| **Koyu tema** | **Giriş ekranı** |
| <img src="docs/images/08-overview-dark.png" alt="Koyu tema"> | <img src="docs/images/00-login.png" alt="Giriş ekranı"> |

## Nasıl çalışır?

```
Kayıt ──► Yazıya dökme ──► KVKK maskeleme ──► Bölümleme (9.000 karakter) ──► Alıntılı rol notları
                                                                                     │
Karar modelleri ◄── Doğrulanmış rapor ◄── Alıntı doğrulama (±45 sn, en az %60 eşleşme) ◄── Birleştirme
```

1. **Kayıt:** Ses ya da video yüklenir, Google Meet veya Microsoft Teams transkripti içe aktarılır ya da metin yapıştırılır.
2. **Yazıya dökme ve koruma:** WhisperKit cihaz üzerinde çalışır (bulutta Groq Whisper yedek olarak kullanılır);
   kişisel veriler transkript kaydedilmeden önce gizlenir.
3. **Analiz:** Transkript bölümlere ayrılır, dil modeli her bölümden alıntılı rol notları çıkarır, notlar tek bir
   raporda birleştirilir ve her alıntı transkriptte aranır.
4. **Karar:** AHP ve TOPSIS seçenekleri sıralar, Monte Carlo risklerin parasal etkisini hesaplar, Random Forest görev
   gecikmelerini tahmin eder ve bilgi grafiği bir riskin kişilere, kararlara ve departmanlara nasıl yayıldığını gösterir.

## Karar modelleri

Aşağıdaki sonuçlar depodaki veri setleriyle (rastgele sayı tohumu 42) üretilir ve testlerle güvence altındadır.

| Model | Yanıtladığı soru | Depodaki verilerle sonuç |
| :--- | :--- | :--- |
| AHP | Hangi seçenek önce gelmeli ve neden? | Tutarlılık oranı 0,0056 (sınır 0,10) |
| TOPSIS | İkinci bir yöntem aynı sonuca varıyor mu? | AHP ile Spearman sıra korelasyonu 1,0 |
| Ağırlık duyarlılığı | Ağırlıklardaki hatalar kararı değiştirir mi? | ±%30 ağırlık değişiminde birinci seçenek değişmiyor |
| Monte Carlo (10.000 deneme) | Kararların finansal etkisi nedir? | Beklenen kayıp 553.383 TL'den 68.567 TL'ye iniyor; net katkı 329.816 TL, yatırım getirisi %212,8 |
| Random Forest | Hangi görevler gecikecek? | 5 katlı çapraz doğrulama doğruluğu %90,83, ROC AUC 0,9722, Brier 0,0667 |
| Bilgi grafiği | Bir risk kimlere ve nelere ulaşıyor? | 28 düğüm, 42 yönlü ve ağırlıklı ilişki; arasındalık ve PageRank |

## Hızlı başlangıç

Gereksinim: Python 3.9 veya üzeri. Uygulamayı çalıştırmak için başka bir şey gerekmez.

```bash
git clone https://github.com/samettalhatozlu/godmode-ai.git
cd godmode-ai
python3 -m godmode create-user --admin --name "Ad Soyad" --username admin
python3 -m godmode
```

Tarayıcıda http://localhost:8080 adresini açıp giriş yapın. Veritabanı ilk çalıştırmada `data/` klasöründen oluşturulur.

Dil modeli gerektiren özellikler (rapor üretimi ve asistan) için en az bir sağlayıcı tanımlanmalıdır. `.env.example`
dosyasını `.env` olarak kopyalayın ve `GROQ_API_KEY` (ücretsiz katmanı vardır) ya da `OPENROUTER_API_KEY` değerini girin
veya `OLLAMA_BASE_URL` ile yerel bir Ollama sunucusu gösterin. Tanımlanmamış sağlayıcılar arayüzde görünmez.

Faydalı komutlar:

```bash
make test                         # 11 otomatik test (yaklaşık 2 saniye)
python3 -m godmode briefs 1 2 3 4 # 1-4 numaralı toplantıların karar raporlarını yeniden üretir
python3 -m godmode export         # veri setlerini ve analiz tablolarını CSV olarak dışa aktarır
make neo4j                        # yerel Neo4j'yi başlatır (isteğe bağlı; kapalıysa grafik Python ile hesaplanır)
```

### Docker

```bash
docker build -t godmode-ai .
docker run -p 7860:7860 \
  -e GODMODE_ADMIN_USERNAME=admin -e GODMODE_ADMIN_PASSWORD='guclu-bir-sifre-secin' \
  -e GROQ_API_KEY=... godmode-ai
```

Kapsayıcıda `.env` dosyası yoktur; `.env.example` içindeki her ayar ortam değişkeni olarak verilebilir. İlk hesaplar
açılışta `GODMODE_ADMIN_*` ve `GODMODE_VIEWER_*` değişkenlerinden oluşturulur. WhisperKit yoksa yüklenen ses ffmpeg ile
sıkıştırılıp Groq Whisper ile yazıya dökülür (`SPEECH_TO_TEXT=auto`).

## Dil modeli sağlayıcıları

| Sağlayıcı | Görevi | Not |
| :--- | :--- | :--- |
| Groq | Varsayılan | Sohbet için `qwen3.8-27b`, raporlar için `gpt-oss-120b` |
| OpenRouter | Yedek | Groq sınıra takıldığında ücretsiz modeller denenir |
| Ollama | İsteğe bağlı | Gizli toplantılar için yerel model; veri bilgisayardan çıkmaz |

Her yanıtı ve raporu hangi modelin ürettiği arayüzde her zaman gösterilir.

## Proje yapısı

```
godmode-ai/
├── godmode/                 Python paketi (temiz mimari, bağımlılıklar içe doğru)
│   ├── domain/              Saf algoritmalar: AHP, TOPSIS, Monte Carlo, Random Forest, bilgi grafiği, KVKK maskeleme
│   ├── infrastructure/      SQLite, veri setleri, dil modeli sağlayıcıları, WhisperKit, Neo4j, Meet/Teams bağlayıcıları, örnek veriler
│   ├── services/            İş akışları: karar raporları, toplantılar, analizler, BM25 arama, asistan, entegrasyonlar
│   └── api/server.py        HTTP sunucusu, REST API, oturum ve CSRF koruması
├── web/                     Tek sayfalık uygulama: JavaScript modülleri, SVG grafikler, açık ve koyu tema, rehber turu
├── data/
│   ├── datasets/            Karar modellerinin kullandığı sürümlenmiş CSV veri setleri
│   ├── decision_briefs/     Dört kamuya açık kayıt için üretilmiş karar raporları
│   ├── timings/             Kamuya açık kayıtların konuşmacı zaman bilgisi (konuşma metni içermez)
│   └── godmode.db           SQLite veritabanı; yoksa yukarıdaki dosyalardan yeniden oluşturulur
├── docs/images/             Bu README'deki ekran görüntüleri
├── tests/                   Karar modelleri, gizlilik ve API için otomatik testler
├── Dockerfile
└── Makefile
```

## Örnek veriler

Uygulama on altı toplantıyla birlikte gelir:

- **YouTube'dan dört kamuya açık kayıt:** TÜYİD Yatırımcı İlişkileri Zirvesi'nin CEO panelleri
  ([2023](https://www.youtube.com/watch?v=VCrk2Eesh50), [2024](https://www.youtube.com/watch?v=5hH_l68dVeI),
  [2025](https://www.youtube.com/watch?v=C-29Aw8QhJI)) ve [Tech Buddy](https://www.youtube.com/watch?v=rOk38shlPx4)
  kanalının gönüllü bir adayla yaptığı teknik deneme mülakatı. Bu kayıtların karar raporları, kısa kanıt alıntıları ve
  konuşmacı zaman bilgisi yer alır. **Tam transkriptler telif hakları nedeniyle paylaşılmaz;** alıntılar orijinal
  videonun ilgili anına bağlanır.
- **On iki örnek senaryo:** Sprint planlama, bütçe değerlendirme, güvenlik denetimi gibi toplantılar. Arayüzde açıkça
  "Örnek senaryo" olarak etiketlenir; bu senaryolardaki kişilerin tamamı kurgusaldır.

Konuşmacı etiketleri ("Moderatör", "Panelistler", "Aday") sesten ayrıştırma değil, kural tabanlı rol tahminidir;
hiçbir alıntı adı verilen bir kişiye atfedilmez.

## Güvenlik ve gizlilik

- Kimlik numarası, telefon, IBAN ve e-posta adresi transkript kaydedilmeden önce gizlenir.
- Şifreler PBKDF2-SHA256 ile tuzlanıp 310.000 kez özetlenir; oturum anahtarının yalnızca özeti saklanır.
- Oturum, JavaScript'in okuyamadığı ve başka sitelere gönderilmeyen bir çerezde tutulur (HttpOnly, SameSite=Strict);
  başka sitelerden gelen yazma istekleri reddedilir, art arda beş hatalı girişte hesap beş dakika kilitlenir.
- API anahtarları yalnızca sunucudaki `.env` dosyasında durur, tarayıcıya gönderilmez.

## API

Sağlık kontrolü ve giriş dışındaki tüm uç noktalar oturum gerektirir.

| Uç nokta | Açıklama |
| :--- | :--- |
| `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me` | Giriş, çıkış, oturumdaki kullanıcı |
| `GET /api/v1/overview`, `GET /api/v1/meetings`, `GET /api/v1/meetings/{id}` | Özet, toplantı listesi, toplantı ayrıntısı ve raporu |
| `GET /api/v1/meetings/{id}/transcript`, `POST /api/v1/meetings/{id}/brief` | Transkript, karar raporu üretimi (arka plan işi) |
| `GET /api/v1/analytics/decision-science` | AHP, TOPSIS, duyarlılık, Monte Carlo, Random Forest ve bilgi grafiği sonuçları |
| `GET /api/v1/graph/status`, `GET /api/v1/graph/impact`, `POST /api/v1/graph/sync` | Neo4j durumu, etki yolları, eşitleme |
| `POST /api/v1/chat`, `GET /api/v1/search` | Karar asistanı, toplantılarda arama |
| `POST /api/v1/meetings/ingest`, `POST /api/v1/meetings/transcribe` | Toplantı ekleme, kaydı yazıya dökme |
| `GET /api/v1/integrations/health`, `GET /api/v1/connectors` | Bağlantı testleri, toplantı platformu bağlayıcıları |

## Lisans

[MIT](LICENSE) © 2026 Samet Talha Tozlu

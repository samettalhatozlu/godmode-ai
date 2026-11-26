// Nasıl Çalışır?: ürünün amacı, uçtan uca işleyişi, teknolojileri, veritabanı, bilgi grafiği ve şirketlere uyarlanması
import { cached, pageHeader, table, esc, num, pct, tl } from '../core.js';

const SECTIONS = [
  ['ozet', 'Bir bakışta'], ['amac', 'Amaç'], ['akis', 'Uçtan uca akış'], ['teknoloji', 'Teknolojiler'], ['katmanlar', 'Yazılım katmanları'],
  ['veritabani', 'Veritabanı'], ['yapay-zeka', 'Yapay zeka'], ['modeller', 'Karar modelleri'], ['graf', 'Bilgi grafiği'],
  ['kvkk', 'Gizlilik ve KVKK'], ['uyarlama', 'Şirkete uyarlama'], ['api', 'API'],
];

const ARCH_SVG = `<svg class="arch" viewBox="0 0 1000 300" role="img" aria-label="Sistem mimarisi">
  <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--primary)"/></marker></defs>
  <rect class="box" x="10" y="40" width="170" height="220" rx="12"/>
  <text class="t1" x="95" y="68" text-anchor="middle">1. Kayıt kaynakları</text>
  <text class="t2" x="95" y="100" text-anchor="middle">Ses / video yükleme</text>
  <text class="t2" x="95" y="124" text-anchor="middle">Google Meet</text>
  <text class="t2" x="95" y="148" text-anchor="middle">Microsoft Teams</text>
  <text class="t2" x="95" y="172" text-anchor="middle">Metin olarak giriş</text>
  <text class="t2" x="95" y="230" text-anchor="middle">infrastructure/connectors.py</text>
  <rect class="box" x="215" y="40" width="170" height="220" rx="12"/>
  <text class="t1" x="300" y="68" text-anchor="middle">2. Yazıya dökme</text>
  <text class="t2" x="300" y="100" text-anchor="middle">ffmpeg 16 kHz mono</text>
  <text class="t2" x="300" y="124" text-anchor="middle">WhisperKit (cihazda)</text>
  <text class="t2" x="300" y="148" text-anchor="middle">Kişisel veri gizleme</text>
  <text class="t2" x="300" y="172" text-anchor="middle">(KVKK maskeleme)</text>
  <text class="t2" x="300" y="230" text-anchor="middle">whisper.py, privacy.py</text>
  <rect class="box box-primary" x="420" y="40" width="170" height="220" rx="12"/>
  <text class="t1" x="505" y="68" text-anchor="middle">3. Veri katmanı</text>
  <text class="t2" x="505" y="100" text-anchor="middle">SQLite veritabanı</text>
  <text class="t2" x="505" y="124" text-anchor="middle">Toplantılar, konuşmalar</text>
  <text class="t2" x="505" y="148" text-anchor="middle">Veri setleri (CSV)</text>
  <text class="t2" x="505" y="172" text-anchor="middle">Karar raporları (JSON)</text>
  <text class="t2" x="505" y="230" text-anchor="middle">database.py, datasets.py</text>
  <rect class="box" x="625" y="40" width="170" height="220" rx="12"/>
  <text class="t1" x="710" y="68" text-anchor="middle">4. Analiz</text>
  <text class="t2" x="710" y="100" text-anchor="middle">Yapay zeka raporları</text>
  <text class="t2" x="710" y="124" text-anchor="middle">AHP ve TOPSIS</text>
  <text class="t2" x="710" y="148" text-anchor="middle">Monte Carlo, Random Forest</text>
  <text class="t2" x="710" y="172" text-anchor="middle">Bilgi grafiği, arama</text>
  <text class="t2" x="710" y="230" text-anchor="middle">domain/, services/</text>
  <rect class="box" x="830" y="40" width="160" height="220" rx="12"/>
  <text class="t1" x="910" y="68" text-anchor="middle">5. Karar ekranları</text>
  <text class="t2" x="910" y="100" text-anchor="middle">Yönetici</text>
  <text class="t2" x="910" y="124" text-anchor="middle">İnsan kaynakları</text>
  <text class="t2" x="910" y="148" text-anchor="middle">Ekip lideri</text>
  <text class="t2" x="910" y="172" text-anchor="middle">Karar asistanı</text>
  <text class="t2" x="910" y="230" text-anchor="middle">api/server.py, web/</text>
  <path class="flow" d="M180 150 H213"/><path class="flow" d="M385 150 H418"/><path class="flow" d="M590 150 H623"/><path class="flow" d="M795 150 H828"/>
</svg>`;

// Her bölümün başındaki kısa özet: ne yaptık, neden yaptık, nasıl yaptık
function keypoints({ ne, neden, nasil }) {
  return `<div class="keypoints" role="note" aria-label="Kısaca">${[['Ne yaptık?', ne], ['Neden?', neden], ['Nasıl?', nasil]]
    .map(([label, text]) => `<div class="keypoint"><span class="keypoint-label">${label}</span><p>${text}</p></div>`).join('')}</div>`;
}

function section(id, title, why, body) {
  return `<section class="card mt-16" id="${id}"><div class="card-header"><h2>${esc(title)}</h2></div><div class="card-body prose-block">${why ? keypoints(why) : ''}${body}</div></section>`;
}

export default async function howItWorksView(root, ctx) {
  const [health, o, b] = await Promise.all([cached('/api/v1/health'), cached('/api/v1/overview'), cached('/api/v1/analytics/decision-science')]);
  if (!ctx.isCurrent()) return;

  // Vurgu cümlelerindeki sayılar sabit yazılmaz; doğrulanmış model sonuçlarından ve gerçek kayıtlardan okunur
  const mc = b.monte_carlo, rfm = b.random_forest.metrics, ds = b.random_forest.dataset_summary, kg = b.knowledge_graph.graph_summary;
  const scenarios = [b.ahp_topsis, b.ahp_topsis_hr, b.ahp_topsis_board];
  const maxCr = Math.max(...scenarios.map(x => x.consistency.cr));
  const altName = x => esc(x.recommended_alternative.name.replace(/\s*\(Önerilen Karar\)/, '').split(' : ').pop());
  const rates = o.real_recordings.map(r => r.evidence_verified_pct).filter(v => v != null);
  const verified = !rates.length ? 'doğrulama oranı her raporun künyesinde gösterilir'
    : rates.every(v => v >= 100) ? 'tamamı doğrulandı'
    : `ortalama ${pct(rates.reduce((a, v) => a + v, 0) / rates.length, 0)} kadarı doğrulandı`;

  const pitch = [
    ['Sorun', `Kararlar toplantıda konuşulur, ama toplantı bitince kimin neyi üstlendiği, hangi riskin konuşulduğu ve kararın neden alındığı kaybolur.`],
    ['Çözüm', `GodMode AI toplantı kaydını yazıya döker ve yönetici, İK ve ekip lideri için ayrı karar raporlarına çevirir.`],
    ['Güvenilirlik', `Yapay zekanın her önerisi toplantıdaki birebir cümleye bağlanır; sistem bu cümleyi kayıtta arayıp doğrular. Gerçek kayıtların raporlarındaki kanıtların ${verified}.`],
    ['Sayısal destek', `Öneriler beş yöntemle sınanır: AHP ve TOPSIS önceliği, Monte Carlo parasal etkiyi, Random Forest görev gecikmesini, bilgi grafiği etki zincirini gösterir.`],
    ['Gerçek veri', `${num(o.real_recording_count)} gerçek kayıt (${num(o.real_recording_minutes)} dakika, ${num(o.real_recording_segments)} konuşma parçası) üzerinde çalışıldı. İşleyişi göstermek için hazırlanan toplantılar "Örnek senaryo" olarak ayrıca etiketlendi.`],
    ['Gizlilik', `Kimlik numarası, telefon, IBAN ve e-posta kayda geçmeden gizlenir; gizli toplantılar için şirket içinde çalışan yapay zeka seçilebilir.`],
    ['İnsan karar verir', `Sistem analizi kendiliğinden (otonom) yapar ama karar vermez: kanıtı ve hesabı gösterir, son söz yöneticidedir.`],
  ];

  const WHY = {
    amac: {
      ne: `Toplantı kaydını yönetici, İK ve ekip lideri için ayrı karar raporlarına dönüştüren bir karar destek sistemi tasarlayıp uyguladık.`,
      neden: `Toplantı notları dağınık kalır; kararın gerekçesi ve sorumlusu izlenemeyince işler gecikir, aynı konular yeniden toplantıya gelir.`,
      nasil: `Kayıt yazıya dökülür, yapay zeka role göre rapor yazar, karar modelleri bu raporu sayılarla destekler.`,
    },
    akis: {
      ne: `Kayıttan karara uzanan, beş adımlı ve kendiliğinden ilerleyen bir akış kurduk.`,
      neden: `Kullanıcının tek işi kaydı yüklemek olsun; yazıya dökme, gizleme, analiz ve raporlama elle uğraşmadan tamamlansın.`,
      nasil: `Her adım ayrı bir modülde çalışır ve bir sonrakine hazır veri verir; bir adım değişse diğerleri etkilenmez.`,
    },
    teknoloji: {
      ne: `Python sunucu, derleme gerektirmeyen web arayüzü, SQLite ve Neo4j ile sade bir teknoloji yapısı seçtik.`,
      neden: `Tek kişilik bir projede kurulum, bakım ve test kolay olsun; uygulama tek komutla hem bu bilgisayarda hem bulutta çalışsın.`,
      nasil: `Her seçimin nedeni aşağıdaki tabloda yazılı; kurumsal ölçekte neyle değiştirileceği de belirtildi (ör. SQLite yerine PostgreSQL).`,
    },
    katmanlar: {
      ne: `Kodu dört katmana ayırdık: hesaplama, dış bağlantılar, iş akışları ve API.`,
      neden: `Bir parçayı değiştirmek diğerini bozmasın; veritabanı ya da yapay zeka sağlayıcısı değişse bile karar modelleri etkilenmesin.`,
      nasil: `Bağımlılık yalnızca içe doğrudur: karar modelleri dış dünyayı bilmez, bu yüzden tek başına ve otomatik testlerle doğrulanır.`,
    },
    veritabani: {
      ne: `Gerçek kayıtları, örnek senaryoları ve model veri setlerini (${num(ds.total_records)} görev, ${num(ds.hr_dataset_records)} İK kaydı) tek veritabanında topladık.`,
      neden: `Sonuçlar tekrar üretilebilir olsun: veritabanı silinse bile aynı dosyalardan yeniden kurulur ve aynı sayılar çıkar.`,
      nasil: `Toplantılar transkript dosyalarından, veri setleri sürümlenmiş CSV dosyalarından yüklenir. Veri setlerindeki dağılımlar yazılım projeleri (TAWOS) ve İK (IBM HR Analytics) kıyaslama verilerine dayanır.`,
    },
    'yapay-zeka': {
      ne: `Yapay zekaya toplantıyı okutup role göre karar raporu yazdırdık; toplantılarla ilgili soruları yanıtlayan bir asistan da ekledik.`,
      neden: `Dil modelleri ikna edici ama yanlış bilgi de üretebilir; karar ancak kaynağı gösterilebilen bilgiye dayanmalıdır.`,
      nasil: `Her madde için birebir alıntı istenir ve sistem alıntıyı kayıtta arar; gerçek kayıtların raporlarındaki kanıtların ${verified}. Asistan önce BM25 aramasıyla ilgili cümleleri bulur ve yanıtını yalnızca bunlara dayandırır.`,
    },
    modeller: {
      ne: `Yapay zekanın önerilerini beş sayısal yöntemle sınadık; her yöntem tek bir karar sorusunu yanıtlar.`,
      neden: `Yapay zeka metni anlamakta güçlüdür, ama "hangisi önce?", "ne kazandırır?", "gecikir mi?" sorularına ölçülebilir ve her seferinde aynı çıkan bir yanıt gerekir.`,
      nasil: `Modeller toplantıdan çıkan kriter, risk ve görevlerle çalışır. Rastgelelik içeren modellerde başlangıç değeri sabittir (tohum 42); sonuçlar her çalıştırmada aynı çıkar ve testlerle doğrulanır.`,
    },
    graf: {
      ne: `Kişi, toplantı, karar, görev ve riskleri birbirine bağlayan bir bilgi grafiği kurduk ve Neo4j graf veritabanında sakladık.`,
      neden: `"Bu risk kimleri etkiler?" ya da "işler kimin üzerinde yığılıyor?" birer ilişki sorusudur; tabloyla zor, grafikle kolay yanıtlanır.`,
      nasil: `Etki yolları Neo4j'de Cypher ile, merkezilik ölçüleri Python'da hesaplanır. Neo4j kapalıysa aynı sorgu Python'da aynı sonucu verir.`,
    },
    kvkk: {
      ne: `Kişisel verileri kayda geçmeden otomatik gizledik ve uygulamayı yalnızca giriş yapan kullanıcıların görebileceği hale getirdik.`,
      neden: `Toplantı kayıtları kişisel veri içerir; 6698 sayılı KVKK bu verilerin korunmasını zorunlu kılar.`,
      nasil: `Kimlik numarası, telefon, IBAN ve e-posta kalıplarla bulunup gizlenir. Bu bilgisayarda ses dışarı çıkmadan yazıya dökülür; şifreler yalnızca özet olarak saklanır.`,
    },
    uyarlama: {
      ne: `Sistemi tek bir şirkete göre değil, her şirketin kendi verisi ve kriterleriyle kullanabileceği biçimde kurduk.`,
      neden: `Her şirketin karar kriterleri, toplantı platformu ve gizlilik ihtiyacı farklıdır.`,
      nasil: `Yapay zeka sağlayıcısı ve toplantı platformu ayar dosyasından seçilir; AHP kriterleri ve eğitim verisi kendi dosyalarında güncellenir.`,
    },
    api: {
      ne: `Uygulamanın tüm özelliklerini REST API üzerinden kullanılabilir hale getirdik.`,
      neden: `Şirketin kendi yazılımları (ör. İK sistemi, proje takip aracı) sonuçları doğrudan alabilsin.`,
      nasil: `Arayüz de aynı uç noktaları kullanır; her istek giriş ve yetki kontrolünden geçer.`,
    },
  };

  root.innerHTML = pageHeader({
    eyebrow: 'Proje',
    title: 'Nasıl Çalışır?',
    description: 'GodMode AI\'ın amacını, toplantı kaydından karara kadar her adımı, kullanılan teknolojileri ve bir şirketin sistemi kendine nasıl uyarlayacağını bu sayfada bulabilirsiniz.',
  }) + `<nav class="toc" aria-label="Sayfa içeriği">${SECTIONS.map(([id, label]) => `<a href="#/howitworks" data-jump="${id}">${label}</a>`).join('')}</nav>`

  + `<section class="card mt-16" id="ozet"><div class="card-header"><div><h2>Bir bakışta</h2><p>Projeyi kısaca anlatmak için yedi ana fikir</p></div></div>
    <div class="card-body"><ol class="pitch">${pitch.map(([t, text]) => `<li><span><strong>${t}:</strong> ${text}</span></li>`).join('')}</ol></div></section>`

  + section('amac', 'Amaç', WHY['amac'], `
    <p>Şirketlerde kararların büyük kısmı toplantılarda konuşulur, ama toplantı bittikten sonra kimin neyi üstlendiği, hangi riskin konuşulduğu ve hangi kararın neden alındığı çoğu zaman kaybolur. GodMode AI, toplantı kaydını üç farklı karar vericinin işine yarayan rapora dönüştürür:</p>
    <ul class="list-plain"><li><span><strong>Yönetici:</strong> toplantının özeti, alınması önerilen kararlar ve riskler.</span></li>
      <li><span><strong>İnsan kaynakları:</strong> mülakat sonrası adayın STAR yöntemiyle değerlendirmesi ve işe alım önerisi.</span></li>
      <li><span><strong>Ekip lideri:</strong> ekibe aktarılacak işler ve bu işlerin gecikme riski.</span></li></ul>
    <p class="mt-16">Sistem kendi başına karar vermez; karar vericiye, toplantıda söylenen cümlelere dayanan ve sayısal modellerle desteklenen öneriler sunar. Son karar her zaman insandadır.</p>`)

  + section('akis', 'Uçtan uca akış', WHY['akis'], `${ARCH_SVG}
    <ol class="finding-list mt-16">
      <li><div class="finding-title">Kayıt alınır.</div><div class="finding-text">Ses veya video dosyası yüklenir ya da Google Meet ve Microsoft Teams'teki transkriptler bağlayıcılarla içe aktarılır.</div></li>
      <li><div class="finding-title">Yazıya dökülür ve kişisel veriler gizlenir.</div><div class="finding-text">Ses, bilgisayarın içinde çalışan WhisperKit ile Türkçe metne çevrilir. Kimlik numarası, telefon, IBAN ve e-posta otomatik gizlenir. Konuşmacılar sesle ayrıştırılmaz; etiketler kural tabanlı rol tahminidir (moderatör ve panelistler, mülakatçı ve aday) ve alıntılar belirli kişilere atfedilmez.</div></li>
      <li><div class="finding-title">Veritabanına kaydedilir.</div><div class="finding-text">Her konuşma parçası konuşmacı ve zaman bilgisiyle saklanır; arama için indekslenir.</div></li>
      <li><div class="finding-title">Analiz edilir.</div><div class="finding-text">Yapay zeka toplantıyı okuyup rol bazlı rapor hazırlar; karar modelleri öncelik, risk ve gecikme olasılığını hesaplar.</div></li>
      <li><div class="finding-title">Karar ekranlarında gösterilir.</div><div class="finding-text">Her öneri, toplantıdaki kanıt cümlesine bağlanır; tıklayınca kaydın o anı açılır.</div></li>
    </ol>`)

  + section('teknoloji', 'Teknolojiler ve seçim nedenleri', WHY['teknoloji'], table({
      columns: [{ label: 'Bileşen', render: r => `<strong>${r[0]}</strong>` }, { label: 'Kullanılan', render: r => r[1] }, { label: 'Neden', render: r => r[2] }],
      rows: [
        ['Sunucu (backend)', 'Python 3.9+ standart kütüphanesi', 'Karar bilimi ve yapay zeka için en yaygın dil. Ek paket gerektirmez; tek komutla çalışır ve kolay test edilir.'],
        ['Neden Go değil?', 'İlk taslakta Go, Next.js ve gRPC denendi', 'Tek geliştiricili bir projede üç ayrı dil ve servis bakımı zorlaştırıyordu. Tüm hesaplamalar Python\'da olduğu için tek dil seçildi. Çok kullanıcılı kurumsal kurulumda API katmanı Go veya FastAPI ile ayrı bir servise taşınabilir.'],
        ['Arayüz (frontend)', 'HTML, CSS ve JavaScript (ES modülleri)', 'Derleme adımı ve ağır kütüphane yok; hızlı açılır, açık ve koyu tema ile mobil uyumludur.'],
        ['Veritabanı', 'SQLite', 'Kurulum gerektirmez, tek dosyadır; prototip ve tek sunuculu kullanım için yeterlidir. Kurumsal ölçekte PostgreSQL önerilir.'],
        ['Konuşma tanıma', 'WhisperKit (Apple CoreML), bulutta Groq Whisper; ffmpeg', 'Şirket bilgisayarında ses dışarı çıkmadan yazıya dökülür (KVKK açısından en güvenli yol). Bulut kurulumunda Groq Whisper kullanılır; ses önce sıkıştırılır ve metindeki kişisel veriler kaydedilmeden önce gizlenir.'],
        ['Dil modelleri', 'Groq, OpenRouter, Ollama', 'Şirket isterse bulutu (hızlı), isterse kendi bilgisayarındaki modeli (gizli) seçer. OpenRouter ücretsiz modeller sunar.'],
        ['Arama', 'BM25 (Türkçe kök kırpmalı)', 'Soruyla ilgili toplantı cümlelerini milisaniyeler içinde bulur ve yapay zekaya kaynak olarak verir.'],
        ['Bilgi grafiği', 'Neo4j (Cypher) ve Python', 'İlişkiler endüstri standardı graf veritabanı Neo4j\'de tutulur ve çok adımlı sorgular Cypher ile çalışır. Merkezilik ölçüleri doğrulanmış Python motorunda hesaplanıp Neo4j\'ye yazılır. Neo4j kapalıysa aynı sorgu Python\'da yanıtlanır.'],
      ],
    }))

  + section('katmanlar', 'Yazılım katmanları (temiz mimari)', WHY['katmanlar'], `
    <p>Backend, sorumlulukları birbirinden ayıran katmanlı bir yapıdadır. İç katmanlar dış katmanları bilmez; böylece örneğin veritabanı değiştiğinde karar modelleri etkilenmez.</p>
    <pre class="code">godmode/
├── domain/          Saf hesaplama: AHP ve TOPSIS, Monte Carlo, Random Forest, bilgi grafiği, KVKK maskeleme
├── infrastructure/  Dış dünya: SQLite, Neo4j, veri setleri, dil modelleri, WhisperKit, Google Meet ve Teams bağlayıcıları
├── services/        İş akışları: toplantılar, karar raporları, arama, asistan, bağlantı testleri
├── api/             HTTP sunucusu ve REST uç noktaları
└── config.py        Ayarlar (.env dosyasından okunur)
web/                 Arayüz: index.html, assets/ (stil ve logo), js/ (sayfalar)
tests/               Otomatik doğrulama testleri</pre>
    <p class="mt-16">Bağımlılık yönü: <code>api</code> → <code>services</code> → <code>domain</code> ve <code>infrastructure</code>. Yeni bir toplantı platformu eklemek için yalnızca <code>infrastructure/connectors.py</code> içine bir sınıf eklemek yeterlidir.</p>`)

  + section('veritabani', 'Veritabanı', WHY['veritabani'], `
    <p>Bu sürümde tek dosyalık bir SQLite veritabanı (<code>data/godmode.db</code>) kullanılır. Veritabanı silinirse sistem açılışta onu yeniden oluşturur: toplantılar transkript dosyalarından, model veri setleri ise sürümlenmiş CSV dosyalarından yüklenir. Böylece sonuçlar her seferinde aynı çıkar.</p>
    ${table({
      columns: [{ label: 'Tablo', render: r => `<code>${r[0]}</code>` }, { label: 'İçerik', render: r => r[1] }],
      rows: [
        ['meetings', 'Toplantının adı, departmanı, tarihi, süresi ve kaynağı'],
        ['transcript_segments', 'Her konuşma parçası: konuşmacı, başlangıç ve bitiş saniyesi, metin, güven puanı'],
        ['meeting_participants', 'Katılımcılar ve konuşma süreleri (konuşma dengesi için)'],
        ['enterprise_commitment_dataset', '120 görev kaydı: gecikme riski modelinin eğitim verisi ve yeni toplantılardan gelen görevler'],
        ['enterprise_hr_dataset', '85 mülakat ve çalışan kaydı: çalışan bağlılığı modelinin verisi'],
        ['analyses', 'Örnek senaryo toplantılarının elle hazırlanmış analizleri'],
        ['data/decision_briefs/*.json', 'Gerçek kayıtlar için yapay zekanın ürettiği, kanıtları doğrulanmış karar raporları'],
      ],
    })}
    <h3>Kurumsal kullanımda nasıl olmalı?</h3>
    <ul class="list-plain"><li><span><strong>PostgreSQL:</strong> çok kullanıcılı ve eşzamanlı kullanım, yedekleme ve satır bazlı yetkilendirme için.</span></li>
      <li><span><strong>pgvector eklentisi:</strong> anlam tabanlı arama (vektör) gerektiğinde aynı veritabanında.</span></li>
      <li><span><strong>Şifreleme ve saklama süresi:</strong> ses dosyaları şifreli tutulmalı, KVKK gereği belirli süre sonunda otomatik silinmelidir.</span></li>
      <li><span><strong>Kimlik doğrulama:</strong> kullanıcılar ayrı bir veritabanında (<code>data/auth.db</code>) tutulur; büyük kurumlarda şirketin tek oturum açma (SSO) sistemi de bağlanabilir.</span></li></ul>`)

  + section('yapay-zeka', 'Yapay zeka katmanı', WHY['yapay-zeka'], `
    <h3>Karar raporu nasıl üretilir?</h3>
    <p>Bir saatlik toplantı yaklaşık 45.000 karakterdir. Metin önce 9.000 karakterlik bölümlere ayrılır; yapay zeka her bölümden kanıtlı notlar çıkarır, sonra bu notları tek bir raporda birleştirir. Yapay zekadan her madde için toplantıdan birebir alıntı ve zaman damgası istenir. Sunucu bu alıntıları transkriptte arar; bulunamayan alıntı "doğrulanamadı" olarak işaretlenir. Böylece yapay zekanın uydurma yapması kontrol altına alınır. Gerçek kayıtların raporları Groq üzerindeki <code>openai/gpt-oss-120b</code> modeliyle üretildi; aynı işlem OpenRouter'ın ücretsiz modelleriyle veya Ollama ile şirket içinde de yapılabilir.</p>
    <h3>Kota dolarsa ne olur?</h3>
    <p>Sistem önce seçilen sağlayıcıyı dener. Groq'ta her modelin dakikalık ve günlük kotası ayrıdır: dakikalık sınıra takılınca kısa süre beklenir, kota dolarsa Groq'un diğer modeline (gpt-oss-120b, gpt-oss-20b) geçilir. Groq tamamen kullanılamazsa OpenRouter'daki ücretsiz modeller (Nemotron 3 Ultra, Nemotron 3.5 Super, Gemma 4) sırayla denenir. OpenRouter'ın ücretsiz hesabı günde 50 istekle sınırlıdır; hesaba 10 kredi yüklenirse sınır 1.000 isteğe çıkar. Küçük yerel modelin çıktısı rapor kalitesini düşürdüğü için Ollama'ya kendiliğinden geçilmez; bulut modellerinin hepsi doluysa rapor üretimi durur ve tamamlanan bölümler saklanır. Hangi modelin kullanıldığı her yanıtta ve raporun künyesinde gösterilir. Gizli toplantılar için Ollama açıkça seçildiğinde buluta hiç geçilmez.</p>
    <h3>Asistan nasıl yanıt verir?</h3>
    <p>Soru önce tüm toplantı konuşmalarında aranır (BM25). Bulunan cümleler ve karar modellerinin güncel sonuçları yapay zekaya verilir; yapay zekadan yalnızca bu bilgilerle yanıt vermesi istenir. Yanıttaki kaynaklar tıklanabilir. Hiçbir yapay zekaya ulaşılamazsa sistem, bulunan cümleler ve model sonuçlarından derlenmiş bir yanıt verir.</p>`)

  + section('modeller', 'Karar modelleri hangi soruyu yanıtlar?', WHY['modeller'], table({
      columns: [
        { label: 'Model', render: r => `<strong>${r[0]}</strong><div class="text-sm model-link">${r[4]}</div>` },
        { label: 'Yanıtladığı soru', render: r => r[1] },
        { label: 'Nasıl çalışır?', render: r => r[2] },
        { label: 'Projedeki sonucu', render: r => r[3] },
      ],
      rows: [
        ['AHP', 'Kriterlerden hangisi ne kadar önemli? Hangi seçenek önce gelmeli?',
          'Kriterler ikişer ikişer karşılaştırılır; ağırlıklar bu karşılaştırmalardan hesaplanır ve tutarlılık oranıyla kontrol edilir.',
          `Üç karar sorusunda da tutarlı (CR en fazla ${num(maxCr, 4)}, sınır 0,10). Altyapı yatırımında 1. sıra: ${altName(b.ahp_topsis)}.`,
          '<a href="#/lab">Kriter ve önceliklendirme</a>'],
        ['TOPSIS', 'Aynı ağırlıklarla en iyi seçeneğe en yakın olan hangisi? AHP ile aynı sonucu veriyor mu?',
          'Her seçeneğin en iyi ve en kötü ideal noktaya uzaklığı ölçülür; en iyiye en yakın olan öne çıkar.',
          `AHP ile sıralama uyumu (Spearman): ${scenarios.map(x => num(x.spearman_rank_correlation, 1)).join(' / ')}. İşe alımda 1. sıra: ${altName(b.ahp_topsis_hr)} (C* ${num(b.ahp_topsis_hr.recommended_alternative.topsis_c_star, 4)}).`,
          '<a href="#/lab">Kriter ve önceliklendirme</a>'],
        ['Monte Carlo', 'Kararlar uygulanırsa ne kadar kayıp önlenir, bu tahmin ne kadar güvenilir?',
          'Her riskin olasılığı ve maliyeti için binlerce rastgele senaryo üretilir; kararlardan önceki ve sonraki kayıp karşılaştırılır.',
          `${num(mc.iterations)} denemede net katkı ${tl(mc.net_financial_contribution_tl)}, yatırım getirisi ${pct(mc.decision_roi_pct)}. Kararın kazandırma olasılığı ${pct(mc.simulation_confidence.prob_decision_pays_off_pct)}.`,
          '<a href="#/risk">Risk ve finansal etki</a>'],
        ['Random Forest', 'Toplantıda verilen görev gecikir mi?',
          `Geçmiş ${num(ds.total_records)} görevden öğrenen karar ağaçları, yeni görevin gecikme olasılığını oylamayla verir.`,
          `5 katlı doğrulamada ${pct(rfm.cv_5fold_mean_pct, 2)}, testte ${pct(rfm.test_accuracy_pct)} doğruluk (basit tahmin ${pct(rfm.baseline_majority_accuracy_pct)}); ROC AUC ${num(rfm.roc_auc, 4)}.`,
          '<a href="#/teamlead">Ekip lideri görevleri</a>'],
        ['Bilgi grafiği', 'Bir sorun kimleri etkiler, işler kimin üzerinde yığılıyor?',
          'Kişi, karar, görev ve riskler ilişkilerle bağlanır; merkezilik ölçüleri darboğazı, yollar etki zincirini gösterir.',
          `${num(kg.total_nodes)} düğüm, ${num(kg.total_edges)} ilişki. En kritik darboğaz: ${esc(kg.top_bottleneck_node)}.`,
          '<a href="#/graph">Bilgi grafiği</a>'],
      ],
    }))

  + section('graf', 'Bilgi grafiği', WHY['graf'], `
    <p>Kişiler, toplantılar, kararlar, görevler, riskler ve departmanlar düğüm; aralarındaki "katıldı", "üstlendi", "tetikler" gibi ilişkiler kenardır. Python içinde dört ölçü hesaplanır: bağlantı sayısı (derece), diğer düğümlere yakınlık, ne kadar çok yolun üzerinde olduğu (Brandes arasındalık) ve ağdaki etkisi (PageRank). Bir riskin üç adımda kimleri etkilediği de izlenir.</p>
    <p>Grafik, uygulama her açıldığında Neo4j graf veritabanına yazılır (:Varlik etiketi altında 28 düğüm ve 42 ilişki). Neo4j'ye sürücü kurmadan HTTP Query API ile bağlanılır. "Bir sorun kimleri etkiler?" gibi çok adımlı sorular Cypher ile yanıtlanır; yolun gücü, üzerindeki ilişki ağırlıklarının çarpımıdır:</p>
    <pre class="code">MATCH p = (s:Varlik {id: "R_400MS"})-[*1..3]->(t:Varlik)
WITH p, t, reduce(g = 1.0, r IN relationships(p) | g * r.agirlik) AS guc
RETURN [n IN nodes(p) | n.ad] AS yol, guc
ORDER BY guc DESC LIMIT 12</pre>
    <p>Neo4j kapalıysa aynı sorgu aynı kurallarla Python'da çalışır. İki yolun sonuçları 28 düğümün tamamı için karşılaştırılmış ve aynı bulunmuştur (birim testi). Şirketler kendi Neo4j sunucularını <code>.env</code> dosyasındaki NEO4J_HTTP_URL, NEO4J_USER ve NEO4J_PASSWORD ayarlarıyla bağlar; uygulama yalnızca kendi :Varlik düğümlerini yönetir.</p>`)

  + section('kvkk', 'Gizlilik ve KVKK', WHY['kvkk'], `
    <ul class="list-plain"><li><span>Ses kayıtları bilgisayar içinde yazıya dökülür; buluta ses gönderilmez.</span></li>
      <li><span>Kimlik numarası, telefon, IBAN ve e-posta, kayıttan önce otomatik gizlenir (6698 sayılı KVKK).</span></li>
      <li><span>Gizli toplantılarda yerel model (Ollama) seçilirse metin de şirket dışına çıkmaz.</span></li>
      <li><span>API anahtarları yalnızca sunucudaki <code>.env</code> dosyasında tutulur; tarayıcıya gönderilmez ve depoya eklenmez.</span></li></ul>
    <h3>Giriş ve kullanıcılar</h3>
    <ul class="list-plain"><li><span>Uygulamayı yalnızca giriş yapmış kullanıcılar görebilir; oturum yoksa her istek giriş ekranına yönlendirilir.</span></li>
      <li><span>Şifreler düz metin olarak saklanmaz; PBKDF2-SHA256 ile tuzlanıp 310.000 kez özetlenir. Oturum anahtarının da yalnızca özeti saklanır.</span></li>
      <li><span>Oturum, JavaScript'in okuyamadığı (HttpOnly) ve başka sitelere gönderilmeyen (SameSite=Strict) bir çerezde tutulur; başka sitelerden gelen yazma istekleri reddedilir.</span></li>
      <li><span>Art arda 5 hatalı girişten sonra hesap ve IP adresi 5 dakika kilitlenir.</span></li>
      <li><span>Yeni kullanıcıyı yalnızca yönetici, Profil ve Ayarlar sayfasından oluşturabilir; ilk yönetici hesabı komut satırından açılır.</span></li></ul>`)

  + section('uyarlama', 'Bir şirket ürünü kendine nasıl uyarlar?', WHY['uyarlama'], `
    <ol class="finding-list">
      <li><div class="finding-title">Kurulum</div><div class="finding-text">Python 3.9 veya üstü yeterlidir. Ses yükleme için WhisperKit ve ffmpeg kurulur.</div>
        <pre class="code">git clone &lt;depo-adresi&gt; godmode-ai && cd godmode-ai
cp .env.example .env
python3 -m godmode</pre></li>
      <li><div class="finding-title">Yapay zeka seçimi</div><div class="finding-text">Bulut için Groq veya OpenRouter anahtarı, gizlilik için Ollama ile yerel model tanımlanır. <a href="#/connections">Bağlantılar</a> sayfası anahtarların çalışıp çalışmadığını gösterir.</div></li>
      <li><div class="finding-title">Toplantı platformunu bağlama</div><div class="finding-text">Google Workspace kullanan şirket Google Meet erişim belirtecini, Microsoft 365 kullanan şirket Microsoft Graph belirtecini ve kullanıcı kimliğini <code>.env</code> dosyasına ekler. Ardından Bağlantılar sayfasından toplantılar listelenip içe aktarılır.</div></li>
      <li><div class="finding-title">Kendi kriterlerini belirleme</div><div class="finding-text">AHP karşılaştırma matrisleri <code>godmode/domain/mcdm.py</code> içindedir. Şirket, kendi yöneticileriyle (örneğin Delphi yöntemiyle) kriterleri ikili karşılaştırıp matrisi günceller; tutarlılık oranı otomatik kontrol edilir.</div></li>
      <li><div class="finding-title">Kendi verisiyle modeli eğitme</div><div class="finding-text">Şirketin geçmiş görev kayıtları aynı sütunlarla <code>data/datasets/</code> altındaki CSV dosyasına konur; gecikme modeli bu veriyle yeniden eğitilir ve doğruluğu otomatik raporlanır.</div></li>
      <li><div class="finding-title">Yayına alma</div><div class="finding-text">Uygulama şirket sunucusunda çalıştırılır, önüne HTTPS sağlayan bir ters vekil (ör. Nginx) ve şirketin oturum açma sistemi konur. Çok kullanıcılı ortamda veritabanı PostgreSQL'e taşınır.</div></li>
    </ol>`)

  + section('api', 'API uç noktaları', WHY['api'], table({
      columns: [{ label: 'Yöntem', render: r => `<code>${r[0]}</code>` }, { label: 'Adres', render: r => `<code>${r[1]}</code>` }, { label: 'Ne yapar', render: r => r[2] }],
      rows: [
        ['GET', '/api/v1/meetings', 'Toplantı listesi'],
        ['GET', '/api/v1/meetings/{id}', 'Toplantı ayrıntısı ve karar raporu'],
        ['GET', '/api/v1/meetings/{id}/transcript', 'Toplantının konuşma metni'],
        ['POST', '/api/v1/meetings/{id}/brief', 'Karar raporu üretimini başlatır'],
        ['POST', '/api/v1/meetings/transcribe', 'Ses dosyasını yazıya döker'],
        ['POST', '/api/v1/meetings/ingest', 'Yeni toplantıyı kaydeder ve görev riskini tahmin eder'],
        ['GET', '/api/v1/search?q=', 'Tüm toplantılarda arama'],
        ['POST', '/api/v1/chat', 'Karar asistanı'],
        ['GET', '/api/v1/analytics/decision-science', 'Tüm karar modellerinin sonuçları'],
        ['GET', '/api/v1/connectors', 'Toplantı platformu bağlayıcıları'],
        ['POST', '/api/v1/connectors/{platform}/import', 'Platformdan toplantı içe aktarır'],
        ['GET', '/api/v1/integrations/health', 'Tüm bağlantıların gerçek testi'],
      ],
    }))
  + `<p class="muted text-sm mt-16">Sürüm ${esc(health.version)} : ${esc(health.product)}</p>`;

  root.querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    root.querySelector(`#${a.dataset.jump}`).scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}

// Rehber: uygulamayı gerçek kayıtlar üzerinden bölüm bölüm tanıtan tur. Sağ üstteki "Rehber" düğmesiyle başlar.
// Ekran karartılır; anlatılan bölüm yuvarlak köşeli bir pencereyle aydınlatılır ve bu pencere adımdan adıma
// yumuşakça kayar. Aydınlatılan bölüm kullanılabilir kalır (kaydırıcı, grafik, düğme); karartılmış alana tıklamak,
// İleri düğmesi ya da sağ ok bir sonraki adıma geçirir. Gerekirse ilgili sayfa kendiliğinden açılır.
import { cached, esc, num, tl, icon, sttEngine } from './core.js';
import { starAverage } from './brief.js';
import { currentUser } from './session.js';

const DONE_KEY = 'godmode_tour_done';
const MORPH_MS = 420;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let state = null;

const CHAPTERS = [
  { id: 'start', label: 'Başlangıç', icon: 'overview' },
  { id: 'meetings', label: 'Toplantılar', icon: 'meetings' },
  { id: 'report', label: 'Toplantı raporu', icon: 'board' },
  { id: 'manager', label: 'Yönetici', icon: 'manager' },
  { id: 'hr', label: 'İnsan kaynakları', icon: 'hr' },
  { id: 'team', label: 'Ekip lideri', icon: 'teamlead' },
  { id: 'models', label: 'AHP ve TOPSIS', icon: 'lab' },
  { id: 'risk', label: 'Risk', icon: 'risk' },
  { id: 'graph', label: 'Bilgi grafiği', icon: 'graph' },
  { id: 'assistant', label: 'Asistanlar', icon: 'assistant' },
  { id: 'project', label: 'Bağlantılar', icon: 'connections' },
  { id: 'docs', label: 'Nasıl çalışır', icon: 'howitworks' },
  { id: 'settings', label: 'Profil ve ayarlar', icon: 'about' },
];
const PAGE_NAMES = {
  '#/overview': 'Genel Bakış', '#/meetings': 'Toplantılar ve Raporlar', '#/meetings/1': 'TÜYİD 2025 toplantı raporu',
  '#/meetings/5': 'Örnek senaryo toplantısı', '#/manager': 'Yönetici Kararları', '#/hr': 'İK Mülakat Kararı',
  '#/teamlead': 'Ekip Lideri Görevleri', '#/lab': 'Kriter ve Önceliklendirme', '#/lab/hr_candidate_selection': 'İK teklif senaryosu',
  '#/lab/board_risk_mitigation': 'Yönetim kurulu senaryosu', '#/risk': 'Risk ve Finansal Etki', '#/graph': 'Bilgi Grafiği',
  '#/assistant': 'Karar Asistanı', '#/connections': 'Bağlantılar', '#/howitworks': 'Nasıl Çalışır?', '#/about': 'Hakkında',
  '#/settings': 'Profil ve Ayarlar',
};
const POINTER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11V5a2 2 0 1 1 4 0v5m0-1a2 2 0 1 1 4 0v2m0-1a2 2 0 1 1 4 0v4a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.4L4.2 15a2 2 0 0 1 3.4-2.1L9 15"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m7.5 12.5 3 3 6-6.5"/></svg>';

// Adım metinleri sistemin gerçek verilerinden oluşturulur. Hedef bir CSS seçicisi, "card:Başlık" (başlığı bu metinle
// başlayan kart) ya da "section:Başlık" (bu başlığın bulunduğu bölüm) olabilir. "click" verilirse hedef aranmadan önce
// o öğeye tıklanır (örneğin bir sekme). "when: false" olan adımlar bu kullanıcıda gösterilmez.
async function buildSteps() {
  const [o, bundle, interview] = await Promise.all([
    cached('/api/v1/overview'), cached('/api/v1/analytics/decision-science'), cached('/api/v1/meetings/2'),
  ]);
  const rec = id => o.real_recordings.find(m => m.id === id) || {};
  const panel = rec(1), isma = rec(2);
  const mc = bundle.monte_carlo, kg = bundle.knowledge_graph, rf = bundle.random_forest;
  const ahp = bundle.ahp_topsis, ahpHr = bundle.ahp_topsis_hr, ahpBoard = bundle.ahp_topsis_board;
  const ik = interview.brief?.brief?.ik || {};
  const star = starAverage(interview.brief);
  const min = sec => Math.round((sec || 0) / 60);
  const chain = (kg.propagation_chains || [])[0] || {};
  const topNode = (kg.centrality_ranking || [])[0] || {};
  const admin = currentUser()?.role === 'admin';
  const tab = key => `.tabs [data-tab="${key}"]`;
  const steps = [
    // ---------- Başlangıç ----------
    { chapter: 'start', kind: 'intro', title: 'GodMode AI\'yı birlikte tanıyalım',
      body: `Bu rehber, bir toplantı kaydının nasıl karar raporuna dönüştüğünü <strong>gerçek kayıtlar</strong> üzerinden gösterir: TÜYİD CEO panelleri ve aday İsmail'in mülakatı. Her sayfayı ve her bölümü sırayla gezeceğiz: yöneticinin, İK'nın ve ekip liderinin ne gördüğünü, kararların hangi modellerle desteklendiğini ve sistemi şirketinize nasıl uyarlayacağınızı adım adım göreceksiniz.` },
    { chapter: 'start', route: '#/overview', target: '#nav', mobileTarget: '#menu-toggle', title: 'Menü dört bölümden oluşur',
      body: '<strong>Başlangıç</strong> genel bakış ve toplantıları, <strong>Toplantı sonrası karar</strong> yönetici, İK ve ekip lideri ekranlarını, <strong>Karar modelleri</strong> AHP, TOPSIS, risk, bilgi grafiği ve asistanı, <strong>Proje</strong> ise bağlantıları ve teknik açıklamayı içerir. Telefonda menü sol üstteki düğmeyle açılır.' },
    { chapter: 'start', route: '#/overview', target: '#global-search', title: 'Tüm toplantılarda arama',
      body: 'Üstteki arama kutusu bütün toplantı konuşmalarında arar. Türkçe ekleri tanır ("toplantıda", "toplantılarımızın" gibi), "hakkında" ya da "ne konuşuldu" gibi soru kalıplarını ayıklar. Soruda bir toplantının adı geçiyorsa (örneğin "2023 paneli") yalnızca o toplantıda arar.',
      try: 'Tur bitince "enflasyon" yazın; bir sonuca tıklayınca kaydın o anı açılır.' },
    { chapter: 'start', route: '#/overview', target: '#system-status', title: 'Sistem durumu',
      body: 'Yeşil nokta sunucunun ve modüllerin çalıştığını gösterir. Bir bağlantıda sorun olursa burada uyarı görünür; ayrıntısı <strong>Bağlantılar</strong> sayfasındadır.' },
    { chapter: 'start', route: '#/overview', target: '.hero', title: 'Projenin amacı',
      body: 'Toplantılar bittiğinde konuşulanlar çoğu zaman unutulur, kararlar kişiden kişiye farklı yorumlanır. GodMode AI kaydı yazıya döker, kişisel verileri gizler ve her role ayrı bir karar raporu hazırlar. Son kararı her zaman insan verir.' },
    { chapter: 'start', route: '#/overview', target: '.start-strip', title: 'Nereden başlamalı?',
      body: 'Bu şerit iki kısa yol sunar: <strong>Rehberi başlat</strong> bu turu açar, <strong>Pusula\'ya sor</strong> sağ alttaki asistanı açar. Rehberi sağ üstteki düğmeyle de istediğiniz zaman başlatabilirsiniz.' },
    { chapter: 'start', route: '#/overview', target: '.steps', title: 'Dört adımda çalışır',
      body: 'Kayıt yüklenir ya da Google Meet ve Teams\'ten alınır. Konuşmalar yazıya dökülür. Yapay zeka ve karar modelleri analiz eder. Herkes kendi raporunu, toplantıdaki kanıt cümleleriyle birlikte görür.' },
    { chapter: 'start', route: '#/overview', target: '[data-tour="overview-roles"]', title: 'Her rol için gerçek bir örnek',
      body: 'Üç kart, aynı sistemin üç karar vericiye ne sunduğunu gerçek kayıtlardan gösterir: yöneticiye 2025 panelinden önerilen karar, İK\'ya mülakatın işe alım önerisi ve STAR ortalaması, ekip liderine panelden ekiplere düşen iş.',
      try: 'Kartlardaki düğmeler ilgili rol ekranını açar.' },
    { chapter: 'start', route: '#/overview', target: '[data-tour="overview-recordings"]', title: 'Sistemdeki gerçek kayıtlar',
      body: `${o.real_recording_count} gerçek kayıt var: TÜYİD 2023, 2024 ve 2025 CEO panelleri ile aday İsmail'in mülakatı${o.real_recording_count > 4 ? `, ayrıca sonradan yüklenen ${o.real_recording_count - 4} kayıt` : ''}. Toplam ${num(o.real_recording_minutes)} dakika, ${o.real_recording_segments.toLocaleString('tr-TR')} konuşma parçası. Yeşil çubuk, yapay zekanın alıntılarının yüzde kaçının transkriptte bulunduğunu gösterir.`,
      try: 'Bir kartın üzerine gelin ya da tıklayın; o kaydın raporu açılır.' },
    { chapter: 'start', route: '#/overview', target: '#content .kpi', closest: '.grid', title: 'Dört temel sonuç',
      body: `Önerilen kararların net katkısı <strong>${esc(tl(mc.net_financial_contribution_tl))}</strong>, AHP\'nin birinci önceliği, görev gecikmesi tahmininin doğruluğu (<strong>%${num(rf.metrics.cv_5fold_mean_pct, 2)}</strong>) ve gecikme riski yüksek görev sayısı. Her sayının ayrıntısı ilgili model sayfasındadır.` },
    { chapter: 'start', route: '#/overview', target: '[data-tour="overview-charts"] > .card', title: 'Modeller bir bakışta',
      body: `Şelale grafiği kararların finansal etkisini özetler: kayıp önlenir, önlem maliyeti düşülür, net katkı kalır. Yanında AHP'nin öncelik sırası ve görevlerin gecikme riski dağılımı var.`,
      try: 'Bir sütunun ya da halkanın üzerine gelin; tam değer görünür.' },

    // ---------- Toplantılar ----------
    { chapter: 'meetings', route: '#/meetings', target: '#new-meeting', title: 'Yeni toplantı ekleyin',
      body: `Açılan pencerede ses ya da video dosyasını seçip yazıya döktürebilir ya da metni doğrudan yapıştırabilirsiniz. ${sttEngine() === 'groq' ? 'Kayıt Groq Whisper ile yazıya dökülür.' : 'Kayıt bu bilgisayarda yazıya dökülür, buluta gönderilmez.'} Örneğin <strong>TÜYİD Zirve 2025 Liderler Gözünden paneli</strong>nin ${min(panel.duration_sec)} dakikalık videosu ${panel.segment_count || 0} konuşma parçasına ayrıldı. Sorumlu kişi, departman ve bağımlılık bilgisi girilirse görevin gecikme riski de hemen hesaplanır.`,
      try: 'Tur bittikten sonra bu düğmeyle kendi kaydınızı ekleyebilirsiniz.' },
    { chapter: 'meetings', route: '#/meetings', target: '[data-tour="meetings-charts"]', title: 'Tüm toplantılar bir bakışta',
      body: `${o.meeting_count} toplantının ${o.real_recording_count} tanesi gerçek kayıt; diğerleri işleyişi göstermek için hazırlanmış ve "Örnek senaryo" diye etiketlenmiş toplantılardır. Süre grafiği, kayıt türleri ve gerçek kayıtların karar raporu durumu burada görünür.` },
    { chapter: 'meetings', route: '#/meetings', target: '#meeting-filter', title: 'Listeyi daraltın',
      body: 'Toplantı adına ya da departmana göre yazarak listeyi süzebilirsiniz. Her satırda kaydın türü (gerçek kayıt ya da örnek senaryo), süresi ve raporun durumu görünür.' },
    { chapter: 'meetings', route: '#/meetings', target: '#meeting-table tbody tr', title: 'Bir toplantıyı açın',
      body: 'Listeden bir toplantıya tıklayınca onun karar raporu açılır. Sıradaki adımlarda TÜYİD 2025 panelinin raporunu bölüm bölüm inceleyeceğiz.' },

    // ---------- Toplantı raporu ----------
    { chapter: 'report', route: '#/meetings/1', target: '.meeting-head', title: 'Toplantının künyesi',
      body: 'Başlığın altındaki etiketler kaydın türünü, departmanı, tarihi, süresini ve kaydın bu bilgisayarda işlendiğini gösterir. Sağdaki <strong>Bu toplantıyı sor</strong> düğmesi karar asistanını yalnızca bu toplantıda arayacak şekilde açar.' },
    { chapter: 'report', route: '#/meetings/1', target: '.brief-meta', title: 'Raporun künyesi',
      body: `Raporu hangi yapay zeka modelinin yazdığı, ne zaman üretildiği ve alıntıların yüzde kaçının transkriptte doğrulandığı burada yazar. Bu toplantıda oran <strong>%${num(panel.evidence_verified_pct || 0, 0)}</strong>.` },
    { chapter: 'report', route: '#/meetings/1', target: '[data-tour="meeting-flow"]', title: 'Toplantı akışı',
      body: 'Her şerit bir konuşmacı rolü (moderatör ya da panelistler); dolu kısımlar o rolün konuştuğu anlar. Konuşmacılar sesle ayrıştırılmadığı için etiketler kural tabanlı tahmindir. Üstteki küçük üçgenler, rapordaki kanıt cümlelerinin toplantının hangi anına ait olduğunu gösterir.',
      try: 'Bir üçgenin üzerine gelin: alıntı ve zamanı görünür. Tıklarsanız kaydın o anı açılır.' },
    { chapter: 'report', route: '#/meetings/1', click: tab('manager'), target: 'section:Yöneticiye önerilen kararlar', title: 'Yöneticiye önerilen kararlar',
      body: 'Yönetici sekmesinde önce yöneticiye önerilen kararlar gelir. Her kararın gerekçesi ve dayandığı toplantı cümleleri birlikte verilir.' },
    { chapter: 'report', route: '#/meetings/1', click: tab('manager'), target: '.evidence', closest: 'li', title: 'Her öneri bir cümleye bağlı',
      body: 'Önerinin altındaki alıntılar toplantıda gerçekten söylenen cümlelerdir; konuşmacısı ve zamanıyla birlikte verilir. Sistem her alıntıyı transkriptte arar; bulamazsa "doğrulanamadı" diye işaretler. Böylece yapay zekanın uydurması denetlenir.',
      try: 'Alıntının yanındaki zamana tıklayın; transkript o andan açılır.' },
    { chapter: 'report', route: '#/meetings/1', click: tab('manager'), target: 'section:Dikkat edilmesi gereken riskler', title: 'Dikkat edilmesi gereken riskler',
      body: 'Toplantıda dile getirilen riskler önem derecesiyle (yüksek, orta, düşük) ve kanıt cümleleriyle listelenir.' },
    { chapter: 'report', route: '#/meetings/1', click: tab('manager'), target: 'section:Toplantının ana konuları', title: 'Ana konular ve görüşler',
      body: 'Toplantının ana konuları ve konuşmacıların dile getirdiği görüşler ayrı ayrı özetlenir; böylece toplantıyı izlemeyen biri de ne konuşulduğunu birkaç dakikada öğrenir.' },
    { chapter: 'report', route: '#/meetings/1', click: tab('team'), target: '#tab-body', title: 'Ekip lideri sekmesi',
      body: 'Aynı toplantıdan ekiplere aktarılacak işler, öncelikleriyle ve ilgili toplantı cümleleriyle birlikte bu sekmededir.' },
    { chapter: 'report', route: '#/meetings/1', click: tab('transcript'), target: '#tab-body', title: 'Tam transkript',
      body: 'Toplantının tamamı konuşmacı ve zaman bilgisiyle burada. Kişisel veriler (telefon, e-posta, IBAN, kimlik numarası) kayda geçmeden gizlenmiştir. Arama kutusu bu toplantı içinde arar ve eşleşmeleri vurgular.',
      try: 'Arama kutusuna "yatırımcı" yazın; kaç eşleşme olduğu hemen görünür.' },
    { chapter: 'report', route: '#/meetings/1', click: tab('speakers'), target: '#tab-body', title: 'Konuşma dengesi',
      body: 'Moderatör ve panelistlerin konuşma payları halka grafikte ve çubuklarda, konuşmanın toplantı boyunca dağılımı da 5 dakikalık dilimlerle gösterilir. Etiketler kural tabanlı tahmin olduğundan paylar yaklaşıktır.' },
    { chapter: 'report', route: '#/meetings/5', target: '#tab-body', title: 'Örnek senaryo toplantıları',
      body: 'Gerçek kayıtların dışındaki toplantılar sistemin işleyişini göstermek için hazırlanmış örnek senaryolardır ve sarı uyarıyla açıkça ayrılır. Analizleri elle hazırlanmıştır; gerçek kayıtların raporları ise yapay zeka ile transkriptten üretilir.' },
    { chapter: 'report', route: '#/meetings/5', target: '#brief-generate', closest: '.callout', title: 'Karar raporu üretin',
      body: 'Raporu olmayan bir toplantı için yapay zeka sağlayıcısını seçip <strong>Karar raporu üret</strong> düğmesine basarsınız. Transkript bölümlere ayrılır, her bölümden alıntılı notlar çıkarılır ve tek raporda birleştirilir. Uzun kayıtlarda birkaç dakika sürebilir; kota dolarsa kaldığı yerden devam eder.' },
    { chapter: 'report', route: '#/meetings/5', click: tab('commitments'), target: '#tab-body', title: 'Görev riski sekmesi',
      body: 'Toplantıda verilen görevlerin sorumlusu, önerilen karar ve gecikirse doğacak finansal etki bu sekmededir. Gecikme olasılığını Random Forest modeli tahmin eder.' },

    // ---------- Yönetici ----------
    { chapter: 'manager', route: '#/manager', target: '#manager-meeting', title: 'Yönetici bir toplantı seçer',
      body: 'Yönetici yalnızca kendisini ilgilendiren özeti, önerilen kararları ve riskleri görür. Buradan başka bir toplantıya geçebilir.' },
    { chapter: 'manager', route: '#/manager', target: '[data-tour="manager-glance"]', title: 'Rapor bir bakışta',
      body: 'Risklerin önem derecesi, kanıt doğrulama oranı ve konuşma payları tek satırda. Hemen altında kısa özet, karar önerileri ve riskler kanıt cümleleriyle listelenir.' },
    { chapter: 'manager', route: '#/manager', target: 'card:Kurum için öncelikli yatırım', title: 'Kurum için öncelikli yatırım',
      body: `AHP ile ağırlıklandırılmış beş kritere göre birinci sıradaki yatırım: <strong>${esc(ahp.recommended_alternative.name)}</strong>. Çubuklar puanın hangi kriterlerden geldiğini gösterir; böylece önerinin gerekçesi açıkça görünür.` },
    { chapter: 'manager', route: '#/manager', target: 'card:Önerilen kararların finansal etkisi', title: 'Kararların finansal etkisi',
      body: `Kararlar uygulanırsa ne kadar kayıp önleneceği ve önlem maliyeti düşüldükten sonra kalan net katkı (<strong>${esc(tl(mc.net_financial_contribution_tl))}</strong>). Kararın kendini ödeme olasılığı <strong>%${num(mc.simulation_confidence.prob_decision_pays_off_pct, 1)}</strong>.` },

    // ---------- İnsan kaynakları ----------
    { chapter: 'hr', route: '#/hr', target: '[data-tour="hr-candidate"]', title: 'İK mülakat kararı',
      body: `Kıdemli .NET geliştirici adayı İsmail ile yapılan ${min(isma.duration_sec)} dakikalık gerçek mülakat. Yapay zekanın önerisi <strong>${esc(ik.oneri?.karar || '-')}</strong>${star ? `, STAR ortalaması <strong>${num(star, 2)} / 5</strong>` : ''}. Karar modelinin önerisi de hemen yanında.` },
    { chapter: 'hr', route: '#/hr', target: '[data-tour="hr-flow"]', title: 'Mülakat akışı',
      body: 'Aday ve mülakatçının konuşma blokları zaman çizelgesinde (etiketler kural tabanlı tahmindir). Üçgenler, değerlendirmedeki kanıt cümlelerinin mülakatın hangi anına ait olduğunu gösterir.',
      try: 'Bir üçgene tıklayın; mülakat kaydının o anı açılır.' },
    { chapter: 'hr', route: '#/hr', target: 'card:STAR profili', title: 'STAR profili',
      body: 'Durum, Görev, Eylem ve Sonuç boyutlarının her biri 5 üzerinden puanlanır ve radar grafikte gösterilir. Her puanın kanıtı aşağıdaki değerlendirmede yer alır.' },
    { chapter: 'hr', route: '#/hr', target: 'card:Konuşma dengesi', title: 'Konuşma dengesi',
      body: 'İyi bir mülakatta adayın konuşma payı %70 civarında olmalıdır; göstergedeki ince çizgi bu hedefi gösterir. Mülakatçı çok konuşmuşsa aday yeterince tanınamamış olabilir.' },
    { chapter: 'hr', route: '#/hr', target: 'card:Kanıt doğrulama', title: 'Kanıt doğrulama',
      body: `Değerlendirmedeki alıntıların yüzde kaçının transkriptte bulunduğu burada görünür. Bu mülakatta oran <strong>%${num(isma.evidence_verified_pct || 0, 0)}</strong>.` },
    { chapter: 'hr', route: '#/hr', target: 'card:Yapay zekanın mülakat değerlendirmesi', title: 'Mülakat değerlendirmesi',
      body: 'STAR puanlarının gerekçeleri, adayın güçlü yönleri, gelişime açık alanları ve mülakatta konuşulan teknik konular burada. Her maddenin altında adayın o konuda söylediği cümle vardır.',
      try: 'Bir alıntıya tıklayın; mülakatın o anı açılır.' },
    { chapter: 'hr', route: '#/hr', target: '[data-tour="hr-offer"] svg.chart', title: 'Hangi teklif yapılmalı?',
      body: `Dört teklif seçeneği AHP ve TOPSIS yöntemleriyle ayrı ayrı sıralanır; birinci sıradaki <strong>${esc(ahpHr.recommended_alternative.name.replace(/\s*\(Önerilen Karar\)/, '').split(' : ').pop())}</strong>. Çizgiler kesişmiyorsa iki yöntem aynı sonucu vermiştir. Son kararı her zaman İK verir.` },

    // ---------- Ekip lideri ----------
    { chapter: 'team', route: '#/teamlead', target: 'card:Gerçek toplantılardan ekiplere düşen işler', title: 'Gerçek toplantılardan çıkan işler',
      body: 'Yapay zekanın karar raporlarından ekiplere aktarılacak işler. Her iş, toplantıda ilgili cümleye bağlıdır; böylece işin neden verildiği unutulmaz.' },
    { chapter: 'team', route: '#/teamlead', target: '[data-tour="team-riskmap"] > .card', title: 'Görev risk haritası',
      body: 'Her nokta bir görevdir: sağa doğru gecikme olasılığı, yukarı doğru gecikirse doğacak maliyet artar. Kırmızı bölgedeki görevler önce ele alınmalıdır.',
      try: 'Bir noktanın üzerine gelin; görevin sorumlusu, olasılığı ve maliyeti görünür.' },
    { chapter: 'team', route: '#/teamlead', target: 'card:Kişi bazında iş yükü', title: 'Kişi bazında iş yükü',
      body: 'İş yükü %85\'i aşan kişiler kırmızıyla görünür; bu düzeydeki yük gecikme riskini belirgin biçimde artırır. Görevler bu kişilerden başkalarına aktarılarak risk azaltılabilir.' },
    { chapter: 'team', route: '#/teamlead', target: 'card:Görevlerin gecikme riski', title: 'Görevlerin gecikme riski',
      body: 'Görevler yüksek riskten düşüğe sıralanır. Random Forest modeli her görevin gecikme olasılığını sorumlunun yükü, ekipler arası bağımlılık ve görevin toplantıda ne kadar net tanımlandığı gibi bilgilerle tahmin eder.',
      try: 'Bir satıra tıklayın; görevin konuşulduğu toplantı açılır.' },
    { chapter: 'team', route: '#/teamlead', target: '#copy-jira', title: 'Görevleri aktarın',
      body: 'Toplantılardan çıkan görevleri tek tıkla tablo olarak kopyalayıp Jira\'ya ya da e-postaya yapıştırabilirsiniz.' },

    // ---------- AHP ve TOPSIS ----------
    { chapter: 'models', route: '#/lab', target: '#lab-scenario', title: 'Üç karar senaryosu',
      body: 'Bu sayfa üç karar sorusunu inceler: stratejik altyapı yatırımlarının önceliği, aday İsmail için teklif kararı (gerçek mülakattan) ve yönetim kurulunun risk müdahale stratejisi. Senaryoyu buradan değiştirirsiniz.' },
    { chapter: 'models', route: '#/lab', target: '#lab-ranking .grid', title: 'AHP ve TOPSIS ile önceliklendirme',
      body: `Seçenekler 5 kritere göre puanlanır. Renkli sütunlar her seçeneğin puanının hangi kriterden geldiğini, eğim grafiği iki yöntemin sıralamasını gösterir. Tutarlılık oranı <strong>${num(ahp.consistency.cr, 4)}</strong> (0,10'un altı tutarlıdır).` },
    { chapter: 'models', route: '#/lab', target: '#lab-sliders', closest: '.card', title: 'Kriterlerin önemini siz belirleyin',
      body: 'Kaydırıcılar AHP ile hesaplanan ağırlıklardan başlar. Bir kriterin önemini değiştirdiğinizde sıralama anında yeniden hesaplanır; böylece kararın hangi koşulda değişeceğini görürsünüz. Sıfırla düğmesi başlangıç ağırlıklarına döner.',
      try: 'C1 kaydırıcısını sola çekin ve halka grafiğin değiştiğini izleyin.' },
    { chapter: 'models', route: '#/lab', target: 'card:Kriterlerin ikili karşılaştırması', title: 'İkili karşılaştırma matrisi',
      body: 'AHP\'nin temeli: her hücre, satırdaki kriterin sütundaki kritere göre kaç kat önemli olduğunu 1-9 ölçeğinde gösterir. Ağırlıklar bu matristen hesaplanır ve yargıların tutarlılığı ölçülür.' },
    { chapter: 'models', route: '#/lab', target: 'card:Kriterlerin önemi değişirse', title: 'Karar değişir mi?',
      body: `Her kriterin ağırlığı tek tek %10, %20 ve %30 artırılıp azaltıldı; hücrelerde o durumda birinci sıraya çıkan seçenek yazar. 30 durumun <strong>%${num(bundle.ahp_sensitivity.stability_pct, 0)}</strong>'ünde öneri değişmedi, yani karar sağlam.` },
    { chapter: 'models', route: '#/lab', target: 'card:TOPSIS hesap tablosu', title: 'TOPSIS hesap tablosu',
      body: 'TOPSIS, her seçeneğin en iyi (A+) ve en kötü (A-) olası seçeneğe uzaklığını ölçer. C* değeri 1\'e yaklaştıkça seçenek ideale yaklaşır.' },
    { chapter: 'models', route: '#/lab/hr_candidate_selection', target: '#lab-ranking .grid', title: 'İK teklif senaryosu',
      body: `Gerçek mülakata dayanan senaryoda iki yöntem de kıdemli seviyede doğrudan teklifi ilk sıraya koyar (C* <strong>${num(ahpHr.recommended_alternative.topsis_c_star, 4)}</strong>). Kriterler STAR kanıt kalitesi, teknik derinlik, kültür uyumu, elde tutma ve ücret sapmasıdır.` },
    { chapter: 'models', route: '#/lab/board_risk_mitigation', target: '#lab-ranking .grid', title: 'Yöntemler farklılaşabilir',
      body: `Yönetim kurulu senaryosunda iki yöntem ilk iki sırada uyuşur, üçüncü ve dördüncü sıralar yer değiştirir (Spearman <strong>${num(ahpBoard.spearman_rank_correlation, 1)}</strong>). Bu fark, birbirine yakın puan alan iki seçeneğe dikkat edilmesi gerektiğini gösterir.` },
    { chapter: 'models', route: '#/lab', target: 'card:Modeller ne kadar güvenilir?', title: 'Modeller ne kadar güvenilir?',
      body: `Görev gecikmesi modeli 5 katlı çapraz doğrulamada <strong>%${num(rf.metrics.cv_5fold_mean_pct, 2)}</strong> doğruluğa ve <strong>${num(rf.metrics.roc_auc, 4)}</strong> ROC eğrisi altındaki alana ulaşır. Her görevi çoğunluk sınıfına atayan basit bir tahmine göre üstünlüğü, karışıklık matrisi ve ROC eğrisi burada gösterilir.` },
    { chapter: 'models', route: '#/lab', target: 'card:Veri setleri', title: 'Veri setlerini indirin',
      body: 'Modellerin kullandığı görev, İK, AHP ve bilgi grafiği veri setlerini CSV olarak indirip kendi araçlarınızla inceleyebilirsiniz.' },

    // ---------- Risk ----------
    { chapter: 'risk', route: '#/risk', target: '[data-tour="risk-kpis"]', title: 'Risk ve finansal etki',
      body: `Toplantılarda konuşulan riskler için 10.000 farklı senaryo hesaplanır (Monte Carlo). Kararlar uygulanırsa beklenen kayıp ${esc(tl(mc.before_decision_metrics.mean_tl))} seviyesinden ${esc(tl(mc.after_decision_metrics.mean_tl))} seviyesine düşer.` },
    { chapter: 'risk', route: '#/risk', target: '[data-tour="risk-distribution"]', title: 'Kayıp dağılımı ve net katkı',
      body: `Gri eğri kararlardan önceki, mavi eğri sonraki kayıp dağılımıdır. Şelale grafiği önlem maliyeti düşüldükten sonra kalan net katkıyı (<strong>${esc(tl(mc.net_financial_contribution_tl))}</strong>) gösterir.`,
      try: 'Eğrinin üzerinde gezinin; her kayıp aralığının olasılığı görünür.' },
    { chapter: 'risk', route: '#/risk', target: '[data-tour="risk-exceedance"]', title: 'Bütçeyi aşma olasılığı',
      body: `Eğri, kaybın yatay eksendeki tutarı aşma olasılığını gösterir. 350.000 TL\'lik risk bütçesinin aşılma olasılığı kararlardan önce <strong>%${num(mc.prob_exceed_budget_before_pct, 2)}</strong>, sonra <strong>%${num(mc.prob_exceed_budget_after_pct, 2)}</strong>.` },
    { chapter: 'risk', route: '#/risk', target: 'card:Risk bazında karar etkisi', title: 'Risk bazında karar etkisi',
      body: 'Her riskin kararlardan önceki ve sonraki beklenen kaybı yan yana gösterilir. Hangi kararın en çok kaybı önlediği buradan anlaşılır.' },
    { chapter: 'risk', route: '#/risk', target: 'card:Ekonomi kötüleşirse ne olur?', title: 'Ekonomi kötüleşirse',
      body: 'Aynı hesap, kayıpların %30 arttığı bir maliyet şokunda ve kayıpların %50, olasılıkların %10 arttığı bir döviz ve tedarik krizinde yeniden yapılır. Kötü koşullarda kararların koruyucu değeri daha da artar.' },
    { chapter: 'risk', route: '#/risk', target: 'card:Görev gecikmesini en çok ne etkiliyor?', title: 'Gecikmeyi en çok ne etkiliyor?',
      body: 'Random Forest modelinde en etkili değişken ekipler arası bağımlılık sayısıdır; ikinci sırada görevin toplantıda ne kadar belirsiz ifade edildiği gelir. Yani toplantıda görevi net tanımlamak gecikmeyi azaltır.' },
    { chapter: 'risk', route: '#/risk', target: 'card:Simülasyon yeterli mi?', title: 'Simülasyon yeterli mi?',
      body: `Senaryo sayısı arttıkça ortalama kayıp sabit bir değere oturur (yakınsama). Net katkının %95 güven aralığı ${esc(tl(mc.simulation_confidence.net_contribution_ci95_tl[0]))} ile ${esc(tl(mc.simulation_confidence.net_contribution_ci95_tl[1]))} arasındadır; yani 10.000 senaryo yeterlidir.` },
    { chapter: 'risk', route: '#/risk', target: 'card:Risklerin ayrıntısı', title: 'Risklerin ayrıntısı',
      body: 'Her riskin hangi toplantıdan geldiği, gerçekleşme olasılığı (önce ve sonra), önlem maliyeti, net tasarrufu ve önerilen iş kararı bu tabloda.' },

    // ---------- Bilgi grafiği ----------
    { chapter: 'graph', route: '#/graph', target: '#graph-area', title: 'Kurumsal bilgi grafiği',
      body: `Kişiler, toplantılar, kararlar, görevler ve riskler arasındaki ${kg.graph_summary.total_edges} ilişki Neo4j veritabanında tutulur. Renkler düğüm türünü, büyük daireler ağda daha etkili düğümleri gösterir.`,
      try: 'Bir düğüme tıklayın; bağlantıları ve önem ölçüleri sağda açılır.' },
    { chapter: 'graph', route: '#/graph', click: 'tr[data-node]', target: '#node-detail', title: 'Düğüm ayrıntısı',
      body: `Seçilen düğümün türü, bağlantıları ve önem ölçüleri (derece, yakınlık, arasındalık, PageRank) burada. Şu an ağın en kritik düğümü seçili: <strong>${esc(topNode.label || '')}</strong>.` },
    { chapter: 'graph', route: '#/graph', target: 'card:Ağdaki en kritik düğümler', title: 'En kritik düğümler',
      body: 'Arasındalık, bir düğümün ne kadar çok yolun üzerinde olduğunu ölçer. Yüksekse, orada yaşanacak bir sorun pek çok iş ve kişiye yayılır; bu düğümler için yedek planı yapılmalıdır.',
      try: 'Bir satıra tıklayın; düğüm grafikte seçilir.' },
    { chapter: 'graph', route: '#/graph', target: 'card:Etki ve aracılık haritası', title: 'Etki ve aracılık haritası',
      body: 'Sağa doğru ağda daha etkili (PageRank), yukarı doğru daha çok yolun üzerinde (arasındalık) olan düğümler yer alır. Sağ üstteki düğümler hem etkili hem de darboğazdır.' },
    { chapter: 'graph', route: '#/graph', target: '#impact', closest: '.card', title: 'Bir sorun kimleri etkiler?',
      body: 'Seçilen düğümden yayılan ilişki zincirleri Neo4j\'de Cypher sorgusuyla bulunur; yol gücü ilişki ağırlıklarının çarpımıdır. Adım sayısını ve yönü değiştirebilir, çalışan sorguyu da görebilirsiniz.',
      try: '"Onu etkileyenler" düğmesine basın; zincir ters yönde hesaplanır.' },
    { chapter: 'graph', route: '#/graph', target: 'card:Bir sorun nasıl yayılır?', title: 'Bir sorun nasıl yayılır?',
      body: `Bir riskin üç adımda kimlere ulaştığı, toplam maliyeti ve ne yapılması gerektiği. Örneğin ilk zincirin toplam riski <strong>${esc(tl(chain.cumulative_risk_tl || 0))}</strong>; sistem iş yükünün yeniden dağıtılmasını öneriyor.` },
    { chapter: 'graph', route: '#/graph', target: 'card:Ağın yapısı', title: 'Ağın yapısı',
      body: `${kg.graph_summary.total_nodes} düğüm ve ${kg.graph_summary.total_edges} yönlü ilişkiden oluşan ağın türlere göre dağılımı ve yoğunluğu burada özetlenir.` },

    // ---------- Asistanlar ----------
    { chapter: 'assistant', route: '#/assistant', target: '[data-preset]', closest: '.card', title: 'Karar asistanına sorun',
      body: 'Yanıtlar toplantı kayıtlarına ve karar modellerinin sonuçlarına dayanır; her yanıtta kaynak gösterilir. Kaynağa tıklayınca kaydın o anı açılır.',
      try: 'Örnek sorulardan birine tıklayın; yanıt birkaç saniyede gelir.' },
    { chapter: 'assistant', route: '#/assistant', target: 'card:Ayarlar', title: 'Asistan ayarları',
      body: 'Rolünüzü seçerseniz yanıt o bakış açısıyla verilir (yönetici, İK, ekip lideri). Yapay zeka sağlayıcısını ve aramanın hangi toplantılarda yapılacağını da buradan belirlersiniz.' },
    { chapter: 'assistant', route: '#/assistant', target: '#composer', title: 'Kendi sorunuzu yazın',
      body: 'Sorunuzu yazıp gönderin. Asistan önce toplantılarda ilgili cümleleri arar, sonra yalnızca bunlara ve model sonuçlarına dayanarak yanıt verir. Hiçbir yapay zekaya ulaşılamazsa bulunan cümlelerden derlenmiş bir yanıt verir.' },
    { chapter: 'assistant', route: '#/overview', target: '#pusula-launcher', title: 'Pusula her sayfada',
      body: 'Sağ alttaki yuvarlak düğme Pusula\'dır. Bulunduğunuz sayfaya göre yanıt verir: bir toplantı sayfasındayken yalnızca o toplantıda arar, İK sayfasında İK bakış açısıyla yanıtlar.' },

    // ---------- Bağlantılar ----------
    { chapter: 'project', route: '#/connections', target: '#conn-summary', title: 'Şirketinize uyarlayın',
      body: 'Şirketiniz kendi yapay zeka anahtarını, Google Meet veya Teams hesabını ve Neo4j sunucusunu bu sayfadan bağlar. Her bağlantı gerçek bir istekle test edilir; özet ve ölçülen yanıt süreleri en üstte görünür.' },
    { chapter: 'project', route: '#/connections', target: '[data-group="0"]', title: 'Yapay zeka sağlayıcıları',
      body: 'Groq ve OpenRouter bulutta, Ollama şirketin kendi bilgisayarında çalışır. Her kartta durum, kurulum için gereken ayar ve test düğmesi bulunur. Bir sağlayıcıyı kapatırsanız arayüzdeki seçeneklerden de kalkar.' },
    { chapter: 'project', route: '#/connections', target: '[data-group="1"]', title: 'Toplantı platformları',
      body: 'Ses ve video yükleme, Google Meet ve Microsoft Teams. Platform bağlıysa <strong>İçe aktar</strong> düğmesi toplantıları listeler; seçtiğiniz toplantının transkripti kişisel veriler gizlenerek sisteme alınır.' },
    { chapter: 'project', route: '#/connections', target: '[data-group="2"]', title: 'Veri ve iş takip servisleri',
      body: 'Bilgi grafiğinin tutulduğu Neo4j ve görevlerin aktarılabileceği Jira. Neo4j kapalı olsa bile etki sorguları aynı kurallarla Python motorunda çalışır.' },
    { chapter: 'project', route: '#/connections', target: '#test-all', title: 'Hepsini kontrol edin',
      body: 'Bu düğme bütün bağlantıları yeniden dener. Sonuçların ne zaman alındığı sayfanın altında yazar.' },

    // ---------- Nasıl çalışır ----------
    { chapter: 'docs', route: '#/howitworks', target: '#ozet', title: 'Projeyi bir bakışta anlatın',
      body: 'Nasıl Çalışır? sayfası projeyi yedi ana fikirde özetler: sorun, çözüm, güvenilirlik, sayısal destek, gerçek veri, gizlilik ve son sözün insanda olması. Projeyi birine anlatırken buradan başlayabilirsiniz.' },
    { chapter: 'docs', route: '#/howitworks', target: '.toc', title: 'Sayfanın bölümleri',
      body: 'Her bölüm "Ne yaptık?", "Neden?" ve "Nasıl?" sorularını kısaca yanıtlayan bir kutuyla başlar; ardından teknik ayrıntı gelir.',
      try: 'Bir bölüm adına tıklayın; sayfa o bölüme kayar.' },
    { chapter: 'docs', route: '#/howitworks', target: '#akis', title: 'Uçtan uca akış',
      body: 'Kayıttan karar ekranlarına beş adımlı akış şemada gösterilir: kayıt kaynakları, yazıya dökme ve KVKK maskeleme, veri katmanı, analiz ve karar ekranları.' },
    { chapter: 'docs', route: '#/howitworks', target: '#modeller', title: 'Hangi model ne yanıtlar?',
      body: 'AHP, TOPSIS, Monte Carlo, Random Forest ve bilgi grafiğinin her birinin yanıtladığı soru, nasıl çalıştığı ve projedeki sonucu tek tabloda.' },
    { chapter: 'docs', route: '#/howitworks', target: '#kvkk', title: 'Gizlilik ve güvenlik',
      body: 'Kişisel verilerin nasıl gizlendiği, sesin nerede işlendiği, şifrelerin nasıl saklandığı ve oturumların nasıl korunduğu burada anlatılır.' },
    { chapter: 'docs', route: '#/about', target: 'card:Ürün', title: 'Hakkında',
      body: 'Ürünün özeti, öne çıkan özellikleri ve gerçek kayıtların kaynakları bu sayfadadır.' },
    { chapter: 'docs', route: '#/about', target: 'card:Kaynaklar', title: 'Kaynaklar',
      body: 'Projede kullanılan yöntemlerin ve verilerin kaynakları, bağlantılarıyla birlikte APA 7 biçiminde listelenir.' },

    // ---------- Profil ve ayarlar ----------
    { chapter: 'settings', route: '#/settings', target: 'card:Profil', title: 'Profiliniz',
      body: 'Adınız, kullanıcı adınız ve rolünüz burada görünür.' },
    { chapter: 'settings', route: '#/settings', target: 'card:Şifre değiştir', title: 'Şifre değiştirin',
      body: 'Şifre en az 10 karakter olmalı ve büyük harf, küçük harf, rakam ile özel karakter içermelidir. Şifre değişince diğer cihazlardaki oturumlarınız kapatılır.' },
    { chapter: 'settings', route: '#/settings', target: 'card:Kullanıcılar', title: 'Kullanıcı yönetimi', when: admin,
      body: 'Yönetici olarak yeni kullanıcı ekleyebilir, rol verebilir ve hesapları açıp kapatabilirsiniz. Kullanıcılar kendi hesaplarını oluşturamaz.' },
    { chapter: 'settings', target: '#theme-toggle', title: 'Açık ve koyu tema',
      body: 'Bu düğme açık ve koyu tema arasında geçiş yapar; seçiminiz hatırlanır. Tüm grafikler iki temada da okunacak şekilde hazırlanmıştır.' },
    { chapter: 'settings', target: '#user-button', title: 'Profil menüsü ve çıkış',
      body: 'Profil menüsünden ayarlar sayfasına gider ya da güvenli biçimde çıkış yaparsınız.' },
    { chapter: 'settings', kind: 'done', target: '#tour-button', title: 'Tur tamamlandı',
      body: 'Uygulamanın bütün sayfalarını ve bölümlerini gördünüz. Bu rehberi istediğiniz zaman bu düğmeyle yeniden açabilir, açılış kartından doğrudan bir bölüme atlayabilirsiniz. Teknik ayrıntılar için menüdeki <strong>Nasıl Çalışır?</strong> sayfasına bakabilirsiniz.' },
  ];
  return steps.filter(s => s.when !== false);
}

// ---------- Yardımcılar ----------
function resolveTarget(selector) {
  if (selector.startsWith('card:')) {
    const title = selector.slice(5);
    return [...document.querySelectorAll('#content .card')].find(c => c.querySelector(':scope > .card-header h2')?.textContent.trim().startsWith(title)) || null;
  }
  if (selector.startsWith('section:')) {
    const title = selector.slice(8);
    const head = [...document.querySelectorAll('#content h2, #content h3')].find(h => h.textContent.trim().startsWith(title));
    return head ? head.parentElement : null;
  }
  return document.querySelector(selector);
}

async function waitFor(selector, timeout = 7000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const el = resolveTarget(selector);
    if (el && el.isConnected && el.getClientRects().length && !document.querySelector('#content .skeleton')) return el;
    await sleep(100);
  }
  return null;
}

// Yumuşak kaydırmanın bitmesini bekler (konum iki ölçümde aynı kalınca)
async function scrollSettled(limit = 900) {
  const end = Date.now() + limit;
  let last = -1;
  while (Date.now() < end) {
    await new Promise(r => requestAnimationFrame(r));
    if (Math.abs(window.scrollY - last) < 0.5) return;
    last = window.scrollY;
    await sleep(40);
  }
}

function holePath(h) {
  const vw = window.innerWidth, vh = window.innerHeight;
  const outer = `M0,0H${vw}V${vh}H0Z`;
  if (!h || h.w < 1 || h.h < 1) return outer;
  const r = Math.min(h.r, h.w / 2, h.h / 2), { x, y, w } = h, hh = h.h;
  return `${outer}M${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + hh - r}A${r},${r} 0 0 1 ${x + w - r},${y + hh}H${x + r}A${r},${r} 0 0 1 ${x},${y + hh - r}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}Z`;
}

function targetHole(el) {
  if (!el || !el.isConnected) return null;
  const r = el.getBoundingClientRect(), pad = 10, vw = window.innerWidth, vh = window.innerHeight;
  const x = Math.max(6, r.left - pad), y = Math.max(6, r.top - pad);
  const w = Math.min(vw - 6, r.right + pad) - x, h = Math.min(vh - 6, r.bottom + pad) - y;
  return w > 4 && h > 4 ? { x, y, w, h, r: 14 } : null;
}

function drawHole(h) {
  const { dim, ring } = state.els;
  dim.setAttribute('d', holePath(h));
  if (h && h.w > 1) ring.style.cssText = `opacity:1;transform:translate(${h.x}px,${h.y}px);width:${h.w}px;height:${h.h}px;border-radius:${h.r}px`;
  else ring.style.opacity = '0';
  state.hole = h;
}

// Aydınlatılan pencere eski konumundan yenisine kayarak geçer
function morphHole(to) {
  const center = { x: window.innerWidth / 2, y: window.innerHeight / 2, w: 0, h: 0, r: 0 };
  const from = state.hole || center, dest = to || center;
  if (reducedMotion()) { drawHole(to); return Promise.resolve(); }
  const t0 = performance.now();
  const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  state.animating = true;
  return new Promise(resolve => {
    const step = now => {
      if (!state) return resolve();
      const t = Math.min(1, (now - t0) / MORPH_MS), k = ease(t);
      const mix = key => from[key] + (dest[key] - from[key]) * k;
      drawHole(t === 1 ? to : { x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h'), r: mix('r') });
      if (t < 1) requestAnimationFrame(step); else resolve();
    };
    requestAnimationFrame(step);
  }).finally(() => { if (state) state.animating = false; });
}

// Kartı hedefin altına, üstüne, sağına ya da soluna yerleştirir; ok hedefin ortasını gösterir
function placeCard(h) {
  const { card, caret } = state.els;
  const vw = window.innerWidth, vh = window.innerHeight, cw = card.offsetWidth, ch = card.offsetHeight, gap = 16;
  let side = 'center', cx = (vw - cw) / 2, cy = (vh - ch) / 2;
  if (vw <= 640) side = 'sheet';
  else if (h) {
    const clampX = x => Math.min(vw - cw - 16, Math.max(16, x)), clampY = y => Math.min(vh - ch - 16, Math.max(16, y));
    if (h.y + h.h + gap + ch <= vh - 12) { side = 'bottom'; cy = h.y + h.h + gap; cx = clampX(h.x + h.w / 2 - cw / 2); }
    else if (h.y - gap - ch >= 12) { side = 'top'; cy = h.y - gap - ch; cx = clampX(h.x + h.w / 2 - cw / 2); }
    else if (vw - (h.x + h.w) >= cw + gap + 16) { side = 'right'; cx = h.x + h.w + gap; cy = clampY(h.y + h.h / 2 - ch / 2); }
    else if (h.x >= cw + gap + 16) { side = 'left'; cx = h.x - gap - cw; cy = clampY(h.y + h.h / 2 - ch / 2); }
    else { side = 'corner'; cx = vw - cw - 20; cy = vh - ch - 20; }
  }
  if (side !== 'sheet') { card.style.left = `${cx}px`; card.style.top = `${cy}px`; }
  card.dataset.side = side;
  const showCaret = ['bottom', 'top', 'right', 'left'].includes(side);
  caret.hidden = !showCaret;
  if (showCaret) {
    const vertical = side === 'bottom' || side === 'top';
    const pos = vertical ? Math.min(cw - 28, Math.max(28, h.x + h.w / 2 - cx)) : Math.min(ch - 28, Math.max(28, h.y + h.h / 2 - cy));
    caret.dataset.side = side;
    caret.style.cssText = vertical ? `left:${pos}px` : `top:${pos}px`;
  }
}

function chapterIndex(id) { return CHAPTERS.findIndex(c => c.id === id); }

function cardHtml(step, i, total) {
  const ci = chapterIndex(step.chapter), chapter = CHAPTERS[ci];
  if (step.kind === 'intro') {
    return `<div class="tour-hero-head"><img src="/assets/logo.svg" alt="" width="44" height="44"><div><div class="tour-eyebrow">Rehber</div><h2 id="tour-title">${esc(step.title)}</h2></div>
        <button class="btn btn-ghost btn-icon btn-sm tour-close" data-tour-close aria-label="Rehberi kapat">${icon('close')}</button></div>
      <p>${step.body}</p>
      <div class="tour-meta"><span>${total} adım</span><span>yaklaşık ${Math.max(5, Math.round(total / 5))} dakika</span><span>istediğiniz an çıkabilirsiniz</span></div>
      <div class="tour-section-label">Bölümler : doğrudan bir bölümden de başlayabilirsiniz</div>
      <div class="tour-chapters">${CHAPTERS.map((c, k) => `<button class="tour-chapter" data-tour-chapter="${c.id}"><span class="tour-chapter-icon">${icon(c.icon)}</span><span>${k + 1}. ${esc(c.label)}</span></button>`).join('')}</div>
      <div class="tour-actions"><button class="btn btn-sm" data-tour-close>Daha sonra</button>
        <span class="tour-keys"><kbd>←</kbd><kbd>→</kbd> ile de ilerleyebilirsiniz</span>
        <button class="btn btn-primary" data-tour-next>Turu başlat ${icon('arrow')}</button></div>`;
  }
  const done = step.kind === 'done';
  const dots = CHAPTERS.map((c, k) => `<button class="tour-dot ${done || k < ci ? 'done' : k === ci ? 'current' : ''}" data-tour-chapter="${c.id}" title="${esc(c.label)}" aria-label="${esc(c.label)} bölümüne git"></button>`).join('');
  const back = icon('arrow').replace('<svg', '<svg style="transform:rotate(180deg)"');
  return `<div class="tour-head">
      <span class="tour-chip ${done ? 'success' : ''}"><span class="tour-chip-icon">${done ? CHECK : icon(chapter.icon)}</span>${esc(done ? 'Tamamlandı' : chapter.label)}</span>
      <span class="tour-count">${i + 1} / ${total}</span>
      <button class="btn btn-ghost btn-icon btn-sm tour-close" data-tour-close aria-label="Rehberi kapat">${icon('close')}</button></div>
    <h2 id="tour-title">${esc(step.title)}</h2>
    <p>${step.body}</p>
    ${step.try ? `<div class="tour-try">${POINTER}<span><strong>Deneyin:</strong> ${esc(step.try)}</span></div>` : ''}
    <div class="tour-dots" role="group" aria-label="Bölümler">${dots}</div>
    <div class="tour-actions">
      ${done ? '<button class="btn btn-sm" data-tour-restart>Baştan başla</button>' : `<button class="btn btn-sm" data-tour-prev>${back} Geri</button>`}
      <span class="tour-keys">${done ? '' : '<kbd>←</kbd><kbd>→</kbd> ya da boş alana tıklayın'}</span>
      <button class="btn btn-primary btn-sm" data-tour-next>${done ? 'Bitir' : `İleri ${icon('arrow')}`}</button>
    </div>`;
}

function bindCard(total) {
  const { card } = state.els;
  card.querySelector('[data-tour-prev]')?.addEventListener('click', () => go(state.i - 1));
  card.querySelector('[data-tour-next]')?.addEventListener('click', next);
  card.querySelector('[data-tour-restart]')?.addEventListener('click', () => go(1));
  card.querySelectorAll('[data-tour-close]').forEach(b => b.addEventListener('click', () => endTour(state.i === total - 1)));
  card.querySelectorAll('[data-tour-chapter]').forEach(b => b.addEventListener('click', () => {
    const first = state.steps.findIndex(s => s.chapter === b.dataset.tourChapter && s.kind !== 'intro');
    if (first >= 0) go(first);
  }));
}

function next() {
  if (!state) return;
  if (state.i === state.steps.length - 1) endTour(true);
  else go(state.i + 1);
}

// ---------- Adım geçişi: kart çıkar, sayfa açılır, pencere kayar, kart girer ----------
async function go(i) {
  if (!state || i < 0 || i >= state.steps.length) return;
  const token = ++state.token;
  const step = state.steps[i];
  const { card, transit } = state.els;
  const fast = reducedMotion();
  card.classList.remove('is-entering');
  card.classList.add('is-leaving');
  if (!fast) await sleep(170);
  if (!state || token !== state.token) return;

  const here = location.hash || '#/overview';
  if (step.route && here !== step.route) {
    transit.querySelector('span:last-child').textContent = `${PAGE_NAMES[step.route] || 'Sayfa'} açılıyor`;
    transit.hidden = false;
    morphHole(null);
    // Eski sayfadaki aynı adlı öğe yakalanmasın: yeni sayfa çizilmeye başlayana kadar beklenir
    const content = document.getElementById('content'), before = content.firstElementChild;
    location.hash = step.route;
    const until = Date.now() + 7000;
    while (Date.now() < until && content.firstElementChild === before) await sleep(50);
  }
  if (step.click) {
    const trigger = await waitFor(step.click);
    if (!state || token !== state.token) return;
    if (trigger && trigger.getAttribute('aria-selected') !== 'true') {
      trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await sleep(250);
    }
  }
  let el = step.target ? await waitFor(step.target) : null;
  if (!state || token !== state.token) return;
  if (el && step.closest) el = el.closest(step.closest) || el;
  const offscreen = node => { const b = node.getBoundingClientRect(); return b.right <= 0 || b.left >= window.innerWidth; };
  if (el && offscreen(el)) el = step.mobileTarget ? document.querySelector(step.mobileTarget) : null;
  if (el && getComputedStyle(el).position !== 'fixed' && !el.closest('.topbar')) {
    // Hedef, üst çubuğun altında ve kartın altına sığacağı yükseklikte durur
    const rect = el.getBoundingClientRect(), room = window.innerHeight - rect.height;
    const offset = room > 340 ? Math.min(Math.max(88, (room - 320) / 2), 170) : 88;
    window.scrollTo({ top: Math.max(0, rect.top + window.scrollY - offset), behavior: fast ? 'auto' : 'smooth' });
    await scrollSettled();
  }
  if (!state || token !== state.token) return;
  transit.hidden = true;
  state.i = i;
  state.el = el;
  await morphHole(targetHole(el));
  if (!state || token !== state.token) return;

  card.className = `tour-card${step.kind === 'intro' ? ' tour-card--hero' : ''}${step.kind === 'done' ? ' tour-card--done' : ''}`;
  card.innerHTML = cardHtml(step, i, state.steps.length);
  card.prepend(state.els.caret);
  bindCard(state.steps.length);
  state.els.live.textContent = `Adım ${i + 1} / ${state.steps.length}: ${step.title}`;
  placeCard(state.hole);
  void card.offsetWidth;
  card.classList.add('is-entering');
  card.querySelector('[data-tour-next]')?.focus({ preventScroll: true });
}

// Kaydırma ve pencere boyutu değişince pencere ve kart hedefi izler
let frame = 0;
function relayout() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (!state || state.animating) return;
    drawHole(targetHole(state.el));
    placeCard(state.hole);
  });
}

function onKey(e) {
  if (!state) return;
  const typing = /input|textarea|select/i.test(document.activeElement?.tagName || '');
  if (e.key === 'Escape') { e.preventDefault(); endTour(state.i === state.steps.length - 1); }
  else if (!typing && e.key === 'ArrowRight') { e.preventDefault(); next(); }
  else if (!typing && e.key === 'ArrowLeft' && state.i > 0) { e.preventDefault(); go(state.i - 1); }
}

export async function startTour() {
  if (state) return;
  const root = document.createElement('div');
  root.className = 'tour';
  root.innerHTML = `<svg class="tour-mask" aria-hidden="true"><path class="tour-dim" fill-rule="evenodd"/></svg>
    <div class="tour-ring" aria-hidden="true"></div>
    <div class="tour-transit" hidden><span class="spinner"></span><span>Rehber hazırlanıyor</span></div>
    <section class="tour-card" role="dialog" aria-modal="false" aria-labelledby="tour-title"></section>
    <div class="sr-only" aria-live="polite"></div>`;
  document.body.appendChild(root);
  const caret = document.createElement('span');
  caret.className = 'tour-caret';
  caret.hidden = true;
  state = {
    steps: [], i: 0, token: 0, el: null, hole: null, animating: false,
    els: { root, dim: root.querySelector('.tour-dim'), ring: root.querySelector('.tour-ring'), transit: root.querySelector('.tour-transit'),
      card: root.querySelector('.tour-card'), live: root.querySelector('[aria-live]'), caret },
  };
  drawHole(null);
  state.els.transit.hidden = false;
  requestAnimationFrame(() => root.classList.add('is-open'));
  // Karartılmış alana tıklamak bir sonraki adıma geçirir; aydınlatılan alan tıklamaları sayfaya iletir
  state.els.dim.addEventListener('click', next);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', relayout);
  window.addEventListener('scroll', relayout, { passive: true });
  try {
    state.steps = await buildSteps();
  } catch (err) {
    endTour(false);
    return;
  }
  go(0);
}

export function endTour(finished = false) {
  if (!state) return;
  const { root } = state.els;
  document.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', relayout);
  window.removeEventListener('scroll', relayout);
  state = null;
  root.classList.remove('is-open');
  root.classList.add('is-closing');
  setTimeout(() => root.remove(), reducedMotion() ? 0 : 240);
  if (finished) {
    try { localStorage.setItem(DONE_KEY, '1'); } catch (e) { /* depolama kapalı olabilir */ }
    document.getElementById('tour-button')?.classList.remove('tour-new');
  }
  document.getElementById('tour-button')?.focus({ preventScroll: true });
}

// Düğme bir kez bağlanır; rehber henüz tamamlanmadıysa dikkat çekmek için hafifçe vurgulanır
export function initTour() {
  const button = document.getElementById('tour-button');
  if (!button || button.dataset.ready) return;
  button.dataset.ready = '1';
  button.addEventListener('click', () => (state ? endTour(false) : startTour()));
  let seen = false;
  try { seen = localStorage.getItem(DONE_KEY) === '1'; } catch (e) { /* yok say */ }
  button.classList.toggle('tour-new', !seen);
}

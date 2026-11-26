// Hakkında: ürün özeti, öne çıkanlar, gerçek kayıtların kaynakları ve yöntem kaynakları
import { cached, esc, card, table, pageHeader, sourceBadge, duration } from '../core.js';

// APA 7 (Türkçe): İngilizce başlıkların Türkçe çevirisi köşeli parantez içinde verilir.
const REFERENCES = [
  ['Brandes, U. (2001). A faster algorithm for betweenness centrality [Arasındalık merkeziliği için daha hızlı bir algoritma]. <em>Journal of Mathematical Sociology, 25</em>(2), 163-177.', 'https://doi.org/10.1080/0022250X.2001.9990249'],
  ['Breiman, L. (2001). Random forests [Rastgele ormanlar]. <em>Machine Learning, 45</em>(1), 5-32.', 'https://doi.org/10.1023/A:1010933404324'],
  ['Campion, M. A., Palmer, D. K. ve Campion, J. E. (1997). A review of structure in the selection interview [Seçim mülakatında yapılandırmaya ilişkin bir inceleme]. <em>Personnel Psychology, 50</em>(3), 655-702.', 'https://doi.org/10.1111/j.1744-6570.1997.tb00709.x'],
  ['Can, F., Kocberber, S., Balcik, E., Kaynak, C., Ocalan, H. C. ve Vursavas, O. M. (2008). Information retrieval on Turkish texts [Türkçe metinlerde bilgi erişimi]. <em>Journal of the American Society for Information Science and Technology, 59</em>(3), 407-421.', 'https://doi.org/10.1002/asi.20750'],
  ['Choetkiertikul, M., Dam, H. K., Tran, T., Pham, T., Ghose, A. ve Menzies, T. (2019). A deep learning model for estimating story points [Hikâye puanı tahmini için bir derin öğrenme modeli]. <em>IEEE Transactions on Software Engineering, 45</em>(7), 637-656.', 'https://doi.org/10.1109/TSE.2018.2792473'],
  ['Düzcü, T., Bayram, V. ve Önder, E. (2024). Hastanelerde stratejik insan kaynakları yönetim süreçlerinde yapay zekâ uygulamaları. <em>Karadeniz Sosyal Bilimler Dergisi, 16</em>(30), 85-110.', 'https://doi.org/10.38155/ksbd.1377969'],
  ['Hwang, C. L. ve Yoon, K. (1981). <em>Multiple attribute decision making: Methods and applications</em> [Çok nitelikli karar verme: Yöntemler ve uygulamalar]. Springer.', 'https://doi.org/10.1007/978-3-642-48318-9'],
  ['Kişisel Verilerin Korunması Kanunu. (2016, 7 Nisan). <em>Resmî Gazete</em> (Sayı: 29677).', 'https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6698&MevzuatTur=1&MevzuatTertip=5'],
  ['Önder, E. ve Dağ, S. (2013). Combining analytical hierarchy process and TOPSIS approaches for supplier selection in a cable company [Bir kablo şirketinde tedarikçi seçimi için AHP ve TOPSIS yaklaşımlarının birlikte kullanılması]. <em>Journal of Business, Economics and Finance, 2</em>(2), 56-74.', ''],
  ['Pehlivan, R. ve Önder, E. (2020). Öğretmen mesleki yeterlilik değerlendirme kriterlerinin analitik hiyerarşi prosesi (AHP) ile analizi. <em>Gümüşhane Üniversitesi Sosyal Bilimler Dergisi, 11</em>(3), 831-845.', 'https://dergipark.org.tr/tr/pub/gumus/article/680141'],
  ['Robertson, S. ve Zaragoza, H. (2009). The probabilistic relevance framework: BM25 and beyond [Olasılıksal ilgililik çerçevesi: BM25 ve ötesi]. <em>Foundations and Trends in Information Retrieval, 3</em>(4), 333-389.', 'https://doi.org/10.1561/1500000019'],
  ['Saaty, T. L. (1980). <em>The analytic hierarchy process</em> [Analitik hiyerarşi süreci]. McGraw-Hill.', ''],
  ['Tawosi, V., Al-Subaihin, A., Moussa, R. ve Sarro, F. (2022). A versatile dataset of agile open source software projects [Çevik açık kaynak yazılım projeleri için çok yönlü bir veri seti]. <em>Proceedings of the 19th International Conference on Mining Software Repositories</em> içinde (ss. 707-711). ACM.', 'https://doi.org/10.1145/3524842.3528029'],
  ['Türkiye Yatırımcı İlişkileri Derneği. (2023, 2024, 2025). <em>TÜYİD Zirve oturum kayıtları</em> [Video]. YouTube.', 'https://www.youtube.com/@TUYID'],
  ['Tech Buddy. (2023, 28 Ocak). <em>Senior Yazılımcı Mülakatı #3</em> [Video]. YouTube.', 'https://www.youtube.com/watch?v=rOk38shlPx4'],
  ['Yaşlıoğlu, M. M. ve Önder, E. (2016). Solving facility location problem for a plastic goods manufacturing company in Turkey using AHP and TOPSIS methods [Türkiye\'de bir plastik ürün üreticisinin tesis yeri probleminin AHP ve TOPSIS yöntemleriyle çözümü]. <em>Journal of Administrative Science, 14</em>(28), 223-249.', ''],
  ['Yıldırım, B. F. ve Önder, E. (2015). <em>İşletmeciler, mühendisler ve yöneticiler için operasyonel, yönetsel ve stratejik problemlerin çözümünde çok kriterli karar verme yöntemleri</em> (2. bs.). Dora Yayıncılık.', ''],
];


export default async function aboutView(root, ctx) {
  const { meetings } = await cached('/api/v1/meetings');
  if (!ctx.isCurrent()) return;
  const real = meetings.filter(m => m.source_type === 'real_recording').sort((a, b) => a.id - b.id);

  root.innerHTML = pageHeader({
    eyebrow: 'Ürün',
    title: 'Hakkında',
    description: 'GodMode AI, toplantı kayıtlarını rol bazlı ve kanıta dayalı karar raporlarına dönüştüren bir karar destek sistemidir.',
  }) + `
  <div class="grid grid-60-40">
    ${card({ title: 'Ürün', body: `<dl class="definition">
      <dt>Ürün adı</dt><dd>GodMode AI</dd>
      <dt>Ne yapar?</dt><dd>Toplantı kaydını yazıya döker, kişisel verileri gizler ve yönetici, insan kaynakları ve ekip lideri için kanıta dayalı karar raporları hazırlar.</dd>
      <dt>Karar modelleri</dt><dd>AHP, TOPSIS, Monte Carlo simülasyonu, Random Forest ve bilgi grafiği</dd>
      <dt>Gizlilik</dt><dd>Yerel konuşma tanıma, otomatik KVKK maskeleme ve isteğe bağlı yerel dil modeli</dd>
      <dt>Geliştiren</dt><dd>Samet Talha Tozlu</dd>
      <dt>Lisans</dt><dd>MIT</dd></dl>` })}
    ${card({ title: 'Öne çıkanlar', body: `<ul class="list-plain">
      <li><span>Aynı toplantıdan yönetici, İK ve ekip lideri için ayrı karar raporları üretilir.</span></li>
      <li><span>Dil modelinin her önerisi toplantıdaki bir cümleye bağlanır ve sunucu bu alıntıyı kayıtta arayarak doğrular.</span></li>
      <li><span>AHP, TOPSIS, Monte Carlo, Random Forest ve bilgi grafiği tek bir karar akışında birlikte çalışır.</span></li>
      <li><span>Kişisel veriler kayda geçmeden gizlenir; gizli toplantılar için yerel yapay zeka seçilebilir.</span></li></ul>` })}
  </div>

  <div class="mt-16">${card({
    title: 'Gerçek toplantı kayıtları',
    subtitle: 'Kamuya açık YouTube videolarından alınan kayıtlar. Telif hakları nedeniyle tam transkriptler dağıtılmaz; karar raporları ve kaynak bağlantıları yer alır. Diğer toplantılar, sistemin işleyişini göstermek için hazırlanmış örnek senaryolardır.',
    flush: true,
    body: table({
      columns: [
        { label: 'Kayıt', render: m => `<a class="cell-title" href="#/meetings/${m.id}">${esc(m.title)}</a><div class="muted">${esc(m.department)}</div>` },
        { label: 'Tür', render: m => sourceBadge(m.source_type) },
        { label: 'Süre', num: true, render: m => duration(m.duration_sec) },
        { label: 'Konuşma parçası', num: true, render: m => m.segment_count.toLocaleString('tr-TR') },
      ],
      rows: real,
    }),
  })}</div>

  <div class="mt-16">${card({ title: 'Kaynaklar', subtitle: 'Yöntemlerin ve verilerin dayandığı çalışmalar', body: `<ol class="ref-list">${REFERENCES.map(([text, link]) => `<li>${text}${link ? ` <a href="${link}" target="_blank" rel="noopener">${esc(link)}</a>` : ''}</li>`).join('')}</ol>` })}</div>`;
}

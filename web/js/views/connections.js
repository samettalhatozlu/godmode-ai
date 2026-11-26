// Bağlantılar: yapay zeka sağlayıcıları, toplantı platformları ve diğer servisler için gerçek bağlantı testi ve kurulum
import { api, esc, card, num, pageHeader, icon, moduleEnabled, setModuleEnabled, toast, openModal, closeLayer, invalidateCache } from '../core.js';
import { meetingLink } from '../brief.js';
import { barList, donut } from '../charts.js';

const GROUPS = [
  { title: 'Yapay zeka sağlayıcıları', subtitle: 'Toplantıları analiz eden ve soruları yanıtlayan dil modelleri. En az birinin bağlı olması yeterlidir.', items: [
    { key: 'groq', name: 'Groq', desc: 'Bulutta çok hızlı çalışan açık kaynak modeller.', setup: ['GROQ_API_KEY=gsk_...'], link: 'https://console.groq.com/keys' },
    { key: 'openrouter', name: 'OpenRouter', desc: 'Tek anahtarla yüzlerce modele erişim; ":free" ile biten modeller ücretsizdir.', setup: ['OPENROUTER_API_KEY=sk-or-...', 'OPENROUTER_MODEL=google/gemma-4-31b-it:free'], link: 'https://openrouter.ai/keys' },
    { key: 'ollama', name: 'Ollama (yerel)', desc: 'Model şirketin kendi bilgisayarında çalışır; gizli toplantılar dışarı çıkmaz.', setup: ['OLLAMA_BASE_URL=http://localhost:11434', 'OLLAMA_MODEL=qwen2.5:7b'], link: 'https://ollama.com' },
  ] },
  { title: 'Toplantı platformları', subtitle: 'Şirketler kullandıkları platformu bağlayarak toplantı kayıtlarını otomatik olarak sisteme alır.', items: [
    { key: 'whisper', connector: 'local_upload', name: 'Ses ve video yükleme', desc: 'Kayıt dosyası yüklenir; bu bilgisayarda WhisperKit, bulut kurulumunda Groq Whisper ile yazıya dökülür.', setup: ['brew install whisperkit-cli ffmpeg'], link: 'https://github.com/argmaxinc/WhisperKit' },
    { key: 'google_meet', connector: 'google_meet', name: 'Google Meet', desc: 'Google Workspace toplantılarının transkriptlerini içe aktarır.', setup: ['GOOGLE_MEET_ACCESS_TOKEN=ya29...'], link: 'https://developers.google.com/meet/api/guides/overview' },
    { key: 'ms_teams', connector: 'ms_teams', name: 'Microsoft Teams', desc: 'Microsoft 365 toplantılarının transkriptlerini Microsoft Graph ile içe aktarır.', setup: ['MS_GRAPH_ACCESS_TOKEN=eyJ...', 'MS_GRAPH_USER_ID=kullanici@sirket.com'], link: 'https://learn.microsoft.com/graph/api/resources/calltranscript' },
  ] },
  { title: 'Veri ve iş takip servisleri', subtitle: 'Bilgi grafiği veritabanı ve görevlerin aktarılacağı iş takip sistemi.', items: [
    { key: 'jira', name: 'Jira', desc: 'Toplantıdan çıkan görevlerin iş takip sistemine aktarılması.', setup: ['JIRA_BASE_URL=https://sirket.atlassian.net'], link: 'https://developer.atlassian.com/cloud/jira/platform/rest/v3/' },
    { key: 'neo4j', name: 'Neo4j bilgi grafiği', desc: 'Kişi, karar ve risk ilişkilerini tutan graf veritabanı. Çok adımlı etki sorguları Cypher ile burada çalışır; uygulama açılışta grafiği otomatik eşitler.', setup: ['NEO4J_HTTP_URL=http://localhost:7474', 'NEO4J_USER=neo4j', 'NEO4J_PASSWORD=...', '# Türkçe yerel ayarlı bilgisayarda neo4j.conf dosyasına:', 'server.jvm.additional=-Duser.language=en'], link: 'https://neo4j.com/docs/query-api/current/' },
  ] },
];
const STATUS = {
  connected: ['Bağlı', 'badge-success'],
  unconfigured: ['Ayarlanmadı', 'badge-neutral'],
  unreachable: ['Ulaşılamıyor', 'badge-warning'],
  error: ['Sorun var', 'badge-danger'],
  pending: ['Kontrol ediliyor', 'badge-primary'],
};

function itemCard(item, result) {
  const [label, cls] = STATUS[result ? result.status : 'pending'];
  const enabled = moduleEnabled(item.key);
  const canImport = item.connector && item.connector !== 'local_upload' && result?.status === 'connected';
  return `<section class="card integration">
    <div class="integration-head">
      <div><div class="integration-name">${esc(item.name)}</div><div class="integration-desc">${esc(item.desc)}</div></div>
      <label class="switch" title="Arayüzde ${enabled ? 'kapat' : 'aç'}"><input type="checkbox" data-toggle="${item.key}" ${enabled ? 'checked' : ''} aria-label="${esc(item.name)} kullanımı"><span></span></label>
    </div>
    <div class="row"><span class="badge badge-dot ${cls}">${label}</span>${result && result.latency_ms != null ? `<span class="badge badge-neutral">${result.latency_ms} ms</span>` : ''}${enabled ? '' : '<span class="badge badge-neutral">Arayüzde kapalı</span>'}</div>
    <div class="integration-detail">${result ? esc(result.detail) : '<span class="spinner"></span>'}</div>
    ${result && result.status !== 'connected' ? `<details><summary class="text-sm" style="cursor:pointer">Nasıl bağlanır?</summary>
      <p class="text-sm muted mt-16">Proje klasöründeki <code>.env</code> dosyasına ekleyin ve sunucuyu yeniden başlatın:</p>
      <pre class="code">${item.setup.map(esc).join('\n')}</pre>
      <a class="text-sm" href="${item.link}" target="_blank" rel="noopener">Resmi belgeler</a></details>` : ''}
    <div class="row" style="justify-content:flex-end">
      ${canImport ? `<button class="btn btn-sm btn-primary" data-import="${item.connector}">Toplantıları listele</button>` : ''}
      <button class="btn btn-sm" data-test="${item.key}">${icon('refresh')} Tekrar dene</button></div>
  </section>`;
}

async function openImport(connectorKey) {
  const modal = openModal({ title: 'Toplantı içe aktar', subtitle: 'Seçtiğiniz toplantının transkripti kişisel veriler gizlenerek sisteme alınır.', body: '<div class="skeleton" style="height:160px"></div>', footer: '<button class="btn" data-close>Kapat</button>' });
  const body = modal.querySelector('#modal-body');
  try {
    const { items } = await api(`/api/v1/connectors/${connectorKey}/items`);
    body.innerHTML = items.length ? `<div class="stack">${items.map((it, i) => `<div class="row" style="justify-content:space-between">
        <span>${esc(it.title)}</span><button class="btn btn-sm btn-primary" data-item="${i}">İçe aktar</button></div>`).join('')}</div>`
      : '<div class="empty">Bu hesapta transkripti olan toplantı bulunamadı.</div>';
    body.querySelectorAll('[data-item]').forEach(b => b.addEventListener('click', async () => {
      b.disabled = true;
      b.innerHTML = '<span class="spinner"></span>';
      try {
        const res = await api(`/api/v1/connectors/${connectorKey}/import`, { method: 'POST', body: JSON.stringify({ item_id: items[Number(b.dataset.item)].id }) });
        invalidateCache();
        closeLayer();
        location.hash = meetingLink(res.meeting_id);
      } catch (err) { toast(err.message, 'error'); b.disabled = false; b.textContent = 'İçe aktar'; }
    }));
  } catch (err) {
    body.innerHTML = `<div class="callout danger">${esc(err.message)}</div>`;
  }
}

export default async function connectionsView(root, ctx) {
  const results = {};
  root.innerHTML = pageHeader({
    eyebrow: 'Proje',
    title: 'Bağlantılar',
    description: 'GodMode AI modüler çalışır: her şirket kendi kullandığı yapay zeka sağlayıcısını ve toplantı platformunu bağlar. Aşağıdaki her kart sunucudan gerçek bir bağlantı denemesi yapar; gösterilen süreler ölçülmüş değerlerdir.',
    actions: `<button class="btn btn-primary" id="test-all">${icon('refresh')} Hepsini kontrol et</button>`,
  }) + `<div class="grid grid-2" id="conn-summary"></div>` + GROUPS.map((g, gi) => `<h2 class="mt-24">${esc(g.title)}</h2><p class="muted text-sm" style="margin:4px 0 12px">${esc(g.subtitle)}</p><div class="grid grid-3" data-group="${gi}"></div>`).join('')
    + '<p class="muted text-sm mt-16" id="checked-at"></p>';

  // Özet: bağlantı durumlarının dağılımı ve ölçülen yanıt süreleri (kontroller bitince dolar)
  const summary = () => {
    const items = GROUPS.flatMap(g => g.items);
    const done = items.filter(it => results[it.key]);
    const el = root.querySelector('#conn-summary');
    if (!done.length) { el.innerHTML = `${card({ title: 'Bağlantı durumu', body: '<div class="skeleton" style="height:150px"></div>' })}${card({ title: 'Yanıt süreleri', body: '<div class="skeleton" style="height:150px"></div>' })}`; return; }
    const tones = { connected: 'var(--st-good)', unconfigured: 'var(--chart-2)', unreachable: 'var(--st-warn)', error: 'var(--st-bad)' };
    const timed = done.filter(it => results[it.key].latency_ms != null).sort((a, b) => results[a.key].latency_ms - results[b.key].latency_ms);
    el.innerHTML = card({ title: 'Bağlantı durumu', subtitle: `${done.length} modül kontrol edildi`, body: donut({
        parts: Object.entries(STATUS).filter(([k]) => tones[k]).map(([k, [label]]) => ({ label, value: done.filter(it => results[it.key].status === k).length, color: tones[k] })).filter(x => x.value),
        center: `${done.filter(it => results[it.key].status === 'connected').length}/${done.length}`, sub: 'bağlı', format: v => `${v} modül`, size: 140 }) })
      + card({ title: 'Ölçülen yanıt süreleri', subtitle: 'Sunucudan yapılan gerçek bağlantı denemesi (milisaniye)', body: timed.length ? barList(timed.map(it => ({
        label: it.name, value: results[it.key].latency_ms, color: tones[results[it.key].status] || 'var(--chart-1)', tipLabel: 'yanıt süresi' })), { format: v => `${num(v, 0)} ms` }) : '<p class="muted">Süre ölçülemedi.</p>' });
  };

  const draw = () => {
    summary();
    GROUPS.forEach((g, gi) => {
      const grid = root.querySelector(`[data-group="${gi}"]`);
      grid.innerHTML = g.items.map(it => itemCard(it, results[it.key])).join('');
    });
    root.querySelectorAll('[data-toggle]').forEach(t => t.addEventListener('change', () => {
      setModuleEnabled(t.dataset.toggle, t.checked);
      toast(`${t.checked ? 'Açıldı' : 'Kapatıldı'}: arayüzdeki ilgili seçenekler güncellendi.`);
      draw();
    }));
    root.querySelectorAll('[data-test]').forEach(b => b.addEventListener('click', () => run(b.dataset.test)));
    root.querySelectorAll('[data-import]').forEach(b => b.addEventListener('click', () => openImport(b.dataset.import)));
  };

  async function run(only = null) {
    (only ? [only] : GROUPS.flatMap(g => g.items.map(i => i.key))).forEach(k => { delete results[k]; });
    draw();
    try {
      const data = await api(`/api/v1/integrations/health${only ? `?only=${only}` : ''}`);
      if (!ctx.isCurrent()) return;
      Object.assign(results, data.integrations);
      root.querySelector('#checked-at').textContent = `Son kontrol: ${data.checked_at}`;
    } catch (err) { toast(err.message, 'error'); }
    draw();
  }
  root.querySelector('#test-all').addEventListener('click', () => run());
  run();
}

// Ortak yardımcılar: API istemcisi, biçimlendirme, güvenli HTML, Markdown, bildirim, modal ve SVG grafikler

export async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: options.body && !(options.body instanceof Blob) ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (res.status === 401 && data && data.auth_required) {
    // Oturum düşmüşse uygulama kabuğu giriş ekranını gösterir
    window.dispatchEvent(new CustomEvent('auth:required'));
  }
  if (!res.ok) {
    throw new Error((data && data.message) || `İstek başarısız oldu (HTTP ${res.status})`);
  }
  return data;
}

const cache = new Map();
export function cached(path) {
  if (!cache.has(path)) {
    cache.set(path, api(path).catch(err => { cache.delete(path); throw err; }));
  }
  return cache.get(path);
}
export function invalidateCache() { cache.clear(); }

// ---------- Biçimlendirme ----------
const nf0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
export const tl = v => `${nf0.format(Math.round(Number(v) || 0))} TL`;
export const num = (v, d = 0) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(v) || 0);
export const pct = (v, d = 1) => `%${num(v, d)}`;
export function duration(sec) {
  if ((Number(sec) || 0) < 60) return `${Math.round(Number(sec) || 0)} sn`;
  const totalMin = Math.round((Number(sec) || 0) / 60);
  if (totalMin < 120) return `${totalMin} dk`;
  return `${Math.floor(totalMin / 60)} sa ${totalMin % 60} dk`;
}
export function timestamp(sec) {
  sec = Math.floor(Number(sec) || 0);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
export function date(value) {
  if (!value) return '';
  const d = new Date(String(value).replace(' ', 'T'));
  return isNaN(d) ? value : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function highlight(text, query) {
  const safe = esc(text);
  if (!query) return safe;
  const q = esc(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp(`(${q})`, 'gi'), '<mark>$1</mark>');
}

export const SOURCE_LABELS = {
  real_recording: ['Gerçek kayıt', 'badge-success'],
  case_scenario: ['Örnek senaryo', 'badge-neutral'],
  live_ingest: ['Yeni eklenen', 'badge-primary'],
};
export function sourceBadge(type) {
  const [label, cls] = SOURCE_LABELS[type] || ['Kayıt', 'badge-neutral'];
  return `<span class="badge ${cls}">${label}</span>`;
}
export function riskBadge(level) {
  const cls = level === 'Kritik Risk' ? 'badge-danger' : level === 'Orta Risk' ? 'badge-warning' : 'badge-success';
  return `<span class="badge badge-dot ${cls}">${esc(level)}</span>`;
}

// ---------- Güvenli Markdown ----------
function inlineMd(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[Kaynak (\d+)\]/g, '<span class="badge badge-primary">Kaynak $1</span>');
}
export function markdown(text) {
  const lines = String(text || '').split('\n');
  let html = '', list = null;
  const closeList = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { closeList(); continue; }
    let m;
    if ((m = line.match(/^#{1,6}\s+(.*)$/))) { closeList(); html += `<h4>${inlineMd(m[1])}</h4>`; continue; }
    if (/^(-{3,}|\*{3,})$/.test(line)) { closeList(); html += '<div class="divider"></div>'; continue; }
    if ((m = line.match(/^[-*•]\s+(.*)$/))) { if (list !== 'ul') { closeList(); html += '<ul>'; list = 'ul'; } html += `<li>${inlineMd(m[1])}</li>`; continue; }
    if ((m = line.match(/^\d+[.)]\s+(.*)$/))) { if (list !== 'ol') { closeList(); html += '<ol>'; list = 'ol'; } html += `<li>${inlineMd(m[1])}</li>`; continue; }
    if ((m = line.match(/^>\s?(.*)$/))) { closeList(); html += `<blockquote>${inlineMd(m[1])}</blockquote>`; continue; }
    closeList();
    html += `<p>${inlineMd(line)}</p>`;
  }
  closeList();
  return html;
}

// ---------- Bildirim ----------
export function toast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'error' : ''}`;
  el.textContent = message;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

// ---------- Modal ----------
const overlay = () => document.getElementById('overlay');
let lastFocus = null;
let openLayer = null;

function show(el) {
  lastFocus = document.activeElement;
  overlay().hidden = false;
  el.hidden = false;
  requestAnimationFrame(() => { overlay().classList.add('open'); el.classList.add('open'); });
  openLayer = el;
  const focusTarget = el.querySelector('[data-autofocus]') || el.querySelector('[data-close]');
  setTimeout(() => focusTarget && focusTarget.focus(), 60);
}
export function closeLayer() {
  if (!openLayer) return;
  const el = openLayer;
  openLayer = null;
  el.classList.remove('open');
  overlay().classList.remove('open');
  setTimeout(() => { el.hidden = true; overlay().hidden = true; }, 220);
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
export function openModal({ title = '', subtitle = '', body = '', footer = '' }) {
  const m = document.getElementById('modal');
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-subtitle').textContent = subtitle;
  document.getElementById('modal-body').innerHTML = body;
  document.getElementById('modal-footer').innerHTML = footer;
  show(m);
  return m;
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLayer(); });
document.addEventListener('click', e => {
  if (e.target.closest('[data-close]') || e.target.id === 'overlay') closeLayer();
});

// ---------- Modül tercihleri (Entegrasyon Merkezi) ----------
const MODULE_DEFAULTS = { groq: true, openrouter: true, ollama: true, whisper: true, google_meet: true, ms_teams: true, jira: true, neo4j: true };
// Sunucunun bildirdiği hazır motorlar: kurulmamış bir yapay zeka ya da ses motoru arayüzde seçenek olarak görünmez
let caps = null;
export function setCapabilities(value) { caps = value; }
export function capabilities() { return caps; }
export function sttEngine() { return caps ? caps.speech_to_text : 'local'; }

export function moduleEnabled(key) {
  if (caps && caps.providers && key in caps.providers && !caps.providers[key]) return false;
  if (caps && key === 'whisper' && !caps.speech_to_text) return false;
  try {
    const saved = JSON.parse(localStorage.getItem('godmode_modules') || '{}');
    return key in saved ? !!saved[key] : MODULE_DEFAULTS[key] !== false;
  } catch (e) { return true; }
}
export function setModuleEnabled(key, value) {
  try {
    const saved = JSON.parse(localStorage.getItem('godmode_modules') || '{}');
    saved[key] = !!value;
    localStorage.setItem('godmode_modules', JSON.stringify(saved));
  } catch (e) { /* tarayıcı depolaması kapalıysa tercih yalnızca bu oturumda geçerlidir */ }
}

// ---------- Ortak bileşenler ----------
export function pageHeader({ eyebrow = '', title, description = '', actions = '' }) {
  return `<div class="page-header">
    <div>${eyebrow ? `<div class="eyebrow">${esc(eyebrow)}</div>` : ''}<h1>${esc(title)}</h1>${description ? `<p>${description}</p>` : ''}</div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ''}
  </div>`;
}
export function card({ title = '', subtitle = '', body = '', actions = '', flush = false, footer = '', cls = '' }) {
  return `<section class="card ${cls}">
    ${title ? `<div class="card-header"><div><h2>${esc(title)}</h2>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${actions ? `<div class="row">${actions}</div>` : ''}</div>` : ''}
    <div class="card-body ${flush ? 'flush' : ''}">${body}</div>
    ${footer ? `<div class="card-footer">${footer}</div>` : ''}
  </section>`;
}
export function kpi({ label, value, sub = '', tone = '' }) {
  return `<section class="card kpi"><div class="kpi-label">${esc(label)}</div><div class="kpi-value ${tone}">${value}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ''}</section>`;
}
export function table({ columns, rows, empty = 'Kayıt bulunamadı.', rowAttrs = () => '' }) {
  if (!rows.length) return `<div class="empty">${esc(empty)}</div>`;
  return `<div class="table-wrap"><table class="table">
    <thead><tr>${columns.map(c => `<th class="${c.num ? 'num' : ''}" scope="col">${esc(c.label)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r, i) => `<tr ${rowAttrs(r, i)}>${columns.map(c => `<td class="${c.num ? 'num' : ''}">${c.render ? c.render(r, i) : esc(r[c.key])}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}
export function loading(lines = 3) {
  return `<div class="stack">${Array.from({ length: lines }, () => '<div class="skeleton" style="height:92px"></div>').join('')}</div>`;
}
export function errorState(err) {
  return `<div class="callout danger"><div><div class="callout-title">Veri yüklenemedi</div>${esc(err.message || err)}</div></div>`;
}

// Grafikler charts.js modülündedir (etkileşimli SVG ve ortak ipucu katmanı).

export const ICONS = {
  overview: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  manager: '<path d="M3 21h18M5 21V8l7-5 7 5v13"/><path d="M9 21v-6h6v6"/>',
  risk: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  connections: '<path d="M9 2v6M15 2v6M7 8h10v4a5 5 0 0 1-10 0z"/><path d="M12 17v5"/>',
  howitworks: '<path d="M4 6h16M4 12h10M4 18h7"/><circle cx="18" cy="16" r="3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  meetings: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  board: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  clevel: '<path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  hr: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a7 7 0 0 1 14 0v1M17 11l2 2 4-4"/>',
  teamlead: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  graph: '<circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M7.3 7.2 10.5 16M16.7 7.2 13.5 16M7.5 6h9"/>',
  lab: '<path d="M9 3h6M10 3v6L4.5 19A1.5 1.5 0 0 0 5.8 21h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path d="M7 15h10"/>',
  assistant: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/>',
  integrations: '<path d="M9 2v6M15 2v6M7 8h10v4a5 5 0 0 1-10 0z"/><path d="M12 17v5"/>',
  about: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-5M12 8h.01"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
};
export const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

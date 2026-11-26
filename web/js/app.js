// Uygulama kabuğu: menü, adres çubuğuna bağlı sayfa geçişi, tema, toplantılarda arama ve sistem durumu
import { api, esc, icon, errorState, loading, invalidateCache, toast } from './core.js';
import { meetingLink } from './brief.js';
import { renderLogin, initials } from './login.js';
import { currentUser, setCurrentUser } from './session.js';
import { initPusula, resetPusula } from './pusula.js';
import { initTour, endTour } from './tour.js';
import { setCapabilities } from './core.js';
import settings from './views/settings.js';
import overview from './views/overview.js';
import meetings from './views/meetings.js';
import manager from './views/manager.js';
import hr from './views/hr.js';
import teamlead from './views/teamlead.js';
import lab from './views/lab.js';
import risk from './views/risk.js';
import graph from './views/graph.js';
import assistant from './views/assistant.js';
import connections from './views/connections.js';
import howitworks from './views/howitworks.js';
import about from './views/about.js';

const ROUTES = [
  { group: 'Başlangıç', items: [
    { id: 'overview', label: 'Genel Bakış', view: overview },
    { id: 'meetings', label: 'Toplantılar ve Raporlar', view: meetings },
  ] },
  { group: 'Toplantı Sonrası Karar', items: [
    { id: 'manager', label: 'Yönetici Kararları', view: manager },
    { id: 'hr', label: 'İK Mülakat Kararı', view: hr },
    { id: 'teamlead', label: 'Ekip Lideri Görevleri', view: teamlead },
  ] },
  { group: 'Karar Modelleri', items: [
    { id: 'lab', label: 'Kriter ve Önceliklendirme', view: lab },
    { id: 'risk', label: 'Risk ve Finansal Etki', view: risk },
    { id: 'graph', label: 'Bilgi Grafiği', view: graph },
    { id: 'assistant', label: 'Karar Asistanı', view: assistant },
  ] },
  { group: 'Sistem', items: [
    { id: 'connections', label: 'Bağlantılar', view: connections },
    { id: 'howitworks', label: 'Nasıl Çalışır?', view: howitworks },
    { id: 'about', label: 'Hakkında', view: about },
  ] },
];
const ICON_FOR = { meetings: 'meetings', hr: 'hr', teamlead: 'teamlead', lab: 'lab', graph: 'graph', assistant: 'assistant', about: 'about' };
// Menüde görünmeyen, profil menüsünden açılan sayfalar
const HIDDEN_ROUTES = [{ id: 'settings', label: 'Profil ve Ayarlar', view: settings }];
const ALL = [...ROUTES.flatMap(g => g.items), ...HIDDEN_ROUTES];
const content = document.getElementById('content');
const sidebar = document.getElementById('sidebar');
const menuToggle = document.getElementById('menu-toggle');

function renderNav() {
  document.getElementById('nav').innerHTML = ROUTES.map(g => `
    <div class="nav-group"><div class="nav-label">${esc(g.group)}</div>
      ${g.items.map(i => `<a class="nav-item" href="#/${i.id}" data-route="${i.id}">${icon(ICON_FOR[i.id] || i.id)}<span>${esc(i.label)}</span></a>`).join('')}
    </div>`).join('');
}

let renderToken = 0;
async function route() {
  if (!currentUser()) return;
  const [id, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  const target = ALL.find(r => r.id === id) || ALL[0];
  document.querySelectorAll('.nav-item').forEach(a => a.setAttribute('aria-current', a.dataset.route === target.id ? 'page' : 'false'));
  document.title = `${target.label} : GodMode AI`;
  sidebar.classList.remove('open');
  menuToggle.setAttribute('aria-expanded', 'false');
  const token = ++renderToken;
  content.innerHTML = loading(3);
  window.scrollTo(0, 0);
  try {
    await target.view(content, { params: rest, isCurrent: () => token === renderToken });
  } catch (err) {
    if (token === renderToken) content.innerHTML = errorState(err);
    console.error(err);
  }
}

// ---------- Tema ----------
function applyTheme(theme) {
  if (theme) document.documentElement.setAttribute('data-theme', theme);
  else document.documentElement.removeAttribute('data-theme');
}
try { applyTheme(localStorage.getItem('godmode_theme')); } catch (e) { /* tarayıcı depolaması kapalı olabilir */ }
document.getElementById('theme-toggle').addEventListener('click', () => {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
    || (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
  const next = isDark ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem('godmode_theme', next); } catch (e) { /* yok say */ }
});

// ---------- Mobil menü ----------
menuToggle.addEventListener('click', () => {
  const open = !sidebar.classList.contains('open');
  sidebar.classList.toggle('open', open);
  menuToggle.setAttribute('aria-expanded', String(open));
});

// ---------- Toplantılarda arama ----------
const searchInput = document.getElementById('global-search');
const searchResults = document.getElementById('search-results');
let searchTimer = null;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = searchInput.value.trim();
  if (q.length < 2) { searchResults.hidden = true; return; }
  searchTimer = setTimeout(async () => {
    try {
      const data = await api(`/api/v1/search?q=${encodeURIComponent(q)}&k=8`);
      searchResults.innerHTML = data.hits.length
        ? data.hits.map(h => `<a class="search-hit" role="option" href="${meetingLink(h.meeting_id, h.start_time)}">
            <div class="search-hit-meta">${esc(h.meeting_title)} : ${esc(h.speaker)} : ${h.timestamp}</div>
            <div class="search-hit-text">${esc(h.text)}</div></a>`).join('')
        : '<div class="empty">Bu ifadeyle eşleşen bir konuşma bulunamadı.</div>';
      searchResults.hidden = false;
    } catch (err) { searchResults.hidden = true; }
  }, 220);
});
searchResults.addEventListener('click', () => { searchResults.hidden = true; searchInput.value = ''; });
searchInput.addEventListener('keydown', e => { if (e.key === 'Escape') { searchResults.hidden = true; searchInput.blur(); } });
document.addEventListener('click', e => { if (!e.target.closest('.search')) searchResults.hidden = true; });
document.addEventListener('keydown', e => {
  if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) { e.preventDefault(); searchInput.focus(); }
});

// ---------- Sistem durumu ----------
async function refreshStatus() {
  const pill = document.getElementById('system-status');
  try {
    const h = await api('/api/v1/health');
    pill.innerHTML = `<span class="status-dot ok"></span><span class="label">Sistem çalışıyor</span>`;
    pill.title = `${h.indexed_segments.toLocaleString('tr-TR')} konuşma parçası aranabilir`;
  } catch (e) {
    pill.innerHTML = '<span class="status-dot warn"></span><span class="label">Sunucuya ulaşılamıyor</span>';
  }
}

// ---------- Oturum ----------
const appEl = document.getElementById('app');
const loginEl = document.getElementById('login-screen');
const userButton = document.getElementById('user-button');
const userDropdown = document.getElementById('user-dropdown');

function showLogin(hasUsers = true) {
  setCurrentUser(null);
  invalidateCache();
  resetPusula();
  endTour(false);
  appEl.hidden = true;
  loginEl.hidden = false;
  document.title = 'Giriş : GodMode AI';
  renderLogin(loginEl, { hasUsers, onSuccess: enterApp });
}

function enterApp(user) {
  setCurrentUser(user);
  document.getElementById('user-avatar').innerHTML = initials(user.full_name);
  document.getElementById('user-name').textContent = user.full_name;
  document.getElementById('user-fullname').textContent = user.full_name;
  document.getElementById('user-role').textContent = `${user.username} : ${user.role_label}`;
  loginEl.hidden = true;
  loginEl.innerHTML = '';
  appEl.hidden = false;
  // Hazır motorlar öğrenildikten sonra sayfa çizilir; böylece yalnızca çalışan seçenekler görünür
  api('/api/v1/runtime').then(setCapabilities, () => {}).finally(route);
  refreshStatus();
  initPusula();
  initTour();
}

function closeUserMenu() {
  userDropdown.hidden = true;
  userButton.setAttribute('aria-expanded', 'false');
}
userButton.addEventListener('click', e => {
  e.stopPropagation();
  const open = userDropdown.hidden;
  userDropdown.hidden = !open;
  userButton.setAttribute('aria-expanded', String(open));
});
userDropdown.addEventListener('click', closeUserMenu);
document.addEventListener('click', e => { if (!e.target.closest('.user-menu')) closeUserMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeUserMenu(); });

document.getElementById('logout-button').addEventListener('click', async () => {
  try { await api('/api/v1/auth/logout', { method: 'POST' }); } catch (e) { /* oturum zaten kapanmış olabilir */ }
  showLogin(true);
});

window.addEventListener('auth:required', () => {
  if (currentUser()) toast('Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.', 'error');
  if (!loginEl.hidden) return;
  showLogin(true);
});

async function boot() {
  renderNav();
  window.addEventListener('hashchange', route);
  const res = await fetch('/api/v1/auth/me', { headers: { Accept: 'application/json' } });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.user) enterApp(data.user);
  else showLogin(data.has_users !== false);
}
boot();

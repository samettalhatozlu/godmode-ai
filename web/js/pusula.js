// Pusula: her sayfada sağ altta duran karar asistanı. Soruları toplantı kayıtlarında arar, karar modellerinin
// sonuçlarını ekler ve yanıtını kaynak göstererek verir. Groq kotası dolarsa sunucu otomatik olarak OpenRouter'a geçer.
import { api, esc, markdown, icon } from './core.js';
import { meetingLink } from './brief.js';

const STORAGE_KEY = 'pusula_thread';
const SUGGESTIONS = [
  'TÜYİD panellerinde yapay zeka hakkında ne konuşuldu?',
  'Aday İsmail için işe alım önerisi nedir?',
  'Gecikme riski en yüksek görevler hangileri?',
];

let thread = [];
let busy = false;

function loadThread() {
  try { thread = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]'); } catch (e) { thread = []; }
}
function saveThread() {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(thread.slice(-30))); } catch (e) { /* depolama kapalı olabilir */ }
}

// Yanıtın bakış açısı bulunulan sayfaya göre seçilir (yönetici, İK, ekip lideri)
const ROUTE_PERSONAS = { manager: 'manager', hr: 'hr', teamlead: 'teamlead' };
function currentPersona() {
  return ROUTE_PERSONAS[(location.hash.match(/^#\/([a-z]+)/) || [])[1]] || 'general';
}

// Kullanıcı bir toplantı sayfasındaysa sorular o toplantı kapsamında yanıtlanır
function currentMeetingId() {
  const m = location.hash.match(/^#\/meetings\/(\d+)/);
  return m ? Number(m[1]) : null;
}

function messageHtml(m) {
  if (m.role === 'user') return `<div class="pusula-msg pusula-user">${esc(m.text)}</div>`;
  if (m.pending) return '<div class="pusula-msg pusula-bot" aria-label="Yanıt hazırlanıyor"><div class="typing"><span></span><span></span><span></span></div></div>';
  if (m.error) return `<div class="pusula-msg pusula-bot pusula-error">${esc(m.error)}</div>`;
  const cites = (m.citations || []).slice(0, 3);
  return `<div class="pusula-msg pusula-bot">
    <div class="prose">${markdown(m.answer)}</div>
    ${cites.length ? `<div class="pusula-cites">${cites.map((c, k) => `<a href="${meetingLink(c.meeting_id, c.start_time)}">Kaynak ${k + 1}: ${esc(c.meeting_title)} (${esc(c.timestamp)})</a>`).join('')}</div>` : ''}
    <div class="pusula-meta">${esc(m.model_label || '')}${m.fallback_reason && m.provider !== 'local' ? ' : otomatik geçiş yapıldı' : ''}</div>
  </div>`;
}

export function initPusula() {
  const root = document.getElementById('pusula');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';
  loadThread();

  root.innerHTML = `
    <section class="pusula-panel" id="pusula-panel" role="dialog" aria-modal="false" aria-labelledby="pusula-title" hidden>
      <header class="pusula-head">
        <div class="pusula-identity"><span class="pusula-mark" aria-hidden="true">${icon('compass')}</span>
          <div><h2 id="pusula-title">Pusula</h2><p>GodMode AI karar asistanı</p></div></div>
        <div class="row">
          <a class="btn btn-ghost btn-icon btn-sm" href="#/assistant" title="Tam ekranda aç" aria-label="Karar asistanını tam ekranda aç">${icon('expand')}</a>
          <button class="btn btn-ghost btn-icon btn-sm" id="pusula-clear" title="Konuşmayı temizle" aria-label="Konuşmayı temizle">${icon('trash')}</button>
          <button class="btn btn-ghost btn-icon btn-sm" id="pusula-close" aria-label="Pusula'yı kapat">${icon('close')}</button>
        </div>
      </header>
      <div class="pusula-thread" id="pusula-thread" aria-live="polite"></div>
      <div class="pusula-scope" id="pusula-scope" hidden></div>
      <form class="pusula-composer" id="pusula-form">
        <label for="pusula-input" class="sr-only">Sorunuz</label>
        <textarea id="pusula-input" rows="1" placeholder="Bir soru sorun"></textarea>
        <button class="btn btn-primary btn-icon" type="submit" id="pusula-send" aria-label="Gönder">${icon('send')}</button>
      </form>
    </section>
    <button class="pusula-launcher" id="pusula-launcher" aria-controls="pusula-panel" aria-expanded="false" title="Pusula : karar asistanı">
      <span class="pusula-launcher-icon open">${icon('compass')}</span><span class="pusula-launcher-icon close">${icon('close')}</span>
      <span class="sr-only">Pusula karar asistanını aç</span>
    </button>`;

  const panel = root.querySelector('#pusula-panel');
  const launcher = root.querySelector('#pusula-launcher');
  const threadEl = root.querySelector('#pusula-thread');
  const input = root.querySelector('#pusula-input');
  const scopeEl = root.querySelector('#pusula-scope');

  function draw() {
    threadEl.innerHTML = thread.length ? thread.map(messageHtml).join('') : `
      <div class="pusula-msg pusula-bot"><p><strong>Merhaba, ben Pusula.</strong> Toplantılar, mülakatlar ve kararlar hakkında sorularınızı yanıtlarım. Yanıtlarımı toplantı kayıtlarına ve karar modellerinin sonuçlarına dayandırırım.</p></div>
      <div class="pusula-suggestions">${SUGGESTIONS.map((s, i) => `<button type="button" data-suggest="${i}">${esc(s)}</button>`).join('')}</div>`;
    threadEl.querySelectorAll('[data-suggest]').forEach(b => b.addEventListener('click', () => ask(SUGGESTIONS[Number(b.dataset.suggest)])));
    threadEl.scrollTop = threadEl.scrollHeight;
  }

  function updateScope() {
    const id = currentMeetingId();
    scopeEl.hidden = !id;
    if (id) scopeEl.textContent = `Bu toplantı hakkında soruyorsunuz (Toplantı #${id})`;
  }

  function setOpen(open) {
    panel.hidden = !open;
    root.classList.toggle('open', open);
    launcher.setAttribute('aria-expanded', String(open));
    if (open) { updateScope(); draw(); setTimeout(() => input.focus(), 50); }
  }

  async function ask(text) {
    text = (text || '').trim();
    if (!text || busy) return;
    busy = true;
    thread.push({ role: 'user', text });
    const pending = { role: 'assistant', pending: true };
    thread.push(pending);
    draw();
    try {
      const res = await api('/api/v1/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text, provider: 'groq', persona: currentPersona(), meeting_id: currentMeetingId() }),
      });
      Object.assign(pending, res, { pending: false });
    } catch (err) {
      Object.assign(pending, { pending: false, error: err.message });
    }
    busy = false;
    saveThread();
    draw();
  }

  launcher.addEventListener('click', () => setOpen(panel.hidden));
  root.querySelector('#pusula-close').addEventListener('click', () => { setOpen(false); launcher.focus(); });
  root.querySelector('#pusula-clear').addEventListener('click', () => { thread = []; saveThread(); draw(); });
  root.querySelector('#pusula-form').addEventListener('submit', e => { e.preventDefault(); const t = input.value; input.value = ''; ask(t); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); root.querySelector('#pusula-form').requestSubmit(); } });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') { setOpen(false); launcher.focus(); } });
  onRouteChange = () => {
    // Tam ekran asistan sayfasında balon gizlenir
    root.hidden = location.hash.startsWith('#/assistant');
    if (!panel.hidden) updateScope();
  };
  onRouteChange();
}

let onRouteChange = null;
window.addEventListener('hashchange', () => { if (onRouteChange) onRouteChange(); });

// Çıkışta konuşma silinir; bir sonraki girişte balon baştan kurulur
export function resetPusula() {
  thread = [];
  busy = false;
  try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) { /* yok say */ }
  const root = document.getElementById('pusula');
  onRouteChange = null;
  if (root) { root.innerHTML = ''; root.classList.remove('open'); delete root.dataset.ready; }
}

// Karar Asistanı: toplantı konuşmalarında arama yapar, karar modellerinin sonuçlarını ekler ve seçilen yapay zekayla yanıtlar
import { api, cached, esc, card, pageHeader, markdown, toast, icon, moduleEnabled, num } from '../core.js';
import { meetingLink } from '../brief.js';
import { barList } from '../charts.js';

const PROVIDERS = [
  { id: 'groq', module: 'groq', label: 'Groq (bulut, hızlı)', note: 'Groq modeli sınıra takılırsa Groq\'un diğer modeline, o da doluysa OpenRouter ücretsiz modellerine otomatik geçilir.' },
  { id: 'openrouter', module: 'openrouter', label: 'OpenRouter (ücretsiz modeller)', note: 'Seçilen model yoğunsa sıradaki ücretsiz model denenir.' },
  { id: 'ollama', module: 'ollama', label: 'Ollama (bu bilgisayarda)', note: 'Model şirket içinde çalışır; veri dışarı çıkmaz ve buluta asla geçilmez. Daha yavaştır.' },
  { id: 'local', module: null, label: 'Yapay zekasız hızlı yanıt', note: 'Toplantı cümleleri ve karar modellerinin sonuçlarından derlenir.' },
];
const PERSONAS = [['general', 'Genel'], ['manager', 'Yönetici'], ['hr', 'İnsan kaynakları'], ['teamlead', 'Ekip lideri']];
const PRESETS = [
  'TÜYİD panellerinde yapay zeka yatırımları hakkında neler konuşuldu?',
  'Aday İsmail mülakatta hangi teknik konularda güçlü göründü?',
  'Önerilen kararlar uygulanırsa ne kadar kayıp önlenir ve bu tahmin ne kadar güvenilir?',
  'Hangi görevlerin gecikme riski yüksek ve ne yapılmalı?',
  'Altyapı yatırımlarında neden ilk sırada Redis önbellek katmanı var?',
];
const thread = [];

function messageHtml(m, i) {
  if (m.role === 'user') return `<div class="msg msg-user">${esc(m.text)}</div>`;
  if (m.pending) return '<div class="msg msg-assistant" aria-label="Yanıt hazırlanıyor"><div class="typing"><span></span><span></span><span></span></div></div>';
  if (m.error) return `<div class="msg msg-assistant"><div class="callout danger">${esc(m.error)}</div></div>`;
  return `<div class="msg msg-assistant">
    <div class="prose">${markdown(m.answer)}</div>
    ${m.fallback_reason ? `<div class="callout warning mt-16 text-sm"><div>${m.provider === 'local'
      ? `Hiçbir yapay zekaya ulaşılamadı; yanıt toplantı cümleleri ve model sonuçlarından derlendi. <span class="muted">(${esc(m.fallback_reason)})</span>`
      : esc(m.fallback_reason)}</div></div>` : ''}
    ${m.citations && m.citations.length > 1 ? `<details class="mt-16"><summary class="text-sm" style="cursor:pointer">Kaynakların soruyla ilgisi (BM25 puanı)</summary><div class="mt-16">${barList(m.citations.map((c, k) => ({
      label: `Kaynak ${k + 1} : ${c.meeting_title.split(' : ')[0]} ${c.timestamp}`, value: c.score || 0, color: 'var(--chart-1)', tipLabel: 'BM25 ilgililik puanı' })), { format: v => num(v, 2) })}</div></details>` : ''}
    ${m.citations && m.citations.length ? `<div class="citations">${m.citations.map((c, k) => `<a class="citation" href="${meetingLink(c.meeting_id, c.start_time)}">
      <strong>Kaynak ${k + 1} : ${esc(c.meeting_title)}</strong> : ${esc(c.speaker)} : ${esc(c.timestamp)}<br>${esc(c.text)}</a>`).join('')}</div>` : ''}
    <div class="msg-meta"><span>${esc(m.model_label)}</span><span>${(m.latency_ms / 1000).toFixed(1)} sn</span>
      <button class="btn btn-ghost btn-sm" data-copy="${i}">${icon('copy')} Kopyala</button></div>
  </div>`;
}

export default async function assistantView(root, ctx) {
  const { meetings } = await cached('/api/v1/meetings');
  if (!ctx.isCurrent()) return;
  const scopeId = ctx.params[0] ? Number(ctx.params[0]) : '';
  const providers = PROVIDERS.filter(p => !p.module || moduleEnabled(p.module));

  root.innerHTML = pageHeader({
    eyebrow: 'Karar modelleri',
    title: 'Karar Asistanı',
    description: 'Toplantılar hakkında soru sorun. Asistan önce tüm toplantı konuşmalarında ilgili cümleleri bulur, karar modellerinin güncel sonuçlarını ekler ve yanıtını bu kaynaklara dayandırır. Kaynaklara tıklayarak kaydın ilgili anına gidebilirsiniz.',
  }) + `
  <div class="chat-layout">
    <section class="card chat-card">
      <div class="chat-thread" id="thread" aria-live="polite"></div>
      <form class="chat-composer" id="composer">
        <label for="question" class="sr-only">Sorunuz</label>
        <textarea class="textarea" id="question" rows="1" placeholder="Sorunuzu yazın. Göndermek için Enter, yeni satır için Shift + Enter"></textarea>
        <button class="btn btn-primary" type="submit" id="send">${icon('send')} Gönder</button>
      </form>
    </section>
    <div class="stack">
      ${card({ title: 'Ayarlar', body: `<div class="stack">
        <div class="field"><label for="provider">Yapay zeka</label><select class="select" id="provider">${providers.map(p => `<option value="${p.id}">${p.label}</option>`).join('')}</select><span class="hint" id="provider-note"></span></div>
        <div class="field" id="model-field" hidden><label for="or-model">Ücretsiz model</label><select class="select" id="or-model"></select></div>
        <div class="field"><label for="persona">Rolünüz</label><select class="select" id="persona">${PERSONAS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
        <div class="field"><label for="scope">Hangi toplantılarda arasın?</label><select class="select" id="scope"><option value="">Tüm toplantılar</option>${meetings.map(m => `<option value="${m.id}" ${m.id === scopeId ? 'selected' : ''}>${esc(m.title)}</option>`).join('')}</select></div>
        <button class="btn btn-sm" id="clear">Konuşmayı temizle</button></div>` })}
      ${card({ title: 'Örnek sorular', body: `<div class="stack">${PRESETS.map((p, i) => `<button class="citation" data-preset="${i}">${esc(p)}</button>`).join('')}</div>` })}
    </div>
  </div>`;

  const threadEl = root.querySelector('#thread');
  const q = root.querySelector('#question');
  const providerSel = root.querySelector('#provider');
  const modelField = root.querySelector('#model-field');
  const modelSel = root.querySelector('#or-model');
  let modelsLoaded = false;

  async function onProviderChange() {
    root.querySelector('#provider-note').textContent = (PROVIDERS.find(p => p.id === providerSel.value) || {}).note || '';
    modelField.hidden = providerSel.value !== 'openrouter';
    if (providerSel.value === 'openrouter' && !modelsLoaded) {
      modelSel.innerHTML = '<option>Yükleniyor</option>';
      try {
        const { models } = await api('/api/v1/llm/openrouter-models');
        modelSel.innerHTML = models.map(m => `<option value="${esc(m.id)}">${esc(m.id)}</option>`).join('') || '<option value="">Model listesi alınamadı</option>';
        modelsLoaded = true;
      } catch (e) { modelSel.innerHTML = '<option value="">Model listesi alınamadı</option>'; }
    }
  }
  providerSel.addEventListener('change', onProviderChange);
  onProviderChange();

  function draw() {
    threadEl.innerHTML = thread.length ? thread.map(messageHtml).join('')
      : '<div class="empty">Henüz soru sorulmadı. Sağdaki örnek sorulardan birini seçebilir ya da kendi sorunuzu yazabilirsiniz.</div>';
    threadEl.scrollTop = threadEl.scrollHeight;
    threadEl.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(thread[Number(b.dataset.copy)].answer); toast('Yanıt panoya kopyalandı.'); }
      catch (e) { toast('Panoya erişim izni verilmedi.', 'error'); }
    }));
  }

  async function ask(text) {
    if (!text.trim()) return;
    thread.push({ role: 'user', text });
    const pending = { role: 'assistant', pending: true };
    thread.push(pending);
    draw();
    root.querySelector('#send').disabled = true;
    try {
      const res = await api('/api/v1/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text, provider: providerSel.value, persona: root.querySelector('#persona').value,
          meeting_id: root.querySelector('#scope').value || null, model: providerSel.value === 'openrouter' ? modelSel.value : undefined,
        }),
      });
      Object.assign(pending, res, { pending: false });
    } catch (err) {
      Object.assign(pending, { pending: false, error: err.message });
    }
    root.querySelector('#send').disabled = false;
    draw();
  }

  root.querySelector('#composer').addEventListener('submit', e => { e.preventDefault(); const t = q.value; q.value = ''; ask(t); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); root.querySelector('#composer').requestSubmit(); } });
  root.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => ask(PRESETS[Number(b.dataset.preset)])));
  root.querySelector('#clear').addEventListener('click', () => { thread.length = 0; draw(); });
  draw();
  q.focus();
}

// Toplantılar: arşiv listesi, toplantı karar raporu sayfası ve yeni toplantı ekleme (metin veya ses kaydı)
import {
  api, cached, invalidateCache, esc, card, table, pageHeader, sourceBadge, riskBadge, date, duration, timestamp,
  highlight, openModal, closeLayer, toast, icon, moduleEnabled, sttEngine, pct, tl, num,
} from '../core.js';
import { briefMeta, generateBrief, hrSection, managerSection, meetingFlow, meetingLink, teamSection } from '../brief.js';
import { barList, columns, donut, gauge } from '../charts.js';

// ---------- Toplantı karar raporu sayfası ----------

const SPEAKER_COLORS = ['var(--chart-1)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];

// Konuşma dengesi gerçek transkriptten hesaplanır: dört konuşmacıdan fazlası "Diğer" olarak toplanır
function participantsView(detail, segments) {
  const stats = [...detail.speaker_stats].sort((a, b) => b.talk_time_sec - a.talk_time_sec);
  const top = stats.slice(0, 4), rest = stats.slice(4);
  const groups = top.map((s, i) => ({ name: s.speaker, talk: s.talk_time_sec, segments: s.segments, color: SPEAKER_COLORS[i] }));
  if (rest.length) groups.push({ name: `Diğer ${rest.length} konuşmacı`, talk: rest.reduce((a, s) => a + s.talk_time_sec, 0), segments: rest.reduce((a, s) => a + s.segments, 0), color: 'var(--chart-2)' });
  const total = groups.reduce((a, g) => a + g.talk, 0) || 1;
  const groupOf = name => groups.find(g => g.name === name) || groups[groups.length - 1];
  // 5 dakikalık dilimlerde kimin ne kadar konuştuğu
  const end = Math.max(...segments.map(s => s.end_time), 60), bin = 300, n = Math.ceil(end / bin);
  const series = groups.map(g => ({ name: g.name, color: g.color, values: Array(n).fill(0) }));
  segments.forEach(s => {
    const g = series[groups.indexOf(groupOf(s.speaker))];
    if (g) g.values[Math.min(n - 1, Math.floor(s.start_time / bin))] += (s.end_time - s.start_time) / 60;
  });
  const note = detail.meeting?.source_type === 'real_recording' ? '<p class="muted text-sm" style="margin:0 0 12px">Konuşmacılar sesle ayrıştırılmadı; etiketler kural tabanlı rol tahminidir. Paylar bu nedenle yaklaşıktır.</p>' : '';
  return `${note}<div class="grid grid-2">
    <div>${donut({ parts: groups.map(g => ({ label: g.name, value: g.talk, color: g.color })), center: duration(total), sub: 'toplam konuşma' })}</div>
    <div>${barList(groups.map(g => ({ label: g.name, value: g.talk / total * 100, color: g.color, note: `${duration(g.talk)} : ${g.segments} konuşma parçası` })), { max: 100, format: v => pct(v) })}</div>
  </div>
  <div class="divider"></div>
  <h3 class="section-title">Konuşma yoğunluğu (5 dakikalık dilimler)</h3>
  ${columns({ labels: Array.from({ length: n }, (_, i) => `${i * 5}. dk`), series, stacked: true, width: 1000, height: 240, yFormat: v => `${num(v, 0)} dk`, valueFormat: v => `${num(v, 1)} dk`, hideZero: true, label: 'Konuşma yoğunluğu' })}`;
}

function caseAnalysisView(detail) {
  const a = detail.case_analyses;
  const blocks = [];
  if (a.clevel) {
    const r = a.clevel.result;
    blocks.push(`<h3 class="section-title">Yönetici özeti</h3><p class="finding-text">${esc(r.tldr || '')}</p>
      <ul class="list-plain mt-16">${(r.strategic_decisions || []).map(x => `<li><span>${esc(x)}</span></li>`).join('')}</ul>`);
  }
  if (a.teamlead) {
    blocks.push(`<h3 class="section-title mt-24">Ekip görevleri</h3>${table({
      columns: [{ label: 'Görev', key: 'title' }, { label: 'Sorumlu', key: 'assignee' }, { label: 'Termin', key: 'deadline' }],
      rows: a.teamlead.result.tasks || [] })}`);
  }
  return `<div class="callout warning"><div><div class="callout-title">Örnek senaryo</div>Bu toplantı, sistemin işleyişini göstermek için hazırlanmış kısa bir örnek senaryodur; analizi elle hazırlanmıştır. Gerçek kayıtların raporları yapay zeka ile transkriptten üretilir.</div></div>
    <div class="mt-16">${blocks.join('') || '<p class="muted">Analiz yok.</p>'}</div>`;
}

function generatePanel(meeting) {
  return `<div class="callout"><div style="flex:1">
    <div class="callout-title">Bu toplantı için henüz karar raporu yok</div>
    Yapay zeka transkripti okuyup yönetici, ekip lideri${meeting.is_interview ? ' ve İK' : ''} için kanıtlı bir rapor hazırlar. Uzun kayıtlarda birkaç dakika sürebilir.
    <div class="row mt-16">
      <select class="select" id="brief-provider" style="max-width:280px" aria-label="Yapay zeka sağlayıcısı">
        ${moduleEnabled('groq') ? '<option value="groq">Groq (bulut, hızlı)</option>' : ''}
        ${moduleEnabled('openrouter') ? '<option value="openrouter">OpenRouter (ücretsiz modeller)</option>' : ''}
        ${moduleEnabled('ollama') ? '<option value="ollama">Ollama (yerel, veri cihazda kalır)</option>' : ''}
      </select>
      <button class="btn btn-primary" id="brief-generate">Karar raporu üret</button>
      <span class="muted text-sm" id="brief-status"></span>
    </div></div></div>`;
}

async function meetingPage(root, ctx, meetingId) {
  const [detail, transcript] = await Promise.all([api(`/api/v1/meetings/${meetingId}`), cached(`/api/v1/meetings/${meetingId}/transcript`)]);
  if (!ctx.isCurrent()) return;
  const segments = transcript.segments || [];
  const m = detail.meeting;
  const record = detail.brief;
  const isInterview = m.id === 2 || /mülakat/i.test(m.title);
  const focusTime = ctx.params[1] === 't' ? Number(ctx.params[2]) : null;

  const tabs = [];
  if (record) {
    tabs.push(['manager', 'Yönetici']);
    if (isInterview && record.brief?.ik) tabs.push(['hr', 'İnsan Kaynakları']);
    tabs.push(['team', 'Ekip Lideri']);
  } else {
    tabs.push(['report', 'Karar Raporu']);
  }
  tabs.push(['transcript', 'Transkript'], ['speakers', 'Konuşma Dengesi']);
  if (detail.commitments.length) tabs.push(['commitments', 'Görev Riski']);
  const initial = focusTime != null ? 'transcript' : (isInterview && record?.brief?.ik ? 'hr' : tabs[0][0]);

  root.innerHTML = `
    <a class="back-link" href="#/meetings">${icon('arrow').replace('<svg', '<svg style="transform:rotate(180deg);width:14px;height:14px"')} Tüm toplantılar</a>
    <div class="meeting-head">
      <div><div class="eyebrow">Toplantı #${m.id} : Karar raporu</div><h1>${esc(m.title)}</h1>
        <p class="muted mt-16" style="max-width:820px">${esc(m.description || '')}</p>
        <div class="row mt-16">${sourceBadge(m.source_type)}<span class="badge badge-neutral">${esc(m.department)}</span>
          <span class="badge badge-neutral">${date(m.date)}</span><span class="badge badge-neutral">${duration(m.duration_sec)}</span>
          <span class="badge ${m.privacy_mode === 'local' ? 'badge-success' : 'badge-neutral'}">${m.privacy_mode === 'local' ? 'Yerel işlendi' : 'Bulutta işlenebilir'}</span></div>
      </div>
      <div class="row"><a class="btn" href="#/assistant/${m.id}">${icon('assistant')} Bu toplantıyı sor</a></div>
    </div>
    ${briefMeta(record)}
    ${segments.length ? `<div class="mt-16" data-tour="meeting-flow">${card({
      title: 'Toplantı akışı',
      subtitle: (record ? 'Kim ne zaman konuştu ve rapordaki kanıt alıntıları toplantının hangi anına ait? İşarete tıklayınca o an açılır.' : 'Kim ne zaman konuştu?') + (m.source_type === 'real_recording' ? ' Konuşmacılar sesle ayrıştırılmadı; etiketler kural tabanlı rol tahminidir.' : ''),
      body: meetingFlow({ meetingId: m.id, duration: m.duration_sec, segments, record }),
    })}</div>` : ''}
    <div class="tabs mt-16" role="tablist">${tabs.map(([k, l]) => `<button class="tab" role="tab" data-tab="${k}" aria-selected="${k === initial}">${l}</button>`).join('')}</div>
    <section class="card"><div class="card-body" id="tab-body"></div></section>`;

  const body = root.querySelector('#tab-body');
  async function show(key) {
    root.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === key)));
    if (key === 'manager') body.innerHTML = managerSection(record, m.id);
    if (key === 'team') body.innerHTML = teamSection(record, m.id);
    if (key === 'hr') body.innerHTML = hrSection(record, m.id);
    if (key === 'speakers') body.innerHTML = participantsView(detail, segments);
    if (key === 'commitments') {
      body.innerHTML = table({
        columns: [
          { label: 'Kod', render: c => `<code>${esc(c.commitment_code)}</code>` },
          { label: 'Sorumlu', render: c => `<div class="cell-title">${esc(c.owner_name)}</div><div class="muted">${esc(c.department)}</div>` },
          { label: 'Önerilen karar', key: 'business_decision_taken' },
          { label: 'Finansal etki', num: true, render: c => tl(c.estimated_financial_exposure_tl) },
        ], rows: detail.commitments,
      });
    }
    if (key === 'report') {
      body.innerHTML = (m.source_type === 'case_scenario' && Object.keys(detail.case_analyses).length ? caseAnalysisView(detail) + '<div class="divider"></div>' : '') + generatePanel({ ...m, is_interview: isInterview });
      const btn = body.querySelector('#brief-generate');
      if (btn) btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> Hazırlanıyor';
        try {
          await generateBrief(m.id, body.querySelector('#brief-provider').value, body.querySelector('#brief-status'));
          invalidateCache();
          toast('Karar raporu hazır.');
          meetingPage(root, ctx, meetingId);
        } catch (err) {
          btn.disabled = false;
          btn.textContent = 'Karar raporu üret';
        }
      });
    }
    if (key === 'transcript' && segments.length && segments.every(s => !s.text)) {
      // Kamuya açık videolardan alınan kayıtlarda konuşma metni telif hakları nedeniyle dağıtılmaz
      const video = (m.description || '').match(/youtube\.com\/watch\?v=([\w-]+)/);
      const url = video ? `https://www.youtube.com/watch?v=${video[1]}${focusTime != null ? `&t=${Math.floor(focusTime)}s` : ''}` : '';
      body.innerHTML = `<div class="callout"><div><div class="callout-title">Konuşma metni bu dağıtımda yer almıyor</div>
        Bu kayıt kamuya açık bir videodan alınmıştır; telif hakları nedeniyle tam transkript paylaşılmaz. Karar raporlarındaki kanıt alıntıları ve
        ${segments.length.toLocaleString('tr-TR')} konuşma parçasının zaman ve rol bilgisi korunmuştur.
        ${url ? `<div class="mt-16"><a class="btn btn-sm" href="${url}" target="_blank" rel="noopener">${focusTime != null ? `Videoda ${timestamp(focusTime)} anını aç` : 'Kaynak videoyu aç'}</a></div>` : ''}</div></div>`;
      return;
    }
    if (key === 'transcript') {
      body.innerHTML = `<div class="row" style="margin-bottom:12px">
          <input class="input" id="transcript-q" type="search" placeholder="Bu toplantıda ara" style="flex:1;min-width:200px" aria-label="Transkriptte ara">
          <span class="muted text-sm" id="transcript-count"></span></div>
        <div class="transcript" id="transcript-list"><div class="skeleton" style="height:240px"></div></div>`;
      const listEl = body.querySelector('#transcript-list');
      const countEl = body.querySelector('#transcript-count');
      const draw = q => {
        const ql = q.toLocaleLowerCase('tr');
        const rows = q ? segments.filter(s => s.text.toLocaleLowerCase('tr').includes(ql)) : segments;
        countEl.textContent = `${rows.length.toLocaleString('tr-TR')} / ${segments.length.toLocaleString('tr-TR')} parça`;
        listEl.innerHTML = rows.length ? rows.map(s => `<div class="segment" data-start="${s.start_time}">
            <div class="segment-time">${timestamp(s.start_time)}</div>
            <div><div class="segment-speaker">${esc(s.speaker)}</div><div class="segment-text">${highlight(s.text, q)}</div></div></div>`).join('')
          : '<div class="empty">Eşleşen konuşma yok.</div>';
      };
      draw('');
      body.querySelector('#transcript-q').addEventListener('input', e => draw(e.target.value.trim()));
      if (focusTime != null) {
        const all = [...listEl.querySelectorAll('.segment')];
        const target = all.reduce((best, el) => Math.abs(Number(el.dataset.start) - focusTime) < Math.abs(Number(best.dataset.start) - focusTime) ? el : best, all[0]);
        if (target) { target.classList.add('target'); target.scrollIntoView({ block: 'center' }); }
      }
    }
  }
  root.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => show(t.dataset.tab)));
  show(initial);
}

// ---------- Yeni toplantı ekleme ----------

const DEPARTMENTS = ['Üst Yönetim', 'Yönetim Kurulu', 'Yazılım Mühendisliği', 'İnsan Kaynakları', 'Finans', 'Bilgi Güvenliği', 'Ürün Yönetimi', 'Satış', 'Hukuk ve Uyum', 'Altyapı'];

export function openIngestModal() {
  const whisperOn = moduleEnabled('whisper');
  let whisperSegments = null, sourceFile = null, savedMeetingId = null;
  const modal = openModal({
    title: 'Yeni toplantı ekle',
    subtitle: 'Metin kaydedilmeden önce kişisel veriler gizlenir ve toplantıda verilen görevin gecikme riski hesaplanır.',
    body: `<div class="form-grid">
      <div class="field full"><label for="in-title">Toplantının adı</label><input class="input" id="in-title" data-autofocus placeholder="Örn. Sprint 26 planlama toplantısı"></div>
      <div class="field"><label for="in-dept">Departman</label><select class="select" id="in-dept">${DEPARTMENTS.map(d => `<option>${d}</option>`).join('')}</select></div>
      <div class="field"><label for="in-owner">Görevin sorumlusu</label><input class="input" id="in-owner" placeholder="Ad Soyad"></div>
      <div class="field"><label for="in-sp">İşin büyüklüğü (puan)</label><select class="select" id="in-sp">${[3, 5, 8, 13, 21].map(v => `<option ${v === 8 ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label for="in-deps">Başka ekiplere bağımlılık sayısı</label><input class="input" id="in-deps" type="number" min="0" max="10" value="1"></div>
      <div class="field"><label for="in-load">Sorumlunun iş yükü (%)</label><input class="input" id="in-load" type="number" min="0" max="100" value="75"></div>
      <div class="field"><label>&nbsp;</label><label class="checkbox"><input type="checkbox" id="in-anon" checked> Konuşmacı isimlerini gizle</label></div>
      <div class="field full">
        <label for="in-audio">Ses veya video kaydı (isteğe bağlı)</label>
        <div class="row"><input type="file" id="in-audio" accept="audio/*,video/*" ${whisperOn ? '' : 'disabled'} style="flex:1">
        <button class="btn btn-sm" id="in-transcribe" ${whisperOn ? '' : 'disabled'}>Kaydı yazıya dök</button></div>
        <span class="hint" id="in-audio-status">${whisperOn ? (sttEngine() === 'groq' ? 'Kayıt Groq Whisper ile bulutta yazıya dökülür; kişisel veriler kaydedilmeden önce gizlenir.' : 'Kayıt bu bilgisayarda yazıya dökülür, buluta gönderilmez.') : 'Ses yükleme Bağlantılar sayfasında kapatılmış.'}</span>
      </div>
      <div class="field full"><label for="in-text">Toplantı metni</label>
        <textarea class="textarea" id="in-text" placeholder="Her satırı Konuşmacı: Söylenen cümle biçiminde yazın"></textarea>
        <span class="hint">Kimlik numarası, telefon, IBAN ve e-posta bilgileri kayıttan önce otomatik gizlenir.</span></div>
    </div><div id="in-result" class="mt-16"></div>`,
    footer: `<button class="btn" data-close>Vazgeç</button><button class="btn btn-primary" id="in-submit">Kaydet</button>`,
  });
  const $ = s => modal.querySelector(s);

  $('#in-transcribe').addEventListener('click', async () => {
    const file = $('#in-audio').files[0];
    if (!file) { toast('Önce bir ses veya video dosyası seçin.', 'error'); return; }
    const btn = $('#in-transcribe');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Yazıya dökülüyor';
    $('#in-audio-status').textContent = `${file.name} yazıya dökülüyor. Uzun kayıtlarda birkaç dakika sürebilir.`;
    try {
      const res = await api('/api/v1/meetings/transcribe', { method: 'POST', body: file, headers: { 'X-File-Name': encodeURIComponent(file.name) } });
      whisperSegments = res.segments;
      sourceFile = res.source_file;
      $('#in-text').value = res.text;
      if (!$('#in-title').value) $('#in-title').value = file.name.replace(/\.[^.]+$/, '');
      $('#in-audio-status').textContent = `${duration(res.duration_sec)} kayıt ${res.elapsed_sec} saniyede ${res.engine_label || 'WhisperKit'} ile yazıya döküldü (${res.segments.length} parça).`;
    } catch (err) {
      $('#in-audio-status').textContent = err.message;
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Kaydı yazıya dök';
    }
  });
  $('#in-text').addEventListener('input', () => { whisperSegments = null; });

  $('#in-submit').addEventListener('click', async () => {
    if (savedMeetingId) { closeLayer(); location.hash = meetingLink(savedMeetingId); return; }
    const text = $('#in-text').value.trim();
    if (!text) { toast('Toplantı metni boş olamaz.', 'error'); $('#in-text').focus(); return; }
    const btn = $('#in-submit');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Kaydediliyor';
    try {
      const res = await api('/api/v1/meetings/ingest', {
        method: 'POST',
        body: JSON.stringify({
          title: $('#in-title').value.trim(), department: $('#in-dept').value, owner_name: $('#in-owner').value.trim(),
          story_points: Number($('#in-sp').value), cross_team_deps: Number($('#in-deps').value), owner_load_pct: Number($('#in-load').value),
          anonymize_speakers: $('#in-anon').checked, transcript_text: text, segments: whisperSegments, source_file: sourceFile, privacy_mode: 'local',
        }),
      });
      invalidateCache();
      savedMeetingId = res.meeting_id;
      const p = res.prediction || {};
      $('#in-result').innerHTML = `<div class="callout ${p.risk_level === 'Kritik Risk' ? 'danger' : p.risk_level === 'Orta Risk' ? 'warning' : 'success'}"><div>
        <div class="callout-title">Toplantı kaydedildi (#${res.meeting_id})</div>
        ${res.segments_count} konuşma parçası kaydedildi, ${res.kvkk_masked_items} kişisel veri gizlendi.
        Görevin gecikme olasılığı <strong>${pct(p.predicted_delay_prob_pct || 0)}</strong> ${riskBadge(p.risk_level || 'Düşük Risk')}<br>
        <strong>Öneri:</strong> ${esc(p.recommended_business_decision || '')}</div></div>`;
      btn.textContent = 'Toplantıyı aç ve rapor üret';
      btn.disabled = false;
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Kaydet';
    }
  });
}

// ---------- Toplantı listesi ----------

export default async function meetingsView(root, ctx) {
  if (ctx.params[0]) return meetingPage(root, ctx, Number(ctx.params[0]));
  const { meetings } = await cached('/api/v1/meetings');
  if (!ctx.isCurrent()) return;
  const state = { source: 'all', q: '' };
  const byId = [...meetings].sort((a, b) => a.id - b.id);
  root.innerHTML = pageHeader({
    eyebrow: 'Toplantılar',
    title: 'Toplantılar ve Karar Raporları',
    description: 'Her toplantının yazıya dökülmüş metnini ve yönetici, İK ve ekip lideri için hazırlanan karar raporunu buradan açabilirsiniz. Gerçek kayıtlar en üstte listelenir.',
    actions: `<button class="btn btn-primary" id="new-meeting">${icon('plus')} Yeni toplantı ekle</button>`,
  }) + `
    <div class="grid grid-3" style="margin-bottom:16px" data-tour="meetings-charts">
      ${card({ title: 'Kayıt türleri', subtitle: 'Gerçek kayıtlar ve işleyişi gösteren örnek senaryolar', body: donut({
        parts: [['real_recording', 'Gerçek kayıt', 'var(--chart-1)'], ['case_scenario', 'Örnek senaryo', 'var(--chart-2)'], ['live_ingest', 'Yeni eklenen', 'var(--chart-3)']]
          .map(([k, label, color]) => ({ label, color, value: meetings.filter(m => m.source_type === k).length })).filter(p => p.value),
        center: `${meetings.length}`, sub: 'toplantı', format: v => `${v} toplantı`, size: 140 }) })}
      ${card({ title: 'Toplantı süreleri', subtitle: 'Dakika; sütunun üzerine gelince toplantı adı görünür', body: columns({
        labels: byId.map(m => `#${m.id}`), tipTitles: byId.map(m => m.title), stacked: true, width: 380, height: 230, hideZero: true,
        series: [['real_recording', 'Gerçek kayıt', 'var(--chart-1)'], ['case_scenario', 'Örnek senaryo', 'var(--chart-2)'], ['live_ingest', 'Yeni eklenen', 'var(--chart-3)']]
          .filter(([k]) => meetings.some(m => m.source_type === k))
          .map(([k, name, color]) => ({ name, color, values: byId.map(m => m.source_type === k ? Math.round(m.duration_sec / 60) : 0) })),
        yFormat: v => `${num(v, 0)}`, valueFormat: v => `${num(v, 0)} dk`, label: 'Toplantı süreleri' }) })}
      ${card({ title: 'Karar raporları', subtitle: 'Gerçek kayıtların kanıtlı karar raporu durumu', body: gauge({
        value: meetings.filter(m => m.source_type === 'real_recording' && m.has_brief).length, max: Math.max(1, meetings.filter(m => m.source_type === 'real_recording').length),
        format: v => `${v} / ${meetings.filter(m => m.source_type === 'real_recording').length}`, label: 'Raporu hazır gerçek kayıt', tone: 'success' }) })}
    </div>
    <section class="card">
      <div class="card-header"><div class="segmented" role="group" aria-label="Kayıt türü">
          ${[['all', 'Tümü'], ['real_recording', 'Gerçek kayıtlar'], ['case_scenario', 'Örnek senaryolar'], ['live_ingest', 'Yeni eklenenler']].map(([k, l]) => `<button data-source="${k}" aria-pressed="${k === 'all'}">${l}</button>`).join('')}
        </div>
        <input class="input" id="meeting-filter" type="search" placeholder="Toplantı adı veya departman" style="max-width:280px" aria-label="Toplantıları filtrele">
      </div>
      <div class="card-body flush" id="meeting-table"></div>
    </section>`;

  const order = { real_recording: 0, live_ingest: 1, case_scenario: 2 };
  const draw = () => {
    const q = state.q.toLocaleLowerCase('tr');
    const rows = meetings
      .filter(m => (state.source === 'all' || m.source_type === state.source) && (!q || `${m.title} ${m.department}`.toLocaleLowerCase('tr').includes(q)))
      .sort((a, b) => order[a.source_type] - order[b.source_type] || a.id - b.id);
    root.querySelector('#meeting-table').innerHTML = table({
      columns: [
        { label: 'Toplantı', render: m => `<div class="cell-title">${esc(m.title)}</div><div class="muted">${esc(m.department)}</div>` },
        { label: 'Tür', render: m => sourceBadge(m.source_type) },
        { label: 'Karar raporu', render: m => m.has_brief ? '<span class="badge badge-success badge-dot">Hazır</span>' : (m.source_type === 'case_scenario' ? '<span class="badge badge-neutral">Örnek analiz</span>' : '<span class="badge badge-warning">Üretilmedi</span>') },
        { label: 'Tarih', render: m => date(m.date) },
        { label: 'Süre', num: true, render: m => duration(m.duration_sec) },
      ],
      rows,
      rowAttrs: m => `class="clickable" tabindex="0" data-id="${m.id}"`,
    });
    root.querySelectorAll('tr.clickable').forEach(tr => {
      const open = () => { location.hash = meetingLink(tr.dataset.id); };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
    });
  };
  root.querySelectorAll('[data-source]').forEach(b => b.addEventListener('click', () => {
    state.source = b.dataset.source;
    root.querySelectorAll('[data-source]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  }));
  root.querySelector('#meeting-filter').addEventListener('input', e => { state.q = e.target.value.trim(); draw(); });
  root.querySelector('#new-meeting').addEventListener('click', () => openIngestModal());
  draw();
}

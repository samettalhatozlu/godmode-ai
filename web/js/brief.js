// Karar raporu bileşenleri: yönetici, ekip lideri ve İK bölümleri ile kanıt alıntıları.
// Raporlar yapay zeka tarafından gerçek transkriptten üretilir; her madde transkriptteki bir ana bağlanır.
import { esc, num, api, toast } from './core.js';
import { timeline } from './charts.js';

const LEVEL_CLASS = { 'Yüksek': 'badge-danger', 'Orta': 'badge-warning', 'Düşük': 'badge-success' };

function asList(value) {
  return Array.isArray(value) ? value : [];
}

export function meetingLink(meetingId, seconds) {
  return seconds == null ? `#/meetings/${meetingId}` : `#/meetings/${meetingId}/t/${Math.floor(seconds)}`;
}

export function evidence(kanit, meetingId) {
  const items = asList(kanit).filter(k => k && k.alinti);
  if (!items.length) return '';
  return `<div class="evidence">${items.map(k => {
    const seconds = k.start_time != null ? k.start_time : null;
    const label = `${esc(k.zaman || '')}${k.konusmaci ? ' : ' + esc(k.konusmaci) : ''}`;
    const body = `<span class="evidence-meta">${label}${k.dogrulandi === false ? ' : <span class="evidence-warn">transkriptte doğrulanamadı</span>' : ''}</span>“${esc(k.alinti)}”`;
    return seconds != null
      ? `<a class="evidence-item" href="${meetingLink(meetingId, seconds)}" title="Kaydın bu anına git">${body}</a>`
      : `<span class="evidence-item">${body}</span>`;
  }).join('')}</div>`;
}

function itemList(items, meetingId, render) {
  const list = asList(items);
  if (!list.length) return '<p class="muted text-sm">Bu başlık altında bulgu yok.</p>';
  return `<ol class="finding-list">${list.map(item => `<li>${render(item)}${evidence(item.kanit, meetingId)}</li>`).join('')}</ol>`;
}

export function briefMeta(record) {
  if (!record) return '';
  return `<div class="brief-meta">
    <span>Yapay zeka ${(record.models_used || []).length > 1 && new Set(record.models_used).size > 1 ? 'modelleri' : 'modeli'}: <strong>${esc(record.model)}</strong></span>
    <span>Üretim: ${esc(record.generated_at)}</span>
    <span>Doğrulanan kanıt: <strong>%${num(record.evidence_verified_pct, 0)}</strong> (${record.evidence_verified}/${record.evidence_total})</span>
  </div>`;
}

export function managerSection(record, meetingId) {
  const b = record.brief || {};
  return `
    <div class="callout"><div><div class="callout-title">Kısa özet</div>${esc(b.ozet || '')}</div></div>
    <div class="grid grid-2 mt-16">
      <div><h3 class="section-title">Yöneticiye önerilen kararlar</h3>
        ${itemList(b.yonetici_eylem_onerileri, meetingId, i => `<div class="finding-title">${esc(i.eylem)}</div><div class="finding-text">${esc(i.gerekce || '')}</div>`)}</div>
      <div><h3 class="section-title">Dikkat edilmesi gereken riskler</h3>
        ${itemList(b.riskler, meetingId, i => `<div class="finding-title">${esc(i.baslik)} ${i.onem ? `<span class="badge ${LEVEL_CLASS[i.onem] || 'badge-neutral'}">${esc(i.onem)}</span>` : ''}</div><div class="finding-text">${esc(i.aciklama || '')}</div>`)}</div>
    </div>
    <div class="grid grid-2 mt-16">
      <div><h3 class="section-title">Toplantının ana konuları</h3>
        ${itemList(b.ana_temalar, meetingId, i => `<div class="finding-title">${esc(i.baslik)}</div><div class="finding-text">${esc(i.aciklama || '')}</div>`)}</div>
      <div><h3 class="section-title">Dile getirilen görüş ve kararlar</h3>
        ${itemList(b.kararlar_ve_gorusler, meetingId, i => `<div class="finding-title">${esc(i.ifade)}</div>${i.konusmaci ? `<div class="finding-text">${esc(i.konusmaci)}</div>` : ''}`)}</div>
    </div>
    ${b.kisitlar ? `<p class="muted text-sm mt-16"><strong>Raporun sınırları:</strong> ${esc(b.kisitlar)}</p>` : ''}`;
}

export function teamSection(record, meetingId) {
  const b = record.brief || {};
  return `<h3 class="section-title">Ekiplere aktarılacak işler</h3>
    ${itemList(b.ekip_eylemleri, meetingId, i => `<div class="finding-title">${esc(i.eylem)} ${i.oncelik ? `<span class="badge ${LEVEL_CLASS[i.oncelik] || 'badge-neutral'}">${esc(i.oncelik)} öncelik</span>` : ''}</div>${i.ilgili_birim ? `<div class="finding-text">İlgili birim: ${esc(i.ilgili_birim)}</div>` : ''}`)}`;
}

export const STAR_LABELS = { durum: 'Durum', gorev: 'Görev', eylem: 'Eylem', sonuc: 'Sonuç' };

export function hrSection(record, meetingId) {
  const ik = (record.brief || {}).ik;
  if (!ik) return '<p class="muted text-sm">Bu toplantı bir mülakat değil.</p>';
  const star = ik.star || {};
  const decisionClass = /Olumsuz/.test(ik.oneri?.karar || '') ? 'danger' : /Koşullu/.test(ik.oneri?.karar || '') ? 'warning' : 'success';
  return `
    <div class="callout ${decisionClass}"><div><div class="callout-title">İşe alım önerisi: ${esc(ik.oneri?.karar || '')}</div>${esc(ik.oneri?.gerekce || '')}</div></div>
    <h3 class="section-title mt-24">STAR değerlendirmesi</h3>
    <div class="star-grid">${Object.entries(STAR_LABELS).map(([k, label]) => {
      const s = star[k] || {};
      return `<div class="star-card"><div class="row" style="justify-content:space-between"><strong>${label}</strong><span class="badge badge-primary">${s.puan ?? '-'} / 5</span></div>
        <p class="finding-text">${esc(s.degerlendirme || '')}</p>${evidence(s.kanit, meetingId)}</div>`;
    }).join('')}</div>
    <div class="grid grid-2 mt-16">
      <div><h3 class="section-title">Güçlü yönler</h3>${itemList(ik.guclu_yonler, meetingId, i => `<div class="finding-title">${esc(i.ifade)}</div>`)}</div>
      <div><h3 class="section-title">Gelişime açık alanlar</h3>${itemList(ik.gelisim_alanlari, meetingId, i => `<div class="finding-title">${esc(i.ifade)}</div>`)}</div>
    </div>
    ${asList(ik.teknik_konular).length ? `<h3 class="section-title mt-16">Mülakatta konuşulan teknik konular</h3><div class="row">${ik.teknik_konular.map(t => `<span class="badge badge-neutral">${esc(t)}</span>`).join('')}</div>` : ''}`;
}

export function starAverage(record) {
  const star = ((record || {}).brief || {}).ik?.star || {};
  const scores = Object.keys(STAR_LABELS).map(k => Number(star[k]?.puan)).filter(v => v > 0);
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
}

// Rapor üretimi: arka plan işini başlatır ve tamamlanana kadar ilerlemeyi gösterir
export async function generateBrief(meetingId, provider, statusEl) {
  const start = await api(`/api/v1/meetings/${meetingId}/brief`, { method: 'POST', body: JSON.stringify({ provider }) });
  return new Promise((resolve, reject) => {
    const timer = setInterval(async () => {
      try {
        const job = await api(`/api/v1/jobs/${start.job_id}`);
        if (statusEl) statusEl.textContent = job.progress;
        if (job.status === 'done') { clearInterval(timer); resolve(job); }
        if (job.status === 'error') { clearInterval(timer); toast(job.progress, 'error'); reject(new Error(job.progress)); }
      } catch (err) { clearInterval(timer); reject(err); }
    }, 2500);
  });
}

// ---------- Toplantı akışı: konuşmacı şeritleri ve kanıt alıntılarının zamandaki yeri ----------
const LANE_COLORS = ['var(--chart-1)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
const SECTION_LABELS = {
  yonetici_eylem_onerileri: 'Yöneticiye önerilen karar', riskler: 'Risk', ana_temalar: 'Ana konu', kararlar_ve_gorusler: 'Görüş ve karar',
  ekip_eylemleri: 'Ekip işi', guclu_yonler: 'Güçlü yön', gelisim_alanlari: 'Gelişim alanı', durum: 'STAR : Durum', gorev: 'STAR : Görev', eylem: 'STAR : Eylem', sonuc: 'STAR : Sonuç',
};

// Rapordaki tüm kanıt alıntılarını bölüm adıyla birlikte toplar
export function collectEvidence(record) {
  const out = [];
  const walk = (node, section) => {
    if (Array.isArray(node)) return node.forEach(n => walk(n, section));
    if (!node || typeof node !== 'object') return;
    if (node.alinti && node.start_time != null) { out.push({ ...node, section }); return; }
    Object.entries(node).forEach(([k, v]) => walk(v, SECTION_LABELS[k] || section));
  };
  walk((record || {}).brief, 'Rapor');
  return out;
}

export function meetingFlow({ meetingId, duration, segments, record, maxLanes = 4 }) {
  const spans = new Map();
  segments.forEach(s => {
    const list = spans.get(s.speaker) || [];
    const last = list[list.length - 1];
    if (last && s.start_time - last[1] < 4) last[1] = Math.max(last[1], s.end_time);
    else list.push([s.start_time, s.end_time]);
    spans.set(s.speaker, list);
  });
  const talk = list => list.reduce((a, x) => a + x[1] - x[0], 0);
  const ranked = [...spans.entries()].sort((a, b) => talk(b[1]) - talk(a[1]));
  const lanes = ranked.slice(0, maxLanes).map(([name, list], i) => ({ name, spans: list, color: LANE_COLORS[i] }));
  // Dört konuşmacıdan fazlası tek gri şeritte toplanır (renkler sırayla atanır, döngüye girmez)
  if (ranked.length > maxLanes) lanes.push({ name: `Diğer ${ranked.length - maxLanes} konuşmacı`, color: 'var(--chart-2)', spans: ranked.slice(maxLanes).flatMap(([, l]) => l) });
  const markers = collectEvidence(record).map(k => ({
    t: k.start_time, time: k.zaman || '', title: `${k.section}${k.dogrulandi === false ? ' : doğrulanamadı' : ''}`,
    label: k.alinti.length > 90 ? k.alinti.slice(0, 89) + '…' : k.alinti,
    color: k.dogrulandi === false ? 'var(--st-bad)' : 'var(--text-2)', href: meetingLink(meetingId, k.start_time),
  }));
  return timeline({ duration: duration || Math.max(...segments.map(s => s.end_time), 60), lanes, markers, label: 'Toplantı akışı' });
}

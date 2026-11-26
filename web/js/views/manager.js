// Yönetici Kararları: toplantı sonrası yöneticiye önerilen kararlar ve bunları destekleyen karar modelleri
import { api, cached, esc, card, pageHeader, pct, num, tl, icon } from '../core.js';
import { briefMeta, managerSection, meetingLink, collectEvidence } from '../brief.js';
import { barList, donut, gauge } from '../charts.js';
import { impactWaterfall } from './risk.js';

const LEVELS = [['Yüksek', 'var(--st-bad)'], ['Orta', 'var(--st-warn)'], ['Düşük', 'var(--st-good)']];
const SPEAKER_COLORS = ['var(--chart-1)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];

// Seçilen toplantının raporu bir bakışta: risklerin önemi, kanıt doğrulama ve konuşma payları
function glance(d) {
  const b = d.brief.brief || {};
  const risks = b.riskler || [];
  const ev = collectEvidence(d.brief), ok = ev.filter(e => e.dogrulandi !== false).length;
  const stats = [...d.speaker_stats].sort((a, b2) => b2.talk_time_sec - a.talk_time_sec);
  const top = stats.slice(0, 4), rest = stats.slice(4);
  const speakers = top.map((s, i) => ({ label: s.speaker, value: s.talk_time_sec, color: SPEAKER_COLORS[i] }));
  if (rest.length) speakers.push({ label: `Diğer ${rest.length} kişi`, value: rest.reduce((a, s) => a + s.talk_time_sec, 0), color: 'var(--chart-2)' });
  return `<div class="grid grid-3 mt-16" data-tour="manager-glance">
    <div class="glance"><h3 class="section-title">Risklerin önem derecesi</h3>${donut({ parts: LEVELS.map(([k, color]) => ({ label: k, value: risks.filter(r => r.onem === k).length, color })), center: `${risks.length}`, sub: 'risk', format: v => `${v} risk`, size: 128, thickness: 16 })}</div>
    <div class="glance"><h3 class="section-title">Kanıt doğrulama</h3>${gauge({ value: ev.length ? ok / ev.length * 100 : 0, label: `${ok} / ${ev.length} alıntı transkriptte bulundu`, tone: 'success' })}</div>
    <div class="glance" title="Konuşmacılar sesle ayrıştırılmadı; etiketler kural tabanlı rol tahminidir."><h3 class="section-title">Konuşma payları (yaklaşık)</h3>${donut({ parts: speakers, center: `${stats.length}`, sub: 'konuşmacı', size: 128, thickness: 16 })}</div>
  </div>`;
}

export default async function managerView(root, ctx) {
  const [{ meetings }, bundle] = await Promise.all([cached('/api/v1/meetings'), cached('/api/v1/analytics/decision-science')]);
  if (!ctx.isCurrent()) return;
  const options = meetings.filter(m => m.source_type !== 'case_scenario' && !m.is_interview).sort((a, b) => a.id - b.id);
  const selected = Number(ctx.params[0]) || (options.find(m => m.id === 1) || options[0] || {}).id;
  const ahp = bundle.ahp_topsis, mc = bundle.monte_carlo;

  root.innerHTML = pageHeader({
    eyebrow: 'Toplantı sonrası karar',
    title: 'Yönetici Kararları',
    description: 'Bir toplantıdan sonra yöneticinin bilmesi gerekenler: kısa özet, alınması önerilen kararlar, riskler ve bunları destekleyen toplantı cümleleri. Önerilere tıklayarak kaydın ilgili anına gidebilirsiniz.',
    actions: `<select class="select" id="manager-meeting" aria-label="Toplantı seçin" style="min-width:320px">
      ${options.map(m => `<option value="${m.id}" ${m.id === selected ? 'selected' : ''}>${esc(m.title)}</option>`).join('')}</select>`,
  }) + `
  <section class="card"><div class="card-body" id="manager-brief"><div class="skeleton" style="height:260px"></div></div></section>
  <div class="grid grid-2 mt-16">
    ${card({
      title: 'Kurum için öncelikli yatırım',
      subtitle: `AHP ile ağırlıklandırılmış 5 kritere göre sıralama : tutarlılık oranı ${ahp.consistency.cr} (0,10'un altında olmalı)`,
      body: `<div class="eyebrow">1. sıra</div><h3>${esc(ahp.recommended_alternative.name)}</h3>
        <p class="finding-text">${esc(ahp.recommended_alternative.business_outcome)}</p>
        <h3 class="section-title mt-16">Puanı hangi kriterlerden geliyor?</h3>
        ${barList(ahp.recommended_alternative.criterion_breakdown.map((c, i) => ({ label: `${c.criterion_code} ${c.criterion_name}`, value: c.ahp_contribution_pct / ahp.recommended_alternative.ahp_score_pct * 100, color: i ? 'var(--chart-2)' : 'var(--chart-1)', tipLabel: 'AHP puanındaki payı', note: `${num(c.ahp_contribution_pct, 2)} puan` })).sort((a, b) => b.value - a.value), { max: 100, format: v => pct(v, 1) })}
        <p class="chart-caption">${esc(ahp.recommended_alternative.explainability)}</p>`,
      actions: `<a class="btn btn-sm" href="#/lab">Kriterleri incele</a>`,
    })}
    ${card({
      title: 'Önerilen kararların finansal etkisi',
      subtitle: '10.000 farklı senaryo ile hesaplanan beklenen kayıp',
      body: `${impactWaterfall(mc, { width: 560, height: 250 })}
        <dl class="definition mt-16">
          <dt>Net katkı</dt><dd><strong style="color:var(--success)">${tl(mc.net_financial_contribution_tl)}</strong> (getiri ${pct(mc.decision_roi_pct)})</dd>
          <dt>Kararın kendini ödeme olasılığı</dt><dd>${pct(mc.simulation_confidence.prob_decision_pays_off_pct)}</dd>
        </dl>`,
      actions: `<a class="btn btn-sm" href="#/risk">Risk ayrıntıları</a>`,
    })}
  </div>`;

  const target = root.querySelector('#manager-brief');
  async function load(id) {
    target.innerHTML = '<div class="skeleton" style="height:260px"></div>';
    const d = await api(`/api/v1/meetings/${id}`);
    if (!d.brief) {
      target.innerHTML = `<div class="empty">Bu toplantı için karar raporu henüz üretilmedi. <a href="${meetingLink(id)}">Toplantı sayfasından üretin</a>.</div>`;
      return;
    }
    target.innerHTML = `<div class="row" style="justify-content:space-between"><h2>${esc(d.meeting.title)}</h2>
        <a class="btn btn-sm" href="${meetingLink(id)}">Tam raporu ve transkripti aç ${icon('arrow')}</a></div>
      ${briefMeta(d.brief)}${glance(d)}<div class="divider"></div>${managerSection(d.brief, id)}`;
  }
  root.querySelector('#manager-meeting').addEventListener('change', e => {
    history.replaceState(null, '', `#/manager/${e.target.value}`);
    load(Number(e.target.value));
  });
  if (selected) load(selected);
}

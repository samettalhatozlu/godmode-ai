// Ekip Lideri Görevleri: toplantılardan ekiplere düşen işler ve görevlerin gecikme riski
import { api, cached, esc, card, kpi, table, pageHeader, pct, tl, riskBadge, toast, icon } from '../core.js';
import { evidence, meetingLink } from '../brief.js';
import { barList, donut, scatter, compactTL } from '../charts.js';

const RISK_COLORS = { 'Kritik Risk': 'var(--st-bad)', 'Orta Risk': 'var(--st-warn)', 'Düşük Risk': 'var(--st-good)' };

const LEVEL = { 'Yüksek': 'badge-danger', 'Orta': 'badge-warning', 'Düşük': 'badge-success' };

export default async function teamleadView(root, ctx) {
  const [data, { meetings }] = await Promise.all([cached('/api/v1/commitments'), cached('/api/v1/meetings')]);
  const withBrief = meetings.filter(m => m.has_brief);
  const details = await Promise.all(withBrief.map(m => api(`/api/v1/meetings/${m.id}`)));
  if (!ctx.isCurrent()) return;
  const actions = details.flatMap(d => (d.brief?.brief?.ekip_eylemleri || []).map(a => ({ ...a, meeting_id: d.meeting.id, meeting_title: d.meeting.title })));
  const critical = data.predictions.filter(p => p.risk_level === 'Kritik Risk');
  const overloaded = data.owner_load.filter(o => o.max_load_pct >= 85);

  root.innerHTML = pageHeader({
    eyebrow: 'Toplantı sonrası karar',
    title: 'Ekip Lideri Görevleri',
    description: 'Toplantılardan ekiplere düşen işler ve bu işlerin gecikme riski. Gecikme riski; başka ekiplere bağımlılık, sorumlunun iş yükü, geçmişte işlerin zamanında bitme oranı ve toplantıda kullanılan belirsiz ifadelere ("belki", "bakarız" gibi) göre makine öğrenmesiyle tahmin edilir.',
    actions: `<button class="btn" id="copy-jira">${icon('copy')} Görevleri Jira tablosu olarak kopyala</button>`,
  }) + `
  <div class="grid grid-4">
    ${kpi({ label: 'Gerçek kayıtlardan çıkan iş', value: actions.length, sub: `${withBrief.length} toplantının raporundan` })}
    ${kpi({ label: 'Takip edilen görev', value: data.predictions.length, sub: 'Gecikme riski tahmin ediliyor' })}
    ${kpi({ label: 'Gecikme riski yüksek', value: critical.length, tone: 'danger', sub: tl(critical.reduce((a, p) => a + p.estimated_financial_exposure_tl, 0)) + ' finansal etki' })}
    ${kpi({ label: 'İş yükü çok yüksek kişi', value: overloaded.length, tone: overloaded.length ? 'danger' : 'success', sub: 'İş yükü %85 ve üzeri' })}
  </div>

  <div class="grid grid-60-40 mt-16" data-tour="team-riskmap">
    ${card({
      title: 'Görev risk haritası',
      subtitle: 'Gecikme olasılığı ve gecikirse doğacak finansal etki; kabarcık büyüklüğü işin büyüklüğü (puan)',
      body: scatter({
        points: data.predictions.map(p => ({
          x: p.predicted_delay_prob_pct, y: p.estimated_financial_exposure_tl, r: 4 + Math.sqrt(p.story_points || 1) * 1.6,
          color: RISK_COLORS[p.risk_level] || 'var(--chart-2)', label: p.commitment_code, short: p.owner_name, rank: p.predicted_delay_prob_pct,
          title: `${p.commitment_code} : ${p.owner_name}`,
          tip: [{ v: pct(p.predicted_delay_prob_pct), l: 'gecikme olasılığı', c: RISK_COLORS[p.risk_level] }, { v: tl(p.estimated_financial_exposure_tl), l: 'finansal etki' },
            { v: `${p.story_points} puan`, l: 'işin büyüklüğü' }, { v: pct(p.owner_load_pct, 0), l: 'sorumlunun iş yükü' }],
        })),
        xDomain: [0, 100], xFormat: v => `%${v}`, yFormat: compactTL, xTitle: 'Gecikme olasılığı (Random Forest)', yTitle: 'Finansal etki (TL)',
        quadrant: { x: 60, y: 0, label: 'Kritik bölge: olasılık %60 üzeri' }, labelTop: 4,
        legendItems: Object.entries(RISK_COLORS).map(([label, color]) => ({ label, color })), label: 'Görev risk haritası',
      }),
    })}
    ${card({
      title: 'Kişi bazında iş yükü',
      subtitle: '%85 ve üzeri yük gecikme riskini belirgin biçimde artırır',
      body: barList([...data.owner_load].sort((a, b) => b.max_load_pct - a.max_load_pct).map(o => ({
        label: o.owner_name, value: o.max_load_pct, color: o.max_load_pct >= 85 ? 'var(--st-bad)' : o.max_load_pct >= 70 ? 'var(--st-warn)' : 'var(--st-good)',
        note: `${o.commitments} görev : ${o.department}`, tipLabel: 'en yüksek iş yükü' })), { max: 100, format: v => pct(v, 0) }),
    })}
  </div>

  <div class="mt-16">${card({
    title: 'Gerçek toplantılardan ekiplere düşen işler',
    subtitle: 'Yapay zekanın karar raporlarından; her iş, toplantıdaki ilgili cümleye bağlıdır',
    body: actions.length ? `<div class="grid grid-60-40" style="align-items:start"><div>${donut({
        parts: [['Yüksek', 'var(--st-bad)'], ['Orta', 'var(--st-warn)'], ['Düşük', 'var(--st-good)']].map(([k, color]) => ({ label: `${k} öncelik`, value: actions.filter(a => a.oncelik === k).length, color })),
        center: `${actions.length}`, sub: 'iş', format: v => `${v} iş`, size: 140 })}</div>
      <div>${barList(Object.entries(actions.reduce((acc, a) => { const k = a.meeting_title.split(' : ')[0]; acc[k] = (acc[k] || 0) + 1; return acc; }, {}))
        .map(([label, value]) => ({ label, value, color: 'var(--chart-1)', tipLabel: 'ekibe aktarılan iş' })), { format: v => `${v} iş` })}</div></div>
      <div class="divider"></div><ol class="finding-list">${actions.map(a => `<li>
        <div class="finding-title">${esc(a.eylem)} ${a.oncelik ? `<span class="badge ${LEVEL[a.oncelik] || 'badge-neutral'}">${esc(a.oncelik)} öncelik</span>` : ''}</div>
        <div class="finding-text">${a.ilgili_birim ? `${esc(a.ilgili_birim)} : ` : ''}<a href="${meetingLink(a.meeting_id)}">${esc(a.meeting_title)}</a></div>
        ${evidence(a.kanit, a.meeting_id)}</li>`).join('')}</ol>`
      : '<div class="empty">Henüz karar raporu üretilmiş toplantı yok.</div>',
  })}</div>

  <div class="mt-16">${card({
    title: 'Görevlerin gecikme riski',
    subtitle: 'Yüksek riskten düşüğe sıralı : satıra tıklayarak ilgili toplantıyı açın',
    flush: true,
    body: table({
      columns: [
        { label: 'Görev', render: p => `<div class="cell-title">${esc(p.recommended_business_decision)}</div><div class="muted">${esc(p.commitment_code)} : ${esc(p.meeting_title)}</div>` },
        { label: 'Sorumlu', render: p => `${esc(p.owner_name)}<div class="muted">${esc(p.department)}</div>` },
        { label: 'Bağımlılık', num: true, key: 'cross_team_deps' },
        { label: 'İş yükü', num: true, render: p => pct(p.owner_load_pct, 0) },
        { label: 'Gecikme olasılığı', num: true, render: p => `<strong>${pct(p.predicted_delay_prob_pct)}</strong>` },
        { label: 'Risk', render: p => riskBadge(p.risk_level) },
      ],
      rows: data.predictions,
      rowAttrs: p => `class="clickable" tabindex="0" data-id="${p.meeting_id}"`,
    }),
  })}</div>

  <div class="mt-16">
    ${card({
      title: 'Örnek senaryo toplantılarındaki görevler',
      subtitle: 'Sistemin işleyişini göstermek için hazırlanmış örnek toplantılardan',
      flush: true,
      body: table({
        columns: [
          { label: 'Görev', render: t => `<div class="cell-title">${esc(t.title)}</div><div class="muted">${esc(t.meeting_title)}</div>` },
          { label: 'Sorumlu', key: 'assignee' },
          { label: 'Termin', key: 'deadline' },
          { label: 'Durum', render: t => t.is_blocker ? '<span class="badge badge-danger">Diğer işleri engelliyor</span>' : `<span class="badge badge-neutral">${esc(t.priority || 'Normal')}</span>` },
        ],
        rows: [...data.meeting_tasks].sort((a, b) => Number(b.is_blocker) - Number(a.is_blocker)),
      }),
    })}
  </div>`;

  root.querySelectorAll('tr.clickable').forEach(tr => tr.addEventListener('click', () => { location.hash = meetingLink(tr.dataset.id); }));
  root.querySelector('#copy-jira').addEventListener('click', async () => {
    const rows = [...actions.map(a => [a.eylem, a.ilgili_birim || '', a.oncelik || '', a.meeting_title]),
      ...data.meeting_tasks.map(t => [t.title, t.assignee || '', t.priority || '', t.meeting_title])];
    const md = ['| Görev | Sorumlu / birim | Öncelik | Toplantı |', '| --- | --- | --- | --- |', ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n');
    try {
      await navigator.clipboard.writeText(md);
      toast(`${rows.length} görev panoya kopyalandı.`);
    } catch (e) {
      toast('Panoya erişim izni verilmedi.', 'error');
    }
  });
}

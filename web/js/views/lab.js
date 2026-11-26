// Karar Bilimi Laboratuvarı: AHP, TOPSIS, duyarlılık analizi, model doğrulama ve veri setleri
import { api, cached, esc, card, kpi, table, pageHeader, pct, num, tl, icon } from '../core.js';
import { barList, columns, donut, heatStyle, slope, tipAttr } from '../charts.js';
import { rocChart } from './risk.js';

// Beşinci ve sonraki kriter gri tonda gösterilir (kategorik renkler sırayla atanır)
const CRIT_COLORS = ['var(--chart-1)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-2)'];

const SCENARIOS = [
  ['strategic_investment', 'Hangi altyapı yatırımı önce yapılmalı?'],
  ['hr_candidate_selection', 'Aday İsmail\'e hangi teklif yapılmalı?'],
  ['board_risk_mitigation', 'Yönetim kurulu hangi riski önce azaltmalı?'],
];
const DATASETS = [
  ['commitments', 'Görev ve gecikme veri seti', '120 kayıt : gecikme riski modelinin eğitim verisi'],
  ['hr', 'Mülakat ve çalışan bağlılığı veri seti', '85 kayıt : STAR puanları ve ayrılma riski'],
  ['ahp_topsis', 'Karar matrisleri', '3 karar sorusu : puanlar, sıralar ve açıklamalar'],
  ['graph', 'Bilgi grafiği tablosu', '28 düğüm : bağlantı ve etki ölçüleri'],
];

// Sıralama görselleri: AHP puanının kriterlere dağılımı ve iki yöntemin sıra karşılaştırması
function rankingVisual(ahp) {
  const ranked = [...ahp.comparative_ranking].sort((a, b) => a.ahp_rank - b.ahp_rank);
  const optColors = ['var(--chart-1)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
  return `<div class="grid grid-2 card-body" style="padding-bottom:0">
    <div><h3 class="section-title">AHP puanı hangi kriterden geliyor?</h3>
      ${columns({
        labels: ranked.map(r => r.code), tipTitles: ranked.map(r => `${r.code} : ${r.name}`), stacked: true, width: 560, height: 250,
        series: ahp.criteria.map((c, j) => ({ name: `${c.code} ${c.name}`, color: CRIT_COLORS[j] || 'var(--chart-2)',
          values: ranked.map(r => r.criterion_breakdown[j]?.ahp_contribution_pct || 0) })),
        yFormat: v => `%${num(v, 0)}`, valueFormat: v => `%${num(v, 2)}`, label: 'AHP puan dağılımı',
      })}</div>
    <div><h3 class="section-title">AHP ve TOPSIS aynı sırayı veriyor mu?</h3>
      ${slope({ leftTitle: 'AHP', rightTitle: 'TOPSIS', width: 560, side: 150, items: ranked.map((r, i) => ({
        label: `${r.code} ${r.name}`, short: r.code, left: r.ahp_rank, right: r.topsis_rank,
        leftText: `%${num(r.ahp_score_pct, 2)}`, rightText: `C* ${num(r.topsis_c_star, 4)}`, color: optColors[i] || 'var(--chart-2)' })) })}
      <p class="chart-caption">Spearman sıra korelasyonu ${num(ahp.spearman_rank_correlation, 2)}: çizgiler kesişmiyorsa iki yöntem aynı sırayı vermiştir.</p></div>
  </div>`;
}

function rankingTable(ahp) {
  return table({
    columns: [
      { label: 'Alternatif', render: r => `<div class="cell-title">${esc(r.code)} : ${esc(r.name)}</div><div class="muted">${esc(r.explainability)}</div>` },
      { label: 'AHP skoru', num: true, render: r => pct(r.ahp_score_pct, 2) },
      { label: 'AHP sırası', num: true, render: r => `<strong>${r.ahp_rank}</strong>` },
      { label: 'S+', num: true, render: r => num(r.topsis_s_plus, 4) },
      { label: 'S-', num: true, render: r => num(r.topsis_s_minus, 4) },
      { label: 'C*', num: true, render: r => `<strong>${num(r.topsis_c_star, 4)}</strong>` },
      { label: 'TOPSIS sırası', num: true, render: r => `<strong>${r.topsis_rank}</strong>` },
      { label: 'Uyum', render: r => `<span class="badge ${r.ahp_rank === r.topsis_rank ? 'badge-success' : 'badge-warning'}">${esc(r.rank_agreement)}</span>` },
    ],
    rows: ahp.comparative_ranking,
  });
}

function idealTable(ahp) {
  const rows = [
    ...ahp.comparative_ranking.map(r => ({ label: `${r.code} (v_ij)`, values: r.weighted_topsis_vector })),
    { label: 'İdeal çözüm A+', values: ahp.criteria.map(c => c.ideal_best_v), strong: true },
    { label: 'Negatif ideal A-', values: ahp.criteria.map(c => c.ideal_worst_v), strong: true },
  ];
  return table({
    columns: [{ label: 'Vektör', render: r => r.strong ? `<strong>${esc(r.label)}</strong>` : esc(r.label) },
      ...ahp.criteria.map((c, j) => ({ label: `${c.code} (${c.type})`, num: true, render: r => (r.strong ? `<strong>${num(r.values[j], 4)}</strong>` : num(r.values[j], 4)) }))],
    rows,
  });
}

function sensitivityTable(sens) {
  return table({
    columns: [
      { label: 'Kriter', render: c => `<div class="cell-title">${esc(c.code)}</div><div class="muted">${esc(c.name)}</div>` },
      { label: 'Ağırlık', num: true, render: c => pct(c.base_weight_pct, 2) },
      ...sens.deltas_pct.map((d, i) => ({
        label: `${d > 0 ? '+' : ''}${d}%`, num: true,
        render: c => c.perturbations[i].stable ? `<span class="badge badge-success">${esc(c.perturbations[i].ahp_top)}</span>`
          : `<span class="badge badge-warning">${esc(c.perturbations[i].ahp_top)} / ${esc(c.perturbations[i].topsis_top)}</span>`,
      })),
      { label: 'Kritik eşik', render: c => c.critical_delta_pct === null ? '<span class="muted">%100 içinde yok</span>' : `<strong>${c.critical_delta_pct > 0 ? '+' : ''}${c.critical_delta_pct}%</strong> (ağırlık ${pct(c.critical_weight_pct, 2)})` },
    ],
    rows: sens.criteria_sensitivity,
  });
}

function weightDonut(weights, ahp) {
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return donut({ parts: ahp.criteria.map((c, j) => ({ label: `${c.code} ${c.name}`, value: weights[j] / total * 100, color: CRIT_COLORS[j] || 'var(--chart-2)' })),
    center: '%100', sub: 'toplam ağırlık', format: v => `%${num(v, 1)}`, size: 140 });
}

function pairwiseHeat(ahp) {
  const crit = ahp.criteria;
  const shade = v => heatStyle(Math.log2(v), -Math.log2(9), Math.log2(9));
  return `<div class="table-wrap"><table class="ch-heat"><thead><tr><th></th>${crit.map(c => `<th>${esc(c.code)}</th>`).join('')}<th>w</th><th>λi</th></tr></thead><tbody>
    ${ahp.pairwise_matrix.map((row, i) => `<tr><th>${esc(crit[i].code)}</th>${row.map((v, j) => `<td style="${shade(v)}" ${tipAttr([{ v: num(v, 3), l: `${crit[i].name} / ${crit[j].name}` }])}>${num(v, 2)}</td>`).join('')}
      <td><strong>${num(crit[i].ahp_weight, 4)}</strong></td><td>${num(crit[i].lambda_i, 3)}</td></tr>`).join('')}
  </tbody></table></div>`;
}

function confusionHeat(cm) {
  const total = cm.tp + cm.fn + cm.fp + cm.tn || 1;
  const cell = (v, label, good) => `<td style="${heatStyle(v, 0, Math.max(cm.tp, cm.tn, cm.fp, cm.fn), good ? 'var(--chart-1)' : 'var(--chart-4)')}" ${tipAttr([{ v: `${v} kayıt (%${num(v / total * 100, 1)})`, l: label }])}>${v}<div class="text-sm" style="font-weight:500">${label}</div></td>`;
  return `<table class="ch-heat" style="max-width:460px"><thead><tr><th></th><th>Tahmin: gecikir</th><th>Tahmin: zamanında</th></tr></thead><tbody>
    <tr><th>Gerçek: gecikti</th>${cell(cm.tp, 'doğru pozitif', true)}${cell(cm.fn, 'yanlış negatif', false)}</tr>
    <tr><th>Gerçek: zamanında</th>${cell(cm.fp, 'yanlış pozitif', false)}${cell(cm.tn, 'doğru negatif', true)}</tr></tbody></table>`;
}

export default async function labView(root, ctx) {
  let scenario = ctx.params[0] && SCENARIOS.some(s => s[0] === ctx.params[0]) ? ctx.params[0] : 'strategic_investment';
  let bundle = await cached(`/api/v1/analytics/decision-science?scenario=${scenario}`);
  if (!ctx.isCurrent()) return;

  root.innerHTML = pageHeader({
    eyebrow: 'Karar modelleri',
    title: 'Kriter ve Önceliklendirme',
    description: 'Birden fazla seçenek arasında karar verirken hangi kriterin ne kadar önemli olduğunu AHP yöntemiyle belirliyoruz, seçenekleri TOPSIS yöntemiyle de sıralayıp iki sonucu karşılaştırıyoruz. Aşağıdaki kaydırıcılarla kriterlerin önemini değiştirip sonucun nasıl değiştiğini görebilirsiniz.',
    actions: `<select class="select" id="lab-scenario" aria-label="Karar senaryosu" style="min-width:300px">${SCENARIOS.map(([k, l]) => `<option value="${k}" ${k === scenario ? 'selected' : ''}>${l}</option>`).join('')}</select>`,
  }) + '<div id="lab-body"></div>';

  const body = root.querySelector('#lab-body');

  function render() {
    const ahp = bundle.ahp_topsis, sens = bundle.ahp_sensitivity, mc = bundle.monte_carlo, rf = bundle.random_forest;
    const sc = mc.simulation_confidence, m = rf.metrics, cm = m.confusion_matrix;
    body.innerHTML = `
      <div class="grid grid-4">
        ${kpi({ label: 'Tutarlılık oranı (0,10 altı iyi)', value: num(ahp.consistency.cr, 4), tone: ahp.consistency.is_consistent ? 'success' : 'danger', sub: `λmax = ${num(ahp.consistency.lambda_max, 4)} : CI = ${num(ahp.consistency.ci, 4)} : RI = ${num(ahp.consistency.ri, 2)}` })}
        ${kpi({ label: 'İki yöntemin uyumu', value: `${num(ahp.spearman_rank_correlation, 2)}`, tone: 'primary', sub: '1,0 iki yöntemin aynı sırayı verdiği anlamına gelir' })}
        ${kpi({ label: 'Önerilen seçenek', value: esc(ahp.recommended_alternative.code), sub: esc(ahp.recommended_alternative.name) })}
        ${kpi({ label: 'Karar ne kadar sağlam?', value: pct(sens.stability_pct, 0), tone: 'success', sub: `Ağırlıklar ±%30 değiştirildiğinde öneri aynı kalma oranı` })}
      </div>

      <div class="mt-16">${card({ title: 'Seçeneklerin sıralaması (AHP ve TOPSIS)', subtitle: esc(ahp.decision_context), flush: true, body: `<div id="lab-ranking">${rankingVisual(ahp)}${rankingTable(ahp)}</div>` })}</div>

      <div class="grid grid-2 mt-16">
        ${card({
          title: 'Kriterlerin önemi',
          subtitle: 'Kaydırıcılar AHP ile hesaplanan ağırlıklardan başlar; değiştirdiğinizde sıralama yeniden hesaplanır',
          body: `<div class="stack" id="lab-sliders">${ahp.criteria.map((c, i) => `
              <div class="field"><label for="w-${i}" class="row" style="justify-content:space-between"><span>${esc(c.code)} ${esc(c.name)}</span><span class="num" id="wv-${i}">${pct(c.ahp_weight_pct, 1)}</span></label>
              <input type="range" id="w-${i}" min="1" max="60" step="0.5" value="${c.ahp_weight_pct}"></div>`).join('')}</div>
            <div class="row mt-16" style="justify-content:space-between"><span class="muted text-sm" id="lab-weight-note">AHP ağırlıkları kullanılıyor</span><button class="btn btn-sm" id="lab-reset">AHP ağırlıklarına dön</button></div>
            <div class="divider"></div><div id="lab-weight-donut">${weightDonut(ahp.criteria.map(c => c.ahp_weight_pct), ahp)}</div>`,
        })}
        ${card({
          title: 'Kriterlerin ikili karşılaştırması (AHP)',
          subtitle: 'Her hücre, satırdaki kriterin sütundaki kritere göre kaç kat önemli olduğunu gösterir (1-9 ölçeği)',
          body: pairwiseHeat(ahp),
          footer: 'Koyu hücre: satırdaki kriter daha önemli. Renk ölçeği logaritmiktir (1/9 ile 9 arası); w öncelik vektörü, λi tutarlılık hesabındaki katkıdır.',
        })}
      </div>

      <div class="mt-16">${card({ title: 'TOPSIS hesap tablosu', subtitle: 'Ağırlıklı puanlar ile en iyi (A+) ve en kötü (A-) olası seçenek', flush: true, body: idealTable(ahp) })}</div>

      <div class="mt-16">${card({
        title: 'Kriterlerin önemi değişirse karar değişir mi?',
        subtitle: 'Her kriterin ağırlığı tek tek artırılıp azaltıldı; hücrelerde o durumda 1. sıraya çıkan seçenek yazar',
        flush: true,
        body: `<div class="card-body" style="padding-bottom:0"><h3 class="section-title">Kararın değişmesi için gereken ağırlık değişimi</h3>
          ${barList(sens.criteria_sensitivity.map(c => ({ label: `${c.code} ${c.name}`, value: c.critical_delta_pct === null ? 100 : Math.abs(c.critical_delta_pct),
            color: c.critical_delta_pct === null ? 'var(--st-good)' : Math.abs(c.critical_delta_pct) <= 30 ? 'var(--st-warn)' : 'var(--chart-1)',
            note: c.critical_delta_pct === null ? '%100 değişimde bile 1. sıra aynı kalıyor' : `ağırlık ${c.critical_delta_pct > 0 ? 'artırılıp' : 'azaltılıp'} ${pct(c.critical_weight_pct, 2)} olursa 1. sıra değişir`,
            tipLabel: 'gereken ağırlık değişimi' })), { max: 100, format: v => v >= 100 ? '%100+' : `%${num(v, 0)}` })}
          <p class="chart-caption">Çubuk uzadıkça karar o kritere karşı daha sağlamdır; turuncu çubuk %30 içinde kararın değişebildiği kriteri gösterir.</p></div>
          ${sensitivityTable(sens)}`,
        footer: esc(sens.finding),
      })}</div>

      <div class="grid grid-2 mt-16">
        ${card({
          title: 'Modeller ne kadar güvenilir?',
          flush: true,
          body: table({
            columns: [{ label: 'Model', render: r => `<strong>${r[0]}</strong>` }, { label: 'Ölçüt', render: r => r[1] }, { label: 'Değer', num: true, render: r => r[2] }],
            rows: [
              ['Monte Carlo', 'Net katkı %95 güven aralığı', `${tl(sc.net_contribution_ci95_tl[0])} - ${tl(sc.net_contribution_ci95_tl[1])}`],
              ['Monte Carlo', 'ROI %95 güven aralığı', `${pct(sc.roi_ci95_pct[0])} - ${pct(sc.roi_ci95_pct[1])}`],
              ['Monte Carlo', 'Kararın maliyetini karşılama olasılığı', pct(sc.prob_decision_pays_off_pct, 2)],
              ['Monte Carlo', 'Tahmin hassasiyeti (±)', pct(sc.relative_precision_pct, 2)],
              ['Random Forest', '5-katlı çapraz doğrulama', `${pct(m.cv_5fold_mean_pct, 2)} ± ${num(m.cv_5fold_std_pct, 2)}`],
              ['Random Forest', 'Test doğruluğu / naif baz model', `${pct(m.test_accuracy_pct, 2)} / ${pct(m.baseline_majority_accuracy_pct, 2)}`],
              ['Random Forest', 'ROC AUC', num(m.roc_auc, 4)],
              ['Random Forest', 'Brier skoru / naif baz model', `${num(m.brier_score, 4)} / ${num(m.baseline_brier_score, 4)}`],
              ['Random Forest', 'Kesinlik / duyarlılık / F1', `${pct(m.precision_pct)} / ${pct(m.recall_pct)} / ${pct(m.f1_score_pct)}`],
            ],
          }),
        })}
        ${card({
          title: 'Gecikme tahmini ne kadar isabetli?',
          subtitle: `Test kümesi : ${rf.dataset_summary.test_records} kayıt (eğitim ${rf.dataset_summary.train_records}, ${rf.dataset_summary.n_trees} ağaç, derinlik ${rf.dataset_summary.max_depth})`,
          body: `${confusionHeat(cm)}
            <h3 class="section-title mt-16">ROC eğrisi</h3>${rocChart(m, { height: 230 })}
            <p class="muted text-sm mt-16">Model eğitimi ve doğrulaması yalnızca sürümlenmiş kanonik N=120 veri seti üzerinde yapılır; arayüzden eklenen toplantılar yalnızca tahmin edilir ve metrikleri değiştirmez.</p>`,
        })}
      </div>

      <div class="mt-16">${card({
        title: 'Veri setleri',
        subtitle: 'Modellerin kullandığı veri setlerini CSV olarak indirin',
        body: `<div class="grid grid-4">${DATASETS.map(([k, t, d]) => `<a class="card kpi" href="/api/v1/datasets/download?type=${k}" style="text-decoration:none;color:inherit">
            <div class="kpi-label">${icon('download')} CSV</div><h3 class="mt-16">${t}</h3><p class="muted text-sm">${d}</p></a>`).join('')}</div>
          <div class="divider"></div><p class="muted text-sm">${esc(rf.dataset_summary.dataset_provenance)}</p>`,
      })}</div>`;
    bindSliders(ahp);
  }

  let timer = null;
  function bindSliders(ahp) {
    const inputs = ahp.criteria.map((c, i) => body.querySelector(`#w-${i}`));
    const note = body.querySelector('#lab-weight-note');
    inputs.forEach((input, i) => input.addEventListener('input', () => {
      const weights = inputs.map(x => Number(x.value));
      const total = weights.reduce((a, b) => a + b, 0);
      inputs.forEach((x, j) => { body.querySelector(`#wv-${j}`).textContent = pct((weights[j] / total) * 100, 1); });
      body.querySelector('#lab-weight-donut').innerHTML = weightDonut(weights, ahp);
      note.textContent = 'Özel ağırlıklar : sıralama yeniden hesaplanıyor';
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const res = await api('/api/v1/analytics/decision-science', { method: 'POST', body: JSON.stringify({ scenario, custom_weights: weights }) });
        body.querySelector('#lab-ranking').innerHTML = rankingVisual(res.ahp_topsis) + rankingTable(res.ahp_topsis);
        const top = res.ahp_topsis.recommended_alternative;
        note.textContent = top.code === bundle.ahp_topsis.recommended_alternative.code
          ? `Özel ağırlıklar : 1. sıra değişmedi (${top.code})`
          : `Özel ağırlıklar : 1. sıra ${top.code} oldu`;
      }, 250);
    }));
    body.querySelector('#lab-reset').addEventListener('click', render);
  }

  root.querySelector('#lab-scenario').addEventListener('change', async e => {
    scenario = e.target.value;
    body.innerHTML = '<div class="skeleton" style="height:400px"></div>';
    bundle = await cached(`/api/v1/analytics/decision-science?scenario=${scenario}`);
    history.replaceState(null, '', `#/lab/${scenario}`);
    render();
  });
  render();
}

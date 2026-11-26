// Risk ve Finansal Etki: Monte Carlo simülasyonu, stres senaryoları ve gecikme riskini belirleyen etkenler
import { cached, esc, card, kpi, table, pageHeader, tl, pct, num } from '../core.js';
import { lines, waterfall, dumbbell, columns, barList, compactTL } from '../charts.js';

// Kararların finansal etkisi: önlemsiz kayıptan, önlenen kayıp ve önlem maliyetiyle kararlı toplam maliyete
export function impactWaterfall(mc, opts = {}) {
  const before = mc.before_decision_metrics.mean_tl, avoided = mc.expected_gross_risk_reduction_tl, cost = mc.total_mitigation_cost_tl;
  return waterfall({
    ...opts,
    tipFormat: tl,
    steps: [
      { label: 'Önlemsiz kayıp', value: before, kind: 'total', color: 'var(--chart-2)', note: 'Kararlar uygulanmazsa beklenen yıllık kayıp' },
      { label: 'Önlenen kayıp', value: -avoided, kind: 'delta', color: 'var(--st-good)', note: 'Kararların önlediği beklenen kayıp' },
      { label: 'Önlem maliyeti', value: cost, kind: 'delta', color: 'var(--st-warn)', note: 'Önerilen kararların toplam maliyeti' },
      { label: 'Kararlı toplam', value: before - avoided + cost, kind: 'total', color: 'var(--chart-1)', sub: `Net katkı ${compactTL(mc.net_financial_contribution_tl)} TL`, note: 'Kalan kayıp ile önlem maliyetinin toplamı' },
    ],
  });
}

export function rocChart(metrics, opts = {}) {
  const roc = metrics.roc_curve || [];
  return lines({
    ...opts,
    x: roc.map(p => p.fpr),
    series: [{ name: 'Random Forest', color: 'var(--chart-1)', values: roc.map(p => p.tpr), area: true }],
    xDomain: [0, 1], yDomain: [0, 1], diagonal: true,
    xFormat: v => `%${num(v * 100, 0)}`, yFormat: v => `%${num(v * 100, 0)}`,
    tipX: v => `Yanlış alarm oranı %${num(v * 100, 1)}`, tipY: v => `Yakalanan gecikme %${num(v * 100, 1)}`,
    xTitle: 'Yanlış alarm oranı (gecikmeyecek görevi riskli sanma)', yTitle: 'Yakalanan gecikme oranı',
    label: `ROC eğrisi, eğri altındaki alan ${num(metrics.roc_auc, 4)}`,
  });
}

export default async function riskView(root, ctx) {
  const bundle = await cached('/api/v1/analytics/decision-science');
  if (!ctx.isCurrent()) return;
  const mc = bundle.monte_carlo;
  const b = mc.before_decision_metrics, a = mc.after_decision_metrics, sc = mc.simulation_confidence;
  const rf = bundle.random_forest;
  const dist = mc.distribution || [];
  const budget = mc.budget_risk_threshold_tl;
  const regimeShort = name => name.replace(/ Rejimi.*$/, '').replace('Baz Kurumsal İşletim', 'Baz senaryo');

  root.innerHTML = pageHeader({
    eyebrow: 'Karar modelleri',
    title: 'Risk ve Finansal Etki',
    description: 'Toplantılarda konuşulan 6 kurumsal risk için önerilen kararlar uygulanırsa ne kadar kayıp önlenir? Sistem bunu 10.000 farklı olası senaryoyu tek tek hesaplayarak (Monte Carlo simülasyonu) bulur.',
  }) + `
  <div class="grid grid-4" data-tour="risk-kpis">
    ${kpi({ label: 'Kararlar uygulanmazsa beklenen kayıp', value: tl(b.mean_tl), tone: 'danger', sub: `Kötü senaryoda (%95) ${tl(b.var_95_tl)}` })}
    ${kpi({ label: 'Kararlar uygulanırsa kalan kayıp', value: tl(a.mean_tl), tone: 'success', sub: `Kötü senaryoda (%95) ${tl(a.var_95_tl)}` })}
    ${kpi({ label: 'Önlemlerin maliyeti düşüldükten sonra kazanç', value: tl(mc.net_financial_contribution_tl), tone: 'primary', sub: `%95 güvenle ${tl(sc.net_contribution_ci95_tl[0])} ile ${tl(sc.net_contribution_ci95_tl[1])} arası` })}
    ${kpi({ label: 'Yatırım getirisi', value: pct(mc.decision_roi_pct), sub: `Önlem maliyeti ${tl(mc.total_mitigation_cost_tl)}` })}
  </div>

  <div class="callout success mt-16"><div><div class="callout-title">Yönetici için çıkarım</div>
    Önerilen ${mc.itemized_risks.length} karar birlikte uygulandığında, 10.000 senaryonun ${pct(sc.prob_decision_pays_off_pct)} kadarında önlenen kayıp önlem maliyetinden fazla olur.
    Yıllık ${tl(budget)} risk bütçesini aşma ihtimali ${pct(mc.prob_exceed_budget_before_pct, 1)} seviyesinden ${pct(mc.prob_exceed_budget_after_pct, 1)} seviyesine düşer.</div></div>

  <div class="grid grid-2 mt-16" data-tour="risk-distribution">
    ${card({
      title: 'Toplam kaybın dağılımı',
      subtitle: '10.000 senaryoda yıllık kaybın 25 bin TL\'lik aralıklara göre dağılımı',
      body: lines({
        x: dist.map(d => (d.from_tl + d.to_tl) / 2),
        series: [
          { name: 'Kararlar öncesi', color: 'var(--chart-2)', values: dist.map(d => d.before_pct), area: true },
          { name: 'Kararlar sonrası', color: 'var(--chart-1)', values: dist.map(d => d.after_pct), area: true },
        ],
        xFormat: compactTL, yFormat: v => `%${num(v, 0)}`, tipY: v => `%${num(v, 2)}`,
        tipX: v => `${compactTL(v - 12500)} - ${compactTL(v + 12500)} TL arası`,
        vlines: [
          { x: a.mean_tl, label: `Sonra ort. ${compactTL(a.mean_tl)}` },
          { x: b.mean_tl, label: `Önce ort. ${compactTL(b.mean_tl)}` },
          { x: b.var_95_tl, label: `VaR %95 ${compactTL(b.var_95_tl)}`, row: 1 },
        ],
        xTitle: 'Yıllık kayıp (TL)', label: 'Kayıp dağılımı, kararlar öncesi ve sonrası',
      }),
    })}
    ${card({
      title: 'Kayıptan net katkıya',
      subtitle: 'Önlenen kayıp ve önlem maliyeti hesaba katıldığında kararların bıraktığı fark',
      body: `${impactWaterfall(mc)}<p class="chart-caption">Önlemsiz kayıp ile kararlı toplam maliyet arasındaki fark, kararların net katkısıdır: ${tl(mc.net_financial_contribution_tl)} (getiri ${pct(mc.decision_roi_pct)}).</p>`,
    })}
  </div>

  <div class="grid grid-2 mt-16" data-tour="risk-exceedance">
    ${card({
      title: 'Risk bütçesini aşma olasılığı',
      subtitle: 'Yıllık kaybın yatay eksendeki tutarı aşma olasılığı (aşılma eğrisi)',
      body: lines({
        x: mc.exceedance_curve.map(p => p.threshold_tl),
        series: [
          { name: 'Kararlar öncesi', color: 'var(--chart-2)', values: mc.exceedance_curve.map(p => p.before_pct) },
          { name: 'Kararlar sonrası', color: 'var(--chart-1)', values: mc.exceedance_curve.map(p => p.after_pct) },
        ],
        xFormat: compactTL, yFormat: v => `%${num(v, 0)}`, tipY: v => `%${num(v, 2)}`, tipX: v => `Kayıp ${tl(v)} tutarını aşar`,
        yDomain: [0, 100], vlines: [{ x: budget, label: `Bütçe ${compactTL(budget)} TL` }],
        xTitle: 'Kayıp eşiği (TL)', label: 'Aşılma eğrisi',
      }),
    })}
    ${card({
      title: 'Simülasyon yeterli mi?',
      subtitle: 'Senaryo sayısı arttıkça ortalama kayıp sabit bir değere oturur (yakınsama)',
      body: `${lines({
        x: mc.convergence.map(p => p.iteration),
        series: [
          { name: 'Kararlar öncesi ortalama', color: 'var(--chart-2)', values: mc.convergence.map(p => p.mean_before_tl) },
          { name: 'Kararlar sonrası ortalama', color: 'var(--chart-1)', values: mc.convergence.map(p => p.mean_after_tl) },
        ],
        xFormat: v => num(v, 0), yFormat: compactTL, tipY: tl, tipX: v => `${num(v, 0)} senaryo sonra`,
        xTitle: 'Senaryo sayısı', label: 'Monte Carlo yakınsama grafiği',
      })}<p class="chart-caption">10.000 senaryoda ortalamanın standart hatası ${tl(sc.expected_loss_before_se_tl)}; net katkı tahmini ±${pct(sc.relative_precision_pct, 2)} hassasiyetle bilinir.</p>`,
    })}
  </div>

  <div class="mt-16">${card({
    title: 'Risk bazında karar etkisi',
    subtitle: 'Her riskin beklenen kaybı: kararlar öncesi ve sonrası',
    body: dumbbell({
      items: mc.itemized_risks.map(r => ({
        label: r.title, short: r.title.length > 30 ? r.title.slice(0, 29) + '…' : r.title,
        a: r.expected_loss_before_tl, b: r.expected_loss_after_tl, delta: `net ${compactTL(r.net_savings_tl)} TL`,
        extra: [{ v: tl(r.mitigation_cost_tl), l: 'Önlem maliyeti' }, { v: `${pct(r.prob_before_pct, 0)} → ${pct(r.prob_after_pct, 0)}`, l: 'Gerçekleşme olasılığı' }],
      })),
      aName: 'Kararlar öncesi beklenen kayıp', bName: 'Kararlar sonrası beklenen kayıp', width: 1000, labelW: 250,
    }),
  })}</div>

  <div class="mt-16">${card({
    title: 'Risklerin ayrıntısı',
    flush: true,
    body: table({
      columns: [
        { label: 'Risk', render: r => `<div class="cell-title">${esc(r.title)}</div><div class="muted">${esc(r.meeting_source)}</div>` },
        { label: 'Olasılık (önce : sonra)', num: true, render: r => `${pct(r.prob_before_pct, 0)} : ${pct(r.prob_after_pct, 0)}` },
        { label: 'Beklenen kayıp', num: true, render: r => `${tl(r.expected_loss_before_tl)}<div class="muted">sonra ${tl(r.expected_loss_after_tl)}</div>` },
        { label: 'Önlem maliyeti', num: true, render: r => tl(r.mitigation_cost_tl) },
        { label: 'Net kazanç', num: true, render: r => `<strong style="color:${r.net_savings_tl >= 0 ? 'var(--success)' : 'var(--danger)'}">${tl(r.net_savings_tl)}</strong>` },
        { label: 'Önerilen karar', key: 'business_decision' },
      ],
      rows: mc.itemized_risks,
    }),
  })}</div>

  <div class="grid grid-2 mt-16">
    ${card({
      title: 'Ekonomi kötüleşirse ne olur?',
      subtitle: 'Üç ekonomik senaryo aynı yöntem ve aynı başlangıç değeriyle yeniden hesaplandı',
      body: `${columns({
        labels: mc.stress_regimes.map(r => regimeShort(r.regime_name)),
        series: [
          { name: 'Önlemsiz beklenen kayıp', color: 'var(--chart-2)', values: mc.stress_regimes.map(r => r.before_mean_tl) },
          { name: 'Kararların net katkısı', color: 'var(--chart-1)', values: mc.stress_regimes.map(r => r.net_benefit_tl) },
        ],
        yFormat: compactTL, valueFormat: tl, direct: ['Kararların net katkısı'], directFormat: v => `${compactTL(v)} TL`, label: 'Stres senaryoları',
      })}${table({
        columns: [
          { label: 'Senaryo', render: r => esc(regimeShort(r.regime_name)) },
          { label: 'VaR %95 (önce)', num: true, render: r => tl(r.var_95_before_tl) },
          { label: 'Getiri', num: true, render: r => `<strong>${pct(r.roi_pct)}</strong>` },
        ],
        rows: mc.stress_regimes,
      })}`,
      footer: 'Maliyetler arttıkça önlem almamanın bedeli de artar; bu yüzden kötü senaryolarda kararların getirisi yükselir.',
    })}
    ${card({
      title: 'Görev gecikmesini en çok ne etkiliyor?',
      subtitle: `Random Forest modelinde değişkenlerin önemi : test doğruluğu ${pct(rf.metrics.test_accuracy_pct)}`,
      body: `${barList(rf.feature_importances.map(f => ({ label: f.feature_name, value: f.importance_pct })), { format: v => pct(v, 1) })}
        <div class="divider"></div>
        <h3 class="section-title">Ayırt etme gücü (ROC eğrisi)</h3>
        ${rocChart(rf.metrics, { height: 230 })}
        <p class="chart-caption">Eğri sol üst köşeye ne kadar yakınsa model o kadar iyi ayırt eder. Eğri altındaki alan ${num(rf.metrics.roc_auc, 4)}; kesikli çizgi rastgele tahmindir (0,5).</p>`,
    })}
  </div>`;
}

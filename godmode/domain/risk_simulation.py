"""
Monte Carlo risk ve finansal etki simülasyonu alan katmanı.

Toplantılarda tespit edilen 6 kurumsal riskin üçgensel kayıp dağılımları üzerinden 10.000 iterasyonla karar öncesi ve
sonrası beklenen kayıp, VaR, CVaR, net finansal katkı, ROI, %95 güven aralıkları ve 3 makro stres rejimi hesaplanır.
"""

import math
import random

from ..config import RANDOM_SEED


def run_monte_carlo_simulation(iterations: int = 10000):
    """
    16 kurumsal toplantıdan çıkarılan 6 ana iş riski ve taahhüt kalemi üzerinde
    10.000 iterasyonlu Monte Carlo simülasyonu çalıştırır.
    Ayrıca Baz, Maliyet Şoku ve Döviz/Tedarik Krizi makro stres rejimleri altında beklenen kayıp,
    VaR %95, CVaR %95/%99 ve Net Finansal Karar Katkısını (ROI) hesaplar.
    """
    rng = random.Random(RANDOM_SEED + 7)

    risk_portfolio = [
        {
            "risk_code": "RSK-01",
            "title": "Ödeme Servisi 400ms Yanıt Gecikmesi ve Sepet Terk Kaybı",
            "meeting_source": "Sprint 25 Planlama ve Q3 Ürün Yol Haritası",
            "occurrence_prob_before": 0.85,
            "occurrence_prob_after": 0.18,
            "min_loss_tl": 75000.0,
            "mode_loss_tl": 120000.0,
            "max_loss_tl": 195000.0,
            "mitigation_cost_tl": 28000.0,
            "business_decision": "Redis Önbellek Kümesi Kurulumu ve Ödeme Sorgu İzolasyonu",
        },
        {
            "risk_code": "RSK-02",
            "title": "Kurumsal Banka SLA Gecikme Cezası ve Sözleşme Riski",
            "meeting_source": "Büyük Ölçekli Banka Müşteri Toplantısı",
            "occurrence_prob_before": 0.62,
            "occurrence_prob_after": 0.14,
            "min_loss_tl": 90000.0,
            "mode_loss_tl": 160000.0,
            "max_loss_tl": 310000.0,
            "mitigation_cost_tl": 35000.0,
            "business_decision": "Aktif-Aktif Yedek Sunucu Kümesi ve SLA Eskalasyon Otomasyonu",
        },
        {
            "risk_code": "RSK-03",
            "title": "ISO 27001 ve KVKK Açık Depolama Veri İhlali Riski",
            "meeting_source": "Bilgi Güvenliği ve KVKK Uyum Denetimi",
            "occurrence_prob_before": 0.45,
            "occurrence_prob_after": 0.06,
            "min_loss_tl": 120000.0,
            "mode_loss_tl": 220000.0,
            "max_loss_tl": 450000.0,
            "mitigation_cost_tl": 32000.0,
            "business_decision": "KMS AES-256 Şifreleme ve Otomatik Ses/Kova İmha Politikası",
        },
        {
            "risk_code": "RSK-04",
            "title": "Atıl Bulut Test Sunucuları Kaynak İsrafı",
            "meeting_source": "Q2 Finansal Bütçe ve Maliyet Optimizasyonu",
            "occurrence_prob_before": 0.95,
            "occurrence_prob_after": 0.10,
            "min_loss_tl": 45000.0,
            "mode_loss_tl": 65000.0,
            "max_loss_tl": 95000.0,
            "mitigation_cost_tl": 8000.0,
            "business_decision": "FinOps Mesai Dışı Otomatik Kapatma Betiği ve Spot Geçişi",
        },
        {
            "risk_code": "RSK-05",
            "title": "Lojistik API Senkron Kuyruk Kopması ve Sipariş İptali",
            "meeting_source": "TÜYİD 2023 ve 2024 CEO Panelleri (Tedarik Dayanıklılığı) : Senaryo Varsayımı",
            "occurrence_prob_before": 0.70,
            "occurrence_prob_after": 0.16,
            "min_loss_tl": 50000.0,
            "mode_loss_tl": 85000.0,
            "max_loss_tl": 150000.0,
            "mitigation_cost_tl": 22000.0,
            "business_decision": "RabbitMQ Asenkron Mesaj Kuyruğu ve Üstel Geri Çekilme Mekanizması",
        },
        {
            "risk_code": "RSK-06",
            "title": "Kritik Mühendislik Personeli İşten Ayrılma ve Bilgi Kaybı",
            "meeting_source": "İK Performans ve Liderlik Değerlendirme Toplantısı",
            "occurrence_prob_before": 0.52,
            "occurrence_prob_after": 0.12,
            "min_loss_tl": 80000.0,
            "mode_loss_tl": 140000.0,
            "max_loss_tl": 240000.0,
            "mitigation_cost_tl": 30000.0,
            "business_decision": "Proaktif Terfi Paketi, Teknik Liderlik Ataması ve Hisse Opsiyonu",
        },
    ]

    total_losses_before = []
    total_losses_after = []
    per_risk_stats = {
        r["risk_code"]: {"before_sum": 0.0, "after_sum": 0.0, "triggers_before": 0, "triggers_after": 0}
        for r in risk_portfolio
    }

    budget_limit_tl = 350000.0
    exceed_count_before = 0
    exceed_count_after = 0
    paired_risk_reduction = []

    for _ in range(iterations):
        iter_before = 0.0
        iter_after = 0.0
        for r in risk_portfolio:
            code = r["risk_code"]
            severity_sample = rng.triangular(r["min_loss_tl"], r["max_loss_tl"], r["mode_loss_tl"])

            if rng.random() < r["occurrence_prob_before"]:
                iter_before += severity_sample
                per_risk_stats[code]["before_sum"] += severity_sample
                per_risk_stats[code]["triggers_before"] += 1

            if rng.random() < r["occurrence_prob_after"]:
                mitigated_severity = severity_sample * 0.65
                iter_after += mitigated_severity
                per_risk_stats[code]["after_sum"] += mitigated_severity
                per_risk_stats[code]["triggers_after"] += 1

        total_losses_before.append(iter_before)
        total_losses_after.append(iter_after)
        paired_risk_reduction.append(iter_before - iter_after)
        if iter_before > budget_limit_tl:
            exceed_count_before += 1
        if iter_after > budget_limit_tl:
            exceed_count_after += 1

    # Yakınsama: ortalamaların iterasyon sayısıyla nasıl oturduğu (sıralamadan önce, simülasyon sırasıyla hesaplanır)
    convergence, run_before, run_after = [], 0.0, 0.0
    checkpoints = {max(1, round(iterations * k / 50)) for k in range(1, 51)}
    for i, (vb, va) in enumerate(zip(total_losses_before, total_losses_after), 1):
        run_before += vb
        run_after += va
        if i in checkpoints:
            convergence.append({"iteration": i, "mean_before_tl": round(run_before / i, 0), "mean_after_tl": round(run_after / i, 0)})

    total_losses_before.sort()
    total_losses_after.sort()

    def calc_distribution_metrics(sorted_arr):
        n_len = len(sorted_arr)
        mean_val = sum(sorted_arr) / n_len
        variance = sum((x - mean_val) ** 2 for x in sorted_arr) / n_len
        std_val = math.sqrt(variance)
        p10 = sorted_arr[int(0.10 * n_len)]
        p50 = sorted_arr[int(0.50 * n_len)]
        p90 = sorted_arr[int(0.90 * n_len)]
        var95 = sorted_arr[int(0.95 * n_len)]
        tail95 = sorted_arr[int(0.95 * n_len):]
        cvar95 = sum(tail95) / len(tail95) if tail95 else var95
        tail99 = sorted_arr[int(0.99 * n_len):]
        cvar99 = sum(tail99) / len(tail99) if tail99 else var95
        return {
            "mean_tl": round(mean_val, 0),
            "std_tl": round(std_val, 0),
            "p10_tl": round(p10, 0),
            "p50_median_tl": round(p50, 0),
            "p90_tl": round(p90, 0),
            "var_95_tl": round(var95, 0),
            "cvar_95_tl": round(cvar95, 0),
            "cvar_99_tl": round(cvar99, 0),
            "min_tl": round(sorted_arr[0], 0),
            "max_tl": round(sorted_arr[-1], 0),
        }

    metrics_before = calc_distribution_metrics(total_losses_before)
    metrics_after = calc_distribution_metrics(total_losses_after)

    histogram_bins = []
    bin_edges = [0, 150000, 250000, 350000, 450000, 550000, 650000, 800000, 1500000]
    for b_idx in range(len(bin_edges) - 1):
        low, high = bin_edges[b_idx], bin_edges[b_idx + 1]
        cnt_before = sum(1 for v in total_losses_before if low <= v < high)
        cnt_after = sum(1 for v in total_losses_after if low <= v < high)
        label = f"{int(low/1000)}B-{int(high/1000)}B TL" if high < 1500000 else "800B+ TL"
        histogram_bins.append({
            "bin_label": label,
            "before_pct": round((cnt_before / iterations) * 100, 1),
            "after_pct": round((cnt_after / iterations) * 100, 1),
        })

    # Ayrıntılı dağılım (25 bin TL'lik aralıklar) ve aşılma eğrisi: kaybın belirli bir tutarı aşma olasılığı
    step = 25000
    top = int(max(total_losses_before[-1], total_losses_after[-1]) // step + 1) * step
    distribution, exceedance = [], []
    i_b = i_a = 0
    for low in range(0, top, step):
        high = low + step
        c_b = c_a = 0
        while i_b < iterations and total_losses_before[i_b] < high:
            c_b += 1
            i_b += 1
        while i_a < iterations and total_losses_after[i_a] < high:
            c_a += 1
            i_a += 1
        distribution.append({"from_tl": low, "to_tl": high, "before_pct": round(c_b / iterations * 100, 2), "after_pct": round(c_a / iterations * 100, 2)})
    for threshold in range(0, top + step, step * 2):
        exceedance.append({
            "threshold_tl": threshold,
            "before_pct": round(sum(1 for v in total_losses_before if v > threshold) / iterations * 100, 2),
            "after_pct": round(sum(1 for v in total_losses_after if v > threshold) / iterations * 100, 2),
        })

    total_mitigation_investment = sum(r["mitigation_cost_tl"] for r in risk_portfolio)
    expected_gross_savings = metrics_before["mean_tl"] - metrics_after["mean_tl"]
    net_financial_benefit = expected_gross_savings - total_mitigation_investment
    roi_pct = (net_financial_benefit / total_mitigation_investment) * 100 if total_mitigation_investment > 0 else 0.0

    # Simülasyon güvenilirliği: aynı iterasyondaki karar öncesi/sonrası kayıplar eşleştirilerek
    # net katkının standart hatası, %95 güven aralığı ve kararın maliyetini karşılama olasılığı hesaplanır.
    z_95 = 1.96
    se_before = metrics_before["std_tl"] / math.sqrt(iterations)
    paired_mean = sum(paired_risk_reduction) / iterations
    paired_std = math.sqrt(sum((x - paired_mean) ** 2 for x in paired_risk_reduction) / (iterations - 1))
    se_net = paired_std / math.sqrt(iterations)
    payoff_count = sum(1 for x in paired_risk_reduction if x > total_mitigation_investment)
    simulation_confidence = {
        "expected_loss_before_se_tl": round(se_before, 0),
        "expected_loss_before_ci95_tl": [round(metrics_before["mean_tl"] - z_95 * se_before, 0), round(metrics_before["mean_tl"] + z_95 * se_before, 0)],
        "net_contribution_se_tl": round(se_net, 0),
        "net_contribution_ci95_tl": [round(net_financial_benefit - z_95 * se_net, 0), round(net_financial_benefit + z_95 * se_net, 0)],
        "roi_ci95_pct": [
            round((net_financial_benefit - z_95 * se_net) / total_mitigation_investment * 100, 1),
            round((net_financial_benefit + z_95 * se_net) / total_mitigation_investment * 100, 1),
        ],
        "prob_decision_pays_off_pct": round(payoff_count / iterations * 100, 2),
        "relative_precision_pct": round(z_95 * se_net / net_financial_benefit * 100, 2) if net_financial_benefit else 0.0,
    }

    itemized_decision_impact = []
    for r in risk_portfolio:
        code = r["risk_code"]
        exp_before = per_risk_stats[code]["before_sum"] / iterations
        exp_after = per_risk_stats[code]["after_sum"] / iterations
        savings = exp_before - exp_after
        net_item_benefit = savings - r["mitigation_cost_tl"]
        itemized_decision_impact.append({
            "risk_code": code,
            "title": r["title"],
            "meeting_source": r["meeting_source"],
            "prob_before_pct": round(r["occurrence_prob_before"] * 100, 1),
            "prob_after_pct": round(r["occurrence_prob_after"] * 100, 1),
            "expected_loss_before_tl": round(exp_before, 0),
            "expected_loss_after_tl": round(exp_after, 0),
            "mitigation_cost_tl": round(r["mitigation_cost_tl"], 0),
            "net_savings_tl": round(net_item_benefit, 0),
            "business_decision": r["business_decision"],
        })

    # 3 Makro Stres Rejimi: her rejim aynı tohumla (ortak rassal sayılar) 10.000 iterasyon yeniden simüle edilir.
    # Maliyet Şoku: kayıp şiddeti %30 artar. Döviz/Tedarik Krizi: kayıp şiddeti %50, gerçekleşme olasılığı %10 artar.
    # Önlem maliyetleri karar anında sözleşmeye bağlandığından rejimler arasında sabit tutulur.
    regime_definitions = [
        ("Baz Kurumsal İşletim Rejimi", 1.00, 1.00),
        ("Maliyet Şoku Rejimi (Kayıp Şiddeti +%30)", 1.30, 1.00),
        ("Döviz ve Tedarik Krizi Rejimi (Kayıp Şiddeti +%50, Olasılık +%10)", 1.50, 1.10),
    ]

    def simulate_regime(severity_mult, prob_mult):
        regime_rng = random.Random(RANDOM_SEED + 7)
        before_arr, after_arr = [], []
        for _ in range(iterations):
            it_before = 0.0
            it_after = 0.0
            for r in risk_portfolio:
                severity = regime_rng.triangular(r["min_loss_tl"], r["max_loss_tl"], r["mode_loss_tl"]) * severity_mult
                if regime_rng.random() < min(0.99, r["occurrence_prob_before"] * prob_mult):
                    it_before += severity
                if regime_rng.random() < min(0.99, r["occurrence_prob_after"] * prob_mult):
                    it_after += severity * 0.65
            before_arr.append(it_before)
            after_arr.append(it_after)
        before_arr.sort()
        after_arr.sort()
        return calc_distribution_metrics(before_arr), calc_distribution_metrics(after_arr)

    stress_scenarios = []
    for regime_name, severity_mult, prob_mult in regime_definitions:
        if severity_mult == 1.00 and prob_mult == 1.00:
            reg_before, reg_after = metrics_before, metrics_after
        else:
            reg_before, reg_after = simulate_regime(severity_mult, prob_mult)
        reg_net = reg_before["mean_tl"] - reg_after["mean_tl"] - total_mitigation_investment
        stress_scenarios.append({
            "regime": regime_name,
            "regime_name": regime_name,
            "severity_multiplier": severity_mult,
            "probability_multiplier": prob_mult,
            "expected_loss_before_tl": reg_before["mean_tl"],
            "before_mean_tl": reg_before["mean_tl"],
            "expected_loss_after_tl": reg_after["mean_tl"],
            "after_mean_tl": reg_after["mean_tl"],
            "var_95_before_tl": reg_before["var_95_tl"],
            "cvar_95_before_tl": reg_before["cvar_95_tl"],
            "var_95_after_tl": reg_after["var_95_tl"],
            "net_benefit_tl": round(reg_net, 0),
            "roi_pct": round((reg_net / total_mitigation_investment) * 100, 1),
        })

    return {
        "iterations": iterations,
        "budget_risk_threshold_tl": budget_limit_tl,
        "before_decision_metrics": metrics_before,
        "after_decision_metrics": metrics_after,
        "prob_exceed_budget_before_pct": round((exceed_count_before / iterations) * 100, 2),
        "prob_exceed_budget_after_pct": round((exceed_count_after / iterations) * 100, 2),
        "total_mitigation_cost_tl": round(total_mitigation_investment, 0),
        "expected_gross_risk_reduction_tl": round(expected_gross_savings, 0),
        "net_financial_contribution_tl": round(net_financial_benefit, 0),
        "decision_roi_pct": round(roi_pct, 1),
        "simulation_confidence": simulation_confidence,
        "histogram_bins": histogram_bins,
        "distribution": distribution,
        "exceedance_curve": exceedance,
        "convergence": convergence,
        "itemized_risks": itemized_decision_impact,
        "stress_scenarios": stress_scenarios,
        "stress_regimes": stress_scenarios,
    }

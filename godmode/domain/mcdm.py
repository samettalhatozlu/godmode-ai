"""
Çok kriterli karar verme (MCDM) alan katmanı.

- AHP (Saaty, 1980): ikili karşılaştırma matrisi, özvektör ağırlıkları, λmax, CI, RI ve CR tutarlılık testi
- TOPSIS (Hwang ve Yoon, 1981): vektör normalizasyonu, ideal ve negatif ideal çözüm, öklid uzaklıkları, C*
- AHP ve TOPSIS sıralamalarının Spearman korelasyonuyla karşılaştırılması ve kriter katkılarıyla açıklanabilirlik
- Tek kriterli (one-at-a-time) ağırlık duyarlılık analizi

Bu modül saf hesaplama içerir; veritabanı, dosya veya ağ erişimi yapmaz.
"""

import math

# Saaty Rassallık İndeksi (Random Index - RI) Tablosu (n = 1..10)
SAATY_RI_TABLE = {
    1: 0.00,
    2: 0.00,
    3: 0.58,
    4: 0.90,
    5: 1.12,
    6: 1.24,
    7: 1.32,
    8: 1.41,
    9: 1.45,
    10: 1.49,
}



# ============================================================================
# 2. AHP VE TOPSIS ÇOK KRİTERLİ KARAR DESTEK MOTORU (3 KURUMSAL SENARYO)
# ============================================================================

SCENARIO_DEFINITIONS = {
    "strategic_investment": {
        "scenario_id": "strategic_investment",
        "title": "Senaryo 1: Stratejik Mühendislik ve Altyapı Yatırım Önceliklendirme Kararı",
        "decision_context": (
            "Yönetim Kurulu ve C-Level toplantılarında tespit edilen 4 kritik kurumsal girişimin "
            "bütçe, mühendislik kapasitesi ve gelir koruma etkisine göre AHP ve TOPSIS ile önceliklendirilmesi."
        ),
        "criteria": [
            {
                "code": "C1",
                "name": "Gelir Koruma ve Finansal Getiri Katkısı",
                "type": "benefit",
                "unit": "Skor 1-10",
                "description": "Sepet terk kaybını önleme ve doğrudan nakit tasarrufu sağlama düzeyi",
            },
            {
                "code": "C2",
                "name": "SLA İyileştirme ve Gecikme Azaltımı",
                "type": "benefit",
                "unit": "Skor 1-10",
                "description": "Sistem yanıt sürelerini ve servis kesinti risklerini düşürme etkisi",
            },
            {
                "code": "C3",
                "name": "KVKK ve Bilgi Güvenliği Uyum Katkısı",
                "type": "benefit",
                "unit": "Skor 1-10",
                "description": "Regülasyon uyumu, şifreleme ve veri sızıntısı önleme katkısı",
            },
            {
                "code": "C4",
                "name": "Uygulama Maliyeti ve Bütçe Yükü",
                "type": "cost",
                "unit": "Bin TL",
                "description": "Donanım, lisans ve geliştirme için gereken toplam bütçe",
            },
            {
                "code": "C5",
                "name": "Tamamlanma Süresi ve Operasyonel Karmaşıklık",
                "type": "cost",
                "unit": "Adam-Gün",
                "description": "Canlı ortama geçiş için gereken mühendislik eforu",
            },
        ],
        "pairwise_matrix": [
            [1.000, 2.000, 1.500, 3.000, 4.000],
            [0.500, 1.000, 1.000, 2.500, 3.000],
            [0.667, 1.000, 1.000, 2.000, 3.000],
            [0.333, 0.400, 0.500, 1.000, 1.500],
            [0.250, 0.333, 0.333, 0.667, 1.000],
        ],
        "alternatives": [
            {
                "code": "A1",
                "name": "Redis Önbellek Katmanı ve Ödeme Servisi Optimizasyonu",
                "meeting_ref": "Toplantı #5 : Sprint 25 Planlama ve Mimari Uyum Toplantısı",
                "raw_scores": [9.6, 9.8, 7.2, 45.0, 12.0],
                "business_outcome": (
                    "Ödeme yanıt süresini 400ms seviyesinden 20ms seviyesine indirerek aylık 120.000 TL "
                    "sepet terk kaybını engeller. İlk sırada kaynak tahsisi yapılmalıdır."
                ),
            },
            {
                "code": "A2",
                "name": "KMS AES-256 Şifreleme ve Sıfır Güven Güvenlik Mimarisi",
                "meeting_ref": "Toplantı #9 ve #15 : ISO 27001 Denetimi ve KVKK Uyum Toplantısı",
                "raw_scores": [7.8, 7.4, 9.9, 60.0, 18.0],
                "business_outcome": (
                    "Açık bulut depolama risklerini kapatır ve KVKK idari para cezası riskini "
                    "ortadan kaldırır. Regülasyon güvencesi için kritik yatırımdır."
                ),
            },
            {
                "code": "A3",
                "name": "FinOps Otomatik Sunucu Kapatma ve Kubernetes Spot Geçişi",
                "meeting_ref": "Toplantı #6 ve #12 : Q2 Finansal Bütçe ve Bulut FinOps Toplantısı",
                "raw_scores": [8.9, 6.8, 6.5, 25.0, 10.0],
                "business_outcome": (
                    "Mesai dışı test sunucularını kapatarak yıllık 180.000 TL doğrudan bulut maliyeti "
                    "tasarrufu sağlar. Düşük maliyetli hızlı kazanım projesidir."
                ),
            },
            {
                "code": "A4",
                "name": "RabbitMQ Asenkron Kargo Kuyruk ve Hata Telafi Mimarisi",
                "meeting_ref": "Toplantı #5 : Sprint 25 Mimari Uyum Toplantısı (Kuyruk Mimarisi Senaryo Varsayımı)",
                "raw_scores": [7.5, 8.5, 6.8, 55.0, 22.0],
                "business_outcome": (
                    "Kargo API kesintilerinde sipariş kaybını önler ancak yüksek adam-gün eforu "
                    "nedeniyle Redis geçişi sonrasında ikinci fazda tamamlanmalıdır."
                ),
            },
        ],
    },
    "hr_candidate_selection": {
        "scenario_id": "hr_candidate_selection",
        "title": "Senaryo 2: Kıdemli Backend Geliştirici İsmail : İşe Alım ve Teklif Alternatifleri Karar Modeli",
        "decision_context": (
            "59 dakikalık gerçek mülakat kaydı (Toplantı #2 : Senior Yazılımcı Mülakatı #3.mp3) ve "
            "Campion vd. (1997) yapılandırılmış STAR yaklaşımı doğrultusunda aday İsmail için işe alım, seviye ve "
            "teklif seçeneklerinin AHP ve TOPSIS ile karşılaştırılması. Seçenek puanları, mülakat raporu dikkate "
            "alınarak analist tarafından verilmiş varsayımsal değerlerdir."
        ),
        "criteria": [
            {
                "code": "C1",
                "name": "STAR Metodolojisi Kanıt ve Sonuç Kalitesi",
                "type": "benefit",
                "unit": "Puan 1-5",
                "description": "Mülakatta anlatılan durum, görev, eylem ve sonuçların somutluğu (mülakat raporundaki STAR puanları: 4, 3, 4, 3)",
            },
            {
                "code": "C2",
                "name": "Teknik Mimari Derinlik ve Concurrency Yetkinliği",
                "type": "benefit",
                "unit": "Puan 0-100",
                "description": "Mikroservis bağımsızlığı, loglama, CI/CD, yeniden deneme (retry) ve derleme bağımlılıkları konularındaki teknik derinlik",
            },
            {
                "code": "C3",
                "name": "Kurumsal Kültür Uyumu ve İletişim Dengesi",
                "type": "benefit",
                "unit": "Puan 0-100",
                "description": "Mülakattaki konuşma dengesi (kural tabanlı rol tahminiyle yaklaşık %76 aday / %24 mülakatçı), problem ele alış yaklaşımı ve iletişim",
            },
            {
                "code": "C4",
                "name": "Uzun Vadeli Elde Tutma ve Bağlılık Güvencesi",
                "type": "benefit",
                "unit": "Puan 0-100",
                "description": "12-24 ay içinde şirkette kalma olasılığı, kariyer istikrarı ve teknik aidiyet",
            },
            {
                "code": "C5",
                "name": "Ücret Bandı Sapma ve Oryantasyon Maliyeti",
                "type": "cost",
                "unit": "Maliyet Endeksi",
                "description": "Teklif bütçe tavanı sapma maliyeti ve ekibe entegrasyon süresi (Maliyet kriteri)",
            },
        ],
        "pairwise_matrix": [
            [1.000, 1.000, 2.000, 2.500, 3.500],
            [1.000, 1.000, 2.000, 2.000, 3.000],
            [0.500, 0.500, 1.000, 1.500, 2.000],
            [0.400, 0.500, 0.667, 1.000, 1.500],
            [0.286, 0.333, 0.500, 0.667, 1.000],
        ],
        "alternatives": [
            {
                "code": "A1",
                "name": "İsmail : Doğrudan Kıdemli (Senior) Seviye Teklif Paketi (Önerilen Karar)",
                "meeting_ref": "Toplantı #2 : Kıdemli Backend Geliştirici Teknik Mülakatı (59 Dk Gerçek MP3 Kaydı)",
                "raw_scores": [4.82, 95.0, 94.0, 92.0, 20.0],
                "business_outcome": (
                    "Mülakat raporu adayı Koşullu Olumlu değerlendirmiştir: mikroservis, loglama ve CI/CD konuları güçlü yön, "
                    "retry yaklaşımı ve CI/CD standartları gelişim alanıdır. Kıdemli seviyede teklif, ilk aylarda hedefli mentorluk planıyla önerilir."
                ),
            },
            {
                "code": "A2",
                "name": "İsmail : Teknik Lider / Staff Mühendis Seviyesi ve Çekirdek Ekip Mimarlık Paketi",
                "meeting_ref": "Toplantı #2 : Kıdemli Backend Geliştirici Teknik Mülakatı (59 Dk Gerçek MP3 Kaydı)",
                "raw_scores": [4.65, 96.0, 88.0, 84.0, 32.0],
                "business_outcome": (
                    "Teknik mimari derinliği yeterli olmakla birlikte ilk etapta bireysel katkı sağlayıcı "
                    "(IC - Senior) olarak başlatılması daha dengeli bulunmuştur."
                ),
            },
            {
                "code": "A3",
                "name": "İsmail : Uzman / Mid-Senior Seviye Şartlı Teklif Paketi",
                "meeting_ref": "Toplantı #2 : Kıdemli Backend Geliştirici Teknik Mülakatı (59 Dk Gerçek MP3 Kaydı)",
                "raw_scores": [4.10, 82.0, 86.0, 74.0, 15.0],
                "business_outcome": (
                    "Adayın 6-7 yıllık deneyimi ve mülakatta gösterdiği teknik yeterlilik bu bandın "
                    "üzerinde olup adayı başka firmalara kaptırma riski taşır."
                ),
            },
            {
                "code": "A4",
                "name": "İsmail : İkinci Mülakat Talebi ve Yedek Havuzda Bekletme",
                "meeting_ref": "Toplantı #2 : Kıdemli Backend Geliştirici Teknik Mülakatı (59 Dk Gerçek MP3 Kaydı)",
                "raw_scores": [3.75, 78.0, 80.0, 68.0, 12.0],
                "business_outcome": (
                    "Mülakatçı ve aday görüşmesi 59 dakika boyunca tüm teknik kriterlerde "
                    "netleştiğinden ek mülakat gereksiz zaman ve fırsat maliyetidir."
                ),
            },
        ],
    },
    "board_risk_mitigation": {
        "scenario_id": "board_risk_mitigation",
        "title": "Senaryo 3: Yönetim Kurulu Kurumsal Risk Müdahale Stratejisi Seçimi",
        "decision_context": (
            "Yönetim Kurulu toplantılarında ele alınan 4 kurumsal risk müdahale stratejisinin "
            "finansal koruma, itibar güvencesi, aciliyet, sermaye gideri ve operasyonel kesinti kriterleriyle değerlendirilmesi."
        ),
        "criteria": [
            {
                "code": "C1",
                "name": "Finansal Kayıp ve SLA Ceza Önleme Etkisi",
                "type": "benefit",
                "unit": "Bin TL/Ay",
                "description": "Müdahalenin aylık bazda koruduğu doğrudan gelir ve önlediği sözleşme cezası",
            },
            {
                "code": "C2",
                "name": "Kurumsal İtibar ve Müşteri Sadakati Koruma",
                "type": "benefit",
                "unit": "Skor 1-10",
                "description": "Bankacılık ve kurumsal müşterilerde güven kaybını önleme düzeyi",
            },
            {
                "code": "C3",
                "name": "Yasal Regülasyon ve Denetim Uyumu",
                "type": "benefit",
                "unit": "Skor 1-10",
                "description": "BDDK, KVKK ve ISO 27001 denetimlerinden tam uyumlulukla geçme katkısı",
            },
            {
                "code": "C4",
                "name": "Sermaye Harcaması ve Yatırım Maliyeti",
                "type": "cost",
                "unit": "Bin TL",
                "description": "Stratejinin uygulanması için gereken doğrudan nakit bütçe",
            },
            {
                "code": "C5",
                "name": "Geçiş Sürecinde Operasyonel Kesinti Riski",
                "type": "cost",
                "unit": "Risk Endeksi 1-10",
                "description": "Mimari değişiklik sırasında canlı sistemde oluşabilecek geçici yavaşlama riski",
            },
        ],
        "pairwise_matrix": [
            [1.000, 1.500, 2.000, 3.000, 4.000],
            [0.667, 1.000, 1.500, 2.500, 3.000],
            [0.500, 0.667, 1.000, 2.000, 2.500],
            [0.333, 0.400, 0.500, 1.000, 1.500],
            [0.250, 0.333, 0.400, 0.667, 1.000],
        ],
        "alternatives": [
            {
                "code": "S1",
                "name": "Aktif-Aktif Yedekli Ödeme ve Banka SLA Kümesi",
                "meeting_ref": "Toplantı #6 ve #13 : Banka Müşteri ve Yönetim Kurulu Toplantısı",
                "raw_scores": [280.0, 9.8, 9.2, 65.0, 3.0],
                "business_outcome": (
                    "En yüksek gelir ve SLA ceza korumasını (280.000 TL) sağladığı için hem AHP hem TOPSIS "
                    "modellerinde 1. sırada yer almaktadır."
                ),
            },
            {
                "code": "S2",
                "name": "Tam Kapalı Devre Şirket İçi Yapay Zeka ve KMS İzolasyonu",
                "meeting_ref": "Toplantı #9 ve #15 : ISO 27001 ve Hukuk KVKK Toplantısı",
                "raw_scores": [220.0, 9.4, 9.9, 55.0, 2.0],
                "business_outcome": (
                    "Sıfır veri sızıntısı ve çok düşük geçiş riski ile 2. sırada yer alarak "
                    "kurumsal güvenlik omurgasını oluşturur."
                ),
            },
            {
                "code": "S3",
                "name": "Otonom FinOps Kaynak Kapatma ve Spot Maliyet Kalkanı",
                "meeting_ref": "Toplantı #6 ve #12 : Q2 Finansal Bütçe ve Maliyet Optimizasyonu",
                "raw_scores": [155.0, 7.2, 6.8, 24.0, 1.8],
                "business_outcome": (
                    "Düşük yatırım maliyeti (24.000 TL) ve düşük geçiş riski sayesinde AHP oransal maliyet avantajında 3. sıraya "
                    "yükselirken, TOPSIS mutlak gelir koruma uzaklığında 4. sırada konumlanır."
                ),
            },
            {
                "code": "S4",
                "name": "Çok Bölgeli Lojistik ve Tedarik Zinciri Yedekleme Hattı",
                "meeting_ref": "Toplantı #3 ve #4 : TÜYİD CEO Panelleri (Güvenli Tedarik ve Tedarik Dayanıklılığı)",
                "raw_scores": [215.0, 8.7, 7.8, 56.0, 3.8],
                "business_outcome": (
                    "TOPSIS Öklid uzaklığında yüksek gelir koruması (215.000 TL) nedeniyle 3. sıraya çıkarken, "
                    "maliyet ve geçiş riski nedeniyle AHP modelinde 4. sırada yer alır."
                ),
            },
        ],
    },
}


def run_ahp_and_topsis_analysis(scenario_key: str = "strategic_investment", custom_weights: list = None):
    """
    Seçilen kurumsal senaryo için:
    1. AHP ikili karşılaştırma matrisinden özvektör ağırlıklarını (w_i), lambda_max, CI, RI ve CR değerlerini hesaplar.
    2. Alternatiflerin kriter bazlı katkı ayrıştırmasını (yönetimsel karar açıklanabilirliği) hesaplar.
    3. TOPSIS vektör normalizasyonu (r_ij), ağırlıklı karar matrisi (v_ij), İdeal (A+) ve Negatif İdeal (A-) çözümler,
       Öklid uzaklıkları (S+, S-) ve İdeal Çözüme Yakınlık Katsayısı (C*) değerlerini hesaplar.
    4. AHP ve TOPSIS sıralamalarını karşılaştırır ve Spearman sıra korelasyonunu raporlar.
    """
    scenario = SCENARIO_DEFINITIONS.get(scenario_key, SCENARIO_DEFINITIONS["strategic_investment"])
    criteria = scenario["criteria"]
    pairwise = scenario["pairwise_matrix"]
    alternatives = scenario["alternatives"]
    n = len(criteria)
    m = len(alternatives)

    # --- ADIM 1: AHP Sütun Normalizasyonu ve Kriter Ağırlık Vektörü (w) ---
    col_sums = [sum(pairwise[i][j] for i in range(n)) for j in range(n)]
    normalized_pairwise = [
        [round(pairwise[i][j] / col_sums[j], 4) for j in range(n)]
        for i in range(n)
    ]
    ahp_weights = [
        sum(pairwise[i][j] / col_sums[j] for j in range(n)) / n
        for i in range(n)
    ]

    if custom_weights and len(custom_weights) == n and sum(custom_weights) > 0:
        total_w = sum(custom_weights)
        active_weights = [w / total_w for w in custom_weights]
    else:
        active_weights = ahp_weights

    # --- ADIM 2: AHP Tutarlılık Analizi (A * w, lambda_max, CI, RI, CR) ---
    aw_vector = [
        sum(pairwise[i][j] * ahp_weights[j] for j in range(n))
        for i in range(n)
    ]
    lambda_values = [aw_vector[i] / ahp_weights[i] for i in range(n)]
    lambda_max = sum(lambda_values) / n
    ci = (lambda_max - n) / (n - 1) if n > 1 else 0.0
    ri = SAATY_RI_TABLE.get(n, 1.12)
    cr = ci / ri if ri > 0 else 0.0
    is_consistent = cr < 0.10

    # --- ADIM 3: AHP Alternatif Skorlama ve Açıklanabilirlik Ayrıştırması ---
    ahp_alt_norm_matrix = [[0.0] * n for _ in range(m)]
    for j in range(n):
        c_type = criteria[j]["type"]
        if c_type == "benefit":
            col_total = sum(alternatives[i]["raw_scores"][j] for i in range(m))
            for i in range(m):
                ahp_alt_norm_matrix[i][j] = alternatives[i]["raw_scores"][j] / col_total
        else:
            inv_vals = [1.0 / max(0.0001, alternatives[i]["raw_scores"][j]) for i in range(m)]
            inv_total = sum(inv_vals)
            for i in range(m):
                ahp_alt_norm_matrix[i][j] = inv_vals[i] / inv_total

    ahp_scores = []
    ahp_contributions = []
    for i in range(m):
        contribs = [ahp_alt_norm_matrix[i][j] * active_weights[j] for j in range(n)]
        ahp_contributions.append(contribs)
        ahp_scores.append(sum(contribs))

    # --- ADIM 4: TOPSIS Vektör Normalizasyonu ve İdeal Çözüm Uzaklıkları ---
    euclid_col_norms = [
        math.sqrt(sum(alternatives[i]["raw_scores"][j] ** 2 for i in range(m)))
        for j in range(n)
    ]
    topsis_norm_matrix = [
        [alternatives[i]["raw_scores"][j] / euclid_col_norms[j] for j in range(n)]
        for i in range(m)
    ]
    topsis_weighted_matrix = [
        [topsis_norm_matrix[i][j] * active_weights[j] for j in range(n)]
        for i in range(m)
    ]

    ideal_best = []
    ideal_worst = []
    for j in range(n):
        col_vals = [topsis_weighted_matrix[i][j] for i in range(m)]
        if criteria[j]["type"] == "benefit":
            ideal_best.append(max(col_vals))
            ideal_worst.append(min(col_vals))
        else:
            ideal_best.append(min(col_vals))
            ideal_worst.append(max(col_vals))

    s_plus = []
    s_minus = []
    c_star = []
    for i in range(m):
        sp = math.sqrt(sum((topsis_weighted_matrix[i][j] - ideal_best[j]) ** 2 for j in range(n)))
        sm = math.sqrt(sum((topsis_weighted_matrix[i][j] - ideal_worst[j]) ** 2 for j in range(n)))
        s_plus.append(sp)
        s_minus.append(sm)
        c_star.append(sm / (sp + sm) if (sp + sm) > 0 else 0.0)

    ahp_order = sorted(range(m), key=lambda idx: ahp_scores[idx], reverse=True)
    topsis_order = sorted(range(m), key=lambda idx: c_star[idx], reverse=True)

    ahp_ranks = [0] * m
    topsis_ranks = [0] * m
    for rank_idx, alt_idx in enumerate(ahp_order, start=1):
        ahp_ranks[alt_idx] = rank_idx
    for rank_idx, alt_idx in enumerate(topsis_order, start=1):
        topsis_ranks[alt_idx] = rank_idx

    d_sq_sum = sum((ahp_ranks[i] - topsis_ranks[i]) ** 2 for i in range(m))
    spearman_rho = 1.0 - (6.0 * d_sq_sum) / (m * (m ** 2 - 1)) if m > 1 else 1.0

    criteria_report = []
    for j in range(n):
        criteria_report.append({
            "code": criteria[j]["code"],
            "name": criteria[j]["name"],
            "type": "Fayda" if criteria[j]["type"] == "benefit" else "Maliyet",
            "unit": criteria[j]["unit"],
            "description": criteria[j]["description"],
            "ahp_weight": round(ahp_weights[j], 4),
            "ahp_weight_pct": round(ahp_weights[j] * 100, 2),
            "active_weight_pct": round(active_weights[j] * 100, 2),
            "aw_value": round(aw_vector[j], 4),
            "lambda_i": round(lambda_values[j], 4),
            "ideal_best_v": round(ideal_best[j], 4),
            "ideal_worst_v": round(ideal_worst[j], 4),
        })

    comparative_results = []
    for i in range(m):
        # Katkı payı: kriter katkısının alternatifin toplam AHP puanı içindeki oranı (sum = %100)
        score_total = ahp_scores[i] if ahp_scores[i] > 0 else 1.0
        contrib_pairs = sorted(
            [(criteria[j]["name"], ahp_contributions[i][j] / score_total * 100, criteria[j]["code"]) for j in range(n)],
            key=lambda x: x[1],
            reverse=True,
        )
        explainability_text = (
            f"AHP karar puanının (%{ahp_scores[i] * 100:.2f}) %{contrib_pairs[0][1]:.1f} kadarı {contrib_pairs[0][2]} ({contrib_pairs[0][0]}) ve "
            f"%{contrib_pairs[1][1]:.1f} kadarı {contrib_pairs[1][2]} ({contrib_pairs[1][0]}) kriterlerinden gelmektedir."
        )
        criterion_breakdown = [
            {
                "criterion_code": criteria[j]["code"],
                "criterion_name": criteria[j]["name"],
                "raw_value": alternatives[i]["raw_scores"][j],
                "ahp_contribution_pct": round(ahp_contributions[i][j] * 100, 2),
                "topsis_norm_r": round(topsis_norm_matrix[i][j], 4),
                "topsis_weighted_v": round(topsis_weighted_matrix[i][j], 4),
            }
            for j in range(n)
        ]
        comparative_results.append({
            "code": alternatives[i]["code"],
            "name": alternatives[i]["name"],
            "meeting_ref": alternatives[i]["meeting_ref"],
            "raw_scores": alternatives[i]["raw_scores"],
            "criterion_breakdown": criterion_breakdown,
            "weighted_topsis_vector": [round(v, 4) for v in topsis_weighted_matrix[i]],
            "ahp_score": round(ahp_scores[i], 4),
            "ahp_score_pct": round(ahp_scores[i] * 100, 2),
            "ahp_rank": ahp_ranks[i],
            "topsis_s_plus": round(s_plus[i], 4),
            "topsis_s_minus": round(s_minus[i], 4),
            "topsis_c_star": round(c_star[i], 4),
            "topsis_c_star_pct": round(c_star[i] * 100, 2),
            "topsis_rank": topsis_ranks[i],
            "rank_agreement": "Tam Uyum" if ahp_ranks[i] == topsis_ranks[i] else "Metodolojik Fark",
            "explainability": explainability_text,
            "business_outcome": alternatives[i]["business_outcome"],
        })

    comparative_results.sort(key=lambda x: x["ahp_rank"])

    return {
        "scenario_id": scenario["scenario_id"],
        "title": scenario["title"],
        "decision_context": scenario["decision_context"],
        "consistency": {
            "n_criteria": n,
            "lambda_max": round(lambda_max, 4),
            "ci": round(ci, 4),
            "ri": round(ri, 2),
            "cr": round(cr, 4),
            "cr_pct": round(cr * 100, 2),
            "threshold": 0.10,
            "is_consistent": is_consistent,
            "status_text": (
                f"Tutarlılık Oranı CR = {cr:.4f} < 0.10 olduğundan Saaty ikili karşılaştırma matrisi bilimsel olarak tutarlıdır."
                if is_consistent
                else f"Tutarlılık Oranı CR = {cr:.4f} >= 0.10 olduğundan ikili karşılaştırmalar gözden geçirilmelidir."
            ),
        },
        "pairwise_matrix": pairwise,
        "normalized_pairwise": normalized_pairwise,
        "criteria": criteria_report,
        "comparative_ranking": comparative_results,
        "spearman_rank_correlation": round(spearman_rho, 4),
        "recommended_alternative": comparative_results[0],
    }


def run_ahp_weight_sensitivity(scenario_key: str = "strategic_investment", deltas_pct=(-30, -20, -10, 10, 20, 30)):
    """
    Tek seferde bir kriter (one-at-a-time) duyarlılık analizi:
    Her kriterin AHP ağırlığı göreli olarak değiştirilir, diğer kriterler oranları korunarak yeniden
    normalize edilir ve AHP ile TOPSIS'in 1. sıra önerisinin değişip değişmediği izlenir.
    Ayrıca 1. sıranın değiştiği en küçük göreli ağırlık sapması (kritik eşik) %1 adımlarla aranır.
    """
    base = run_ahp_and_topsis_analysis(scenario_key)
    base_weights = [c["ahp_weight"] for c in base["criteria"]]
    base_top = base["recommended_alternative"]["code"]
    base_topsis_top = min(base["comparative_ranking"], key=lambda r: r["topsis_rank"])["code"]
    n = len(base_weights)

    def perturbed(j, delta_pct):
        new_wj = base_weights[j] * (1 + delta_pct / 100.0)
        rest = sum(base_weights) - base_weights[j]
        scale = (1.0 - new_wj) / rest if rest > 0 else 0.0
        return [new_wj if k == j else base_weights[k] * scale for k in range(n)]

    def tops(weights):
        res = run_ahp_and_topsis_analysis(scenario_key, custom_weights=weights)
        ahp_top = res["recommended_alternative"]["code"]
        topsis_top = min(res["comparative_ranking"], key=lambda r: r["topsis_rank"])["code"]
        return ahp_top, topsis_top

    rows = []
    stable_cases = 0
    total_cases = 0
    for j, crit in enumerate(base["criteria"]):
        cells = []
        for d in deltas_pct:
            ahp_top, topsis_top = tops(perturbed(j, d))
            stable = ahp_top == base_top and topsis_top == base_topsis_top
            stable_cases += 1 if stable else 0
            total_cases += 1
            cells.append({"delta_pct": d, "ahp_top": ahp_top, "topsis_top": topsis_top, "stable": stable})

        critical = None
        for step in range(1, 101):
            for sign in (-1, 1):
                d = sign * step
                if base_weights[j] * (1 + d / 100.0) <= 0 or base_weights[j] * (1 + d / 100.0) >= 1:
                    continue
                if tops(perturbed(j, d))[0] != base_top:
                    critical = d
                    break
            if critical is not None:
                break

        rows.append({
            "code": crit["code"],
            "name": crit["name"],
            "base_weight_pct": crit["ahp_weight_pct"],
            "perturbations": cells,
            "critical_delta_pct": critical,
            "critical_weight_pct": round(base_weights[j] * (1 + critical / 100.0) * 100, 2) if critical is not None else None,
        })

    stability_pct = stable_cases / total_cases * 100 if total_cases else 0.0
    most_sensitive = min(
        (r for r in rows if r["critical_delta_pct"] is not None),
        key=lambda r: abs(r["critical_delta_pct"]),
        default=None,
    )
    if most_sensitive:
        finding = (
            f"{len(deltas_pct) * n} ağırlık sapması senaryosunun %{stability_pct:.1f} kadarında AHP ve TOPSIS 1. sıra önerisi değişmemiştir. "
            f"1. sıra önerisi en çok {most_sensitive['code']} ({most_sensitive['name']}) kriterine duyarlıdır: bu kriterin ağırlığı "
            f"göreli %{most_sensitive['critical_delta_pct']:+d} değiştiğinde (ağırlık %{most_sensitive['critical_weight_pct']:.2f}) öneri değişmektedir."
        )
    else:
        finding = (
            f"{len(deltas_pct) * n} ağırlık sapması senaryosunun %{stability_pct:.1f} kadarında 1. sıra önerisi değişmemiş; "
            "%100'e kadar tek kriter sapmasında AHP 1. sıra önerisini değiştiren bir eşik bulunmamıştır."
        )

    return {
        "scenario_id": base["scenario_id"],
        "base_recommendation": base_top,
        "deltas_pct": list(deltas_pct),
        "criteria_sensitivity": rows,
        "stability_pct": round(stability_pct, 1),
        "finding": finding,
    }

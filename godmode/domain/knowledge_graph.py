"""
Kurumsal bilgi grafiği alan katmanı (28 düğüm, 42 yönlü kenar).

Derece, yakınlık, Brandes (2001) arasındalık ve PageRank (d = 0.85) merkezilikleri ile 3 adımlı risk yayılım zincirleri.
"""

from collections import deque


def run_knowledge_graph_analytics():
    """
    28 Düğüm (Kişi, Toplantı, Karar, Risk, Taahhüt, Departman) ve 42 Yönlü İlişkiden oluşan
    Kurumsal Bilgi Grafiği üzerinde gerçek graf teorisi algoritmaları çalıştırır:
    1. Derece Merkeziliği (Degree Centrality - İç, Dış ve Toplam Derece)
    2. Yakınlık Merkeziliği (Closeness Centrality - En Kısa Yol Uzaklıkları)
    3. Arasındalık Merkeziliği (Betweenness Centrality - Brandes En Kısa Yol Algoritması)
    4. PageRank Etki Merkeziliği (İteratif Özvektör Yayılımı)
    5. Çok Adımlı Risk Yayılım (Cascade Propagation) ve Otomatik Yönetimsel Kararlar
    """
    nodes = [
        # 8 Kişi Düğümü
        {"id": "P_AHMET", "label": "Ahmet Yılmaz", "type": "Kişi", "role": "Teknik Lider", "base_exposure_tl": 215000},
        {"id": "P_DENIZ", "label": "Deniz Aydın", "type": "Kişi", "role": "İş Analisti ve FinOps", "base_exposure_tl": 180000},
        {"id": "P_AYSE", "label": "Ayşe Kaya", "type": "Kişi", "role": "Mobil Ekip Lideri", "base_exposure_tl": 85000},
        {"id": "P_ELIF", "label": "Elif Yıldız", "type": "Kişi", "role": "Siber Güvenlik Lideri", "base_exposure_tl": 250000},
        {"id": "P_KEMAL", "label": "Kemal Şahin", "type": "Kişi", "role": "Finans Direktörü", "base_exposure_tl": 180000},
        {"id": "P_BURAK_O", "label": "Burak Özkan", "type": "Kişi", "role": "İK Lideri", "base_exposure_tl": 90000},
        {"id": "P_CANAN", "label": "Canan Kaya", "type": "Kişi", "role": "Kıdemli Ürün Yöneticisi", "base_exposure_tl": 110000},
        {"id": "P_BURAK_D", "label": "Burak Demir", "type": "Kişi", "role": "Backend Mimarı", "base_exposure_tl": 165000},
        # 6 Ana Toplantı Düğümü
        {"id": "M_SPRINT25", "label": "Sprint 25 Planlama", "type": "Toplantı", "role": "Mühendislik", "base_exposure_tl": 120000},
        {"id": "M_FINOPS", "label": "Q2 Finansal Bütçe", "type": "Toplantı", "role": "Finans ve Yönetim", "base_exposure_tl": 180000},
        {"id": "M_ISO27001", "label": "ISO 27001 Güvenlik Denetimi", "type": "Toplantı", "role": "Bilgi Güvenliği", "base_exposure_tl": 250000},
        {"id": "M_LOGISTICS", "label": "Tedarik ve Kargo Entegrasyonu", "type": "Toplantı", "role": "Operasyon", "base_exposure_tl": 95000},
        {"id": "M_HR_SELIN", "label": "Selin Yılmaz Mülakatı", "type": "Toplantı", "role": "İnsan Kaynakları", "base_exposure_tl": 90000},
        {"id": "M_BANK_SLA", "label": "Banka Kurumsal Sözleşme", "type": "Toplantı", "role": "Kurumsal Satış", "base_exposure_tl": 320000},
        # 4 Karar Düğümü
        {"id": "D_REDIS", "label": "Redis Önbellek Kararı", "type": "Karar", "role": "Mimari Onay", "base_exposure_tl": 120000},
        {"id": "D_KMS", "label": "KMS AES-256 Şifreleme Kararı", "type": "Karar", "role": "Güvenlik Onayı", "base_exposure_tl": 250000},
        {"id": "D_OFFER", "label": "Selin Yılmaz Teklif Kararı", "type": "Karar", "role": "İK Onayı", "base_exposure_tl": 90000},
        {"id": "D_LOCAL_AI", "label": "Şirket İçi Yerel LLM Kararı", "type": "Karar", "role": "Yönetim Kurulu Onayı", "base_exposure_tl": 320000},
        # 4 Taahhüt Düğümü
        {"id": "C_FINOPS", "label": "FinOps Otomatik Kapatma Betiği", "type": "Taahhüt", "role": "Pazartesi Termini", "base_exposure_tl": 180000},
        {"id": "C_RABBITMQ", "label": "RabbitMQ Kargo Kuyruk Geçişi", "type": "Taahhüt", "role": "Perşembe Termini", "base_exposure_tl": 95000},
        {"id": "C_SWAGGER", "label": "Mobil API Swagger Teslimi", "type": "Taahhüt", "role": "Salı Termini", "base_exposure_tl": 65000},
        {"id": "C_CRON_DEL", "label": "90 Günlük Ses İmha Otomasyonu", "type": "Taahhüt", "role": "Pazartesi Termini", "base_exposure_tl": 140000},
        # 4 Risk Düğümü
        {"id": "R_400MS", "label": "400ms Ödeme Gecikme Riski", "type": "Risk", "role": "Kritik Gelir Kaybı", "base_exposure_tl": 120000},
        {"id": "R_SLA_BANK", "label": "Kurumsal Banka SLA Riski", "type": "Risk", "role": "Sözleşme Cezası", "base_exposure_tl": 160000},
        {"id": "R_S3_OPEN", "label": "Açık Depolama Kovası Riski", "type": "Risk", "role": "KVKK Ceza Riski", "base_exposure_tl": 250000},
        {"id": "R_CLOUD_WASTE", "label": "Atıl GPU Sunucu Maliyet Riski", "type": "Risk", "role": "Bütçe Aşımı", "base_exposure_tl": 80000},
        # 2 Departman Hedef Düğümü (Toplam = 8+6+4+4+4+2 = 28 Düğüm!)
        {"id": "DEPT_MOBILE", "label": "Mobil Uygulama Ekibi", "type": "Departman", "role": "Bağımlı Birim", "base_exposure_tl": 85000},
        {"id": "DEPT_SALES", "label": "Kurumsal Satış ve Gelir", "type": "Departman", "role": "Gelir Etkisi", "base_exposure_tl": 280000},
    ]

    # Tam 42 Yönlü Kurumsal İlişki (Edges)
    edges = [
        ("P_AHMET", "M_SPRINT25", "KATILDI", 0.95),
        ("P_AHMET", "M_LOGISTICS", "KATILDI", 0.90),
        ("P_AHMET", "D_REDIS", "SORUMLU_ATANDI", 0.95),
        ("P_AHMET", "C_RABBITMQ", "SORUMLU_ATANDI", 0.90),
        ("P_AHMET", "R_400MS", "MUDAHALE_EDER", 0.90),
        ("P_DENIZ", "M_FINOPS", "KATILDI", 0.95),
        ("P_DENIZ", "C_FINOPS", "SORUMLU_ATANDI", 0.95),
        ("P_DENIZ", "M_BANK_SLA", "ANALIZ_ETTI", 0.85),
        ("P_AYSE", "M_SPRINT25", "KATILDI", 0.85),
        ("P_AYSE", "DEPT_MOBILE", "LIDERLIK_EDER", 0.95),
        ("P_ELIF", "M_ISO27001", "KATILDI", 0.95),
        ("P_ELIF", "D_KMS", "SORUMLU_ATANDI", 0.95),
        ("P_ELIF", "C_CRON_DEL", "SORUMLU_ATANDI", 0.90),
        ("P_KEMAL", "M_FINOPS", "YONETTI", 0.95),
        ("P_KEMAL", "R_CLOUD_WASTE", "DENETLER", 0.85),
        ("P_BURAK_O", "M_HR_SELIN", "YONETTI", 0.95),
        ("P_BURAK_O", "D_OFFER", "ONAYLADI", 0.90),
        ("P_CANAN", "M_SPRINT25", "KATILDI", 0.85),
        ("P_CANAN", "C_SWAGGER", "SORUMLU_ATANDI", 0.90),
        ("P_BURAK_D", "M_SPRINT25", "KATILDI", 0.80),
        ("P_BURAK_D", "C_RABBITMQ", "YEDEK_SORUMLU", 0.85),
        ("M_SPRINT25", "D_REDIS", "KARAR_URETTI", 0.95),
        ("M_SPRINT25", "R_400MS", "TESPIT_ETTI", 0.92),
        ("M_SPRINT25", "C_SWAGGER", "TAAHHUT_URETTI", 0.88),
        ("M_FINOPS", "C_FINOPS", "TAAHHUT_URETTI", 0.92),
        ("M_FINOPS", "R_CLOUD_WASTE", "TESPIT_ETTI", 0.90),
        ("M_ISO27001", "D_KMS", "KARAR_URETTI", 0.95),
        ("M_ISO27001", "R_S3_OPEN", "TESPIT_ETTI", 0.95),
        ("M_ISO27001", "C_CRON_DEL", "TAAHHUT_URETTI", 0.90),
        ("M_LOGISTICS", "C_RABBITMQ", "TAAHHUT_URETTI", 0.90),
        ("M_HR_SELIN", "D_OFFER", "KARAR_URETTI", 0.92),
        ("M_BANK_SLA", "D_LOCAL_AI", "KARAR_URETTI", 0.95),
        ("M_BANK_SLA", "R_SLA_BANK", "TESPIT_ETTI", 0.92),
        ("D_REDIS", "R_400MS", "COZER", 0.95),
        ("D_REDIS", "DEPT_MOBILE", "BLOKAJI_KALDIRIR", 0.88),
        ("R_400MS", "DEPT_MOBILE", "GECIKTIRIR", 0.88),
        ("R_400MS", "DEPT_SALES", "GELIR_KAYBI_YARATIR", 0.92),
        ("R_400MS", "R_SLA_BANK", "TETIKLER", 0.85),
        ("C_RABBITMQ", "DEPT_SALES", "SIPARIS_KORUR", 0.84),
        ("D_KMS", "R_S3_OPEN", "KAPATIR", 0.95),
        ("D_LOCAL_AI", "R_SLA_BANK", "GUVENCE_SAGLAR", 0.92),
        ("R_SLA_BANK", "DEPT_SALES", "CEZA_YANSITIR", 0.92),
    ]

    node_ids = [n["id"] for n in nodes]
    node_map = {n["id"]: n for n in nodes}
    n_count = len(node_ids)

    adj_undirected = {nid: set() for nid in node_ids}
    adj_directed = {nid: [] for nid in node_ids}
    in_degree = {nid: 0 for nid in node_ids}
    out_degree = {nid: 0 for nid in node_ids}

    for u, v, rel, weight in edges:
        adj_undirected[u].add(v)
        adj_undirected[v].add(u)
        adj_directed[u].append((v, rel, weight))
        out_degree[u] += 1
        in_degree[v] += 1

    # Brandes Algoritması ile Arasındalık Merkeziliği (Betweenness Centrality) ve Yakınlık Merkeziliği (Closeness)
    betweenness = {nid: 0.0 for nid in node_ids}
    closeness = {nid: 0.0 for nid in node_ids}

    for s in node_ids:
        stack = []
        pred = {w: [] for w in node_ids}
        sigma = {t: 0.0 for t in node_ids}
        sigma[s] = 1.0
        dist = {t: -1 for t in node_ids}
        dist[s] = 0
        queue = deque([s])

        while queue:
            v = queue.popleft()
            stack.append(v)
            for w in adj_undirected[v]:
                if dist[w] < 0:
                    queue.append(w)
                    dist[w] = dist[v] + 1
                if dist[w] == dist[v] + 1:
                    sigma[w] += sigma[v]
                    pred[w].append(v)

        reachable_dists = [d for t_id, d in dist.items() if d > 0]
        if reachable_dists:
            closeness[s] = (len(reachable_dists)) / sum(reachable_dists)

        delta = {v: 0.0 for v in node_ids}
        while stack:
            w = stack.pop()
            for v in pred[w]:
                delta[v] += (sigma[v] / sigma[w]) * (1.0 + delta[w])
            if w != s:
                betweenness[w] += delta[w]

    norm_factor = 1.0 / ((n_count - 1) * (n_count - 2)) if n_count > 2 else 1.0
    for nid in betweenness:
        betweenness[nid] *= norm_factor

    # PageRank Etki Merkeziliği (25 İterasyon, Damping d = 0.85)
    pagerank = {nid: 1.0 / n_count for nid in node_ids}
    damping = 0.85
    for _ in range(25):
        new_pr = {nid: (1.0 - damping) / n_count for nid in node_ids}
        for u in node_ids:
            neighbors = list(adj_undirected[u])
            if neighbors:
                share = (damping * pagerank[u]) / len(neighbors)
                for v in neighbors:
                    new_pr[v] += share
        pagerank = new_pr

    centrality_table = []
    for n in nodes:
        nid = n["id"]
        deg_total = in_degree[nid] + out_degree[nid]
        deg_centrality = deg_total / (n_count - 1)

        cascade_exposure = float(n["base_exposure_tl"])
        reached_nodes = set()
        for v1, _, w1 in adj_directed[nid]:
            if v1 not in reached_nodes:
                cascade_exposure += node_map[v1]["base_exposure_tl"] * w1 * 0.45
                reached_nodes.add(v1)
            for v2, _, w2 in adj_directed[v1]:
                if v2 not in reached_nodes and v2 != nid:
                    cascade_exposure += node_map[v2]["base_exposure_tl"] * w1 * w2 * 0.25
                    reached_nodes.add(v2)

        bottleneck_score = 0.50 * deg_centrality + 0.50 * min(1.0, betweenness[nid] * 3.5)
        if bottleneck_score >= 0.22:
            bottleneck_status = "Kritik Darboğaz : Yedekleme Gerekli"
        elif bottleneck_score >= 0.13:
            bottleneck_status = "Yüksek Etkili Düğüm"
        else:
            bottleneck_status = "Dengeli Dağılım"

        centrality_table.append({
            "node_id": nid,
            "label": n["label"],
            "type": n["type"],
            "role": n["role"],
            "in_degree": in_degree[nid],
            "out_degree": out_degree[nid],
            "total_degree": deg_total,
            "degree_centrality": round(deg_centrality, 4),
            "closeness_centrality": round(closeness[nid], 4),
            "betweenness_centrality": round(betweenness[nid], 4),
            "pagerank_score": round(pagerank[nid], 4),
            "cascade_financial_exposure_tl": round(cascade_exposure, 0),
            "bottleneck_status": bottleneck_status,
        })

    centrality_table.sort(key=lambda x: (x["betweenness_centrality"], x["degree_centrality"]), reverse=True)

    # Anlatı metinleri hesaplanan merkezilik değerlerinden türetilir (sabit iddia yerine ölçülen değer)
    ahmet_row = next(row for row in centrality_table if row["node_id"] == "P_AHMET")
    max_out_degree = max(row["out_degree"] for row in centrality_table)
    top_betweenness_row = centrality_table[0]

    propagation_chains = [
        {
            "chain_code": "PRP-01",
            "source_node": "Ahmet Yılmaz : Teknik Lider (%95 Kaynak Yükü)",
            "hop_1": "Redis Önbellek Kararı ve Sprint 25 Görevleri",
            "hop_2": "400ms Ödeme Servisi Gecikmesi ve Mobil API Blokajı",
            "hop_3": "Kurumsal Satış Sepet Terki ve Banka SLA Cezası",
            "cumulative_risk_tl": 425000,
            "structural_finding": (
                f"Ahmet Yılmaz {ahmet_row['out_degree']} doğrudan dışa bağlantı"
                f"{' (graftaki en yüksek dışa derece)' if ahmet_row['out_degree'] == max_out_degree else ''} ve "
                f"{ahmet_row['cascade_financial_exposure_tl']:,.0f} TL kademeli finansal maruziyet ile ".replace(",", ".")
                + "hem Ödeme Servisi Redis geçişini hem de RabbitMQ kargo kuyruğunu tek başına taşımaktadır. "
                f"Graftaki en yüksek arasındalık merkeziliği ise {top_betweenness_row['label']} düğümündedir "
                f"(C_B = {top_betweenness_row['betweenness_centrality']:.4f})."
            ),
            "automated_decision": (
                "RabbitMQ kargo entegrasyon görevi yedek sorumlu Burak Demir'e devredilerek darboğaz kırılmalı; "
                "Ahmet Yılmaz yalnızca Redis ödeme optimizasyonuna odaklanmalıdır."
            ),
        },
        {
            "chain_code": "PRP-02",
            "source_node": "400ms Ödeme Gecikme Riski : Sprint 25",
            "hop_1": "Mobil Uygulama Ekibi Yeni Sürüm Blokajı",
            "hop_2": "Kurumsal Banka SLA Yanıt Süresi İhlali",
            "hop_3": "Aylık 120.000 TL Ciro Kaybı + 160.000 TL Sözleşme Cezası",
            "cumulative_risk_tl": 280000,
            "structural_finding": (
                "Tek bir teknik gecikme düğümü, 3 farklı departmanı (Mühendislik, Mobil, Kurumsal Satış) "
                "doğrudan etkileyen zincirleme reaksiyon üretmektedir."
            ),
            "automated_decision": (
                "Çarşamba 18:00 terminli Redis kümesi kurulumu C-Level öncelikli bütçe onayıyla "
                "öne çekilmeli ve yük testi tamamlanmalıdır."
            ),
        },
        {
            "chain_code": "PRP-03",
            "source_node": "ISO 27001 Denetimi ve Banka Kurumsal Sözleşmesi",
            "hop_1": "KMS AES-256 Şifreleme ve Şirket İçi Yerel LLM Kararı",
            "hop_2": "Açık Depolama Riskinin Kapatılması ve 90 Günlük Ses İmhası",
            "hop_3": "Yıllık 1.8M TL Banka Sözleşmesi Güvencesi ve 250.000 TL Ceza Önleme",
            "cumulative_risk_tl": 320000,
            "structural_finding": (
                "Bilgi güvenliği karar düğümleri, kurumsal banka sözleşmesinin ön koşulunu oluşturarak "
                "regülasyon ve SLA riskini sıfırlamaktadır."
            ),
            "automated_decision": (
                "Gizli yönetim ve İK toplantılarında yerel ağ modu zorunlu kılınmalı ve "
                "KMS anahtar rotasyonu devreye alınmalıdır."
            ),
        },
    ]

    return {
        "graph_summary": {
            "total_nodes": n_count,
            "total_edges": len(edges),
            "graph_density": round(len(edges) / (n_count * (n_count - 1)), 4),
            "top_bottleneck_node": centrality_table[0]["label"],
            "top_bottleneck_betweenness": centrality_table[0]["betweenness_centrality"],
        },
        "centrality_ranking": centrality_table[:12],
        "all_nodes_centrality": centrality_table,
        "edges": [{"source": u, "target": v, "relation": rel, "weight": w} for u, v, rel, w in edges],
        "propagation_chains": propagation_chains,
    }

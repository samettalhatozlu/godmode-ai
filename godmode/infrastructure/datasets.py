"""
Kurumsal veri setleri altyapısı: kanonik CSV dosyalarının SQLite veritabanına yüklenmesi ve dışa aktarımlar.

Kanonik veri setleri (N=120 taahhüt, N=85 İK) sürümlenmiş CSV dosyalarıdır; tablolar boşsa bu dosyalardan birebir
yüklenir. Böylece veritabanı yeniden oluşturulduğunda doğrulanmış model metrikleri aynen yeniden üretilir.
"""

import csv
import io
import json
import os
import sqlite3

from ..config import (
    CANONICAL_COMMITMENT_CSV,
    CANONICAL_COMMITMENT_N,
    CANONICAL_HR_CSV,
    CANONICAL_HR_N,
    DATASETS_DIR,
)
from ..domain.knowledge_graph import run_knowledge_graph_analytics
from ..domain.mcdm import run_ahp_and_topsis_analysis

SCENARIO_EXPORT_LABELS = [
    ("Stratejik_Yatirim", "strategic_investment"),
    ("IK_Aday_Secimi", "hr_candidate_selection"),
    ("Risk_Mudahale", "board_risk_mitigation"),
]


def load_enterprise_datasets(db_path: str, export_dir: str = None):
    """
    Kurumsal toplantı taahhütleri (N=120) ve İK mülakat/elde tutma (N=85) veri setlerini kanonik CSV
    dosyalarından SQLite veritabanına yükler ve kanonik kayıtları CSV + JSON formatlarında dışa aktarır.
    Canlı eklenen toplantı kayıtları (id > N) veritabanında tutulur ancak kanonik dosyalara yazılmaz.
    """
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()

    # Tablo 1: N=120 Kurumsal Sprint ve Toplantı Taahhüt Veri Seti
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS enterprise_commitment_dataset (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            commitment_code TEXT NOT NULL,
            meeting_id INTEGER NOT NULL,
            department TEXT NOT NULL,
            owner_name TEXT NOT NULL,
            story_points INTEGER NOT NULL,
            cross_team_deps INTEGER NOT NULL,
            owner_Load_pct REAL NOT NULL,
            historical_on_time_rate REAL NOT NULL,
            transcript_ambiguity_score REAL NOT NULL,
            estimated_financial_exposure_tl REAL NOT NULL,
            sla_daily_penalty_tl REAL NOT NULL,
            delay_days INTEGER NOT NULL,
            high_risk_label INTEGER NOT NULL,
            business_decision_taken TEXT NOT NULL
        )
    """)

    # Tablo 2: N=85 İK STAR Mülakat ve Elde Tutma Veri Seti
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS enterprise_hr_dataset (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            candidate_code TEXT NOT NULL,
            meeting_id INTEGER NOT NULL,
            person_name TEXT NOT NULL,
            target_role TEXT NOT NULL,
            evaluation_type TEXT NOT NULL,
            star_situation REAL NOT NULL,
            star_task REAL NOT NULL,
            star_action REAL NOT NULL,
            star_result REAL NOT NULL,
            star_avg_score REAL NOT NULL,
            technical_depth_score REAL NOT NULL,
            culture_fit_score REAL NOT NULL,
            talk_ratio_pct REAL NOT NULL,
            salary_band_deviation_pct REAL NOT NULL,
            retention_risk_label INTEGER NOT NULL,
            hr_business_decision TEXT NOT NULL
        )
    """)

    # Kanonik veri setleri sürümlenmiş CSV dosyalarıdır (data/datasets). Tablolar boşsa bu dosyalardan yüklenir;
    # böylece veritabanı silinip yeniden oluşturulduğunda doğrulanmış model metrikleri birebir yeniden üretilir.
    canonical_dir = export_dir or DATASETS_DIR
    for table_name, csv_name in (
        ("enterprise_commitment_dataset", CANONICAL_COMMITMENT_CSV),
        ("enterprise_hr_dataset", CANONICAL_HR_CSV),
    ):
        cursor.execute(f"SELECT COUNT(*) FROM {table_name}")
        if cursor.fetchone()[0] == 0:
            csv_path = os.path.join(canonical_dir, csv_name)
            if not os.path.exists(csv_path):
                conn.close()
                raise FileNotFoundError(f"Kanonik veri seti bulunamadı: {csv_path}")
            with open(csv_path, encoding="utf-8") as f:
                reader = csv.DictReader(f)
                columns = reader.fieldnames
                rows = [tuple(r[c] for c in columns) for r in reader]
            placeholders = ", ".join("?" for _ in columns)
            cursor.executemany(f"INSERT INTO {table_name} ({', '.join(columns)}) VALUES ({placeholders})", rows)
            conn.commit()

    cursor.execute("SELECT * FROM enterprise_commitment_dataset ORDER BY id ASC")
    c_cols = [d[0] for d in cursor.description]
    commitment_rows = [dict(zip(c_cols, r)) for r in cursor.fetchall()]

    cursor.execute("SELECT * FROM enterprise_hr_dataset ORDER BY id ASC")
    h_cols = [d[0] for d in cursor.description]
    hr_dataset_rows = [dict(zip(h_cols, r)) for r in cursor.fetchall()]

    conn.close()

    if export_dir:
        os.makedirs(export_dir, exist_ok=True)
        # 1. JSON ve CSV: N=120 Kurumsal Taahhüt Veri Seti
        canonical_commitments = [r for r in commitment_rows if r["id"] <= CANONICAL_COMMITMENT_N]
        with open(os.path.join(export_dir, "enterprise_commitment_dataset_n120.json"), "w", encoding="utf-8") as f:
            json.dump(canonical_commitments, f, ensure_ascii=False, indent=2)
        with open(os.path.join(export_dir, CANONICAL_COMMITMENT_CSV), "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=c_cols)
            writer.writeheader()
            writer.writerows(canonical_commitments)

        # 2. JSON ve CSV: N=85 İK STAR Mülakat ve Elde Tutma Veri Seti
        canonical_hr = [r for r in hr_dataset_rows if r["id"] <= CANONICAL_HR_N]
        with open(os.path.join(export_dir, "enterprise_hr_dataset_n85.json"), "w", encoding="utf-8") as f:
            json.dump(canonical_hr, f, ensure_ascii=False, indent=2)
        with open(os.path.join(export_dir, CANONICAL_HR_CSV), "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=h_cols)
            writer.writeheader()
            writer.writerows(canonical_hr)

    return commitment_rows, hr_dataset_rows


def ahp_topsis_export_rows() -> list:
    rows = []
    for label, key in SCENARIO_EXPORT_LABELS:
        for item in run_ahp_and_topsis_analysis(key)["comparative_ranking"]:
            rows.append({
                "senaryo": label,
                "kod": item["code"],
                "alternatif": item["name"],
                "ahp_skor_yuzde": item["ahp_score_pct"],
                "ahp_sira": item["ahp_rank"],
                "topsis_s_plus": item["topsis_s_plus"],
                "topsis_s_minus": item["topsis_s_minus"],
                "topsis_c_star": item["topsis_c_star"],
                "topsis_sira": item["topsis_rank"],
                "aciklanabilirlik": item["explainability"],
                "is_karari": item["business_outcome"],
            })
    return rows


def _write_csv(path: str, rows: list) -> None:
    with open(path, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)


def export_datasets(db_path: str, export_dir: str = DATASETS_DIR):
    """Kanonik veri setlerini yükler ve AHP/TOPSIS ile bilgi grafiği çıktılarını CSV olarak dışa aktarır."""
    os.makedirs(export_dir, exist_ok=True)
    commitments, hr_rows = load_enterprise_datasets(db_path, export_dir=export_dir)
    _write_csv(os.path.join(export_dir, "ahp_topsis_karsilastirmali_karar_matrisleri.csv"), ahp_topsis_export_rows())
    _write_csv(os.path.join(export_dir, "kurumsal_bilgi_grafigi_merkezilik_n28.csv"), run_knowledge_graph_analytics()["all_nodes_centrality"])
    return commitments, hr_rows


def get_csv_dataset_content(db_path: str, dataset_type: str = "commitments") -> tuple:
    """Arayüzden indirilebilecek CSV içeriğini (dosya adı, metin) olarak döndürür."""
    commitments, hr_rows = load_enterprise_datasets(db_path)
    if dataset_type == "hr":
        name, rows = CANONICAL_HR_CSV, [r for r in hr_rows if r["id"] <= CANONICAL_HR_N]
    elif dataset_type == "graph":
        name, rows = "kurumsal_bilgi_grafigi_merkezilik_n28.csv", run_knowledge_graph_analytics()["all_nodes_centrality"]
    elif dataset_type == "ahp_topsis":
        name, rows = "ahp_topsis_karsilastirmali_karar_matrisleri.csv", ahp_topsis_export_rows()
    else:
        name, rows = CANONICAL_COMMITMENT_CSV, [r for r in commitments if r["id"] <= CANONICAL_COMMITMENT_N]
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=list(rows[0].keys()))
    writer.writeheader()
    writer.writerows(rows)
    return name, output.getvalue()

"""Karar bilimi paketini oluşturur: veri setlerini altyapıdan yükler, alan algoritmalarını çalıştırır."""

from ..config import DB_PATH
from ..domain.knowledge_graph import run_knowledge_graph_analytics
from ..domain.mcdm import run_ahp_and_topsis_analysis, run_ahp_weight_sensitivity
from ..domain.ml import evaluate_random_forest
from ..domain.risk_simulation import run_monte_carlo_simulation
from ..infrastructure.datasets import load_enterprise_datasets


def run_random_forest_evaluation(db_path: str = DB_PATH) -> dict:
    commitments, hr_rows = load_enterprise_datasets(db_path)
    return evaluate_random_forest(commitments, hr_rows)


def get_decision_bundle(db_path: str = DB_PATH, scenario_key: str = "strategic_investment", custom_weights: list = None) -> dict:
    """Tüm karar bilimi modüllerinin sonuçlarını tek pakette döndürür; her istekte canlı hesaplanır."""
    return {
        "ahp_topsis": run_ahp_and_topsis_analysis(scenario_key=scenario_key, custom_weights=custom_weights),
        "ahp_topsis_hr": run_ahp_and_topsis_analysis(scenario_key="hr_candidate_selection"),
        "ahp_topsis_board": run_ahp_and_topsis_analysis(scenario_key="board_risk_mitigation"),
        "ahp_sensitivity": run_ahp_weight_sensitivity(scenario_key=scenario_key),
        "monte_carlo": run_monte_carlo_simulation(iterations=10000),
        "random_forest": run_random_forest_evaluation(db_path),
        "knowledge_graph": run_knowledge_graph_analytics(),
    }

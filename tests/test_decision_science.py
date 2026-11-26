#!/usr/bin/env python3
"""
GodMode AI : Karar Destek Mekanizması, Risk Analitiği ve Kurumsal Bilgi Grafiği Birim Test Paketi

Bu test paketi; AHP, TOPSIS, Monte Carlo, Random Forest ve Graf Merkezilik
algoritmalarının matematiksel tutarlılığını ve kurumsal veri setlerini doğrular.
"""

import os
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# Testler gerçek kullanıcı hesaplarına dokunmasın diye geçici bir kullanıcı veritabanı kullanılır
os.environ["GODMODE_AUTH_DB_PATH"] = os.path.join(tempfile.mkdtemp(prefix="godmode_test_"), "auth.db")

from godmode.config import DATASETS_DIR, DB_PATH
from godmode.domain.knowledge_graph import run_knowledge_graph_analytics
from godmode.domain.mcdm import run_ahp_and_topsis_analysis
from godmode.domain.privacy import apply_kvkk_masking
from godmode.domain.risk_simulation import run_monte_carlo_simulation
from godmode.infrastructure.connectors import parse_webvtt
from godmode.infrastructure.database import ensure_database
from godmode.infrastructure.datasets import get_csv_dataset_content, load_enterprise_datasets
from godmode.services.analytics import get_decision_bundle, run_random_forest_evaluation
from godmode.services.briefs import load_meeting, verify_evidence
from godmode.services.meetings import ingest_meeting
from godmode.infrastructure import graph_store
from godmode.services import auth, graph
from godmode.services.retrieval import TranscriptIndex


class TestDecisionScienceEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ensure_database(DB_PATH)

    def test_ahp_topsis_all_scenarios_consistency(self):
        for scenario in ["strategic_investment", "hr_candidate_selection", "board_risk_mitigation"]:
            res = run_ahp_and_topsis_analysis(scenario_key=scenario)
            self.assertLess(res["consistency"]["cr"], 0.10, f"{scenario} CR 0.10 sınırının altında olmalıdır.")
            self.assertTrue(res["consistency"]["is_consistent"])
            weight_sum = sum(c["ahp_weight"] for c in res["criteria"])
            self.assertAlmostEqual(weight_sum, 1.0, places=3)
            expected_rs = 0.8 if scenario == "board_risk_mitigation" else 1.0
            self.assertEqual(res["spearman_rank_correlation"], expected_rs)
            for alt in res["comparative_ranking"]:
                self.assertGreaterEqual(alt["topsis_c_star"], 0.0)
                self.assertLessEqual(alt["topsis_c_star"], 1.0)
                self.assertEqual(len(alt["criterion_breakdown"]), 5)

    def test_ahp_topsis_custom_weights_sensitivity(self):
        res = run_ahp_and_topsis_analysis(
            scenario_key="strategic_investment",
            custom_weights=[40.0, 20.0, 20.0, 10.0, 10.0],
        )
        self.assertEqual(len(res["comparative_ranking"]), 4)
        self.assertAlmostEqual(sum(c["active_weight_pct"] for c in res["criteria"]), 100.0, places=1)

    def test_monte_carlo_simulation_metrics(self):
        mc = run_monte_carlo_simulation(iterations=10000)
        self.assertEqual(mc["iterations"], 10000)
        self.assertGreater(mc["before_decision_metrics"]["mean_tl"], mc["after_decision_metrics"]["mean_tl"])
        self.assertGreaterEqual(
            mc["before_decision_metrics"]["cvar_95_tl"],
            mc["before_decision_metrics"]["var_95_tl"],
        )
        self.assertGreater(mc["net_financial_contribution_tl"], 0)
        self.assertGreater(mc["decision_roi_pct"], 100.0)
        self.assertEqual(len(mc["stress_regimes"]), 3)
        # Proje raporundaki doğrulanmış baz senaryo metrikleri
        self.assertEqual(mc["before_decision_metrics"]["mean_tl"], 553383.0)
        self.assertEqual(mc["after_decision_metrics"]["mean_tl"], 68567.0)
        self.assertEqual(mc["net_financial_contribution_tl"], 329816.0)
        self.assertEqual(mc["decision_roi_pct"], 212.8)
        self.assertEqual(mc["before_decision_metrics"]["var_95_tl"], 900154.0)
        # Stres rejimleri şiddet arttıkça daha yüksek beklenen kayıp üretmelidir
        regime_losses = [sr["before_mean_tl"] for sr in mc["stress_regimes"]]
        self.assertEqual(regime_losses, sorted(regime_losses))
        self.assertIn("Maliyet Şoku", mc["stress_regimes"][1]["regime_name"])
        self.assertIn("Döviz ve Tedarik Krizi", mc["stress_regimes"][2]["regime_name"])

    def test_random_forest_evaluation_and_cross_validation(self):
        rf = run_random_forest_evaluation(DB_PATH)
        self.assertGreaterEqual(rf["dataset_summary"]["total_records"], 120)
        self.assertEqual(rf["dataset_summary"]["hr_dataset_records"], 85)
        self.assertGreaterEqual(rf["metrics"]["test_accuracy_pct"], 80.0)
        self.assertGreaterEqual(rf["metrics"]["cv_5fold_mean_pct"], 80.0)
        self.assertLess(rf["metrics"]["brier_score"], 0.20)
        self.assertGreaterEqual(len(rf["all_meeting_predictions"]), 16)
        imp_sum = sum(f["importance_pct"] for f in rf["feature_importances"])
        self.assertAlmostEqual(imp_sum, 100.0, places=1)
        self.assertIn("dataset_provenance", rf["dataset_summary"])
        self.assertIn("academic_references", rf["dataset_summary"])
        self.assertEqual(len(rf["dataset_summary"]["academic_references"]), 4)
        # Doğrulanmış metrikler ve naif baz modele göre katkı
        self.assertEqual(rf["metrics"]["test_accuracy_pct"], 87.5)
        self.assertEqual(rf["metrics"]["cv_5fold_mean_pct"], 90.83)
        self.assertGreater(rf["metrics"]["test_accuracy_pct"], rf["metrics"]["baseline_majority_accuracy_pct"])
        self.assertLess(rf["metrics"]["brier_score"], rf["metrics"]["baseline_brier_score"])
        self.assertGreater(rf["metrics"]["roc_auc"], 0.5)
        # Yeniden üretilebilirlik: boş bir veritabanı kanonik CSV dosyalarından aynı metrikleri üretmelidir
        with tempfile.TemporaryDirectory() as tmp:
            fresh_db = os.path.join(tmp, "fresh.db")
            load_enterprise_datasets(fresh_db, export_dir=DATASETS_DIR)
            fresh = run_random_forest_evaluation(fresh_db)
            self.assertEqual(fresh["metrics"]["cv_5fold_mean_pct"], rf["metrics"]["cv_5fold_mean_pct"])
            self.assertEqual(fresh["metrics"]["hr_retention_rf_accuracy_pct"], rf["metrics"]["hr_retention_rf_accuracy_pct"])

    def test_kvkk_personal_data_masking(self):
        raw_text = "Aday TCKN 24681357910, telefon 0532 411 22 33 ve e-posta aday@kurumsal.com.tr ile başvurmuştur."
        masked, masked_count = apply_kvkk_masking(raw_text, anonymize_speakers=True)
        self.assertGreaterEqual(masked_count, 3)
        self.assertIn("[KVKK-TCKN-MASKELENDI]", masked)
        self.assertIn("[KVKK-TEL-MASKELENDI]", masked)
        self.assertIn("[KVKK-EPOSTA-MASKELENDI]", masked)
        self.assertNotIn("24681357910", masked)
        self.assertNotIn("aday@kurumsal.com.tr", masked)
        # Microsoft Teams WebVTT transkriptinin konuşmacı ve zaman damgalarıyla ayrıştırılması
        vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:04.500\n<v Ayşe Kaya>Redis kümesini çarşamba bitiriyoruz.</v>"
        self.assertEqual(parse_webvtt(vtt), [{"speaker": "Ayşe Kaya", "start": 1.0, "end": 4.5, "text": "Redis kümesini çarşamba bitiriyoruz."}])
        phone_masked, _ = apply_kvkk_masking("Bana +90 (532) 123-4567 veya (0532) 123 45 67 numarasından ulaşın.")
        self.assertNotIn("123", phone_masked)
        # Canlı toplantı ekleme: maskeleme, anonimleştirme ve tahmin; eğitim metrikleri değişmemelidir
        with tempfile.TemporaryDirectory() as tmp:
            db_copy = os.path.join(tmp, "copy.db")
            shutil.copy(DB_PATH, db_copy)
            res = ingest_meeting({
                "title": "Test", "owner_name": "Ali", "cross_team_deps": 4, "owner_load_pct": 92,
                "transcript_text": "Ali Veli: Belki cuma biter, telefonum 0532 123 45 67.\nAyşe: Kesin teslim edeceğim.",
            }, db_copy)
            self.assertEqual(res["status"], "success")
            self.assertEqual(res["kvkk_masked_items"], 1)
            self.assertIsNotNone(res["prediction"])
            self.assertEqual(ingest_meeting({"transcript_text": ""}, db_copy)["status"], "error")
            self.assertEqual(run_random_forest_evaluation(db_copy)["metrics"]["cv_5fold_mean_pct"], 90.83)

    def test_knowledge_graph_28_nodes_42_edges_centrality(self):
        kg = run_knowledge_graph_analytics()
        self.assertEqual(kg["graph_summary"]["total_nodes"], 28)
        self.assertEqual(kg["graph_summary"]["total_edges"], 42)
        pr_sum = sum(n["pagerank_score"] for n in kg["all_nodes_centrality"])
        self.assertAlmostEqual(pr_sum, 1.0, places=2)
        self.assertGreaterEqual(len(kg["propagation_chains"]), 3)
        self.assertEqual(len(kg["edges"]), 42)

    def test_llm_fallback_chain_cloud_only(self):
        from godmode.infrastructure import llm
        saved = {k: os.environ.get(k) for k in ("GROQ_API_KEY", "OPENROUTER_API_KEY")}
        os.environ.update(GROQ_API_KEY="test", OPENROUTER_API_KEY="test")
        try:
            chain = llm.candidates("groq", "brief")
            # Rapor zinciri Groq'un ana modeliyle başlar, yerel Ollama'ya kendiliğinden geçmez
            self.assertEqual(chain[0], ("groq", llm.default_model("groq", "brief")))
            self.assertNotIn("ollama", {p for p, _ in chain})
            self.assertIn("openrouter", {p for p, _ in chain})
            # Ollama yalnızca açıkça seçilirse kullanılır ve o zaman buluta geçilmez
            self.assertEqual({p for p, _ in llm.candidates("ollama")}, {"ollama"})
            # OpenRouter'ın ortak günlük ücretsiz sınırı dolunca hiçbir ücretsiz model denenmez
            llm._mark_exhausted(llm.OPENROUTER_FREE_KEY, 60)
            self.assertNotIn("openrouter", {p for p, _ in llm.candidates("groq", "brief")})
        finally:
            with llm._exhausted_lock:
                llm._exhausted.pop(llm.OPENROUTER_FREE_KEY, None)
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v

    def test_graph_impact_paths_python_and_neo4j(self):
        kg = run_knowledge_graph_analytics()
        # 400 ms riski bir adımda mobil ekibi, satış birimini ve banka SLA riskini etkiler
        one_hop = graph._python_paths(kg, "R_400MS", "out", 1)
        self.assertEqual(sorted(r["hedef"] for r in one_hop), ["DEPT_MOBILE", "DEPT_SALES", "R_SLA_BANK"])
        # İki adımda SLA riski üzerinden satış birimine ulaşılır; yol gücü ağırlıkların çarpımıdır (0.85 x 0.92)
        two_hop = [r for r in graph._python_paths(kg, "R_400MS", "out", 2) if r["adim"] == 2]
        self.assertEqual([(r["yol"], r["guc"]) for r in two_hop], [(["R_400MS", "R_SLA_BANK", "DEPT_SALES"], 0.782)])
        # Gelen yönde yollar seçilen düğümde biter
        self.assertTrue(all(r["yol"][-1] == "DEPT_SALES" for r in graph._python_paths(kg, "DEPT_SALES", "in", 3)))

        # Neo4j çalışıyorsa Cypher sonuçları Python motoruyla birebir aynı olmalıdır
        if not graph.status()["reachable"]:
            self.skipTest("Neo4j çalışmıyor; Cypher karşılaştırması atlandı.")
        graph.ensure_synced()
        key = lambda r: (tuple(r["yol"]), tuple(r["iliskiler"]), r["adim"], round(r["guc"], 4))
        for node in kg["all_nodes_centrality"]:
            for direction in ("out", "in"):
                cypher = graph_store.impact_paths(node["node_id"], direction, 3, 1000)["rows"]
                python = graph._python_paths(kg, node["node_id"], direction, 3)
                self.assertEqual(sorted(map(key, cypher)), sorted(map(key, python)), f"{node['node_id']} {direction}")

    def test_csv_dataset_exports(self):
        for dtype in ["commitments", "hr", "ahp_topsis", "graph"]:
            fname, content = get_csv_dataset_content(DB_PATH, dataset_type=dtype)
            self.assertTrue(fname.endswith(".csv"))
            lines = [line for line in content.strip().splitlines() if line.strip()]
            self.assertGreater(len(lines), 10)

    def test_full_bundle_integration(self):
        bundle = get_decision_bundle(DB_PATH)
        for key in ["ahp_topsis", "ahp_topsis_hr", "ahp_topsis_board", "ahp_sensitivity", "monte_carlo", "random_forest", "knowledge_graph"]:
            self.assertIn(key, bundle)
        sc = bundle["monte_carlo"]["simulation_confidence"]
        low, high = sc["net_contribution_ci95_tl"]
        self.assertLess(low, bundle["monte_carlo"]["net_financial_contribution_tl"])
        self.assertGreater(high, bundle["monte_carlo"]["net_financial_contribution_tl"])
        self.assertEqual(bundle["ahp_sensitivity"]["base_recommendation"], bundle["ahp_topsis"]["recommended_alternative"]["code"])
        # RAG erişim katmanı: ilgili toplantı kesitini bulmalı
        index = TranscriptIndex(DB_PATH)
        hits = index.search("Redis önbellek ödeme gecikmesi", top_k=3, min_coverage=0.3)
        self.assertTrue(hits)
        self.assertEqual(hits[0]["meeting_id"], 5)
        # Karar raporu kanıt doğrulaması: transkriptte geçen alıntı doğrulanır, uydurma alıntı reddedilir
        _, segments = load_meeting(5)
        real = segments[1]
        brief = {"riskler": [{"kanit": [
            {"zaman": f"{int(real['start_time']) // 60:02d}:{int(real['start_time']) % 60:02d}", "alinti": real["text"]},
            {"zaman": "00:10", "alinti": "bu cümle hiçbir toplantıda geçmeyen uydurma bir alıntıdır"},
        ]}]}
        total, verified = verify_evidence(brief, segments)
        self.assertEqual((total, verified), (2, 1))


    def test_authentication_and_user_management(self):
        # Şifreler özetlenerek saklanır ve kurala uymayan şifreler reddedilir
        stored = auth.hash_password("Guclu.Sifre42")
        self.assertNotIn("Guclu.Sifre42", stored)
        self.assertTrue(auth.verify_password("Guclu.Sifre42", stored))
        self.assertFalse(auth.verify_password("yanlis", stored))
        with self.assertRaises(auth.AuthError):
            auth.create_user(None, "Deneme Yönetici", "yonetici", "zayif", "admin", created_by_cli=True)
        admin = auth.create_user(None, "Deneme Yönetici", "yonetici", "Guclu.Sifre42", "admin", created_by_cli=True)
        self.assertEqual(admin["role"], "admin")

        # Giriş, oturum doğrulama ve çıkış
        token, max_age, user = auth.login("Yonetici", "Guclu.Sifre42", False, "127.0.0.1")
        self.assertEqual(user["username"], "yonetici")
        self.assertEqual(auth.current_user(token)["id"], admin["id"])
        auth.logout(token)
        self.assertIsNone(auth.current_user(token))

        # Yalnızca yönetici kullanıcı oluşturabilir
        member = auth.create_user(admin, "Deneme Kullanıcı", "kullanici", "Baska.Sifre42")
        with self.assertRaises(auth.AuthError) as ctx:
            auth.create_user(member, "Yetkisiz Kayıt", "yetkisiz", "Baska.Sifre42")
        self.assertEqual(ctx.exception.status, 403)

        # Kapatılan hesap giriş yapamaz
        auth.set_user_active(admin, member["id"], False)
        with self.assertRaises(auth.AuthError):
            auth.login("kullanici", "Baska.Sifre42", False, "10.0.0.2")

        # Art arda hatalı girişler kilitlenir
        for _ in range(5):
            with self.assertRaises(auth.AuthError):
                auth.login("yonetici", "yanlis-sifre", False, "10.0.0.9")
        with self.assertRaises(auth.AuthError) as ctx:
            auth.login("yonetici", "Guclu.Sifre42", False, "10.0.0.9")
        self.assertEqual(ctx.exception.status, 429)


if __name__ == "__main__":
    unittest.main()


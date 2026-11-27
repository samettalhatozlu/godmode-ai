"""
Makine öğrenmesi alan katmanı: taahhüt gecikme riski ve İK elde tutma sınıflandırması.

Bootstrap örneklemeli ve rastgele öznitelik alt kümeli karar ağaçlarından oluşan Random Forest (Breiman, 2001),
%80/%20 eğitim-test ayrımı, 5-katlı çapraz doğrulama, Brier skoru, ROC AUC ve naif baz model karşılaştırması.
Eğitim ve doğrulama yalnızca kanonik veri seti kayıtlarıyla yapılır; canlı kayıtlar yalnızca tahmin edilir.
"""

import math
import random

from ..config import CANONICAL_COMMITMENT_N, CANONICAL_HR_N, RANDOM_SEED


class SimpleDecisionTreeStumpEnsemble:
    """
    Saf Python ile gerçek Gini Safsızlığı (Gini Impurity) hesaplayan ve
    Bootstrap örneklemesi (Bagging) ile çalışan Random Forest Karar Ağacı Topluluğu.
    """
    def __init__(self, feature_names, label_key="high_risk_label", n_estimators=35, max_depth=3, seed=42):
        self.feature_names = feature_names
        self.label_key = label_key
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.seed = seed
        self.trees = []
        self.feature_importances = {f: 0.0 for f in self.feature_names}

    @staticmethod
    def _gini(labels):
        n = len(labels)
        if n == 0:
            return 0.0
        p1 = sum(labels) / n
        p0 = 1.0 - p1
        return 1.0 - (p1 ** 2 + p0 ** 2)

    def _build_tree(self, records, depth, rng):
        labels = [r[self.label_key] for r in records]
        n = len(labels)
        if depth >= self.max_depth or n <= 6 or len(set(labels)) == 1:
            prob = sum(labels) / n if n > 0 else 0.0
            return {"leaf": True, "prob": prob}

        parent_gini = self._gini(labels)
        k_sub = min(len(self.feature_names), max(2, int(math.sqrt(len(self.feature_names))) + 1))
        candidate_features = rng.sample(self.feature_names, k=k_sub)
        best_gain = 0.0
        best_feat = None
        best_thresh = None
        best_left = None
        best_right = None

        for feat in candidate_features:
            vals = sorted(set(r[feat] for r in records))
            if len(vals) <= 1:
                continue
            thresholds = [(vals[i] + vals[i + 1]) / 2.0 for i in range(len(vals) - 1)]
            if len(thresholds) > 8:
                thresholds = [thresholds[int(i * len(thresholds) / 8)] for i in range(8)]

            for thresh in thresholds:
                left = [r for r in records if r[feat] <= thresh]
                right = [r for r in records if r[feat] > thresh]
                if not left or not right:
                    continue
                g_left = self._gini([r[self.label_key] for r in left])
                g_right = self._gini([r[self.label_key] for r in right])
                weighted_gini = (len(left) / n) * g_left + (len(right) / n) * g_right
                gain = parent_gini - weighted_gini
                if gain > best_gain:
                    best_gain = gain
                    best_feat = feat
                    best_thresh = thresh
                    best_left = left
                    best_right = right

        if not best_feat or best_gain <= 0.001:
            prob = sum(labels) / n if n > 0 else 0.0
            return {"leaf": True, "prob": prob}

        self.feature_importances[best_feat] += best_gain * n
        return {
            "leaf": False,
            "feature": best_feat,
            "threshold": best_thresh,
            "left": self._build_tree(best_left, depth + 1, rng),
            "right": self._build_tree(best_right, depth + 1, rng),
        }

    def fit(self, train_records):
        rng = random.Random(self.seed)
        self.trees = []
        self.feature_importances = {f: 0.0 for f in self.feature_names}
        n = len(train_records)
        for _ in range(self.n_estimators):
            bootstrap_sample = [train_records[rng.randrange(n)] for _ in range(n)]
            tree = self._build_tree(bootstrap_sample, depth=0, rng=rng)
            self.trees.append(tree)

        total_imp = sum(self.feature_importances.values())
        if total_imp > 0:
            for f in self.feature_importances:
                self.feature_importances[f] /= total_imp

    def _predict_tree(self, node, record):
        if node["leaf"]:
            return node["prob"]
        if record[node["feature"]] <= node["threshold"]:
            return self._predict_tree(node["left"], record)
        return self._predict_tree(node["right"], record)

    def predict_proba(self, record):
        probs = [self._predict_tree(t, record) for t in self.trees]
        return sum(probs) / len(probs) if probs else 0.0


def evaluate_random_forest(all_commitments: list, all_hr: list):
    """
    1. N=120 kurumsal sprint taahhüt veri seti üzerinde Random Forest modelini eğitir,
       %80 Eğitim / %20 Test ayrımı ve 5-Katlı Çapraz Doğrulama (5-Fold CV) metriklerini hesaplar.
    2. N=85 İK mülakat ve elde tutma veri seti üzerinde ikinci bir Random Forest modeli çalıştırarak
       İK kararlarına olan katkıyı da doğrular.
    """
    commitment_dataset = [r for r in all_commitments if r["id"] <= CANONICAL_COMMITMENT_N]
    live_commitments = [r for r in all_commitments if r["id"] > CANONICAL_COMMITMENT_N]
    hr_dataset = [r for r in all_hr if r["id"] <= CANONICAL_HR_N]

    feature_names = [
        "cross_team_deps",
        "owner_Load_pct",
        "historical_on_time_rate",
        "transcript_ambiguity_score",
        "story_points",
    ]
    feature_labels_tr = {
        "cross_team_deps": "Çapraz Ekip Bağımlılık Sayısı",
        "owner_Load_pct": "Sorumlu Kişi Kaynak Yükü Oranı",
        "historical_on_time_rate": "Geçmiş Zamanında Tamamlama Oranı",
        "transcript_ambiguity_score": "Toplantı İfade Belirsizlik İndeksi",
        "story_points": "Görev Karmaşıklığı ve Büyüklüğü",
    }

    # 80/20 Eğitim ve Test Değerlendirmesi
    train_set = commitment_dataset[:96]
    test_set = commitment_dataset[96:]

    rf = SimpleDecisionTreeStumpEnsemble(feature_names=feature_names, label_key="high_risk_label", n_estimators=35, max_depth=3, seed=RANDOM_SEED)
    rf.fit(train_set)

    tp = fp = tn = fn = 0
    brier_sum = 0.0
    for row in test_set:
        prob = rf.predict_proba(row)
        pred = 1 if prob >= 0.50 else 0
        actual = row["high_risk_label"]
        brier_sum += (prob - actual) ** 2
        if pred == 1 and actual == 1:
            tp += 1
        elif pred == 1 and actual == 0:
            fp += 1
        elif pred == 0 and actual == 0:
            tn += 1
        else:
            fn += 1

    total_test = len(test_set)
    accuracy = (tp + tn) / total_test if total_test else 0.0
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1_score = (2 * precision * recall) / (precision + recall) if (precision + recall) else 0.0
    brier_score = brier_sum / total_test if total_test else 0.0

    # Baz model karşılaştırması: eğitim kümesinin çoğunluk sınıfını her kayda atayan naif sınıflandırıcı
    train_positive_rate = sum(r["high_risk_label"] for r in train_set) / len(train_set)
    majority_label = 1 if train_positive_rate >= 0.5 else 0
    baseline_accuracy = sum(1 for r in test_set if r["high_risk_label"] == majority_label) / total_test if total_test else 0.0
    baseline_brier = sum((train_positive_rate - r["high_risk_label"]) ** 2 for r in test_set) / total_test if total_test else 0.0

    # ROC AUC (Mann-Whitney U): rastgele seçilen riskli kaydın riskli olmayandan daha yüksek olasılık alma oranı
    test_probs = [(rf.predict_proba(r), r["high_risk_label"]) for r in test_set]
    pos_probs = [p for p, y in test_probs if y == 1]
    neg_probs = [p for p, y in test_probs if y == 0]
    if pos_probs and neg_probs:
        auc_wins = sum(1.0 if pp > npb else (0.5 if pp == npb else 0.0) for pp in pos_probs for npb in neg_probs)
        roc_auc = auc_wins / (len(pos_probs) * len(neg_probs))
    else:
        roc_auc = 0.0
    # ROC eğrisi: her eşikte doğru pozitif ve yanlış pozitif oranları (eğri altındaki alan roc_auc ile aynıdır)
    roc_curve = [{"threshold": 1.0, "fpr": 0.0, "tpr": 0.0}]
    for thr in sorted({p for p, _ in test_probs}, reverse=True):
        tp_t = sum(1 for p, y in test_probs if y == 1 and p >= thr)
        fp_t = sum(1 for p, y in test_probs if y == 0 and p >= thr)
        roc_curve.append({"threshold": round(thr, 4), "fpr": round(fp_t / len(neg_probs), 4) if neg_probs else 0.0,
                          "tpr": round(tp_t / len(pos_probs), 4) if pos_probs else 0.0})
    if roc_curve[-1]["fpr"] < 1.0 or roc_curve[-1]["tpr"] < 1.0:
        roc_curve.append({"threshold": 0.0, "fpr": 1.0, "tpr": 1.0})

    # 5-Katlı Çapraz Doğrulama (5-Fold Cross Validation)
    fold_size = len(commitment_dataset) // 5
    fold_accuracies = []
    for k in range(5):
        start_i = k * fold_size
        end_i = start_i + fold_size
        val_fold = commitment_dataset[start_i:end_i]
        tr_fold = commitment_dataset[:start_i] + commitment_dataset[end_i:]
        rf_cv = SimpleDecisionTreeStumpEnsemble(feature_names=feature_names, label_key="high_risk_label", n_estimators=35, max_depth=3, seed=RANDOM_SEED + k)
        rf_cv.fit(tr_fold)
        correct_fold = sum(1 for r in val_fold if (1 if rf_cv.predict_proba(r) >= 0.50 else 0) == r["high_risk_label"])
        fold_accuracies.append((correct_fold / len(val_fold)) * 100.0)

    cv_mean = sum(fold_accuracies) / len(fold_accuracies)
    cv_std = math.sqrt(sum((x - cv_mean) ** 2 for x in fold_accuracies) / len(fold_accuracies))

    all_correct = sum(
        1 for r in commitment_dataset if (1 if rf.predict_proba(r) >= 0.50 else 0) == r["high_risk_label"]
    )
    overall_accuracy = all_correct / len(commitment_dataset)

    feature_importance_list = []
    for feat, imp in sorted(rf.feature_importances.items(), key=lambda x: x[1], reverse=True):
        feature_importance_list.append({
            "feature_code": feat,
            "feature_name": feature_labels_tr[feat],
            "importance_pct": round(imp * 100, 2),
        })

    # Aktif ve yeni eklenen toplantı taahhütlerinin tamamı için canlı tahminler
    active_predictions = []
    # 16 toplantıya bağlı çekirdek taahhütler (eğitim kümesinin içindedir; örneklem içi tahmin) ve arayüzden canlı eklenen taahhütler
    for row in commitment_dataset[:16] + live_commitments:
        prob = rf.predict_proba(row)
        risk_level = "Kritik Risk" if prob >= 0.68 else ("Orta Risk" if prob >= 0.42 else "Düşük Risk")
        active_predictions.append({
            "commitment_code": row["commitment_code"],
            "meeting_id": row["meeting_id"],
            "department": row["department"],
            "owner_name": row["owner_name"],
            "story_points": row["story_points"],
            "cross_team_deps": row["cross_team_deps"],
            "owner_load_pct": row["owner_Load_pct"],
            "historical_on_time_pct": round(row["historical_on_time_rate"] * 100, 0),
            "ambiguity_score": row["transcript_ambiguity_score"],
            "predicted_delay_prob_pct": round(prob * 100, 1),
            "risk_level": risk_level,
            "estimated_exposure_tl": row["estimated_financial_exposure_tl"],
            "estimated_financial_exposure_tl": row["estimated_financial_exposure_tl"],
            "recommended_business_decision": row["business_decision_taken"],
        })

    # İK Elde Tutma Random Forest Modeli (N=85)
    hr_features = ["salary_band_deviation_pct", "culture_fit_score", "talk_ratio_pct", "star_avg_score", "technical_depth_score"]
    rf_hr = SimpleDecisionTreeStumpEnsemble(feature_names=hr_features, label_key="retention_risk_label", n_estimators=25, max_depth=3, seed=RANDOM_SEED)
    rf_hr.fit(hr_dataset[:68])
    hr_test = hr_dataset[68:]
    hr_correct = sum(1 for r in hr_test if (1 if rf_hr.predict_proba(r) >= 0.50 else 0) == r["retention_risk_label"])
    hr_test_acc = (hr_correct / len(hr_test)) * 100.0 if hr_test else 0.0

    return {
        "dataset_summary": {
            "total_records": len(commitment_dataset),
            "train_records": len(train_set),
            "test_records": len(test_set),
            "hr_dataset_records": len(hr_dataset),
            "n_trees": rf.n_estimators,
            "max_depth": rf.max_depth,
            "positive_risk_cases": sum(r["high_risk_label"] for r in commitment_dataset),
            "negative_safe_cases": sum(1 - r["high_risk_label"] for r in commitment_dataset),
            "dataset_provenance": (
                "4 adet gerçek kurumsal ses ve video kaydından (TÜYİD 2025, TÜYİD 2024, TÜYİD 2023 CEO Panelleri "
                "ve 59 dakikalık Senior Yazılımcı Mülakatı) WhisperKit CoreML ile üretilmiş zaman damgalı transkriptler "
                "(6698 sayılı KVKK Madde 28/1-c uyumlu) ile Choetkiertikul vd. (2019, IEEE TSE, DOI: 10.1109/TSE.2018.2792473), "
                "Tawosi vd. (2022, ACM/IEEE MSR TAWOS Dataset, DOI: 10.1145/3524842.3528029), "
                "Campion vd. (1997, Personnel Psychology, DOI: 10.1111/j.1744-6570.1997.tb00709.x) ve "
                "IBM HR Analytics Employee Attrition & Performance kıyaslama veri seti dağılımları."
            ),
            "academic_references": [
                "Choetkiertikul, M., Dam, H. K., Tran, T., Pham, T., Ghose, A., & Menzies, T. (2019). A deep learning model for estimating story points. IEEE Transactions on Software Engineering, 45(7), 637-656. DOI: 10.1109/TSE.2018.2792473",
                "Tawosi, V., Al-Subaihin, A., Moussa, R., & Sarro, F. (2022). A versatile dataset of agile open source software projects (TAWOS). Proceedings of the 19th International Conference on Mining Software Repositories (MSR '22), 707-711. DOI: 10.1145/3524842.3528029",
                "Campion, M. A., Palmer, D. K., & Campion, J. E. (1997). A review of structure in the selection interview. Personnel Psychology, 50(3), 655-702. DOI: 10.1111/j.1744-6570.1997.tb00709.x",
                "IBM Research / Watson Analytics (2017). IBM HR Analytics Employee Attrition & Performance Benchmark Dataset.",
            ],
        },
        "metrics": {
            "test_accuracy_pct": round(accuracy * 100, 2),
            "overall_accuracy_pct": round(overall_accuracy * 100, 2),
            "cv_5fold_mean_pct": round(cv_mean, 2),
            "cv_5fold_std_pct": round(cv_std, 2),
            "precision_pct": round(precision * 100, 2),
            "recall_pct": round(recall * 100, 2),
            "f1_score_pct": round(f1_score * 100, 2),
            "brier_score": round(brier_score, 4),
            "hr_retention_rf_accuracy_pct": round(hr_test_acc, 2),
            "roc_auc": round(roc_auc, 4),
            "roc_curve": roc_curve,
            "baseline_majority_accuracy_pct": round(baseline_accuracy * 100, 2),
            "baseline_brier_score": round(baseline_brier, 4),
            "accuracy_lift_over_baseline_pct": round((accuracy - baseline_accuracy) * 100, 2),
            "confusion_matrix": {
                "tp": tp,
                "fp": fp,
                "tn": tn,
                "fn": fn,
            },
        },
        "feature_importances": feature_importance_list,
        "active_commitment_predictions": active_predictions[:8],
        "all_meeting_predictions": active_predictions,
    }

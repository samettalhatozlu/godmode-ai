"""
Toplantı transkriptleri üzerinde yerel erişim (retrieval) katmanı

Kurumsal Karar Destek Asistanı'nın RAG (Retrieval-Augmented Generation) bileşenidir:
1. SQLite 'transcript_segments' tablosundaki tüm konuşma segmentlerini Okapi BM25 ile indeksler
   (Robertson ve Zaragoza, 2009). Türkçenin eklemeli yapısı için ilk 5 karakter kök kırpma (F5 stemming)
   uygulanır (Can vd., 2008).
2. Soruyla en ilgili segmentleri komşu segmentleriyle birlikte toplantı, konuşmacı ve zaman damgası
   künyesiyle döndürür; bu kesitler LLM bağlamına eklenir ve arayüzde kaynak olarak gösterilir.
3. LLM erişilemediğinde ya da yerel erişim modu seçildiğinde, karar bilimi motorunun canlı çıktıları ve
   bulunan transkript kesitlerinden çıkarımsal (extractive) bir yanıt üretir; serbest metin üretmez.
"""

import math
import re
import sqlite3
import threading
from collections import Counter

BM25_K1 = 1.5
BM25_B = 0.75
STEM_PREFIX = 5

TURKISH_STOPWORDS = {
    "ve", "veya", "ile", "de", "da", "ki", "bu", "şu", "o", "bir", "çok", "daha", "en", "için", "gibi", "ama",
    "fakat", "ancak", "ise", "mi", "mı", "mu", "mü", "ne", "neden", "nasıl", "hangi", "olan", "olarak", "oldu",
    "olur", "var", "yok", "her", "biz", "ben", "sen", "siz", "onlar", "bizim", "benim", "yani", "şey", "işte",
    "evet", "hayır", "kadar", "sonra", "önce", "göre", "üzerinde", "içinde", "nedir", "midir", "dır", "dir",
    "tır", "tir", "the", "and", "of", "to", "in", "is", "a",
}


# Soru kalıbı ve toplantıyı tarif eden kelimeler: aramada terim sayılmaz (yalnızca sorguda, indekste değil)
QUERY_META_WORDS = {
    "hakkında", "konusunda", "konuşuldu", "konuşulan", "konuştu", "konuştular", "dedi", "dediler", "söyledi", "söylendi",
    "bahsetti", "bahsedildi", "neler", "nelerdir", "neydi", "kim", "kimler", "anlat", "anlatır", "özetle", "açıkla",
    "toplantı", "toplantıda", "toplantısında", "toplantıdaki", "panel", "panelde", "paneli", "panelinde", "paneldeki",
    "paneller", "panellerinde", "oturum", "oturumunda", "mülakat", "mülakatta", "mülakatında", "mülakattaki", "zirve", "zirvesi",
    "zirvesinde", "tüyid", "ceo", "aday", "adayı", "adayın", "ile", "ilgili", "göre",
}


def turkish_lower(text: str) -> str:
    return text.replace("I", "ı").replace("İ", "i").lower()


def tokenize(text: str) -> list:
    tokens = re.findall(r"[a-zçğıöşü0-9]+", turkish_lower(text or ""))
    return [t[:STEM_PREFIX] for t in tokens if len(t) > 1 and t not in TURKISH_STOPWORDS]


def format_timestamp(seconds: float) -> str:
    seconds = int(seconds or 0)
    return f"{seconds // 3600:02d}:{(seconds % 3600) // 60:02d}:{seconds % 60:02d}" if seconds >= 3600 else f"{seconds // 60:02d}:{seconds % 60:02d}"


class TranscriptIndex:
    """Transkript segmentleri üzerinde bellek içi BM25 indeksi. Yeni toplantı eklendiğinde yeniden kurulur."""

    def __init__(self, db_path: str):
        self.db_path = db_path
        self._lock = threading.Lock()
        self.rebuild()

    def rebuild(self):
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            """
            SELECT s.id, s.meeting_id, s.speaker, s.start_time, s.end_time, s.text, m.title
            FROM transcript_segments s JOIN meetings m ON m.id = s.meeting_id
            ORDER BY s.meeting_id, s.start_time
            """
        ).fetchall()
        conn.close()

        segments = [dict(r) for r in rows]
        doc_tokens = [tokenize(s["text"]) for s in segments]
        df = Counter()
        for toks in doc_tokens:
            df.update(set(toks))
        n_docs = len(segments)
        idf = {t: math.log(1 + (n_docs - f + 0.5) / (f + 0.5)) for t, f in df.items()}
        avgdl = (sum(len(t) for t in doc_tokens) / n_docs) if n_docs else 0.0

        with self._lock:
            self.segments = segments
            self.doc_tf = [Counter(t) for t in doc_tokens]
            self.doc_len = [len(t) for t in doc_tokens]
            self.idf = idf
            self.avgdl = avgdl
            self.position = {s["id"]: i for i, s in enumerate(segments)}

    def scope_from_query(self, query: str):
        """Soru tek bir toplantıyı adıyla anıyorsa (örneğin "2023", "İsmail") o toplantının kimliğini ve bu kelimeleri döndürür."""
        words = [w for w in re.findall(r"[a-zçğıöşü0-9]+", turkish_lower(query or "")) if len(w) >= 4 and w not in QUERY_META_WORDS]
        titles = {}
        for seg in self.segments:
            titles.setdefault(seg["meeting_id"], set(re.findall(r"[a-zçğıöşü0-9]+", turkish_lower(seg["title"] or ""))))
        found, used = set(), []
        for w in words:
            ids = [mid for mid, ws in titles.items() if w in ws]
            if len(ids) == 1:
                found.add(ids[0])
                used.append(w)
        return (found.pop(), used) if len(found) == 1 else (None, [])

    def search(self, query: str, top_k: int = 6, meeting_id: int = None, min_coverage: float = 0.0) -> list:
        """min_coverage: bir segmentin içermesi gereken farklı sorgu terimi oranı (alakasız tek kelime eşleşmelerini eler).

        Soru kalıbı kelimeleri ("hakkında", "konuşuldu" gibi) terim sayılmaz. Soru tek bir toplantıyı adıyla anıyorsa arama
        o toplantıyla sınırlanır; orada sonuç çıkmazsa tüm toplantılarda aranır.
        """
        scoped_words = []
        if meeting_id is None:
            scoped_id, scoped_words = self.scope_from_query(query)
            if scoped_id is not None:
                hits = self.search(" ".join(w for w in re.findall(r"[^\s]+", query) if turkish_lower(w).strip("?.,!:;'\"") not in scoped_words),
                                   top_k, scoped_id, min_coverage)
                if hits:
                    return hits
        words = [w for w in re.findall(r"[a-zçğıöşü0-9]+", turkish_lower(query or "")) if w not in QUERY_META_WORDS]
        q_terms = list(dict.fromkeys(t for t in tokenize(" ".join(words)) if t in self.idf))
        if not q_terms:
            return []
        min_matched = max(1, math.ceil(min_coverage * len(q_terms)))
        with self._lock:
            scored = []
            for i, tf in enumerate(self.doc_tf):
                seg = self.segments[i]
                if meeting_id is not None and seg["meeting_id"] != meeting_id:
                    continue
                score = 0.0
                matched = 0
                dl = self.doc_len[i]
                for t in q_terms:
                    f = tf.get(t)
                    if f:
                        matched += 1
                        score += self.idf[t] * (f * (BM25_K1 + 1)) / (f + BM25_K1 * (1 - BM25_B + BM25_B * dl / (self.avgdl or 1)))
                if matched >= min_matched:
                    scored.append((score, i))
            scored.sort(reverse=True)

            hits = []
            used_positions = set()
            for score, i in scored:
                if i in used_positions:
                    continue
                seg = self.segments[i]
                # Komşu segmentler bağlamı tamamlar (aynı toplantı içinde bir önceki ve bir sonraki konuşma)
                window = [j for j in (i - 1, i, i + 1)
                          if 0 <= j < len(self.segments) and self.segments[j]["meeting_id"] == seg["meeting_id"]]
                used_positions.update(window)
                hits.append({
                    "segment_id": seg["id"],
                    "meeting_id": seg["meeting_id"],
                    "meeting_title": seg["title"],
                    "speaker": seg["speaker"],
                    "start_time": seg["start_time"],
                    "timestamp": format_timestamp(seg["start_time"]),
                    "text": seg["text"],
                    "context": " ".join(self.segments[j]["text"] for j in window),
                    "score": round(score, 3),
                })
                if len(hits) >= top_k:
                    break
            return hits


def format_context_for_llm(hits: list) -> str:
    if not hits:
        return "İlgili transkript kesiti bulunamadı."
    return "\n".join(
        f"[Kaynak {k}] Toplantı #{h['meeting_id']} {h['meeting_title']} | {h['speaker']} | {h['timestamp']}: {h['context']}"
        for k, h in enumerate(hits, 1)
    )


def _fmt_tl(value) -> str:
    return f"{float(value):,.0f}".replace(",", ".") + " TL"


INTENT_KEYWORDS = {
    "ahp": ["ahp", "topsis", "kriter", "ağırlık", "tutarlılık", "öncelik", "yatırım", "alternatif", "sıra", "duyarlılık", "redis", "finops"],
    "monte_carlo": ["monte", "carlo", "risk", "kayıp", "roi", "getiri", "var", "cvar", "stres", "senaryo", "finansal", "maliyet", "döviz"],
    "random_forest": ["random", "forest", "taahhüt", "gecikme", "sprint", "tahmin", "model", "doğruluk", "makine"],
    "graph": ["graf", "grafik", "darboğaz", "merkezilik", "pagerank", "ağ", "yayılım", "bağımlılık"],
    "hr": ["ik", "insan", "mülakat", "aday", "ismail", "star", "işe", "teklif", "yetkinlik"],
    "kvkk": ["kvkk", "kişisel", "maskeleme", "gizlilik", "veri koruma", "anonim"],
}


def detect_intents(message: str) -> list:
    low = turkish_lower(message)
    return [intent for intent, kws in INTENT_KEYWORDS.items() if any(k in low for k in kws)]


def build_metric_facts(bundle: dict, intents: list) -> list:
    """Karar bilimi motorunun canlı çıktılarından soruyla ilgili doğrulanmış bulguları üretir."""
    facts = []
    if "ahp" in intents:
        ahp = bundle["ahp_topsis"]
        top = ahp["recommended_alternative"]
        sens = bundle.get("ahp_sensitivity", {})
        facts.append(
            f"**AHP ve TOPSIS ({ahp['title']}):** CR = {ahp['consistency']['cr']} < 0.10, Spearman r_s = {ahp['spearman_rank_correlation']}. "
            f"1. sıra: {top['code']} {top['name']} (AHP %{top['ahp_score_pct']}, TOPSIS C* = {top['topsis_c_star']}). {top['explainability']}"
        )
        if sens.get("finding"):
            facts.append(f"**Ağırlık duyarlılığı:** {sens['finding']}")
    if "monte_carlo" in intents:
        mc = bundle["monte_carlo"]
        b, a = mc["before_decision_metrics"], mc["after_decision_metrics"]
        sc = mc.get("simulation_confidence", {})
        facts.append(
            f"**Monte Carlo (10.000 iterasyon):** Karar öncesi beklenen kayıp {_fmt_tl(b['mean_tl'])}, karar sonrası {_fmt_tl(a['mean_tl'])}, "
            f"önlem maliyeti {_fmt_tl(mc['total_mitigation_cost_tl'])}, net katkı {_fmt_tl(mc['net_financial_contribution_tl'])}, ROI %{mc['decision_roi_pct']}. "
            f"VaR %95 {_fmt_tl(b['var_95_tl'])}, CVaR %95 {_fmt_tl(b['cvar_95_tl'])}."
        )
        if sc:
            facts.append(
                f"**Simülasyon güvenilirliği:** Net katkının %95 güven aralığı {_fmt_tl(sc['net_contribution_ci95_tl'][0])} - {_fmt_tl(sc['net_contribution_ci95_tl'][1])}; "
                f"kararın maliyetini karşılama olasılığı %{sc['prob_decision_pays_off_pct']}."
            )
        regimes = "; ".join(f"{s['regime_name']}: net katkı {_fmt_tl(s['net_benefit_tl'])}, ROI %{s['roi_pct']}" for s in mc["stress_regimes"])
        facts.append(f"**Makro stres rejimleri:** {regimes}.")
    if "random_forest" in intents:
        rf = bundle["random_forest"]
        m = rf["metrics"]
        top_feat = rf["feature_importances"][0]
        critical = [p for p in rf["active_commitment_predictions"] if p["risk_level"] == "Kritik Risk"]
        facts.append(
            f"**Random Forest (N=120):** Test doğruluğu %{m['test_accuracy_pct']}, 5-katlı CV %{m['cv_5fold_mean_pct']}, ROC AUC {m['roc_auc']}, "
            f"Brier {m['brier_score']} (naif baz model %{m['baseline_majority_accuracy_pct']}). En belirleyici değişken: {top_feat['feature_name']} (%{top_feat['importance_pct']})."
        )
        if critical:
            facts.append("**Kritik riskli taahhütler:** " + "; ".join(
                f"{p['commitment_code']} {p['owner_name']} (gecikme olasılığı %{p['predicted_delay_prob_pct']}) : {p['recommended_business_decision']}" for p in critical[:4]
            ) + ".")
    if "graph" in intents:
        kg = bundle["knowledge_graph"]
        top = kg["centrality_ranking"][:3]
        facts.append(
            f"**Kurumsal bilgi grafiği ({kg['graph_summary']['total_nodes']} düğüm, {kg['graph_summary']['total_edges']} kenar):** En yüksek arasındalık: "
            + ", ".join(f"{n['label']} (C_B = {n['betweenness_centrality']})" for n in top) + "."
        )
        chain = kg["propagation_chains"][0]
        facts.append(f"**Risk yayılım zinciri {chain['chain_code']}:** {chain['structural_finding']} Önerilen karar: {chain['automated_decision']}")
    if "hr" in intents:
        hr = bundle["ahp_topsis_hr"]
        top = hr["recommended_alternative"]
        facts.append(
            f"**İK karar modeli (Toplantı #2, aday İsmail):** CR = {hr['consistency']['cr']}, Spearman r_s = {hr['spearman_rank_correlation']}. "
            f"Önerilen karar: {top['name']} (TOPSIS C* = {top['topsis_c_star']})."
        )
    if "kvkk" in intents:
        facts.append(
            "**KVKK:** Transkriptlerdeki TCKN, telefon, IBAN ve e-posta verileri 6698 sayılı Kanun Madde 28/1-c kapsamında regex tabanlı "
            "maskeleme filtresinden geçirilir; KVKK hassasiyeti olan toplantılar yerel Ollama modeliyle şirket ağı dışına çıkmadan analiz edilir."
        )
    return facts


def build_extractive_answer(message: str, bundle: dict, hits: list) -> str:
    intents = detect_intents(message)
    facts = build_metric_facts(bundle, intents)
    parts = []
    if facts:
        parts.append("### Karar Bilimi Motoru Bulguları")
        parts.extend(f"- {f}" for f in facts)
    if hits:
        parts.append("### İlgili Toplantı Kesitleri")
        parts.extend(
            f"- **Toplantı #{h['meeting_id']} {h['meeting_title']}** ({h['speaker']}, {h['timestamp']}): {h['context']}" for h in hits[:5]
        )
    if not parts:
        return (
            "Sorunuzla eşleşen bir karar bilimi bulgusu veya transkript kesiti bulunamadı. "
            "AHP, Monte Carlo, Random Forest, bilgi grafiği, İK mülakatı veya bir toplantı konusu içeren bir soru deneyin."
        )
    return "\n".join(parts)

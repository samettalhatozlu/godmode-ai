"""
Karar destek asistanı: soruyu transkriptlerde arar (BM25), karar bilimi motorunun canlı sonuçlarını ekler ve
seçilen dil modeliyle kaynak gösteren bir yanıt üretir. Hiçbir model erişilebilir değilse yanıt, bulunan
transkript kesitleri ve canlı metriklerden çıkarılır; serbest metin üretilmez.
"""

import time

from ..config import DB_PATH, RAG_MIN_COVERAGE
from ..infrastructure import llm
from .analytics import get_decision_bundle
from .briefs import load_brief
from .meetings import build_overview
from .retrieval import build_extractive_answer, format_context_for_llm

PROVIDER_LABELS = {"groq": "Groq", "openrouter": "OpenRouter", "ollama": "Yerel Ollama (veri cihazda kalır)"}

PERSONA_LABELS = {
    "manager": "Yönetici",
    "hr": "İnsan Kaynakları",
    "teamlead": "Ekip Lideri",
    "general": "Genel Karar Destek",
}


def build_system_prompt(persona: str, bundle: dict, overview: dict) -> str:
    ahp, hr, mc = bundle["ahp_topsis"], bundle["ahp_topsis_hr"], bundle["monte_carlo"]
    rf = bundle["random_forest"]["metrics"]
    kg = bundle["knowledge_graph"]["graph_summary"]
    sc = mc["simulation_confidence"]
    regimes = "; ".join(f"{s['regime_name']} net katkı {s['net_benefit_tl']:.0f} TL, ROI yüzde {s['roi_pct']}" for s in mc["stress_regimes"])
    return (
        f"Sen GodMode AI karar destek asistanısın. Kullanıcının rolü: {PERSONA_LABELS.get(persona, 'Genel Karar Destek')}. "
        "Bu sistem, toplantılardan sonra yöneticilerin, mülakatlardan sonra insan kaynaklarının ve ekip liderlerinin karar vermesine yardım eder. "
        ""
        f"Sistemde {overview['meeting_count']} toplantı var; {overview['real_recording_count']} tanesi toplam {overview['real_recording_minutes']} dakikalık gerçek kayıttır "
        "(TÜYİD 2023, 2024 ve 2025 CEO panelleri ile .NET geliştirici adayı İsmail'in teknik mülakatı). "
        "Aşağıdaki değerler karar bilimi motorunun bu istekte hesapladığı sonuçlardır: "
        f"Stratejik yatırım için AHP tutarlılık oranı {ahp['consistency']['cr']}, 1. sıra {ahp['recommended_alternative']['name']}. "
        f"İK teklif kararı için önerilen seçenek {hr['recommended_alternative']['name']} (TOPSIS C* = {hr['recommended_alternative']['topsis_c_star']}). "
        f"Monte Carlo (yalnızca kurumsal risk azaltım kararlarının finansal etkisi; işe alım kararıyla ilgisi yoktur): karar öncesi beklenen kayıp {mc['before_decision_metrics']['mean_tl']:.0f} TL, sonrası {mc['after_decision_metrics']['mean_tl']:.0f} TL, "
        f"net katkı {mc['net_financial_contribution_tl']:.0f} TL, ROI yüzde {mc['decision_roi_pct']}, net katkının yüzde 95 güven aralığı "
        f"{sc['net_contribution_ci95_tl'][0]:.0f} - {sc['net_contribution_ci95_tl'][1]:.0f} TL; stres senaryoları: {regimes}. "
        f"Random Forest (toplantıda verilen görevlerin gecikme tahmini) test doğruluğu yüzde {rf['test_accuracy_pct']}, 5-katlı çapraz doğrulama yüzde {rf['cv_5fold_mean_pct']}, ROC AUC {rf['roc_auc']}. "
        f"Bilgi grafiği {kg['total_nodes']} düğüm ve {kg['total_edges']} bağlantıdan oluşur. "
        "Kurallar: Yalnızca verilen bağlamdaki sayıları ve transkript kesitlerini kullan; bağlamda olmayan bilgiyi uydurma, bilmiyorsan söyle. "
        "Model sonuçlarını yalnızca soruyla doğrudan ilgiliyse kullan; bir modelin sonucunu başka bir karara aktarma "
        "(örneğin Monte Carlo finansal sonuçlarını bir işe alım kararının gerekçesi olarak sunma). "
        "Transkriptten yararlandığında [Kaynak n] etiketini yaz. Herkesin anlayacağı sade ve kurumsal bir Türkçe kullan. "
        "Emoji ve uzun tire kullanma. Gerektiğinde madde işaretli Markdown kullan."
    )


def _clip(text, limit: int) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0] + "..."


def build_brief_digest(overview: dict, meeting_id=None) -> str:
    """Gerçek kayıtların kanıtı doğrulanmış karar raporlarından kısa bir özet çıkarır (soru bir toplantıyla sınırlıysa yalnızca o)."""
    lines = []
    for m in overview["real_recordings"]:
        if meeting_id and m["id"] != int(meeting_id):
            continue
        record = load_brief(m["id"])
        if not record:
            continue
        b = record.get("brief", {})
        line = f"Toplantı #{m['id']} ({m['title']}) karar raporu özeti: {_clip(b.get('ozet'), 420)}"
        actions = [a.get("eylem") for a in (b.get("yonetici_eylem_onerileri") or [])[:3] if a.get("eylem")]
        if actions:
            line += " Yöneticiye önerilen kararlar: " + "; ".join(_clip(a, 140).rstrip(".") for a in actions) + "."
        oneri = (b.get("ik") or {}).get("oneri") or {}
        if oneri.get("karar"):
            line += f" İşe alım önerisi: {oneri['karar']}. Gerekçe: {_clip(oneri.get('gerekce'), 360)}"
        lines.append(line)
    return "\n".join(lines)


def answer_chat(data: dict, index, db_path: str = DB_PATH) -> dict:
    message = (data.get("message") or "").strip()
    if not message:
        return {"status": "error", "message": "Soru boş olamaz."}
    persona = data.get("persona", "general")
    provider = data.get("provider", "groq")
    meeting_id = data.get("meeting_id")

    bundle = get_decision_bundle(db_path)
    overview = build_overview(bundle, db_path)
    hits = index.search(message, top_k=6, meeting_id=int(meeting_id) if meeting_id else None, min_coverage=RAG_MIN_COVERAGE)
    messages = [
        {"role": "system", "content": build_system_prompt(persona, bundle, overview)},
        {"role": "user", "content": f"Soru: {message}\n\nGerçek kayıtların karar raporları (yapay zekayla üretildi, alıntıları transkriptte doğrulandı):\n"
                                    f"{build_brief_digest(overview, meeting_id) or 'Rapor yok.'}\n\n"
                                    f"Toplantı transkriptlerinden bulunan kesitler:\n{format_context_for_llm(hits)}"},
    ]

    started = time.time()
    answer, model_label, fallback_reason, used_provider = None, None, None, "local"
    if provider in llm.PROVIDERS:
        try:
            result = llm.complete(messages, preferred=provider, purpose="chat", model=data.get("model") or None, api_key=data.get("api_key", ""))
            answer, used_provider = result["text"], result["provider"]
            model_label = PROVIDER_LABELS[used_provider] + f" : {result['model']}"
            if used_provider != provider:
                fallback_reason = f"{PROVIDER_LABELS[provider]} şu an kullanılamadığı için otomatik olarak {PROVIDER_LABELS[used_provider]} kullanıldı."
        except llm.LLMError as e:
            fallback_reason = str(e)
    if answer is None:
        answer = build_extractive_answer(message, bundle, hits)
        model_label = "Yerel erişim motoru : BM25 ve karar bilimi (dil modeli kullanılmadı)"

    return {
        "status": "success",
        "answer": llm.strip_reasoning(answer),
        "provider": used_provider,
        "model_label": model_label,
        "fallback_reason": fallback_reason,
        "latency_ms": int((time.time() - started) * 1000),
        "citations": [{k: h[k] for k in ("meeting_id", "meeting_title", "speaker", "timestamp", "start_time", "text", "score")} for h in hits],
    }

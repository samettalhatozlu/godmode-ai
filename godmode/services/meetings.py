"""
Toplantı iş akışları: listeleme, ayrıntı, transkript, genel bakış, taahhütler, yeni toplantı ekleme ve
toplantı platformlarından içe aktarma.
"""

import json
import sqlite3
from datetime import datetime

from ..config import DB_PATH, INTERVIEW_MEETING_ID, REAL_MEDIA_EXTENSIONS, SPEECH_SECONDS_PER_WORD
from ..domain.privacy import apply_kvkk_masking
from ..infrastructure.connectors import CONNECTORS, ConnectorError
from ..infrastructure.database import connect
from .analytics import run_random_forest_evaluation
from .briefs import load_brief

CASE_SCENARIO_MAX_ID = 16


def source_type(meeting: dict) -> str:
    """Toplantının kaynağı: gerçek kayıt (#1-#4 ve yüklenen sesler), vaka senaryosu (#5-#16) veya canlı eklenen."""
    path = (meeting.get("file_path") or "").lower()
    if (path.startswith("/data/") and path.endswith(REAL_MEDIA_EXTENSIONS)) or path.startswith("/data/recordings/"):
        return "real_recording"
    return "live_ingest" if meeting["id"] > CASE_SCENARIO_MAX_ID else "case_scenario"


def list_meetings(db_path: str = DB_PATH) -> list:
    conn = connect(db_path)
    rows = conn.execute(
        """
        SELECT m.*,
               (SELECT COUNT(*) FROM transcript_segments s WHERE s.meeting_id = m.id) AS segment_count,
               (SELECT COUNT(*) FROM meeting_participants p WHERE p.meeting_id = m.id) AS participant_count
        FROM meetings m ORDER BY m.date DESC
        """
    ).fetchall()
    conn.close()
    meetings = []
    for r in rows:
        m = dict(r)
        m["source_type"] = source_type(m)
        m["is_interview"] = m["id"] == INTERVIEW_MEETING_ID
        m["has_brief"] = load_brief(m["id"]) is not None
        meetings.append(m)
    return meetings


def get_meeting_detail(meeting_id: int, db_path: str = DB_PATH):
    conn = connect(db_path)
    row = conn.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
    if not row:
        conn.close()
        return None
    meeting = dict(row)
    meeting["source_type"] = source_type(meeting)
    participants = [dict(r) for r in conn.execute(
        "SELECT name, role, talk_time_sec FROM meeting_participants WHERE meeting_id = ? ORDER BY talk_time_sec DESC", (meeting_id,)
    )]
    speaker_stats = [dict(r) for r in conn.execute(
        """
        SELECT speaker, COUNT(*) AS segments, ROUND(SUM(MAX(end_time - start_time, 0)), 1) AS talk_time_sec
        FROM transcript_segments WHERE meeting_id = ? GROUP BY speaker ORDER BY talk_time_sec DESC
        """, (meeting_id,)
    )]
    analyses = {}
    for r in conn.execute("SELECT persona_type, result_json, llm_provider, model_name FROM analyses WHERE meeting_id = ? ORDER BY id", (meeting_id,)):
        try:
            analyses[r["persona_type"]] = {"result": json.loads(r["result_json"]), "provider": r["llm_provider"], "model": r["model_name"]}
        except (TypeError, ValueError):
            continue
    commitments = [dict(r) for r in conn.execute(
        "SELECT * FROM enterprise_commitment_dataset WHERE meeting_id = ? AND (id <= 16 OR id > 120) ORDER BY id", (meeting_id,)
    )]
    conn.close()
    return {
        "meeting": meeting,
        "participants": participants,
        "speaker_stats": speaker_stats,
        "brief": load_brief(meeting_id),
        "case_analyses": analyses,
        "commitments": commitments,
    }


def get_transcript(meeting_id: int, query: str = "", db_path: str = DB_PATH) -> list:
    conn = connect(db_path)
    rows = [dict(r) for r in conn.execute(
        "SELECT id, speaker, start_time, end_time, text, confidence FROM transcript_segments WHERE meeting_id = ? ORDER BY start_time",
        (meeting_id,),
    )]
    conn.close()
    if query:
        q = query.replace("I", "ı").replace("İ", "i").lower()
        rows = [r for r in rows if q in r["text"].replace("I", "ı").replace("İ", "i").lower()]
    return rows


def build_overview(bundle: dict, db_path: str = DB_PATH) -> dict:
    meetings = list_meetings(db_path)
    conn = connect(db_path)
    total_segments = conn.execute("SELECT COUNT(*) FROM transcript_segments").fetchone()[0]
    conn.close()
    real = [m for m in meetings if m["source_type"] == "real_recording"]
    preds = bundle["random_forest"]["all_meeting_predictions"]
    risk_counts = {"Kritik Risk": 0, "Orta Risk": 0, "Düşük Risk": 0}
    for p in preds:
        risk_counts[p["risk_level"]] = risk_counts.get(p["risk_level"], 0) + 1
    mc = bundle["monte_carlo"]
    briefs = {m["id"]: load_brief(m["id"]) for m in real}
    return {
        "meeting_count": len(meetings),
        "real_recording_count": len(real),
        "real_recording_minutes": round(sum(m["duration_sec"] for m in real) / 60, 1),
        "real_recording_segments": sum(m["segment_count"] for m in real),
        "total_segments": total_segments,
        "real_recordings": [
            {**m, "brief_summary": (briefs[m["id"]] or {}).get("brief", {}).get("ozet"),
             "brief_model": (briefs[m["id"]] or {}).get("model"),
             "evidence_verified_pct": (briefs[m["id"]] or {}).get("evidence_verified_pct")}
            for m in sorted(real, key=lambda x: x["id"])
        ],
        "commitment_predictions": len(preds),
        "risk_counts": risk_counts,
        "exposure_at_risk_tl": sum(p["estimated_financial_exposure_tl"] for p in preds if p["risk_level"] != "Düşük Risk"),
        "monte_carlo": {
            "net_contribution_tl": mc["net_financial_contribution_tl"],
            "roi_pct": mc["decision_roi_pct"],
            "expected_loss_before_tl": mc["before_decision_metrics"]["mean_tl"],
            "expected_loss_after_tl": mc["after_decision_metrics"]["mean_tl"],
            "prob_pays_off_pct": mc["simulation_confidence"]["prob_decision_pays_off_pct"],
        },
        "top_decision": bundle["ahp_topsis"]["recommended_alternative"],
        "hr_decision": bundle["ahp_topsis_hr"]["recommended_alternative"],
        "ahp_consistency": bundle["ahp_topsis"]["consistency"],
        "rf_metrics": bundle["random_forest"]["metrics"],
        "graph_summary": bundle["knowledge_graph"]["graph_summary"],
    }


def build_commitments(bundle: dict, db_path: str = DB_PATH) -> dict:
    conn = connect(db_path)
    titles = {r["id"]: r["title"] for r in conn.execute("SELECT id, title FROM meetings")}
    tasks = []
    for r in conn.execute("SELECT meeting_id, result_json FROM analyses WHERE persona_type = 'teamlead' ORDER BY meeting_id"):
        try:
            for t in json.loads(r["result_json"]).get("tasks", []):
                tasks.append({**t, "meeting_id": r["meeting_id"], "meeting_title": titles.get(r["meeting_id"], ""), "source": "case_scenario"})
        except (TypeError, ValueError):
            continue
    conn.close()
    predictions = sorted(
        ({**p, "meeting_title": titles.get(p["meeting_id"], "")} for p in bundle["random_forest"]["all_meeting_predictions"]),
        key=lambda p: -p["predicted_delay_prob_pct"],
    )
    owner_load = {}
    for p in predictions:
        o = owner_load.setdefault(p["owner_name"], {"owner_name": p["owner_name"], "department": p["department"], "commitments": 0,
                                                    "max_load_pct": 0, "max_delay_prob_pct": 0, "exposure_tl": 0})
        o["commitments"] += 1
        o["max_load_pct"] = max(o["max_load_pct"], p["owner_load_pct"])
        o["max_delay_prob_pct"] = max(o["max_delay_prob_pct"], p["predicted_delay_prob_pct"])
        o["exposure_tl"] += p["estimated_financial_exposure_tl"]
    return {"predictions": predictions, "meeting_tasks": tasks, "owner_load": sorted(owner_load.values(), key=lambda o: -o["max_delay_prob_pct"])}


def ingest_meeting(payload: dict, db_path: str = DB_PATH) -> dict:
    """
    Arayüzden yüklenen toplantı transkriptini (metin veya WhisperKit çıktısı):
    1. KVKK Madde 28/1-c kapsamında kişisel veri maskeleme filtresinden geçirir,
    2. Konuşmacı segmentlerine ayırarak 'meetings' ve 'transcript_segments' tablolarına kaydeder,
    3. Metindeki belirsizlik indeksini (ambiguity score) hesaplar ve kanonik N=120 veri setiyle eğitilmiş
       Random Forest modeliyle taahhüdün gecikme olasılığını ve iş kararını üretir.
    Canlı kayıtların gerçekleşen sonucu henüz bilinmediğinden model eğitimine dahil edilmez.
    """
    title = (payload.get("title") or "").strip()
    department = (payload.get("department") or "Üst Yönetim").strip()
    privacy_mode = payload.get("privacy_mode") or "local"
    anonymize_speakers = bool(payload.get("anonymize_speakers", True))
    raw_transcript = (payload.get("transcript_text") or "").strip()
    whisper_segments = payload.get("segments") or []
    owner_name = (payload.get("owner_name") or "Toplantı Sorumlusu").strip()
    story_points = int(payload.get("story_points") or 8)
    cross_team_deps = int(payload.get("cross_team_deps") or 0)
    owner_load_pct = int(payload.get("owner_load_pct") or 75)
    financial_exposure_tl = float(payload.get("estimated_financial_exposure_tl") or 95000.0)
    source_file = payload.get("source_file") or None

    if not raw_transcript and not whisper_segments:
        return {"status": "error", "message": "Transkript metni boş. Metin girin veya bir ses kaydı yükleyip WhisperKit ile yazıya dökün."}
    if not title:
        title = f"Yeni Toplantı Kaydı : {datetime.now().strftime('%d.%m.%Y %H:%M')}"

    # Segmentler: WhisperKit zaman damgaları varsa aynen kullanılır, yoksa satırlar konuşma hızına göre zamanlanır
    raw_segments = []
    if whisper_segments:
        for seg in whisper_segments:
            text = str(seg.get("text", "")).strip()
            if text:
                raw_segments.append((seg.get("speaker") or "Konuşmacı", text, float(seg.get("start", 0.0)), float(seg.get("end", 0.0)), float(seg.get("confidence", 1.0))))
    else:
        cur_time = 0.0
        for ln in (x.strip() for x in raw_transcript.splitlines()):
            if not ln:
                continue
            if ":" in ln and len(ln.split(":", 1)[0]) <= 60:
                spk, txt = (part.strip() for part in ln.split(":", 1))
            else:
                spk, txt = "Konuşmacı", ln
            if not txt:
                continue
            dur = max(2.0, len(txt.split()) * SPEECH_SECONDS_PER_WORD)
            # Elle girilen metin birebir kayıt olduğundan güven skoru 1.0 kabul edilir
            raw_segments.append((spk, txt, cur_time, cur_time + dur, 1.0))
            cur_time += dur + 0.5

    speaker_map = {}
    segments_to_insert = []
    kvkk_masked_items = 0
    for spk, txt, start, end, conf in raw_segments:
        masked_txt, n_masked = apply_kvkk_masking(txt)
        kvkk_masked_items += n_masked
        if anonymize_speakers:
            if spk not in speaker_map:
                speaker_map[spk] = f"Katılımcı {len(speaker_map) + 1}"
            spk = speaker_map[spk]
        segments_to_insert.append({"speaker": spk, "start_time": round(start, 1), "end_time": round(end, 1), "text": masked_txt, "confidence": round(conf, 3)})

    full_text = " ".join(s["text"] for s in segments_to_insert)

    # NLP Belirsizlik İndeksi: kesin olmayan taahhüt ifadelerinin kesin ifadelere göre yoğunluğu
    lower_text = full_text.lower()
    uncertain_terms = ["belki", "bakacağız", "tahminen", "net değil", "deneriz", "sanırım", "muhtemelen", "inşallah", "umarım", "bakarız"]
    certain_terms = ["kesin", "onaylandı", "tamamlandı", "taahhüt", "kararlaştırıldı", "planlandı", "teslim edeceğim"]
    u_hits = sum(lower_text.count(w) for w in uncertain_terms)
    c_hits = sum(lower_text.count(w) for w in certain_terms)
    ambiguity_score = round(min(0.92, max(0.12, 0.28 + (u_hits * 0.11) - (c_hits * 0.04))), 2)

    total_duration_sec = int(round(max((s["end_time"] for s in segments_to_insert), default=0.0)))
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    cursor.execute(
        """
        INSERT INTO meetings (title, description, department, date, duration_sec, file_path, status, privacy_mode, created_by)
        VALUES (?, ?, ?, ?, ?, ?, 'analyzed', ?, 1)
        """,
        (title, "Arayüzden eklenen ve KVKK maskelemesinden geçirilen toplantı kaydı.", department, now_str,
         total_duration_sec, source_file, privacy_mode),
    )
    new_meeting_id = cursor.lastrowid
    cursor.executemany(
        "INSERT INTO transcript_segments (meeting_id, speaker, start_time, end_time, text, confidence) VALUES (?, ?, ?, ?, ?, ?)",
        [(new_meeting_id, s["speaker"], s["start_time"], s["end_time"], s["text"], s["confidence"]) for s in segments_to_insert],
    )

    cursor.execute("SELECT COALESCE(MAX(id), 0) FROM enterprise_commitment_dataset")
    new_cmt_code = f"CMT-{cursor.fetchone()[0] + 1:03d}"
    hist_rate = 0.86 if owner_load_pct < 82 else 0.72
    cursor.execute(
        """
        INSERT INTO enterprise_commitment_dataset (
            commitment_code, meeting_id, department, owner_name, story_points, cross_team_deps, owner_Load_pct,
            historical_on_time_rate, transcript_ambiguity_score, estimated_financial_exposure_tl,
            sla_daily_penalty_tl, delay_days, high_risk_label, business_decision_taken
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
        """,
        (new_cmt_code, new_meeting_id, department, owner_name, story_points, cross_team_deps, owner_load_pct,
         hist_rate, ambiguity_score, financial_exposure_tl, round(financial_exposure_tl * 0.05, -2), "Tahmin bekleniyor"),
    )
    new_cmt_id = cursor.lastrowid
    conn.commit()

    rf_res = run_random_forest_evaluation(db_path)
    new_pred = next((p for p in rf_res["all_meeting_predictions"] if p["commitment_code"] == new_cmt_code), None)
    if new_pred:
        prob = new_pred["predicted_delay_prob_pct"] / 100.0
        if prob >= 0.68:
            decision_text = "Yüksek gecikme riski: görev alt paketlere bölünmeli ve ek kıdemli kaynak atanmalıdır."
        elif prob >= 0.42:
            decision_text = "Orta gecikme riski: haftalık kilometre taşı takibi ve bağımlılık eskalasyonu uygulanmalıdır."
        else:
            decision_text = "Düşük gecikme riski: standart sprint akışı ve otomatik doğrulama yeterlidir."
        cursor.execute("UPDATE enterprise_commitment_dataset SET business_decision_taken = ? WHERE id = ?", (decision_text, new_cmt_id))
        conn.commit()
        new_pred["recommended_business_decision"] = decision_text
    conn.close()

    return {
        "status": "success",
        "meeting_id": new_meeting_id,
        "commitment_code": new_cmt_code,
        "title": title,
        "department": department,
        "privacy_mode": privacy_mode,
        "duration_sec": total_duration_sec,
        "segments_count": len(segments_to_insert),
        "kvkk_masked_items": kvkk_masked_items,
        "ambiguity_score": ambiguity_score,
        "prediction": new_pred,
    }


def list_connectors() -> list:
    return [{**c.describe(), "health": c.health()} for c in CONNECTORS.values()]


def list_connector_items(key: str) -> list:
    if key not in CONNECTORS:
        raise ConnectorError("Bilinmeyen bağlayıcı.")
    return CONNECTORS[key].list_items()


def import_from_connector(key: str, item_id: str, options: dict, db_path: str = DB_PATH) -> dict:
    """Bir platformdaki toplantı transkriptini çekip yeni toplantı olarak kaydeder (KVKK maskelemesi ve risk tahmini dahil)."""
    if key not in CONNECTORS:
        raise ConnectorError("Bilinmeyen bağlayıcı.")
    data = CONNECTORS[key].fetch(item_id)
    payload = {**options, "title": options.get("title") or data["title"], "segments": data["segments"], "privacy_mode": "cloud"}
    return ingest_meeting(payload, db_path)

"""
Toplantı sonrası karar raporları.

Bir toplantının gerçek transkriptinden üç karar vericiye yönelik kanıta dayalı rapor üretir:
- Yönetici: özet, ana temalar, görüşler, riskler ve yöneticinin alması önerilen kararlar
- Ekip lideri: ekiplere aktarılacak somut işler ve öncelikleri
- İnsan kaynakları (yalnızca mülakatlarda): STAR boyutları, güçlü yönler, gelişim alanları ve işe alım önerisi

Uzun transkriptler bölümlere ayrılır (map), her bölümden kanıtlı notlar çıkarılır ve notlar tek raporda birleştirilir
(reduce). Her bulgu zaman damgalı birebir alıntıyla desteklenmek zorundadır; alıntılar transkripte karşı otomatik
doğrulanır. Raporlar data/decision_briefs/ altında model, tarih ve doğrulama oranıyla birlikte saklanır.
"""

import json
import os
import re
import sqlite3
import threading
import time
from datetime import datetime

from ..config import BRIEFS_DIR, DB_PATH
from ..infrastructure import llm

# Kanıt alıntısının transkriptte aranacağı zaman penceresi (saniye) ve kabul için gereken kelime örtüşmesi
EVIDENCE_WINDOW_SEC = 45
EVIDENCE_MIN_OVERLAP = 0.6

BRIEF_SCHEMA = """{
  "ozet": "Toplantının yönetici için 3-4 cümlelik özeti",
  "toplanti_turu": "panel | mulakat | is_toplantisi",
  "ana_temalar": [{"baslik": "", "aciklama": "", "kanit": [{"zaman": "mm:ss", "konusmaci": "", "alinti": ""}]}],
  "kararlar_ve_gorusler": [{"ifade": "Konuşmacının açıkça dile getirdiği karar, strateji veya görüş", "konusmaci": "", "kanit": [...]}],
  "riskler": [{"baslik": "", "onem": "Yüksek | Orta | Düşük", "aciklama": "", "kanit": [...]}],
  "yonetici_eylem_onerileri": [{"eylem": "Bu toplantıyı izleyen bir yöneticinin alması önerilen karar", "gerekce": "", "kanit": [...]}],
  "ekip_eylemleri": [{"eylem": "Ekip liderinin ekibine aktarması gereken somut iş", "ilgili_birim": "", "oncelik": "Yüksek | Orta | Düşük", "kanit": [...]}],
  "ik": null,
  "kisitlar": "Transkriptin kapsamadığı veya belirsiz kalan konular"
}"""

HR_SCHEMA = """{
  "aday": "", "pozisyon": "",
  "star": {
    "durum": {"puan": 1-5, "degerlendirme": "", "kanit": [...]},
    "gorev": {"puan": 1-5, "degerlendirme": "", "kanit": [...]},
    "eylem": {"puan": 1-5, "degerlendirme": "", "kanit": [...]},
    "sonuc": {"puan": 1-5, "degerlendirme": "", "kanit": [...]}
  },
  "teknik_konular": ["Mülakatta konuşulan teknolojiler ve kavramlar"],
  "guclu_yonler": [{"ifade": "", "kanit": [...]}],
  "gelisim_alanlari": [{"ifade": "", "kanit": [...]}],
  "oneri": {"karar": "Olumlu | Koşullu Olumlu | Olumsuz", "gerekce": ""}
}"""


# Küçük modellerin uzun çıktıyı yarıda kesmemesi için rapor parçalar halinde yazılır
EVIDENCE_ITEM = '[{"zaman": "mm:ss", "konusmaci": "", "alinti": ""}]'
REPORT_PARTS = [
    ("toplantının özeti, ana konuları, dile getirilen görüşler ve riskler", """{
  "ozet": "Toplantının yönetici için 3-4 cümlelik özeti",
  "toplanti_turu": "panel | mulakat | is_toplantisi",
  "ana_temalar": [{"baslik": "", "aciklama": "", "kanit": %(e)s}],
  "kararlar_ve_gorusler": [{"ifade": "Konuşmacının açıkça dile getirdiği karar, strateji veya görüş", "konusmaci": "", "kanit": %(e)s}],
  "riskler": [{"baslik": "", "onem": "Yüksek | Orta | Düşük", "aciklama": "", "kanit": %(e)s}]
}""" % {"e": EVIDENCE_ITEM}),
    ("yöneticiye önerilen kararlar ve ekiplere aktarılacak işler", """{
  "yonetici_eylem_onerileri": [{"eylem": "Bu toplantıyı izleyen bir yöneticinin alması önerilen karar", "gerekce": "", "kanit": %(e)s}],
  "ekip_eylemleri": [{"eylem": "Ekip liderinin ekibine aktarması gereken somut iş", "ilgili_birim": "", "oncelik": "Yüksek | Orta | Düşük", "kanit": %(e)s}],
  "kisitlar": "Transkriptin kapsamadığı veya belirsiz kalan konular"
}""" % {"e": EVIDENCE_ITEM}),
]
HR_PARTS = [
    ("adayın STAR yöntemine göre puanlanması", """{
  "aday": "", "pozisyon": "",
  "star": {
    "durum": {"puan": 1-5, "degerlendirme": "", "kanit": %(e)s},
    "gorev": {"puan": 1-5, "degerlendirme": "", "kanit": %(e)s},
    "eylem": {"puan": 1-5, "degerlendirme": "", "kanit": %(e)s},
    "sonuc": {"puan": 1-5, "degerlendirme": "", "kanit": %(e)s}
  }
}""" % {"e": EVIDENCE_ITEM}),
    ("adayın güçlü yönleri, gelişime açık alanları, konuşulan teknik konular ve işe alım önerisi", """{
  "teknik_konular": ["Mülakatta konuşulan teknoloji veya kavram"],
  "guclu_yonler": [{"ifade": "", "kanit": %(e)s}],
  "gelisim_alanlari": [{"ifade": "", "kanit": %(e)s}],
  "oneri": {"karar": "Olumlu | Koşullu Olumlu | Olumsuz", "gerekce": "Önerinin 2-3 cümlelik gerekçesi"}
}""" % {"e": EVIDENCE_ITEM}),
]


def build_part_prompt(meeting: dict, notes: list, focus: str, schema: str, audience: str) -> str:
    return (
        f"Toplantı: {meeting['title']} ({meeting['department']}).\n"
        f"Aşağıda bu toplantının gerçek transkriptinden çıkarılmış kanıtlı notlar var. {audience} için yalnızca şu kısmı yaz: {focus}.\n"
        "Kurallar: 1) Yalnızca notlardaki bilgileri kullan; yeni bilgi, kişi veya tutar ekleme. 2) Kanıtları notlardan zaman ve alıntıyı "
        "değiştirmeden aynen taşı. 3) Panel ve sunumlarda konuşmacı ifadelerini 'görüş' olarak aktar; önerileri bu görüşlerden bir kurum "
        "için çıkarılan öneriler olarak gerekçelendir. 4) Her listede en az 3, en fazla 5 madde ver ve her maddeye en az bir kanıt ekle. "
        "5) Sade ve kurumsal Türkçe yaz; emoji ve uzun tire kullanma. 6) Yanıt yalnızca şu şemaya uyan geçerli JSON olsun:\n"
        f"{schema}\n\nNotlar:\n{compact_json(notes)}"
    )


def fmt_ts(sec: float) -> str:
    sec = int(sec)
    return f"{sec // 60:02d}:{sec % 60:02d}"


def parse_ts(value: str):
    parts = [p for p in re.findall(r"\d+", str(value or ""))]
    if not parts:
        return None
    nums = [int(p) for p in parts[-3:]]
    if len(nums) == 3:
        return nums[0] * 3600 + nums[1] * 60 + nums[2]
    if len(nums) == 2:
        return nums[0] * 60 + nums[1]
    return nums[0]


def normalize(text: str) -> list:
    text = text.replace("I", "ı").replace("İ", "i").lower()
    return re.findall(r"[a-zçğıöşü0-9]+", text)


def load_meeting(meeting_id: int, db_path: str = DB_PATH):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    meeting = conn.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
    segments = [dict(r) for r in conn.execute(
        "SELECT speaker, start_time, end_time, text FROM transcript_segments WHERE meeting_id = ? ORDER BY start_time", (meeting_id,)
    )]
    conn.close()
    return (dict(meeting) if meeting else None), segments


def transcript_for_prompt(segments: list) -> str:
    """Ardışık aynı konuşmacı segmentlerini birleştirerek zaman damgalı, kompakt bir transkript üretir."""
    lines, cur = [], None
    for s in segments:
        if cur and cur["speaker"] == s["speaker"] and len(cur["text"]) < 600:
            cur["text"] += " " + s["text"].strip()
        else:
            if cur:
                lines.append(cur)
            cur = {"speaker": s["speaker"], "start": s["start_time"], "text": s["text"].strip()}
    if cur:
        lines.append(cur)
    return "\n".join(f"[{fmt_ts(l['start'])}] {l['speaker']}: {l['text']}" for l in lines)


CHUNK_MAX_CHARS = 9000

NOTES_SCHEMA = """{
  "temalar": [{"baslik": "", "aciklama": "", "kanit": [{"zaman": "mm:ss", "konusmaci": "", "alinti": ""}]}],
  "gorusler": [{"ifade": "", "konusmaci": "", "kanit": [...]}],
  "riskler": [{"baslik": "", "aciklama": "", "kanit": [...]}],
  "eylem_fikirleri": [{"eylem": "", "kanit": [...]}]%s
}"""
HR_NOTES = """,
  "star_kanitlari": [{"boyut": "durum | gorev | eylem | sonuc", "ifade": "", "kanit": [...]}],
  "teknik_konular": [""],
  "guclu_yonler": [{"ifade": "", "kanit": [...]}],
  "gelisim_alanlari": [{"ifade": "", "kanit": [...]}]"""


def chunk_transcript(transcript: str) -> list:
    chunks, cur = [], []
    size = 0
    for line in transcript.splitlines():
        if size + len(line) > CHUNK_MAX_CHARS and cur:
            chunks.append("\n".join(cur))
            cur, size = [], 0
        cur.append(line)
        size += len(line) + 1
    if cur:
        chunks.append("\n".join(cur))
    return chunks


def build_notes_prompt(meeting: dict, chunk: str, index: int, total: int, is_interview: bool) -> str:
    return (
        f"Toplantı: {meeting['title']}. Bu, otomatik konuşma tanıma ile üretilmiş gerçek transkriptin {index}/{total}. bölümüdür.\n"
        "Bu bölümden karar vericiler için en önemli bilgileri çıkar. Her kategoride en fazla 3 madde ver.\n"
        "Kurallar: Yalnızca bu bölümde geçen bilgileri kullan, uydurma. Her maddeye en az bir kanıt ekle: 'zaman' satırın başındaki "
        "köşeli parantez içindeki değerdir, 'alinti' o satırdan 6-15 kelimelik birebir alıntıdır (yazım hatalarını düzeltme). "
        "Yanıt yalnızca şu şemaya uyan geçerli JSON olsun:\n"
        + (NOTES_SCHEMA % (HR_NOTES if is_interview else ""))
        + f"\n\nTranskript bölümü:\n{chunk}"
    )


def build_prompt(meeting: dict, transcript: str, is_interview: bool) -> str:
    schema = BRIEF_SCHEMA if not is_interview else BRIEF_SCHEMA.replace('"ik": null', f'"ik": {HR_SCHEMA}')
    return (
        f"Toplantı: {meeting['title']} ({meeting['department']}).\n"
        "Aşağıdaki gerçek toplantı transkriptini, toplantı sonrasında karar verecek yöneticiler, ekip liderleri"
        + (" ve insan kaynakları uzmanları" if is_interview else "")
        + " için analiz et.\n\n"
        "Kurallar:\n"
        "1. Yalnızca transkriptte geçen bilgileri kullan. Transkriptte olmayan kişi, tutar, tarih veya karar uydurma.\n"
        "2. Her maddede en az bir kanıt ver: 'zaman' transkriptteki köşeli parantez içindeki zaman damgası, "
        "'alinti' o satırdan 6-20 kelimelik birebir alıntıdır (kelimeleri değiştirme).\n"
        "3. Transkript otomatik konuşma tanıma çıktısıdır; yazım hatalarını düzeltmeden alıntıla, anlamı bağlamdan çıkar.\n"
        "4. Panel ve sunumlarda konuşmacıların ifadeleri 'karar' değil 'görüş' veya 'strateji' olarak aktarılmalıdır; "
        "yönetici ve ekip eylem önerileri bu görüşlerden bir kurum için çıkarılan öneriler olarak açıkça gerekçelendirilmelidir.\n"
        "5. Türkçe, kurumsal ve analitik yaz. Emoji ve uzun tire kullanma.\n"
        "6. Yanıtın yalnızca aşağıdaki şemaya uyan geçerli bir JSON nesnesi olsun. Listelerde 3-6 madde ver.\n\n"
        f"Şema:\n{schema}\n\nTranskript:\n{transcript}"
    )


# Birleştirme isteğinin sağlayıcıların dakikalık token sınırını (Groq ücretsiz katman: 7.000) aşmaması için not bütçesi
NOTES_BUDGET_CHARS = 9000


def compact_json(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def build_merge_prompt(meeting: dict, notes: list, is_interview: bool) -> str:
    return (
        f"Toplantı: {meeting['title']}. Aşağıda aynı toplantının ardışık bölümlerinden çıkarılmış not grupları var. "
        "Bunları tek bir not setinde birleştir: tekrar eden maddeleri birleştir, her kategoride en önemli en fazla 3 maddeyi tut, her maddeye en fazla 2 kanıt koy, "
        "kanıtların zaman ve alıntısını değiştirmeden aynen taşı, yeni bilgi ekleme. Yanıt yalnızca şu şemaya uyan geçerli JSON olsun:\n"
        + (NOTES_SCHEMA % (HR_NOTES if is_interview else ""))
        + f"\n\nNot grupları:\n{compact_json(notes)}"
    )


def condense_notes(meeting: dict, notes: list, is_interview: bool, provider: str, model: str, progress=None) -> list:
    """Notlar bütçeyi aşıyorsa gruplar halinde ara birleştirme yapar (hiyerarşik reduce)."""
    while len(compact_json(notes)) > NOTES_BUDGET_CHARS and len(notes) > 1:
        groups, current = [], []
        for note in notes:
            if current and len(compact_json(current + [note])) > NOTES_BUDGET_CHARS:
                groups.append(current)
                current = []
            current.append(note)
        groups.append(current)
        if len(groups) == len(notes):
            # Her not tek başına bütçeye yakınsa ikili gruplar oluşturulur
            groups = [notes[i:i + 2] for i in range(0, len(notes), 2)]
        merged = []
        for gi, group in enumerate(groups, 1):
            if len(group) == 1:
                merged.append(group[0])
                continue
            merged.append(call_json(build_merge_prompt(meeting, group, is_interview), provider, model, max_tokens=2600))
            if progress:
                progress(f"Notlar birleştiriliyor ({gi}/{len(groups)})")
        notes = merged
    return notes


# Bir rapor üretilirken kullanılan sağlayıcı ve modeller (kota dolunca otomatik geçişler dahil) kayda geçirilir
_run = threading.local()


def call_llm(prompt: str, provider: str, model: str, max_tokens: int = 4000) -> str:
    messages = [
        {"role": "system", "content": "Sen kanıta dayalı toplantı analizi yapan bir karar destek analistisin. Yalnızca geçerli JSON döndürürsün."},
        {"role": "user", "content": prompt},
    ]
    result = llm.complete(messages, preferred=provider, purpose="brief", model=model, max_tokens=max_tokens, temperature=0.2,
                          json_mode=True, timeout=180, reasoning_effort="low")
    used = f"{result['provider']}:{result['model']}"
    if hasattr(_run, "used"):
        _run.used.append(used)
    return result["text"]


def call_json(prompt: str, provider: str, model: str, max_tokens: int = 4000) -> dict:
    """call_llm yanıtını JSON olarak çözer; bozuk JSON gelirse istek en fazla iki kez yinelenir."""
    for attempt in range(3):
        try:
            return llm.parse_json(call_llm(prompt, provider, model, max_tokens=max_tokens))
        except ValueError:
            if attempt == 2:
                raise


def verify_evidence(brief: dict, segments: list) -> tuple:
    """Her kanıt alıntısını, belirtilen zamanın yakınındaki segmentlerde kelime örtüşmesiyle doğrular."""
    total = verified = 0

    def check(ev):
        nonlocal total, verified
        total += 1
        t = parse_ts(ev.get("zaman"))
        quote = normalize(ev.get("alinti", ""))
        ok = False
        if t is not None and quote:
            window = [s for s in segments if abs(s["start_time"] - t) <= EVIDENCE_WINDOW_SEC]
            pool = set(normalize(" ".join(s["text"] for s in window)))
            overlap = sum(1 for w in quote if w in pool) / len(quote)
            ok = overlap >= EVIDENCE_MIN_OVERLAP
            if ok:
                nearest = min(window, key=lambda s: abs(s["start_time"] - t))
                ev["start_time"] = nearest["start_time"]
        ev["dogrulandi"] = ok
        verified += 1 if ok else 0

    def walk(node):
        if isinstance(node, dict):
            for k, v in node.items():
                if k == "kanit" and isinstance(v, list):
                    for ev in v:
                        if isinstance(ev, dict):
                            check(ev)
                else:
                    walk(v)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(brief)
    return total, verified


def analyze_meeting(meeting_id: int, provider: str = "groq", model: str = None, db_path: str = DB_PATH, progress=None) -> dict:
    meeting, segments = load_meeting(meeting_id, db_path)
    if not meeting or not segments:
        raise ValueError(f"Toplantı #{meeting_id} veya transkripti bulunamadı.")
    title = meeting["title"].lower()
    is_interview = "mülakat" in title or "mulakat" in title
    _run.used = []
    transcript = transcript_for_prompt(segments)
    chunks = chunk_transcript(transcript)

    started = time.time()
    if len(chunks) == 1:
        brief = call_json(build_prompt(meeting, transcript, is_interview), provider, model)
    else:
        # Map: her bölümden kanıtlı notlar; Reduce: notların tek karar raporunda birleştirilmesi
        # Bölüm notları önbelleğe yazılır; birleştirme adımı başarısız olursa analiz baştan başlamaz
        cache_path = os.path.join(BRIEFS_DIR, ".cache", f"meeting_{meeting_id}_notes.json")
        cached = {}
        if os.path.exists(cache_path):
            with open(cache_path, encoding="utf-8") as f:
                cached = {int(k): v for k, v in json.load(f).items() if isinstance(v, dict) and "notes" in v}
        os.makedirs(os.path.dirname(cache_path), exist_ok=True)
        for i, chunk in enumerate(chunks, 1):
            if i not in cached:
                notes_i = call_json(build_notes_prompt(meeting, chunk, i, len(chunks), is_interview), provider, model, max_tokens=1500)
                cached[i] = {"model": _run.used[-1], "notes": notes_i}
                with open(cache_path, "w", encoding="utf-8") as f:
                    json.dump(cached, f, ensure_ascii=False)
            else:
                _run.used.append(cached[i]["model"])
            if progress:
                progress(f"Bölüm {i}/{len(chunks)} analiz edildi")
        notes = condense_notes(meeting, [cached[i]["notes"] for i in range(1, len(chunks) + 1)], is_interview, provider, model, progress)
        if progress:
            progress("Rapor yazılıyor")
        brief = {}
        for focus, schema in REPORT_PARTS:
            brief.update(call_json(build_part_prompt(meeting, notes, focus, schema, "Yöneticiler ve ekip liderleri"), provider, model, max_tokens=3000))
        if is_interview:
            if progress:
                progress("Mülakat değerlendirmesi yazılıyor")
            brief["ik"] = {}
            for focus, schema in HR_PARTS:
                brief["ik"].update(call_json(build_part_prompt(meeting, notes, focus, schema, "İnsan kaynakları uzmanı"), provider, model, max_tokens=3000))
        # Bölüm notları saklanır (depoya eklenmez); rapor yeniden yazılırken transkript baştan analiz edilmez
    if not is_interview:
        brief["ik"] = None

    total, verified = verify_evidence(brief, segments)
    record = {
        "meeting_id": meeting_id,
        "meeting_title": meeting["title"],
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "provider": _run.used[0].split(":", 1)[0] if _run.used else provider,
        "model": ", ".join(dict.fromkeys(u.split(":", 1)[1] for u in _run.used)) or (model or ""),
        "models_used": list(dict.fromkeys(_run.used)),
        "latency_sec": round(time.time() - started, 1),
        "segment_count": len(segments),
        "chunk_count": len(chunks),
        "evidence_total": total,
        "evidence_verified": verified,
        "evidence_verified_pct": round(verified / total * 100, 1) if total else 0.0,
        "brief": brief,
    }
    os.makedirs(BRIEFS_DIR, exist_ok=True)
    with open(os.path.join(BRIEFS_DIR, f"meeting_{meeting_id}.json"), "w", encoding="utf-8") as f:
        json.dump(record, f, ensure_ascii=False, indent=2)
    return record


def load_brief(meeting_id: int):
    path = os.path.join(BRIEFS_DIR, f"meeting_{meeting_id}.json")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)

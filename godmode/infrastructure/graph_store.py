"""
Neo4j bilgi grafiği deposu.

Neo4j, "kim hangi toplantıya katıldı, hangi karar hangi riski kapatıyor" gibi ilişki zincirlerini saklamak ve
sorgulamak için kullanılan endüstri standardı grafik veritabanıdır. Uygulama ek sürücü kurmadan Neo4j'nin
HTTP Query API'sine (POST /db/{veritabanı}/query/v2) Cypher sorguları gönderir.

Merkezilik metrikleri (PageRank, arasındalık vb.) doğrulanmış Python motorunda hesaplanır ve düğüm özelliği olarak
Neo4j'ye yazılır. Böylece raporlanan sayılar iki tarafta da aynı kalır; Neo4j ise çok adımlı yol sorgularını üstlenir.
Uygulama yalnızca :Varlik etiketli düğümleri yönetir; şirketin aynı veritabanındaki diğer verilerine dokunmaz.
"""

import base64
import json
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from ..config import NEO4J_DATABASE, NEO4J_HTTP_URL, NEO4J_PASSWORD, NEO4J_USER

# Motorun Türkçe düğüm türleri Neo4j etiketlerine (ASCII) çevrilir
TYPE_LABELS = {"Kişi": "Kisi", "Toplantı": "Toplanti", "Karar": "Karar", "Taahhüt": "Taahhut", "Risk": "Risk", "Departman": "Departman"}
BASE_LABEL = "Varlik"
MAX_HOPS = 4


class GraphStoreError(RuntimeError):
    pass


def is_configured() -> bool:
    return bool(NEO4J_PASSWORD)


def _headers() -> dict:
    token = base64.b64encode(f"{NEO4J_USER}:{NEO4J_PASSWORD}".encode("utf-8")).decode("ascii")
    return {"Content-Type": "application/json", "Accept": "application/json", "Authorization": f"Basic {token}", "User-Agent": "GodModeAI/1.0"}


def query(statement: str, parameters: dict = None, timeout: int = 10) -> list:
    """Cypher sorgusunu çalıştırır ve sonuç satırlarını sözlük listesi olarak döndürür."""
    if not is_configured():
        raise GraphStoreError(".env dosyasında NEO4J_PASSWORD tanımlı değil.")
    body = json.dumps({"statement": statement, "parameters": parameters or {}}).encode("utf-8")
    req = Request(f"{NEO4J_HTTP_URL}/db/{NEO4J_DATABASE}/query/v2", data=body, headers=_headers())
    try:
        with urlopen(req, timeout=timeout) as res:
            data = json.loads(res.read().decode("utf-8")).get("data", {})
    except HTTPError as e:
        errors = json.loads(e.read().decode("utf-8", "ignore") or "{}").get("errors") or [{}]
        code = errors[0].get("code", "")
        if e.code == 401 or "Unauthorized" in code:
            raise GraphStoreError("Neo4j kullanıcı adı veya parolası hatalı.") from e
        raise GraphStoreError(f"Neo4j sorgusu başarısız: {errors[0].get('message', e.code)}") from e
    except (URLError, OSError) as e:
        raise GraphStoreError(f"Neo4j sunucusuna erişilemedi ({NEO4J_HTTP_URL}).") from e
    fields = data.get("fields", [])
    return [dict(zip(fields, row)) for row in data.get("values", [])]


def server_info(timeout: int = 3) -> dict:
    """Kimlik doğrulaması gerektirmeyen keşif uç noktasından sürüm bilgisini okur."""
    started = time.time()
    try:
        with urlopen(Request(NEO4J_HTTP_URL + "/", headers={"Accept": "application/json"}), timeout=timeout) as res:
            info = json.loads(res.read().decode("utf-8"))
    except (URLError, OSError, ValueError) as e:
        raise GraphStoreError(f"Neo4j sunucusuna erişilemedi ({NEO4J_HTTP_URL}).") from e
    return {"version": info.get("neo4j_version"), "edition": info.get("neo4j_edition"), "latency_ms": int((time.time() - started) * 1000)}


def counts() -> dict:
    rows = query(f"MATCH (n:{BASE_LABEL}) OPTIONAL MATCH (n)-[r]->(:{BASE_LABEL}) RETURN count(DISTINCT n) AS nodes, count(r) AS edges")
    return rows[0] if rows else {"nodes": 0, "edges": 0}


def sync(graph: dict) -> dict:
    """Python motorunun ürettiği grafiği Neo4j'ye yazar (önceki :Varlik düğümleri yenilenir)."""
    started = time.time()
    query(f"CREATE CONSTRAINT varlik_id IF NOT EXISTS FOR (n:{BASE_LABEL}) REQUIRE n.id IS UNIQUE")
    query(f"MATCH (n:{BASE_LABEL}) DETACH DELETE n")
    nodes = [{
        "id": n["node_id"],
        "label": TYPE_LABELS.get(n["type"], "Diger"),
        "props": {
            "id": n["node_id"], "ad": n["label"], "tur": n["type"], "rol": n["role"],
            "pagerank": n["pagerank_score"], "arasindalik": n["betweenness_centrality"],
            "derece": n["degree_centrality"], "yakinlik": n["closeness_centrality"],
            "maruziyet_tl": n["cascade_financial_exposure_tl"], "durum": n["bottleneck_status"],
        },
    } for n in graph["all_nodes_centrality"]]
    query(f"UNWIND $nodes AS n MERGE (v:{BASE_LABEL} {{id: n.id}}) SET v += n.props SET v:$(n.label)", {"nodes": nodes})
    query(f"UNWIND $edges AS e MATCH (a:{BASE_LABEL} {{id: e.source}}), (b:{BASE_LABEL} {{id: e.target}}) "
          "MERGE (a)-[r:$(e.relation)]->(b) SET r.agirlik = e.weight", {"edges": graph["edges"]})
    result = counts()
    result["duration_ms"] = int((time.time() - started) * 1000)
    return result


def impact_statement(direction: str, max_hops: int) -> str:
    """Bir düğümden çıkan (etkilediği) ya da düğüme gelen (onu etkileyen) yolları bulan Cypher sorgusu."""
    hops = max(1, min(MAX_HOPS, int(max_hops)))
    pattern = f"(s:{BASE_LABEL} {{id: $id}})-[*1..{hops}]->(t:{BASE_LABEL})" if direction == "out" \
        else f"(t:{BASE_LABEL})-[*1..{hops}]->(s:{BASE_LABEL} {{id: $id}})"
    return (
        f"MATCH p = {pattern}\n"
        "WITH p, t, reduce(g = 1.0, r IN relationships(p) | g * r.agirlik) AS guc\n"
        "RETURN [n IN nodes(p) | n.id] AS yol, [r IN relationships(p) | type(r)] AS iliskiler,\n"
        "       t.id AS hedef, length(p) AS adim, round(guc, 4) AS guc\n"
        "ORDER BY guc DESC, adim ASC LIMIT $limit"
    )


def impact_paths(node_id: str, direction: str = "out", max_hops: int = 3, limit: int = 12) -> dict:
    statement = impact_statement(direction, max_hops)
    rows = query(statement, {"id": node_id, "limit": int(limit)})
    return {"statement": statement, "rows": rows}

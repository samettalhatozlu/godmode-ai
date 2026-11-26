"""
Bilgi grafiği servisi: Python motorunun hesapladığı grafiği Neo4j ile eşitler ve çok adımlı etki sorgularını yanıtlar.

Neo4j çalışıyorsa sorgular Cypher ile Neo4j'de çalışır. Neo4j kurulu değilse aynı sorgu aynı kurallarla
(bir ilişki bir yolda en fazla bir kez kullanılır, yol gücü ağırlıkların çarpımıdır) Python'da hesaplanır;
böylece uygulama Neo4j olmadan da eksiksiz çalışır.
"""

from ..domain.knowledge_graph import run_knowledge_graph_analytics
from ..infrastructure import graph_store
from ..infrastructure.graph_store import GraphStoreError


def status() -> dict:
    graph = run_knowledge_graph_analytics()["graph_summary"]
    result = {"configured": graph_store.is_configured(), "reachable": False, "expected_nodes": graph["total_nodes"], "expected_edges": graph["total_edges"]}
    if not result["configured"]:
        result["detail"] = ".env dosyasına NEO4J_PASSWORD eklenmedi; grafik sorguları Python motoruyla yanıtlanıyor."
        return result
    try:
        result.update(graph_store.server_info())
        result.update(graph_store.counts())
        result["reachable"] = True
        result["in_sync"] = result["nodes"] == graph["total_nodes"] and result["edges"] == graph["total_edges"]
    except GraphStoreError as e:
        result["detail"] = str(e)
    return result


def sync() -> dict:
    return graph_store.sync(run_knowledge_graph_analytics())


def ensure_synced() -> dict:
    """Neo4j erişilebilirse ve grafik eksik ya da farklıysa yeniden yazar. Sunucu açılışında çağrılır."""
    current = status()
    if current["reachable"] and not current.get("in_sync"):
        current.update(sync(), in_sync=True, synced_now=True)
    return current


def _python_paths(kg: dict, node_id: str, direction: str, max_hops: int) -> list:
    """Cypher'daki (s)-[*1..n]->(t) desenini aynı kurallarla Python'da uygular."""
    edges = kg["edges"] if direction == "out" else [{**e, "source": e["target"], "target": e["source"]} for e in kg["edges"]]
    adjacency = {}
    for index, e in enumerate(edges):
        adjacency.setdefault(e["source"], []).append((index, e))
    rows = []

    def walk(node, path, relations, used, strength):
        for index, e in adjacency.get(node, []):
            if index in used:
                continue
            step_path, step_rel, step_strength = path + [e["target"]], relations + [e["relation"]], strength * e["weight"]
            rows.append({"yol": step_path, "iliskiler": step_rel, "hedef": e["target"], "adim": len(step_rel), "guc": round(step_strength, 4)})
            if len(step_rel) < max_hops:
                walk(e["target"], step_path, step_rel, used | {index}, step_strength)

    walk(node_id, [node_id], [], frozenset(), 1.0)
    if direction != "out":
        # Gelen yönde yol, kaynaktan seçilen düğüme doğru okunacak şekilde ters çevrilir
        rows = [{**r, "yol": r["yol"][::-1], "iliskiler": r["iliskiler"][::-1]} for r in rows]
    return rows


def impact(node_id: str, direction: str = "out", max_hops: int = 3, limit: int = 12) -> dict:
    kg = run_knowledge_graph_analytics()
    nodes = {n["node_id"]: n for n in kg["all_nodes_centrality"]}
    if node_id not in nodes:
        raise ValueError("Grafikte böyle bir düğüm yok.")
    direction = "in" if direction == "in" else "out"
    max_hops = max(1, min(graph_store.MAX_HOPS, int(max_hops)))
    statement = graph_store.impact_statement(direction, max_hops)
    engine, note = "python", None
    if graph_store.is_configured():
        try:
            rows = graph_store.impact_paths(node_id, direction, max_hops, limit)["rows"]
            engine = "neo4j"
        except GraphStoreError as e:
            note = f"{e} Sorgu Python motoruyla yanıtlandı."
    if engine == "python":
        rows = sorted(_python_paths(kg, node_id, direction, max_hops), key=lambda r: (-r["guc"], r["adim"], r["yol"]))[:limit]

    def describe(node_ids):
        return [{"id": i, "label": nodes[i]["label"], "type": nodes[i]["type"]} for i in node_ids if i in nodes]

    return {
        "engine": engine,
        "note": note,
        "statement": statement,
        "parameters": {"id": node_id, "limit": limit},
        "node": describe([node_id])[0],
        "direction": direction,
        "max_hops": max_hops,
        "paths": [{**r, "nodes": describe(r["yol"])} for r in rows],
        "reached_nodes": len({r["hedef"] for r in rows}),
    }

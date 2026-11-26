// Kurumsal Bilgi Grafiği: motorun hesapladığı 28 düğüm ve 42 kenarın etkileşimli çizimi, merkezilik ve risk yayılımı.
// Çok adımlı etki sorguları Neo4j'de Cypher ile çalışır; Neo4j kapalıysa sunucu aynı sorguyu Python'da yanıtlar.
import { api, cached, esc, card, table, pageHeader, tl, num } from '../core.js';
import { donut, scatter } from '../charts.js';

const TYPE_ORDER = ['Kişi', 'Toplantı', 'Karar', 'Taahhüt', 'Risk', 'Departman'];
const TYPE_COLORS = {
  'Kişi': 'var(--chart-1)', 'Toplantı': 'var(--chart-5)', 'Karar': 'var(--chart-3)',
  'Taahhüt': 'var(--chart-4)', 'Risk': 'var(--chart-6)', 'Departman': 'var(--chart-2)',
};

// Motorun ve Neo4j'nin ASCII ilişki türleri Türkçe karakterlerle okunur hale getirilir
const RELATION_LABELS = {
  KATILDI: 'Katıldı', SORUMLU_ATANDI: 'Sorumlu atandı', MUDAHALE_EDER: 'Müdahale eder', ANALIZ_ETTI: 'Analiz etti',
  LIDERLIK_EDER: 'Liderlik eder', YONETTI: 'Yönetti', DENETLER: 'Denetler', ONAYLADI: 'Onayladı', YEDEK_SORUMLU: 'Yedek sorumlu',
  KARAR_URETTI: 'Karar üretti', TESPIT_ETTI: 'Tespit etti', TAAHHUT_URETTI: 'Taahhüt üretti', COZER: 'Çözer',
  BLOKAJI_KALDIRIR: 'Blokajı kaldırır', GECIKTIRIR: 'Geciktirir', GELIR_KAYBI_YARATIR: 'Gelir kaybı yaratır', TETIKLER: 'Tetikler',
  SIPARIS_KORUR: 'Siparişi korur', KAPATIR: 'Kapatır', GUVENCE_SAGLAR: 'Güvence sağlar', CEZA_YANSITIR: 'Ceza yansıtır',
};
function relationLabel(rel) {
  if (RELATION_LABELS[rel]) return RELATION_LABELS[rel];
  const text = String(rel).replace(/_/g, ' ').toLocaleLowerCase('tr');
  return text.charAt(0).toLocaleUpperCase('tr') + text.slice(1);
}

function layout(nodes) {
  const W = 960, colW = W / TYPE_ORDER.length, top = 56, rowH = 54;
  const pos = {};
  TYPE_ORDER.forEach((type, ci) => {
    const col = nodes.filter(n => n.type === type).sort((a, b) => b.pagerank_score - a.pagerank_score);
    const offset = top + (8 - col.length) * rowH / 2;
    col.forEach((n, ri) => { pos[n.node_id] = { x: colW * ci + colW / 2, y: offset + ri * rowH }; });
  });
  return { pos, W, H: top + 8 * rowH + 10, colW };
}

function drawGraph(kg, selected) {
  const nodes = kg.all_nodes_centrality;
  const { pos, W, H, colW } = layout(nodes);
  const maxPr = Math.max(...nodes.map(n => n.pagerank_score));
  const neighbors = new Set();
  if (selected) kg.edges.forEach(e => { if (e.source === selected) neighbors.add(e.target); if (e.target === selected) neighbors.add(e.source); });

  let svg = `<svg class="graph-canvas" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kurumsal bilgi grafiği">`;
  TYPE_ORDER.forEach((t, i) => { svg += `<text class="graph-col-label" x="${colW * i + colW / 2}" y="24" text-anchor="middle">${t}</text>`; });
  kg.edges.forEach(e => {
    const a = pos[e.source], b = pos[e.target];
    if (!a || !b) return;
    const active = selected && (e.source === selected || e.target === selected);
    const mx = (a.x + b.x) / 2;
    svg += `<path class="graph-edge ${active ? 'active' : ''}" d="M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}"><title>${esc(relationLabel(e.relation))} : ağırlık ${e.weight}</title></path>`;
  });
  nodes.forEach(n => {
    const p = pos[n.node_id];
    const r = 6 + 10 * (n.pagerank_score / maxPr);
    const dim = selected && n.node_id !== selected && !neighbors.has(n.node_id);
    svg += `<g class="graph-node ${dim ? 'dim' : ''} ${n.node_id === selected ? 'selected' : ''}" data-id="${n.node_id}" tabindex="0" role="button" aria-label="${esc(n.label)}">
      <circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${TYPE_COLORS[n.type]}"/>
      <text x="${p.x}" y="${p.y + r + 12}" text-anchor="middle">${esc(n.label.length > 20 ? n.label.slice(0, 19) + '…' : n.label)}</text></g>`;
  });
  return svg + '</svg>';
}

function nodeDetail(kg, id) {
  const n = kg.all_nodes_centrality.find(x => x.node_id === id);
  if (!n) return '<p class="muted text-sm">Ayrıntıları görmek için grafikte bir düğüm seçin. Düğüm boyutu PageRank skoruyla orantılıdır.</p>';
  const labels = Object.fromEntries(kg.all_nodes_centrality.map(x => [x.node_id, x.label]));
  const out = kg.edges.filter(e => e.source === id), inc = kg.edges.filter(e => e.target === id);
  return `<div class="eyebrow">${esc(n.type)} : ${esc(n.role)}</div><h2>${esc(n.label)}</h2>
    <dl class="definition mt-16">
      <dt>Derece merkeziliği</dt><dd>${num(n.degree_centrality, 4)} (${n.in_degree} giriş, ${n.out_degree} çıkış)</dd>
      <dt>Yakınlık merkeziliği</dt><dd>${num(n.closeness_centrality, 4)}</dd>
      <dt>Arasındalık (Brandes)</dt><dd>${num(n.betweenness_centrality, 4)}</dd>
      <dt>PageRank</dt><dd>${num(n.pagerank_score, 4)}</dd>
      <dt>Kademeli maruziyet</dt><dd>${tl(n.cascade_financial_exposure_tl)}</dd>
      <dt>Durum</dt><dd>${esc(n.bottleneck_status)}</dd>
    </dl>
    <div class="divider"></div>
    <h3>İlişkiler</h3>
    <ul class="list-plain mt-16">${[...out.map(e => `<strong>${esc(relationLabel(e.relation))}</strong> : ${esc(labels[e.target])}`), ...inc.map(e => `${esc(labels[e.source])} : <strong>${esc(relationLabel(e.relation))}</strong>`)].map(x => `<li><span>${x}</span></li>`).join('')}</ul>`;
}

function engineBadge(status) {
  if (!status) return '';
  if (status.reachable) {
    return `<span class="badge badge-dot ${status.in_sync ? 'badge-success' : 'badge-warning'}">Neo4j ${esc(status.version)} : ${status.nodes} düğüm, ${status.edges} ilişki${status.in_sync ? '' : ' : eşitleme bekliyor'}</span>`;
  }
  return `<span class="badge badge-dot badge-neutral" title="${esc(status.detail || '')}">Neo4j kapalı : sorgular Python motoruyla yanıtlanıyor</span>`;
}

function impactHtml(res) {
  const engine = res.engine === 'neo4j' ? '<span class="badge badge-success">Neo4j : Cypher</span>' : '<span class="badge badge-neutral">Python motoru</span>';
  const dirText = res.direction === 'out' ? 'etkilediği' : 'onu etkileyen';
  const rows = res.paths.length ? `<ol class="impact-list">${res.paths.map(p => `<li>
      <div class="impact-path">${p.nodes.map((n, i) => `${i ? `<span class="impact-rel">${esc(relationLabel(p.iliskiler[i - 1]))}</span>` : ''}<span class="impact-node" style="--dot:${TYPE_COLORS[n.type]}">${esc(n.label)}</span>`).join('')}</div>
      <div class="impact-meta"><span>${p.adim} adım</span><span>Yol gücü <strong>${num(p.guc, 4)}</strong></span></div></li>`).join('')}</ol>`
    : '<p class="muted text-sm">Bu yönde bağlantı yok.</p>';
  return `<div class="row" style="justify-content:space-between"><p class="text-sm"><strong>${esc(res.node.label)}</strong> düğümünün ${res.max_hops} adım içinde ${dirText} ${res.reached_nodes} düğüm. En güçlü ${res.paths.length} yol:</p>${engine}</div>
    ${res.note ? `<div class="callout warning text-sm mt-16"><div>${esc(res.note)}</div></div>` : ''}
    ${rows}
    <details class="mt-16"><summary class="text-sm" style="cursor:pointer">Çalıştırılan Cypher sorgusu</summary>
      <pre class="code mt-16">${esc(res.statement)}</pre><p class="muted text-sm">Parametreler: id = "${esc(res.parameters.id)}", limit = ${res.parameters.limit}. Yol gücü, yol üzerindeki ilişki ağırlıklarının çarpımıdır.</p></details>`;
}

export default async function graphView(root, ctx) {
  const [bundle, neo] = await Promise.all([
    cached('/api/v1/analytics/decision-science'),
    api('/api/v1/graph/status').catch(() => null),
  ]);
  if (!ctx.isCurrent()) return;
  const kg = bundle.knowledge_graph;
  let selected = null;
  let impactDir = 'out', impactHops = 3;

  root.innerHTML = pageHeader({
    eyebrow: 'Karar modelleri',
    title: 'Bilgi Grafiği',
    description: `Kişiler, toplantılar, kararlar, görevler ve riskler arasındaki ${kg.graph_summary.total_edges} bağlantıyı gösteren bir ağ (${kg.graph_summary.total_nodes} düğüm). Ağ analizi, bir sorunun kimleri ve hangi işleri etkileyeceğini, işlerin kimin üzerinde yığıldığını ortaya çıkarır.`,
  }) + `
  <div class="row" style="margin-bottom:16px">${engineBadge(neo)}</div>
  ${card({ title: 'İlişki ağı', subtitle: 'Bir düğüme tıklayarak bağlantılarını görün; büyük daireler ağda daha etkili olan düğümlerdir (PageRank)', body: `
    <div class="graph-layout"><div><div id="graph-area"></div>
      <div class="legend mt-16">${TYPE_ORDER.map(t => `<span><i style="background:${TYPE_COLORS[t]}"></i>${t}</span>`).join('')}</div></div>
      <div class="graph-detail" id="node-detail"></div></div>` })}

  <div class="grid grid-60-40 mt-16">
    ${card({
      title: 'Etki ve aracılık haritası',
      subtitle: 'Sağa doğru ağda daha etkili (PageRank), yukarı doğru daha çok yolun üzerinde (arasındalık); sağ üst köşe darboğazdır',
      body: scatter({
        points: kg.all_nodes_centrality.map(n => ({
          x: n.pagerank_score, y: n.betweenness_centrality, r: 5 + n.total_degree * 0.9, color: TYPE_COLORS[n.type], label: n.label, id: n.node_id,
          short: n.label.length > 22 ? n.label.slice(0, 21) + '…' : n.label, rank: n.betweenness_centrality + n.pagerank_score, title: `${n.label} : ${n.type}`,
          tip: [{ v: num(n.pagerank_score, 4), l: 'PageRank', c: TYPE_COLORS[n.type] }, { v: num(n.betweenness_centrality, 4), l: 'arasındalık' },
            { v: `${n.total_degree}`, l: 'bağlantı' }, { v: tl(n.cascade_financial_exposure_tl), l: 'kademeli maruziyet' }],
        })),
        xFormat: v => num(v, 3), yFormat: v => num(v, 2), xTitle: 'PageRank (ağdaki etki)', yTitle: 'Arasındalık (aracılık)', labelTop: 4,
        legendItems: TYPE_ORDER.map(t => ({ label: t, color: TYPE_COLORS[t] })), label: 'Merkezilik saçılım grafiği',
      }),
    })}
    ${card({
      title: 'Ağın yapısı',
      subtitle: `${kg.graph_summary.total_nodes} düğüm, ${kg.graph_summary.total_edges} yönlü ilişki : yoğunluk ${num(kg.graph_summary.graph_density, 4)}`,
      body: donut({ parts: TYPE_ORDER.map(t => ({ label: t, value: kg.all_nodes_centrality.filter(n => n.type === t).length, color: TYPE_COLORS[t] })),
        center: `${kg.graph_summary.total_nodes}`, sub: 'düğüm', format: v => `${v} düğüm`, size: 150 })
        + `<p class="chart-caption">En kritik darboğaz: <strong>${esc(kg.graph_summary.top_bottleneck_node)}</strong> (arasındalık ${num(kg.graph_summary.top_bottleneck_betweenness, 4)}).</p>`,
    })}
  </div>

  <div class="mt-16">${card({
    title: 'Etki analizi',
    subtitle: 'Seçilen düğümden başlayan ilişki zincirleri: bir sorun ya da karar kimlere, hangi işlere ulaşıyor?',
    actions: `<div class="row">
      <div class="segmented" role="group" aria-label="Yön"><button type="button" aria-pressed="true" data-dir="out">Etkiledikleri</button><button type="button" aria-pressed="false" data-dir="in">Onu etkileyenler</button></div>
      <label class="sr-only" for="impact-hops">Adım sayısı</label>
      <select class="select select-sm" id="impact-hops" style="width:auto">${[1, 2, 3, 4].map(h => `<option value="${h}" ${h === 3 ? 'selected' : ''}>${h} adım</option>`).join('')}</select></div>`,
    body: '<div id="impact"><span class="spinner"></span></div>',
  })}</div>

  <div class="mt-16">${card({
    title: 'Ağdaki en kritik düğümler',
    subtitle: 'Arasındalık: düğüm ne kadar çok yolun üzerinde. Yüksekse, orada yaşanacak bir sorun pek çok işi etkiler.',
    flush: true,
    body: table({
      columns: [
        { label: 'Düğüm', render: n => `<div class="cell-title">${esc(n.label)}</div><div class="muted">${esc(n.type)} : ${esc(n.role)}</div>` },
        { label: 'Derece', num: true, render: n => num(n.degree_centrality, 4) },
        { label: 'Yakınlık', num: true, render: n => num(n.closeness_centrality, 4) },
        { label: 'Arasındalık', num: true, render: n => `<strong>${num(n.betweenness_centrality, 4)}</strong>` },
        { label: 'PageRank', num: true, render: n => num(n.pagerank_score, 4) },
        { label: 'Maruziyet', num: true, render: n => tl(n.cascade_financial_exposure_tl) },
        { label: 'Durum', render: n => `<span class="badge ${n.bottleneck_status.startsWith('Kritik') ? 'badge-danger' : n.bottleneck_status.startsWith('Yüksek') ? 'badge-warning' : 'badge-neutral'}">${esc(n.bottleneck_status)}</span>` },
      ],
      rows: kg.centrality_ranking,
      rowAttrs: n => `class="clickable" data-node="${n.node_id}"`,
    }),
  })}</div>

  <div class="mt-16">${card({
    title: 'Bir sorun nasıl yayılır?',
    subtitle: 'Bir risk üç adımda kimleri etkiler, toplam maliyeti ne olur ve ne yapılmalı',
    flush: true,
    body: table({
      columns: [
        { label: 'Zincir', render: c => `<strong>${esc(c.chain_code)}</strong>` },
        { label: 'Yayılım yolu', render: c => `<div class="cell-title">${esc(c.source_node)}</div><div class="muted">1. ${esc(c.hop_1)}<br>2. ${esc(c.hop_2)}<br>3. ${esc(c.hop_3)}</div>` },
        { label: 'Kümülatif risk', num: true, render: c => `<strong>${tl(c.cumulative_risk_tl)}</strong>` },
        { label: 'Yapısal bulgu ve karar', render: c => `${esc(c.structural_finding)}<div class="muted" style="margin-top:6px"><strong>Karar:</strong> ${esc(c.automated_decision)}</div>` },
      ],
      rows: kg.propagation_chains,
    }),
  })}</div>`;

  const area = root.querySelector('#graph-area'), detail = root.querySelector('#node-detail');
  const impactEl = root.querySelector('#impact');
  let impactSeq = 0;
  async function loadImpact() {
    const node = selected || kg.centrality_ranking[0].node_id;
    const seq = ++impactSeq;
    impactEl.innerHTML = '<span class="spinner"></span>';
    try {
      const res = await api(`/api/v1/graph/impact?node=${encodeURIComponent(node)}&direction=${impactDir}&hops=${impactHops}`);
      if (seq === impactSeq && ctx.isCurrent()) impactEl.innerHTML = impactHtml(res);
    } catch (err) {
      if (seq === impactSeq) impactEl.innerHTML = `<div class="callout danger"><div>${esc(err.message)}</div></div>`;
    }
  }
  root.querySelectorAll('[data-dir]').forEach(b => b.addEventListener('click', () => {
    impactDir = b.dataset.dir;
    root.querySelectorAll('[data-dir]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    loadImpact();
  }));
  root.querySelector('#impact-hops').addEventListener('change', e => { impactHops = Number(e.target.value); loadImpact(); });

  const redraw = () => {
    area.innerHTML = drawGraph(kg, selected);
    detail.innerHTML = nodeDetail(kg, selected);
    loadImpact();
    area.querySelectorAll('.graph-node').forEach(g => {
      const pick = () => { selected = selected === g.dataset.id ? null : g.dataset.id; redraw(); };
      g.addEventListener('click', pick);
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    });
  };
  root.querySelectorAll('tr[data-node]').forEach(tr => tr.addEventListener('click', () => {
    selected = tr.dataset.node;
    redraw();
    area.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
  redraw();
}

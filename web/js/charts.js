// Etkileşimli SVG grafikleri. Her grafik HTML metni döndürür; ipucu (tooltip) katmanı tek ve belge düzeyindedir:
// data-tip özniteliği taşıyan her işaret fareyle ya da klavyeyle odaklanınca değerini gösterir.
// Renkler tema değişkenlerinden gelir (açık ve koyu tema); hareket azaltma tercihi CSS ile karşılanır.
import { esc, num } from './core.js';

// ---------- Ölçek ve biçim yardımcıları ----------
export function ticks(min, max, count = 5) {
  if (max === min) max = min + 1;
  const raw = (max - min) / count, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= raw) || 10 * mag;
  const out = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.5; v += step) out.push(+v.toFixed(10));
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}
const scale = (d0, d1, r0, r1) => v => r0 + ((v - d0) / ((d1 - d0) || 1)) * (r1 - r0);
export const compactTL = v => {
  const a = Math.abs(v);
  if (a >= 1e6) return `${num(v / 1e6, a >= 1e7 ? 0 : 1)} Mn`;
  if (a >= 1e3) return `${num(v / 1e3, 0)} B`;
  return num(v, 0);
};

// İpucu satırları: [{ v: değer, l: etiket, c: renk }], başlık isteğe bağlıdır
function tip(rows, title = '') {
  return `tabindex="0" data-tip="${esc(JSON.stringify({ t: title, r: rows }))}"`;
}
export const tipAttr = tip;

function legendHtml(items, kind = 'rect') {
  return `<div class="legend ch-legend">${items.map(i => `<span><i class="${kind === 'line' ? 'ln' : ''}" style="background:${i.color}"></i>${esc(i.label)}</span>`).join('')}</div>`;
}
export const legend = legendHtml;

// Üstü 4 px yuvarlatılmış, tabanı düz çubuk yolu
function colPath(x, y, w, h) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function rowPath(x, y, w, h) {
  if (w <= 0) return '';
  const r = Math.min(4, h / 2, w);
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}

// ---------- Yatay çubuk listesi (uzun etiketler için) ----------
export function barList(items, { max = null, format = v => num(v, 1), color = 'var(--chart-1)', tipFormat = null } = {}) {
  const m = max ?? Math.max(...items.map(i => i.value), 1);
  return `<div class="bar-list">${items.map((i, k) => `
    <div class="bar-item" ${tip([{ v: (tipFormat || format)(i.value), l: i.tipLabel || i.label, c: i.color || color }], i.tipTitle || '')}>
      <div class="bar-row-head"><span>${esc(i.label)}</span><span>${format(i.value)}</span></div>
      <div class="bar-track"><div class="bar-fill ch-grow-x" style="width:${Math.max(0, Math.min(100, (i.value / m) * 100))}%;background:${i.color || color};animation-delay:${k * 40}ms"></div></div>
      ${i.note ? `<div class="bar-note">${esc(i.note)}</div>` : ''}</div>`).join('')}</div>`;
}

// ---------- Sütun grafiği (gruplu ya da yığılmış) ----------
export function columns({ labels, series, width = 640, height = 250, yFormat = v => num(v), valueFormat = null, stacked = false,
  yMax = null, hlines = [], label = 'Sütun grafiği', labelEvery = 0, showLegend = series.length > 1, direct = false, directFormat = null, tipTitles = null, hideZero = false }) {
  const W = width, H = height, pad = { l: 48, r: 12, t: 14, b: 42 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const totals = labels.map((_, i) => stacked ? series.reduce((a, s) => a + Math.max(0, s.values[i] || 0), 0) : Math.max(...series.map(s => s.values[i] || 0)));
  const yt = ticks(0, yMax ?? Math.max(...totals, ...hlines.map(h => h.y), 1), 4);
  const y = scale(0, yt[yt.length - 1], pad.t + ph, pad.t);
  const band = pw / labels.length, groupN = stacked ? 1 : series.length;
  const barW = Math.max(3, Math.min(24, (band * 0.72 - (groupN - 1) * 2) / groupN));
  const every = labelEvery || Math.max(1, Math.ceil(labels.length / Math.floor(pw / 64)));
  const vf = valueFormat || yFormat;
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">`;
  yt.forEach(v => { svg += `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end">${esc(yFormat(v))}</text>`; });
  labels.forEach((lab, i) => {
    const cx = pad.l + band * i + band / 2;
    const rows = series.filter(s => !hideZero || s.values[i] > 0).map(s => ({ v: vf(s.values[i] || 0), l: s.name, c: s.color }));
    svg += `<g class="ch-col" ${tip(rows, tipTitles ? tipTitles[i] : lab)}><rect class="ch-hit" x="${pad.l + band * i}" y="${pad.t}" width="${band}" height="${ph}"/>`;
    let acc = 0;
    series.forEach((s, si) => {
      const v = Math.max(0, s.values[i] || 0);
      if (stacked) {
        // Yığılmış dilimler arasında 2 px yüzey boşluğu; yalnızca en üstteki dilimin ucu yuvarlatılır
        const y0 = y(acc), y1 = y(acc + v), gap = acc > 0 ? 2 : 0, h = Math.max(0, y0 - y1 - gap);
        const top = series.slice(si + 1).every(n => !(n.values[i] > 0));
        if (v > 0) svg += `<path class="ch-grow" style="animation-delay:${i * 18}ms" d="${top ? colPath(cx - barW / 2, y1, barW, h) : `M${cx - barW / 2},${y1}h${barW}v${h}h${-barW}Z`}" fill="${s.color}"/>`;
        acc += v;
      } else {
        const x = cx - (groupN * barW + (groupN - 1) * 2) / 2 + si * (barW + 2);
        svg += `<path class="ch-grow" style="animation-delay:${i * 18}ms" d="${colPath(x, y(v), barW, y(0) - y(v))}" fill="${s.color}"/>`;
        // Doğrudan etiket seçici: yalnızca istenen seride (direct: true ya da seri adları listesi)
        if (v > 0 && (direct === true || (Array.isArray(direct) && direct.includes(s.name)))) svg += `<text class="ch-val" x="${x + barW / 2}" y="${y(v) - 5}" text-anchor="middle">${esc((directFormat || vf)(v))}</text>`;
      }
    });
    svg += '</g>';
    if (i % every === 0) svg += `<text x="${cx}" y="${H - pad.b + 16}" text-anchor="middle">${esc(lab)}</text>`;
  });
  hlines.forEach(h => { svg += `<line class="ch-ref" x1="${pad.l}" x2="${W - pad.r}" y1="${y(h.y)}" y2="${y(h.y)}"/><text class="ch-ref-label" x="${W - pad.r}" y="${y(h.y) - 5}" text-anchor="end">${esc(h.label)}</text>`; });
  svg += `<line class="ch-axis" x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
  return (showLegend ? legendHtml(series.map(s => ({ label: s.name, color: s.color }))) : '') + svg;
}

// ---------- Çizgi ve alan grafiği (çapraz imleçli) ----------
export function lines({ x, series, width = 640, height = 250, xFormat = v => num(v), yFormat = v => num(v), tipX = null, tipY = null,
  xDomain = null, yDomain = null, xTicks = 5, yTicks = 4, vlines = [], hlines = [], diagonal = false, label = 'Çizgi grafiği', xTitle = '', yTitle = '' }) {
  const W = width, H = height, pad = { l: 54, r: 26, t: yTitle ? 30 : 14, b: xTitle ? 52 : 38 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const all = series.flatMap(s => s.values).filter(v => v != null);
  const xd = xDomain || [Math.min(...x), Math.max(...x)];
  const yt = yDomain ? ticks(yDomain[0], yDomain[1], yTicks) : ticks(Math.min(0, ...all), Math.max(...all, ...hlines.map(h => h.y)), yTicks);
  const yd = yDomain || [yt[0], yt[yt.length - 1]];
  const sx = scale(xd[0], xd[1], pad.l, pad.l + pw), sy = scale(yd[0], yd[1], pad.t + ph, pad.t);
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">`;
  (yDomain ? ticks(yd[0], yd[1], yTicks) : yt).forEach(v => { svg += `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${sy(v)}" y2="${sy(v)}"/><text x="${pad.l - 8}" y="${sy(v) + 4}" text-anchor="end">${esc(yFormat(v))}</text>`; });
  ticks(xd[0], xd[1], xTicks).filter(v => v >= xd[0] && v <= xd[1]).forEach(v => { svg += `<text x="${sx(v)}" y="${pad.t + ph + 18}" text-anchor="middle">${esc(xFormat(v))}</text>`; });
  if (xTitle) svg += `<text class="ch-title" x="${pad.l + pw / 2}" y="${H - 6}" text-anchor="middle">${esc(xTitle)}</text>`;
  if (yTitle) svg += `<text class="ch-title" x="${pad.l - 8}" y="${pad.t - 14}" text-anchor="start">${esc(yTitle)}</text>`;
  if (diagonal) svg += `<line class="ch-ref" x1="${sx(xd[0])}" y1="${sy(yd[0])}" x2="${sx(xd[1])}" y2="${sy(yd[1])}"/>`;
  series.forEach(s => {
    const pts = x.map((xv, i) => s.values[i] == null ? null : [sx(xv), sy(s.values[i])]).filter(Boolean);
    const d = (s.step ? pts.map((p, i) => i ? `H${p[0]}V${p[1]}` : `M${p[0]},${p[1]}`) : pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`)).join('');
    if (s.area) svg += `<path class="ch-area" d="${d}L${pts[pts.length - 1][0]},${sy(yd[0])}L${pts[0][0]},${sy(yd[0])}Z" fill="${s.color}"/>`;
    svg += s.dashed ? `<path class="ch-line" d="${d}" stroke="${s.color}" stroke-dasharray="5 4"/>` : `<path class="ch-line ch-draw" pathLength="1" d="${d}" stroke="${s.color}"/>`;
  });
  vlines.forEach(v => { svg += `<line class="ch-ref" x1="${sx(v.x)}" x2="${sx(v.x)}" y1="${pad.t}" y2="${pad.t + ph}"/><text class="ch-ref-label" x="${sx(v.x) + 4}" y="${pad.t + 10 + (v.row || 0) * 13}">${esc(v.label)}</text>`; });
  hlines.forEach(h => { svg += `<line class="ch-ref" x1="${pad.l}" x2="${W - pad.r}" y1="${sy(h.y)}" y2="${sy(h.y)}"/><text class="ch-ref-label" x="${W - pad.r}" y="${sy(h.y) - 5}" text-anchor="end">${esc(h.label)}</text>`; });
  // Her x konumu için görünmez bir şerit: üzerine gelince dikey çizgi ve tüm serilerin değeri gösterilir
  x.forEach((xv, i) => {
    const left = i ? (sx(x[i - 1]) + sx(xv)) / 2 : pad.l, right = i < x.length - 1 ? (sx(xv) + sx(x[i + 1])) / 2 : pad.l + pw;
    const rows = series.filter(s => s.values[i] != null).map(s => ({ v: (tipY || yFormat)(s.values[i]), l: s.name, c: s.color }));
    svg += `<g class="ch-xband" ${tip(rows, (tipX || xFormat)(xv))}><rect class="ch-hit" x="${left}" y="${pad.t}" width="${Math.max(1, right - left)}" height="${ph}"/>
      <line class="ch-xhair" x1="${sx(xv)}" x2="${sx(xv)}" y1="${pad.t}" y2="${pad.t + ph}"/>
      ${series.filter(s => s.values[i] != null).map(s => `<circle class="ch-xdot" cx="${sx(xv)}" cy="${sy(s.values[i])}" r="4" fill="${s.color}"/>`).join('')}</g>`;
  });
  svg += `<line class="ch-axis" x1="${pad.l}" x2="${W - pad.r}" y1="${pad.t + ph}" y2="${pad.t + ph}"/></svg>`;
  return (series.length > 1 ? legendHtml(series.map(s => ({ label: s.name, color: s.color })), 'line') : '') + svg;
}

// ---------- Halka grafik ve açıklaması ----------
export function donut({ parts, size = 168, thickness = 20, center = '', sub = '', showLegend = true, format = null }) {
  const total = parts.reduce((a, p) => a + (p.value || 0), 0) || 1;
  const r = (size - thickness) / 2, c = size / 2, gap = parts.filter(p => p.value > 0).length > 1 ? 0.6 : 0;
  let acc = 0;
  let svg = `<svg class="ch-donut-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Halka grafik">
    <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="${thickness}"/>`;
  parts.forEach((p, i) => {
    const share = (p.value || 0) / total * 100;
    if (share <= 0) return;
    const len = Math.max(0, share - gap);
    svg += `<circle class="ch-seg" cx="${c}" cy="${c}" r="${r}" pathLength="100" fill="none" stroke="${p.color}" stroke-width="${thickness}"
      stroke-dasharray="${len} ${100 - len}" stroke-dashoffset="${-acc}" transform="rotate(-90 ${c} ${c})" style="--len:${len};animation-delay:${i * 80}ms"
      ${tip([{ v: format ? format(p.value) : `%${num(share, 1)}`, l: p.label, c: p.color }], format ? `%${num(share, 1)}` : '')}/>`;
    acc += share;
  });
  svg += `<text x="50%" y="${c + 3}" text-anchor="middle" class="ch-donut-center">${esc(center)}</text>`;
  if (sub) svg += `<text x="50%" y="${c + 21}" text-anchor="middle" class="ch-donut-sub">${esc(sub)}</text>`;
  svg += '</svg>';
  if (!showLegend) return svg;
  return `<div class="ch-donut">${svg}<ul class="ch-donut-legend">${parts.map(p => `<li><i style="background:${p.color}"></i><span>${esc(p.label)}</span>
    <strong>${format ? esc(format(p.value)) : `%${num((p.value || 0) / total * 100, 0)}`}</strong></li>`).join('')}</ul></div>`;
}

// ---------- Radar ----------
export function radar({ axes, max = 5, size = 300, color = 'var(--chart-1)', format = v => num(v), compare = null }) {
  const cx = size / 2, cy = size / 2 + 4, R = size / 2 - 50, n = axes.length;
  const pt = (i, v) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [cx + Math.cos(a) * R * (v / max), cy + Math.sin(a) * R * (v / max)]; };
  const padX = 80;
  let svg = `<svg class="chart" viewBox="${-padX} 0 ${size + padX * 2} ${size + 8}" role="img" aria-label="Radar grafiği" style="max-width:${size + padX * 2}px;margin:0 auto">`;
  for (let k = 1; k <= max; k++) svg += `<polygon points="${axes.map((_, i) => pt(i, k).join(',')).join(' ')}" fill="none" stroke="var(--border)"/>`;
  axes.forEach((a, i) => {
    const [x, y] = pt(i, max), [lx, ly] = pt(i, max * 1.22);
    svg += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--border)"/>
      <text x="${lx}" y="${ly + 4}" text-anchor="${Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end'}" class="ch-axis-label">${esc(a.label)} <tspan class="ch-strong">${esc(format(a.value))}</tspan></text>`;
  });
  if (compare) svg += `<polygon points="${compare.values.map((v, i) => pt(i, v).join(',')).join(' ')}" fill="none" stroke="var(--chart-2)" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  svg += `<polygon class="ch-radar" points="${axes.map((a, i) => pt(i, a.value).join(',')).join(' ')}" fill="${color}" fill-opacity="0.12" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
  axes.forEach((a, i) => {
    const [x, y] = pt(i, a.value);
    svg += `<g ${tip([{ v: `${format(a.value)} / ${max}`, l: a.label, c: color }], a.note || '')}><circle class="ch-hit" cx="${x}" cy="${y}" r="13"/>
      <circle cx="${x}" cy="${y}" r="5" fill="${color}" stroke="var(--surface)" stroke-width="2"/></g>`;
  });
  return svg + '</svg>';
}

// ---------- Gösterge (yarım daire) ----------
export function gauge({ value, max = 100, label = '', format = v => `%${num(v, 0)}`, tone = 'primary', target = null, size = 180 }) {
  const r = size / 2 - 14, cx = size / 2, cy = size / 2 + 4, share = Math.max(0, Math.min(1, value / max));
  const arc = `M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}`;
  const colors = { primary: 'var(--chart-1)', success: 'var(--st-good)', warning: 'var(--st-warn)', danger: 'var(--st-bad)' };
  let svg = `<svg class="ch-gauge" viewBox="0 0 ${size} ${size / 2 + 26}" role="img" aria-label="${esc(label)}" ${tip([{ v: format(value), l: label, c: colors[tone] }])}>
    <path d="${arc}" fill="none" stroke="var(--surface-3)" stroke-width="14" stroke-linecap="round"/>
    <path class="ch-draw" d="${arc}" pathLength="1" fill="none" stroke="${colors[tone]}" stroke-width="14" stroke-linecap="round" style="--to:${1 - share}"/>`;
  if (target != null) {
    const a = Math.PI * (1 - target / max);
    svg += `<line x1="${cx + Math.cos(a) * (r - 11)}" y1="${cy - Math.sin(a) * (r - 11)}" x2="${cx + Math.cos(a) * (r + 11)}" y2="${cy - Math.sin(a) * (r + 11)}" stroke="var(--text)" stroke-width="2"/>`;
  }
  svg += `<text x="${cx}" y="${cy - 4}" text-anchor="middle" class="ch-gauge-value">${esc(format(value))}</text></svg>`;
  return `<div class="ch-gauge-wrap">${svg}${label ? `<div class="ch-gauge-label">${esc(label)}</div>` : ''}</div>`;
}

// ---------- Eğim grafiği: iki yöntemin sıralaması ----------
export function slope({ leftTitle, rightTitle, items, width = 560, rowH = 46, side = 170 }) {
  const n = items.length, W = width, H = 44 + n * rowH, xl = side, xr = W - side;
  const y = rank => 40 + (rank - 1) * rowH + rowH / 2;
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(leftTitle)} ve ${esc(rightTitle)} sıralama karşılaştırması">
    <text class="ch-title" x="${xl}" y="18" text-anchor="middle">${esc(leftTitle)}</text><text class="ch-title" x="${xr}" y="18" text-anchor="middle">${esc(rightTitle)}</text>`;
  items.forEach(it => {
    const same = it.left === it.right;
    svg += `<g ${tip([{ v: `${it.left}. sıra : ${it.leftText}`, l: leftTitle, c: it.color }, { v: `${it.right}. sıra : ${it.rightText}`, l: rightTitle, c: it.color }], it.label)}>
      <line x1="${xl}" y1="${y(it.left)}" x2="${xr}" y2="${y(it.right)}" stroke="${it.color}" stroke-width="${same ? 2 : 2.5}" class="ch-draw" pathLength="1"/>
      <circle cx="${xl}" cy="${y(it.left)}" r="6" fill="${it.color}" stroke="var(--surface)" stroke-width="2"/><circle cx="${xr}" cy="${y(it.right)}" r="6" fill="${it.color}" stroke="var(--surface)" stroke-width="2"/>
      <text x="${xl - 14}" y="${y(it.left) + 4}" text-anchor="end" class="ch-strong">${it.left}. ${esc(it.short || it.label)}</text>
      <text x="${xl - 14}" y="${y(it.left) + 18}" text-anchor="end">${esc(it.leftText)}</text>
      <text x="${xr + 14}" y="${y(it.right) + 4}" class="ch-strong">${it.right}. ${esc(it.short || it.label)}</text>
      <text x="${xr + 14}" y="${y(it.right) + 18}">${esc(it.rightText)}</text></g>`;
  });
  return svg + '</svg>';
}

// ---------- Saçılım (kabarcık) grafiği ----------
export function scatter({ points, width = 640, height = 300, xFormat = v => num(v), yFormat = v => num(v), xTitle = '', yTitle = '', xDomain = null, yDomain = null,
  labelTop = 0, quadrant = null, legendItems = null, label = 'Saçılım grafiği' }) {
  const W = width, H = height, pad = { l: 58, r: 18, t: 18, b: 50 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const xt = ticks(xDomain ? xDomain[0] : Math.min(0, ...points.map(p => p.x)), xDomain ? xDomain[1] : Math.max(...points.map(p => p.x)), 5);
  const yt = ticks(yDomain ? yDomain[0] : Math.min(0, ...points.map(p => p.y)), yDomain ? yDomain[1] : Math.max(...points.map(p => p.y)), 4);
  const xd = xDomain || [xt[0], xt[xt.length - 1]], yd = yDomain || [yt[0], yt[yt.length - 1]];
  const sx = scale(xd[0], xd[1], pad.l, pad.l + pw), sy = scale(yd[0], yd[1], pad.t + ph, pad.t);
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">`;
  if (quadrant) svg += `<rect class="ch-zone" x="${sx(quadrant.x)}" y="${pad.t}" width="${pad.l + pw - sx(quadrant.x)}" height="${sy(quadrant.y) - pad.t}"/>
    <text class="ch-ref-label" x="${pad.l + pw - 6}" y="${pad.t + 14}" text-anchor="end">${esc(quadrant.label)}</text>`;
  ticks(yd[0], yd[1], 4).forEach(v => { svg += `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${sy(v)}" y2="${sy(v)}"/><text x="${pad.l - 8}" y="${sy(v) + 4}" text-anchor="end">${esc(yFormat(v))}</text>`; });
  ticks(xd[0], xd[1], 5).forEach(v => { svg += `<text x="${sx(v)}" y="${pad.t + ph + 18}" text-anchor="middle">${esc(xFormat(v))}</text>`; });
  svg += `<text class="ch-title" x="${pad.l + pw / 2}" y="${H - 8}" text-anchor="middle">${esc(xTitle)}</text><text class="ch-title" x="${pad.l}" y="${pad.t - 6}">${esc(yTitle)}</text>`;
  const ranked = [...points].sort((a, b) => (b.rank ?? b.y) - (a.rank ?? a.y)).slice(0, labelTop).map(p => p.id ?? p.label);
  const placed = [];
  points.forEach((p, i) => {
    const r = p.r || 6;
    svg += `<g class="ch-dot" ${tip(p.tip || [{ v: `${xFormat(p.x)} : ${yFormat(p.y)}`, l: p.label, c: p.color }], p.title || p.label)}>
      <circle class="ch-hit" cx="${sx(p.x)}" cy="${sy(p.y)}" r="${Math.max(12, r + 6)}"/>
      <circle class="ch-pop" style="animation-delay:${i * 25}ms" cx="${sx(p.x)}" cy="${sy(p.y)}" r="${r}" fill="${p.color}" fill-opacity="0.85" stroke="var(--surface)" stroke-width="2"/></g>`;
    if (ranked.includes(p.id ?? p.label)) {
      // Etiket çakışması: yer tutmuş bir etiketle üst üste gelecekse yazılmaz (değer ipucunda kalır); sağ kenarda sola çevrilir
      const text = p.short || p.label, w = text.length * 6.2, left = sx(p.x) > pad.l + pw * 0.75;
      const x0 = left ? sx(p.x) - r - 5 - w : sx(p.x) + r + 5, y0 = sy(p.y) - 8;
      if (!placed.some(b => x0 < b[0] + b[2] + 4 && x0 + w + 4 > b[0] && y0 < b[1] + 18 && y0 + 18 > b[1])) {
        placed.push([x0, y0, w]);
        svg += `<text class="ch-dot-label" x="${left ? sx(p.x) - r - 5 : sx(p.x) + r + 5}" y="${sy(p.y) + 4}" text-anchor="${left ? 'end' : 'start'}">${esc(text)}</text>`;
      }
    }
  });
  svg += `<line class="ch-axis" x1="${pad.l}" x2="${W - pad.r}" y1="${pad.t + ph}" y2="${pad.t + ph}"/></svg>`;
  return (legendItems ? legendHtml(legendItems) : '') + svg;
}

// ---------- Şelale grafiği: kayıptan net katkıya ----------
export function waterfall({ steps, width = 640, height = 260, format = compactTL, tipFormat = null }) {
  const W = width, H = height, pad = { l: 56, r: 12, t: 22, b: 48 };
  const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  let run = 0;
  const bars = steps.map(s => {
    let from, to;
    if (s.kind === 'total') { from = 0; to = s.value; run = s.value; } else { from = run; to = run + s.value; run = to; }
    return { ...s, lo: Math.min(from, to), hi: Math.max(from, to) };
  });
  const yt = ticks(0, Math.max(...bars.map(b => b.hi)), 4);
  const y = scale(0, yt[yt.length - 1], pad.t + ph, pad.t);
  const band = pw / bars.length, bw = Math.min(56, band * 0.56);
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Şelale grafiği">`;
  yt.forEach(v => { svg += `<line class="grid-line" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end">${esc(format(v))}</text>`; });
  bars.forEach((b, i) => {
    const cx = pad.l + band * i + band / 2;
    if (i) {
      const prevTop = bars[i - 1].kind === 'total' ? bars[i - 1].hi : (bars[i - 1].value < 0 ? bars[i - 1].lo : bars[i - 1].hi);
      svg += `<line class="ch-connector" x1="${cx - band + bw / 2}" x2="${cx - bw / 2}" y1="${y(prevTop)}" y2="${y(prevTop)}"/>`;
    }
    svg += `<g ${tip([{ v: (tipFormat || format)(b.value), l: b.label, c: b.color }], b.note || '')}><rect class="ch-hit" x="${cx - band / 2}" y="${pad.t}" width="${band}" height="${ph}"/>
      <rect class="ch-grow" style="animation-delay:${i * 90}ms" x="${cx - bw / 2}" y="${y(b.hi)}" width="${bw}" height="${Math.max(1, y(b.lo) - y(b.hi))}" rx="4" fill="${b.color}"/></g>
      <text class="ch-val" x="${cx}" y="${y(b.hi) - 6}" text-anchor="middle">${esc((b.kind === 'total' ? '' : b.value < 0 ? '-' : '+') + format(Math.abs(b.value)))}</text>
      <text x="${cx}" y="${H - pad.b + 16}" text-anchor="middle">${esc(b.label)}</text>${b.sub ? `<text x="${cx}" y="${H - pad.b + 30}" text-anchor="middle" class="ch-sub">${esc(b.sub)}</text>` : ''}`;
  });
  return svg + `<line class="ch-axis" x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}"/></svg>`;
}

// ---------- Dambıl grafiği: aynı kalemin önce ve sonra değeri ----------
export function dumbbell({ items, aName, bName, aColor = 'var(--chart-2)', bColor = 'var(--chart-1)', format = compactTL, width = 640, rowH = 34, labelW = 210 }) {
  const W = width, pad = { l: labelW, r: 70, t: 8, b: 26 }, H = pad.t + items.length * rowH + pad.b;
  const xt = ticks(0, Math.max(...items.flatMap(i => [i.a, i.b])), 4), x = scale(0, xt[xt.length - 1], pad.l, W - pad.r);
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aName)} ve ${esc(bName)} karşılaştırması">`;
  xt.forEach(v => { svg += `<line class="grid-line" x1="${x(v)}" x2="${x(v)}" y1="${pad.t}" y2="${H - pad.b}"/><text x="${x(v)}" y="${H - 8}" text-anchor="middle">${esc(format(v))}</text>`; });
  items.forEach((it, i) => {
    const cy = pad.t + i * rowH + rowH / 2;
    svg += `<g ${tip([{ v: format(it.a), l: aName, c: aColor }, { v: format(it.b), l: bName, c: bColor }, ...(it.extra || [])], it.label)}>
      <rect class="ch-hit" x="0" y="${cy - rowH / 2}" width="${W}" height="${rowH}"/>
      <text x="${pad.l - 12}" y="${cy + 4}" text-anchor="end" class="ch-row-label">${esc(it.short || it.label)}</text>
      <line x1="${x(it.a)}" x2="${x(it.b)}" y1="${cy}" y2="${cy}" stroke="var(--border-strong)" stroke-width="3" stroke-linecap="round"/>
      <circle class="ch-pop" cx="${x(it.a)}" cy="${cy}" r="6" fill="${aColor}" stroke="var(--surface)" stroke-width="2"/>
      <circle class="ch-pop" style="animation-delay:120ms" cx="${x(it.b)}" cy="${cy}" r="6" fill="${bColor}" stroke="var(--surface)" stroke-width="2"/>
      <text x="${Math.max(x(it.a), x(it.b)) + 12}" y="${cy + 4}" class="ch-val">${esc(it.delta || '')}</text></g>`;
  });
  return legendHtml([{ label: aName, color: aColor }, { label: bName, color: bColor }]) + svg + '</svg>';
}

// ---------- Isı haritası (tablo hücreleri) ----------
export function heatStyle(value, min, max, hue = 'var(--chart-1)') {
  const t = Math.max(0, Math.min(1, (value - min) / ((max - min) || 1)));
  const pct = Math.round(8 + t * 72);
  return `background:color-mix(in oklab, ${hue} ${pct}%, var(--surface));color:${pct > 52 ? '#fff' : 'var(--text)'}`;
}
export function heatmap({ rows, cols, values, format = v => num(v, 2), min = null, max = null, hue = 'var(--chart-1)', corner = '', tipLabel = (r, c) => `${r} : ${c}` }) {
  const flat = values.flat(), lo = min ?? Math.min(...flat), hi = max ?? Math.max(...flat);
  return `<div class="table-wrap"><table class="ch-heat"><thead><tr><th>${esc(corner)}</th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map((r, i) => `<tr><th>${esc(r)}</th>${cols.map((c, j) => `<td style="${heatStyle(values[i][j], lo, hi, hue)}" ${tip([{ v: format(values[i][j]), l: tipLabel(r, c) }])}>${esc(format(values[i][j]))}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>`;
}

// ---------- Zaman çizelgesi: kim ne zaman konuştu, kanıtlar nerede ----------
export function timeline({ duration, lanes, markers = [], width = 1000, laneH = 22, markerHref = null, label = 'Toplantı akışı' }) {
  const pad = { l: 150, r: 14, t: markers.length ? 34 : 10, b: 26 }, W = width, H = pad.t + lanes.length * (laneH + 8) + pad.b;
  const x = scale(0, duration, pad.l, W - pad.r);
  const step = duration > 3000 ? 600 : duration > 1200 ? 300 : 120;
  let svg = `<svg class="chart ch-timeline" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">`;
  for (let t = 0; t <= duration; t += step) svg += `<line class="grid-line" x1="${x(t)}" x2="${x(t)}" y1="${pad.t - 4}" y2="${H - pad.b}"/><text x="${x(t)}" y="${H - 8}" text-anchor="middle">${Math.round(t / 60)} dk</text>`;
  if (markers.length) {
    svg += `<text class="ch-title" x="${pad.l - 10}" y="${pad.t - 12}" text-anchor="end">Kanıt alıntıları</text>`;
    markers.forEach(m => {
      const body = `<g class="ch-marker" ${tip([{ v: m.time, l: m.label, c: m.color || 'var(--chart-4)' }], m.title || '')}><rect class="ch-hit" x="${x(m.t) - 8}" y="${pad.t - 26}" width="16" height="22"/>
        <path d="M${x(m.t)},${pad.t - 6} l-5,-9 h10 z" fill="${m.color || 'var(--chart-4)'}"/></g>`;
      svg += m.href ? `<a href="${esc(m.href)}">${body}</a>` : body;
    });
  }
  lanes.forEach((lane, li) => {
    const y = pad.t + li * (laneH + 8);
    const talk = lane.spans.reduce((a, s) => a + (s[1] - s[0]), 0);
    svg += `<text x="${pad.l - 10}" y="${y + laneH / 2 + 4}" text-anchor="end" class="ch-row-label">${esc(lane.name.length > 20 ? lane.name.slice(0, 19) + '…' : lane.name)}</text>
      <g ${tip([{ v: `${Math.round(talk / 60)} dk`, l: `${lane.name} konuşma süresi`, c: lane.color }, { v: `${lane.spans.length}`, l: 'konuşma bloğu' }], lane.name)}>
      <rect class="ch-lane" x="${pad.l}" y="${y}" width="${W - pad.l - pad.r}" height="${laneH}" rx="4"/>
      ${lane.spans.map(s => `<rect x="${x(s[0])}" y="${y + 2}" width="${Math.max(1.2, x(s[1]) - x(s[0]))}" height="${laneH - 4}" rx="2" fill="${lane.color}"/>`).join('')}</g>`;
  });
  return svg + '</svg>';
}

// ---------- İpucu katmanı ----------
let tipEl = null, current = null;
function ensureTip() {
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.className = 'chart-tip';
    tipEl.setAttribute('role', 'tooltip');
    tipEl.hidden = true;
    document.body.appendChild(tipEl);
  }
  return tipEl;
}
function render(el) {
  let data;
  try { data = JSON.parse(el.dataset.tip); } catch (e) { return false; }
  const t = ensureTip();
  t.replaceChildren();
  if (data.t) { const h = document.createElement('div'); h.className = 'chart-tip-title'; h.textContent = data.t; t.appendChild(h); }
  (data.r || []).forEach(row => {
    const line = document.createElement('div');
    line.className = 'chart-tip-row';
    if (row.c) { const k = document.createElement('i'); k.style.background = row.c; line.appendChild(k); }
    const v = document.createElement('strong'); v.textContent = row.v; line.appendChild(v);
    if (row.l) { const l = document.createElement('span'); l.textContent = row.l; line.appendChild(l); }
    t.appendChild(line);
  });
  t.hidden = false;
  return true;
}
function place(x, y) {
  const t = ensureTip(), w = t.offsetWidth, h = t.offsetHeight;
  const left = Math.min(window.innerWidth - w - 8, Math.max(8, x + 14));
  const top = y - h - 12 < 8 ? y + 18 : y - h - 12;
  t.style.transform = `translate(${left}px, ${top}px)`;
}
function hide() { current = null; if (tipEl) tipEl.hidden = true; }
document.addEventListener('pointerover', e => {
  const el = e.target.closest && e.target.closest('[data-tip]');
  if (!el) return;
  if (el !== current && render(el)) current = el;
  place(e.clientX, e.clientY);
});
document.addEventListener('pointermove', e => { if (current) place(e.clientX, e.clientY); });
document.addEventListener('pointerout', e => { if (current && !(e.relatedTarget && current.contains(e.relatedTarget))) hide(); });
document.addEventListener('focusin', e => {
  const el = e.target.closest && e.target.closest('[data-tip]');
  if (!el || !render(el)) return;
  current = el;
  const r = el.getBoundingClientRect();
  place(r.left + r.width / 2, r.top);
});
document.addEventListener('focusout', hide);
window.addEventListener('scroll', hide, { passive: true });
window.addEventListener('hashchange', hide);

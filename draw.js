// The pictures: price ladder, candles, the day's line, and bars. Plain SVG, no outside code.
import { rs, price, pct, dayName, clock } from "./money.js?v=2612241356";

export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k in e && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false).map(x => (x instanceof Node ? x : document.createTextNode(String(x)))));
  return e;
}
const NS = "http://www.w3.org/2000/svg";
export function s(tag, props = {}, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) if (v != null) e.setAttribute(k, v);
  e.append(...kids.flat(9).filter(x => x != null && x !== false).map(x => (x instanceof Node ? x : document.createTextNode(String(x)))));
  return e;
}

export const change = (v, places = 2) =>
  v == null ? h("span", { class: "chg" }, "–") : h("span", { class: "chg " + (v > 0 ? "up" : v < 0 ? "down" : "") }, h("i", { "aria-hidden": "true" }), pct(v, places));

// Ladder: rows from the highest price to the lowest, and where the price is now between them.
// Steps are evenly spaced, so the marker shows how far it is between two steps.
const STEP = 38;
export function ladder(rows, now) {
  rows = [...rows].sort((a, b) => b.price - a.price);
  const y = i => STEP / 2 + i * STEP, n = rows.length;
  const place = v => {
    if (v >= rows[0].price) return v === rows[0].price ? y(0) : y(0) - 11;
    if (v <= rows[n - 1].price) return v === rows[n - 1].price ? y(n - 1) : y(n - 1) + 11;
    const i = rows.findIndex((r, k) => k < n - 1 && v <= r.price && v > rows[k + 1].price);
    return y(i) + STEP * (rows[i].price - v) / (rows[i].price - rows[i + 1].price);
  };
  const zone = (kind, a, b) => { const z = h("span", { class: "zone " + kind }); z.style.top = y(a) + "px"; z.style.height = y(b) - y(a) + "px"; return z; };
  const buy = rows.findIndex(r => r.kind === "buy"), stop = rows.findIndex(r => r.kind === "stop");
  const box = h("div", { class: "ladder" },
    h("span", { class: "rail" }, zone("plain", 0, n - 1), buy > 0 && zone("gain", 0, buy), buy >= 0 && stop > buy && zone("risk", buy, stop)),
    h("ul", {}, rows.map(r => h("li", { class: r.kind || "" }, h("span", { class: "tick" }), h("span", { class: "name" }, r.name), h("b", {}, price(r.price)), h("small", {}, r.note ?? "")))));
  const pin = (cls, v, hide) => { const e = h("span", { class: "pin " + cls, "aria-hidden": hide ? "true" : null }, !hide && h("span", { class: "sr" }, "Price now "), price(v)); e.style.top = place(v) + "px"; return e; };
  if (now != null && isFinite(now)) box.append(pin("is", now));
  const ghost = pin("if", rows[0].price, true);
  ghost.hidden = true;
  box.append(ghost);
  box.imagine = v => { ghost.hidden = false; ghost.textContent = price(v); ghost.style.top = place(v) + "px"; };
  return box;
}

// Drag a price between the stop and the last target and read the result.
export function whatIf(steps, from, to, start, result) {
  const input = h("input", { type: "range", min: 0, max: 200, step: 1, "aria-label": "Imagine a price" }), out = h("p", { class: "result", "aria-live": "polite" });
  const at = () => from + (to - from) * input.valueAsNumber / 200;
  const show = () => {
    const v = at(), r = result(v);
    input.style.setProperty("--at", input.valueAsNumber / 2 + "%");
    input.setAttribute("aria-valuetext", price(v));
    out.replaceChildren("At ", h("b", {}, price(v)), r < 0 ? " you'd lose " : " you'd make ", h("b", { class: r < 0 ? "down" : "up" }, rs(Math.abs(r))));
  };
  input.value = Math.round((start - from) / (to - from) * 200);
  input.addEventListener("input", () => { steps.imagine(at()); show(); });
  show();
  const box = h("div", { class: "whatif" }, h("label", {}, h("span", {}, "What if the price moves?"), input), out);
  box.refresh = show;
  return box;
}

// Where the price sits between the day's low and high.
export function dayRange(q) {
  if (!(q.high > q.low)) return null;
  const at = Math.min(Math.max((q.price - q.low) / (q.high - q.low), 0), 1), dot = h("i", {});
  dot.style.left = at * 100 + "%";
  return h("div", { class: "range" }, h("small", {}, "Low ", h("b", {}, price(q.low))), h("span", { class: "track", "aria-hidden": "true" }, dot), h("small", {}, "High ", h("b", {}, price(q.high))));
}

// Half dial: how many shares are healthy, with the engine's 50% line.
export function dial(v) {
  const pt = (p, r) => { const a = Math.PI * (1 - p); return [100 + r * Math.cos(a), 98 - r * Math.sin(a)].map(n => n.toFixed(1)).join(" "); };
  const arc = (a, b) => `M${pt(a, 80)}A80 80 0 0 1 ${pt(b, 80)}`;
  return s("svg", { viewBox: "0 0 200 112", class: "dial", role: "img", "aria-label": `${Math.round(v * 100)} percent of shares are above their 200-day average. The engine needs 50 percent.` },
    s("path", { d: arc(0, 1), class: "back" }), s("path", { d: arc(0, Math.max(v, 0.01)), class: "fill " + (v >= 0.5 ? "up" : "down") }), s("path", { d: `M${pt(0.5, 68)}L${pt(0.5, 94)}`, class: "need" }),
    s("text", { x: 100, y: 88, class: "num" }, Math.round(v * 100) + "%"));
}

const nice = (lo, hi, n) => {
  const raw = (hi - lo) / n, m = 10 ** Math.floor(Math.log10(raw)), k = [1, 2, 2.5, 5, 10].find(x => x * m >= raw) * m, out = [];
  for (let v = Math.ceil(lo / k) * k; v <= hi; v += k) out.push(v);
  return out;
};
const short = v => (v >= 1000 ? Math.round(v).toLocaleString("en-IN") : v.toFixed(v < 100 ? 1 : 0));

function touch(svg, W, H, pick, show) {
  const line = s("line", { class: "cross", y1: 0, y2: H, x1: -9, x2: -9 });
  svg.append(line);
  const move = e => {
    const r = svg.getBoundingClientRect(), i = pick((e.clientX - r.left) * W / r.width);
    if (i == null) return;
    line.setAttribute("x1", i.x); line.setAttribute("x2", i.x);
    show(i.i);
  };
  const end = () => { line.setAttribute("x1", -9); line.setAttribute("x2", -9); show(null); };
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerleave", end);
  svg.addEventListener("pointercancel", end);
}

// Daily candles with the 50 and 200-day averages and the order's own lines.
export function candles(ch, { width = 320, bars = 65, live, lines = [], name = "" } = {}) {
  const d = { ...ch };
  if (live && live.today && live.day > ch.d.at(-1) && live.open && live.high && live.low)
    for (const [k, v] of Object.entries({ d: live.day, o: live.open, h: live.high, l: live.low, c: live.price, a50: null, a200: null })) d[k] = [...ch[k], v];
  const n0 = Math.max(d.c.length - bars, 0), cut = k => d[k].slice(n0);
  const [D, O, Hi, L, C, A, B] = ["d", "o", "h", "l", "c", "a50", "a200"].map(cut), n = C.length;
  const GUT = 50, W = Math.max(width, 240), H = 216, TOP = 8, BOT = 20, inner = W - GUT;
  const vals = [...Hi, ...L].filter(v => v != null), near = lines.filter(l => l.price > Math.min(...vals) * 0.8 && l.price < Math.max(...vals) * 1.15).map(l => l.price);
  let lo = Math.min(...vals, ...near), hi = Math.max(...vals, ...near);
  const pad = (hi - lo || hi * 0.02) * 0.04; lo -= pad; hi += pad;
  const x = i => (i + 0.5) * inner / n, y = v => TOP + (hi - v) / (hi - lo) * (H - TOP - BOT), bw = Math.max(inner / n * 0.68, 1);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "plot", role: "img", "aria-label": `${name} daily prices, ${dayName(D[0])} to ${dayName(D[n - 1])}, last ${price(C[n - 1])}` });
  const taken = lines.filter(l => near.includes(l.price)).map(l => y(l.price));
  for (const v of nice(lo, hi, 4)) {
    svg.append(s("line", { class: "grid", x1: 0, x2: inner, y1: y(v), y2: y(v) }));
    if (taken.every(t => Math.abs(t - y(v)) > 12)) svg.append(s("text", { class: "ax", x: inner + 5, y: y(v) + 4 }, short(v)));
  }
  let m = "", lastX = -99;
  D.forEach((day, i) => {
    if (day.slice(0, 7) !== m && i) { if (x(i) - lastX > 34 && x(i) < inner - 16) { svg.append(s("text", { class: "ax", x: x(i), y: H - 5 }, dayName(day).split(" ")[1])); lastX = x(i); } }
    m = day.slice(0, 7);
  });
  const path = a => a.map((v, i) => (v == null ? "" : `${i && a[i - 1] != null ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).join("");
  svg.append(s("clipPath", { id: "clip" }, s("rect", { x: 0, y: 0, width: inner, height: H - BOT + 4 })));
  const body = s("g", {});
  for (const up of [true, false]) {
    let wick = "", box = "";
    for (let i = 0; i < n; i++) {
      if (C[i] == null || O[i] == null || (C[i] >= O[i]) !== up) continue;
      const a = y(Math.max(O[i], C[i])), b = Math.max(y(Math.min(O[i], C[i])), a + 1), cx = x(i);
      wick += `M${cx.toFixed(1)} ${y(Hi[i]).toFixed(1)}V${y(L[i]).toFixed(1)}`;
      box += `M${(cx - bw / 2).toFixed(1)} ${a.toFixed(1)}h${bw.toFixed(1)}V${b.toFixed(1)}h${(-bw).toFixed(1)}Z`;
    }
    body.append(s("path", { d: wick, class: "wick " + (up ? "up" : "down") }), s("path", { d: box, class: "body " + (up ? "up" : "down") }));
  }
  const keep = a => a.map(v => (v != null && v >= lo && v <= hi ? v : null));
  body.append(s("path", { d: path(keep(B)), class: "avg slow" }), s("path", { d: path(keep(A)), class: "avg fast" }));
  svg.append(body);
  for (const l of lines) if (near.includes(l.price)) {
    svg.append(s("line", { class: "mark " + l.kind, x1: 0, x2: inner, y1: y(l.price), y2: y(l.price) }));
    svg.append(s("text", { class: "ax strong", x: inner + 5, y: y(l.price) + 4 }, l.name));
  }
  const read = h("p", { class: "read", "aria-live": "off" });
  const show = i => {
    const k = i ?? n - 1;
    read.replaceChildren(h("span", {}, dayName(D[k])), h("span", {}, "Open ", h("b", {}, price(O[k]))), h("span", {}, "High ", h("b", {}, price(Hi[k]))), h("span", {}, "Low ", h("b", {}, price(L[k]))), h("span", {}, "Close ", h("b", {}, price(C[k]))));
  };
  show(null);
  touch(svg, W, H - BOT, px => { const i = Math.min(Math.max(Math.floor(px / inner * n), 0), n - 1); return { i, x: x(i) }; }, show);
  const key = h("p", { class: "legend" }, h("span", { class: "k fast" }, "50-day average"), h("span", { class: "k slow" }, "200-day average"));
  return h("div", { class: "chart" }, read, svg, key);
}

// Today's line for an index, across the whole trading day, with yesterday's close as the baseline.
export function dayLine(points, prev, { width = 320, name = "", base = "yesterday's close" } = {}) {
  const W = Math.max(width, 240), H = 132, GUT = 50, inner = W - GUT, BOT = 18, vals = points.map(p => p[1]);
  let lo = Math.min(...vals, prev), hi = Math.max(...vals, prev);
  const pad = (hi - lo || 1) * 0.08; lo -= pad; hi += pad;
  const x = m => Math.min(Math.max(m, 0), 375) / 375 * inner, y = v => 4 + (hi - v) / (hi - lo) * (H - 4 - BOT);
  const last = points.at(-1), up = last[1] >= prev;
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "plot", role: "img", "aria-label": `${name} today, now ${price(last[1])}, ${base} ${price(prev)}` });
  for (const [m, t] of [[45, "10 am"], [165, "12 pm"], [285, "2 pm"]]) svg.append(s("line", { class: "grid", x1: x(m), x2: x(m), y1: 0, y2: H - BOT }), s("text", { class: "ax mid", x: x(m), y: H - 4 }, t));
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join("");
  svg.append(s("path", { class: "area " + (up ? "up" : "down"), d: `${d}L${x(last[0]).toFixed(1)} ${y(prev).toFixed(1)}L${x(points[0][0]).toFixed(1)} ${y(prev).toFixed(1)}Z` }));
  svg.append(s("line", { class: "base", x1: 0, x2: inner, y1: y(prev), y2: y(prev) }), s("text", { class: "ax", x: inner + 5, y: y(prev) + 4 }, short(prev)));
  svg.append(s("path", { class: "trace " + (up ? "up" : "down"), d }), s("circle", { class: "dot " + (up ? "up" : "down"), cx: x(last[0]), cy: y(last[1]), r: 4 }));
  if (Math.abs(y(last[1]) - y(prev)) > 13) svg.append(s("text", { class: "ax strong", x: inner + 5, y: y(last[1]) + 4 }, short(last[1])));
  const read = h("p", { class: "read" });
  const show = i => { const p = points[i ?? points.length - 1]; read.replaceChildren(h("span", {}, clock(p[0] + 555)), h("span", {}, h("b", {}, price(p[1]))), h("span", {}, pct(p[1] / prev - 1, 2), ` from ${base}`)); };
  show(null);
  touch(svg, W, H - BOT, px => { let b = 0; points.forEach((p, i) => { if (Math.abs(x(p[0]) - px) < Math.abs(x(points[b][0]) - px)) b = i; }); return { i: b, x: x(points[b][0]) }; }, show);
  return h("div", { class: "chart" }, svg, read);
}

// Sectors as tiles: stronger colour, bigger move. The number is always printed.
export function tiles(rows, chosen, pick) {
  const most = Math.max(...rows.map(r => Math.abs(r.change)), 0.01);
  return h("div", { class: "tiles" }, rows.map(r => {
    const t = h("button", { type: "button", class: "tile " + (r.change < 0 ? "down" : "up"), "aria-pressed": String(r.name === chosen), onclick: () => pick(r.name) }, h("span", {}, r.name), h("b", {}, pct(r.change, 2)));
    t.style.setProperty("--n", Math.round(10 + 40 * Math.abs(r.change) / most) + "%");
    return t;
  }));
}

export function share2(up, down) {
  const a = h("span", { class: "up" }), b = h("span", { class: "down" });
  a.style.flexGrow = up || 0.01; b.style.flexGrow = down || 0.01;
  return h("div", { class: "split", role: "img", "aria-label": `${up} rising, ${down} falling` }, a, b);
}

// Your value against the index, both starting level.
export function compare(points, { width = 320 } = {}) {
  const W = Math.max(width, 240), H = 160, GUT = 58, inner = W - GUT, BOT = 18, n = points.length, all = points.flatMap(p => [p.you, p.nifty]);
  let lo = Math.min(...all, 100), hi = Math.max(...all, 100);
  const pad = Math.max((hi - lo) * 0.1, 0.4); lo -= pad; hi += pad;
  const x = i => (n === 1 ? 0 : i / (n - 1) * (inner - 6)) + 2, y = v => 6 + (hi - v) / (hi - lo) * (H - 6 - BOT), last = points[n - 1];
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "plot versus", role: "img", "aria-label": `Since ${dayName(points[0].d)}: you ${pct(last.you / 100 - 1)}, Nifty 500 ${pct(last.nifty / 100 - 1)}` });
  svg.append(s("line", { class: "base", x1: 0, x2: inner, y1: y(100), y2: y(100) }));
  const line = k => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[k]).toFixed(1)}`).join("");
  svg.append(s("path", { class: "nifty", d: line("nifty") }), s("path", { class: "you", d: line("you") }), s("circle", { class: "you-dot", cx: x(n - 1), cy: y(last.you), r: 4 }));
  let a = y(last.you) + 4, b = y(last.nifty) + 4;
  if (Math.abs(a - b) < 15) { const m = (a + b) / 2, up = a <= b ? 1 : -1; a = m - up * 7.5; b = m + up * 7.5; }
  svg.append(s("text", { class: "ax strong", x: inner + 5, y: a }, "You"), s("text", { class: "ax", x: inner + 5, y: b }, "Nifty 500"));
  svg.append(s("text", { class: "ax", x: 0, y: H - 4 }, dayName(points[0].d)), s("text", { class: "ax end", x: inner, y: H - 4 }, dayName(last.d)));
  const read = h("p", { class: "read" });
  const show = i => { const p = points[i ?? n - 1]; read.replaceChildren(h("span", {}, dayName(p.d)), h("span", {}, "You ", h("b", {}, `${rs(p.total)} (${pct(p.you / 100 - 1)})`)), h("span", {}, "Nifty 500 ", h("b", {}, pct(p.nifty / 100 - 1)))); };
  show(null);
  touch(svg, W, H - BOT, px => { const i = Math.min(Math.max(Math.round((px - 2) / (inner - 6) * (n - 1)), 0), n - 1); return { i, x: x(i) }; }, show);
  return h("div", { class: "chart" }, svg, read);
}

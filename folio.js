// Your portfolio, the way a trading app shows it: Holdings, Orders, Funds and Results.
import { rs, price, pct, charge, india, dayName, when } from "./money.js?v=2612281056";
import { stats } from "./book.js?v=2612281056";
import { h, change, ladder, whatIf, compare } from "./draw.js?v=2612281056";

export function folio(kit) {
  const { st, keep, draw, button, facts, more, dialog, plain, live, plotWidth, chartBox, orderLines, liveLink, BROKER, GUEST } = kit;
  const tone = v => (Math.round(v) < 0 ? "down" : Math.round(v) > 0 ? "up" : "");
  const percent = v => Math.round(v * 100) + "%";

  // ---- one holding, with today's price ----
  function holdNow(x) {
    const q = live(x.sym, x), hit = x.stop != null && (q.price <= x.stop || (q.today && q.low != null && q.low <= x.stop && x.opened < q.day));
    const from = q.day && x.opened >= q.day ? x.entry : q.prev;                 // bought today: from what you paid
    return { x, q, hit, sell: hit || x.sell, gain: q.price / x.entry - 1 - x.costs / (x.qty * x.entry), money: x.qty * (q.price - x.entry) - x.costs, put: x.qty * x.entry, worth: x.qty * q.price, today: from ? x.qty * (q.price - from) : 0, move: from ? q.price / from - 1 : null };
  }
  const all = () => st.desk.holds.map(holdNow);

  // ---- money: in shares, kept safe, free to trade ----
  function split(extra = 0) {
    const m = st.desk.money, inShares = st.desk.holds.reduce((a, x) => a + x.qty * live(x.sym, x).price, 0), tied = m.tied || 0, used = inShares - (m.borrowed || 0), cash = m.cash + extra, total = cash + used;       // tied: practice orders waiting to be filled
    const safe = Math.min(m.reserve * total, cash);
    return { total, used: used + tied, safe: Math.min(safe, Math.max(cash - tied, 0)), free: Math.max(cash - safe - tied, 0), short: cash - tied < m.reserve * total - 1 };
  }
  const parts = x => [["used", "In shares", x.used], ["safe", `Kept for safety (${percent(st.desk.money.reserve)})`, x.safe], ["free", "Balance to trade", x.free]];
  function bar(x) {
    const rows = parts(x);
    return h("div", { class: "stack", role: "img", "aria-label": rows.map(r => `${r[1]} ${rs(r[2])}`).join(", ") }, rows.filter(r => r[2] > 0).map(([k, , v]) => { const e = h("i", { class: k }); e.style.flexGrow = v; return e; }));
  }
  function moneyBar(extra = 0) {
    const x = split(extra);
    return h("div", { class: "money" }, bar(x), h("ul", {}, parts(x).map(([k, t, v]) => h("li", { class: k }, h("span", {}, t), h("b", {}, rs(v)), h("small", {}, x.total > 0 ? percent(v / x.total) : "")))),
      x.short && h("p", { class: "note" }, "Your cash is below the safety amount, so there's nothing left to trade until you sell something or add money."));
  }

  // ---- the summary on top ----
  function top({ lead, value, today, day, result, base, basis }) {
    const x = split(), line = (name, v, of) => h("div", {}, h("dt", {}, name), h("dd", {}, h("b", { class: tone(v) }, rs(v, true)), change(of > 0 ? v / of : 0, 2)));
    return h("section", { class: "hero sum" }, lead,
      h("div", { class: "sums" }, h("p", { class: "worth" }, h("span", {}, "Portfolio value"), h("b", {}, rs(value))),
        h("dl", { class: "gains" }, day && line(day, today, value - today), line(base, result, basis))),
      h("button", { type: "button", class: "pot", onclick: () => show("funds"), "aria-label": "Open funds" }, bar(x),
        h("span", { class: "thirds" }, [["used", "In shares", x.used], ["safe", "Safety", x.safe], ["free", "To trade", x.free]].map(([k, t, v]) => h("span", { class: k }, h("small", {}, t), h("b", {}, rs(v)))))));
  }

  // ---- tabs inside the portfolio ----
  const SUBS = [["holds", "Holdings"], ["orders", "Orders"], ["funds", "Funds"], ["results", "Results"]];
  function show(id) { st.sub = id; if (st.tab !== "trades") kit.go("trades"); else { draw(); document.querySelector(".subs")?.scrollIntoView({ block: "nearest" }); } }
  function screen({ top: head, panels, counts = {}, alarm }) {
    if (!SUBS.some(s => s[0] === st.sub)) st.sub = "holds";
    return [head, h("div", { class: "subs", role: "tablist", "aria-label": "Portfolio" }, SUBS.map(([id, t]) => h("button", { type: "button", role: "tab", id: "tab-" + id, "aria-selected": String(st.sub === id), "aria-controls": "panel", onclick: () => show(id) }, t, counts[id] > 0 && h("span", { class: "n" + (alarm === id ? " bad" : "") }, counts[id])))),
      h("div", { id: "panel", role: "tabpanel", "aria-labelledby": "tab-" + st.sub }, panels[st.sub]())];
  }

  // ---- Holdings ----
  const SORTS = { new: ["Newest first", (a, b) => (b.x.opened > a.x.opened ? 1 : b.x.opened < a.x.opened ? -1 : b.i - a.i)], up: ["Biggest profit", (a, b) => b.money - a.money], down: ["Biggest loss", (a, b) => a.money - b.money], big: ["Largest", (a, b) => b.worth - a.worth], az: ["A to Z", (a, b) => a.x.sym.localeCompare(b.x.sym)] };
  const guardId = x => [x.sym, x.opened, x.qty, x.stop].join("|");
  const guarded = x => (keep.get("guards") || []).includes(guardId(x));
  function guard(x, on) { const now = (keep.get("guards") || []).filter(i => i !== guardId(x)); keep.set("guards", (on ? [...now, guardId(x)] : now).slice(-60)); }
  const left = x => (x.hold ? x.hold - x.days : null);

  // Where the price stands between the stop-loss and the next target.
  function band({ x, q }) {
    if (x.stop == null || !x.targets?.length) return h("span", { class: "band none" });
    const lo = x.stop, next = x.targets.find(t => t > Math.max(q.price, x.stop)) ?? x.targets.at(-1), hi = Math.max(next, q.price, lo * 1.001), at = v => Math.min(Math.max((v - lo) / (hi - lo), 0), 1) * 100;
    const paid = h("i", { class: "paid" }), now = h("i", { class: "at " + (q.price < x.entry ? "down" : "up") }), fill = h("i", { class: "fill " + (q.price < x.entry ? "down" : "up") }), a = at(x.entry), b = at(q.price);
    paid.style.left = a + "%"; now.style.left = b + "%"; fill.style.left = Math.min(a, b) + "%"; fill.style.width = Math.abs(a - b) + "%";
    return h("span", { class: "band", role: "img", "aria-label": `Price ${price(q.price)}, between the stop-loss at ${price(lo)} and the next target at ${price(next)}` }, h("small", {}, price(lo)), h("span", { class: "line" }, fill, paid, now), h("small", {}, price(next)));
  }
  function flag(r) {
    const { x, hit, sell } = r, d = left(x);
    return x.pending ? h("em", { class: "flag busy" }, "Saving") : hit || x.reached ? h("em", { class: "flag bad" }, "Stop reached") : sell ? h("em", { class: "flag bad" }, "Sell") : x.waiting ? h("em", { class: "flag" }, "Selling")
      : d != null && d <= 1 ? h("em", { class: "flag bad" }, "Last day") : null;
  }
  function row(r) {
    const { x, q, gain, money } = r;
    return h("li", {}, h("button", { type: "button", class: "hrow" + (r.sell ? " act" : ""), "data-sym": x.sym, onclick: () => sheet(x.sym) },
      h("span", { class: "c name" }, h("b", {}, x.sym), h("small", {}, `${x.qty} × ${price(x.entry)}`), flag(r)),
      h("span", { class: "c wide" }, x.qty), h("span", { class: "c wide" }, price(x.entry)),
      h("span", { class: "c ltp" }, h("b", {}, price(q.price)), r.move == null ? h("small", {}, "–") : change(r.move, 2)),
      h("span", { class: "c wide" }, rs(r.put)), h("span", { class: "c wide" }, rs(r.worth)),
      h("span", { class: "c made" }, h("b", { class: tone(money) }, rs(money, true)), h("small", { class: tone(money) }, pct(gain, 2))),
      band(r)));
  }
  function holdings(rows, { empty, add }) {
    if (!rows.length) return h("section", { class: "panel" }, empty);
    const put = rows.reduce((a, r) => a + r.put, 0), worth = rows.reduce((a, r) => a + r.worth, 0), money = rows.reduce((a, r) => a + r.money, 0), key = SORTS[keep.get("sort")] ? keep.get("sort") : "new";
    const list = rows.map((r, i) => ({ ...r, i })).sort(SORTS[key][1]);
    return h("section", { class: "panel" },
      unguarded(rows), (add || rows.length > 1) && h("div", { class: "tools" }, rows.length > 1 && h("label", {}, h("span", { class: "sr" }, "Sort by"), h("select", { onchange: e => { keep.set("sort", e.target.value); draw(); } }, Object.entries(SORTS).map(([k, [t]]) => h("option", { value: k, selected: k === key }, t)))), add),
      h("div", { class: "hlist" }, h("div", { class: "hhead", "aria-hidden": "true" }, h("span", { class: "c name" }, "Share"), h("span", { class: "c wide" }, "Shares"), h("span", { class: "c wide" }, "Paid each"), h("span", { class: "c ltp" }, "Price"), h("span", { class: "c wide" }, "Invested"), h("span", { class: "c wide" }, "Worth now"), h("span", { class: "c made" }, "Result"), h("span", { class: "c key" }, "Stop-loss to next target")),
        h("ul", {}, list.map(row)),
        h("dl", { class: "total" }, h("div", {}, h("dt", {}, "Invested"), h("dd", {}, rs(put))), h("div", {}, h("dt", {}, "Worth now"), h("dd", {}, rs(worth))), h("div", {}, h("dt", {}, "Result"), h("dd", { class: tone(money) }, rs(money, true))))),
      h("p", { class: "soft tip" }, "The result includes buying charges. The line under each share runs from its stop-loss to its next target, and the small mark is what you paid. Tap a share for its chart and to sell."));
  }

  // ---- one holding, in full ----
  function sheet(sym) {
    const x = st.desk.holds.find(y => y.sym === sym);
    if (!x) return;
    const r = holdNow(x), { q, hit, sell, gain, money } = r, d = left(x), k = st.desk.costs, has = x.stop != null && x.targets?.length > 0;
    const steps = has && ladder([...x.targets.map((t, i) => ({ name: "Target " + (i + 1), price: t, note: pct(t / q.price - 1), kind: "goal" })), { name: "You paid", price: x.entry, note: "", kind: "buy" }, { name: "Stop-loss", price: x.stop, note: pct(x.stop / q.price - 1), kind: "stop" }], q.price);
    const hi = has && Math.max(x.targets.at(-1), q.price * 1.05), lo = has && Math.min(x.stop, q.price * 0.97);
    const words = hit ? `The stop at ${price(x.stop)} was reached. Check in ${BROKER} that your stop-loss order sold it. If not, sell now.` : x.sell || !/^hold/i.test(x.say) ? plain(x.say).replace(/^SELL/, "Sell") : "Hold. No reason to sell yet.";
    const dlg = dialog(x.sym, h("header", { class: "pos" }, h("p", {}, h("b", {}, price(q.price)), r.move != null && change(r.move, 2), h("small", {}, q.day ? (q.today ? `today, ${when(st.market.made)}` : `close, ${dayName(q.day)}`) : "last scan")), h("p", {}, h("b", { class: tone(money) }, rs(money, true)), h("small", { class: tone(money) }, `${pct(gain, 2)} in all`))),
      h("p", { class: "state " + (sell ? "act" : "") }, x.pending ? "Saving this now. You can carry on." : words),
      liveLink(x.sym),
      facts([["Shares", x.qty], ["Paid each", price(x.entry)], ["Invested", rs(r.put)], ["Worth now", rs(r.worth)], [!q.day || q.day === india().day ? "Today" : dayName(q.day), rs(r.today, true)], ["Bought", dayName(x.opened), d != null ? (d > 0 ? `${x.plan} plan, ${d} trading ${d === 1 ? "day" : "days"} left` : `${x.plan} plan is over`) : "sells when it weakens"],
        x.borrowed > 0 && ["Borrowed", rs(x.borrowed), `costs ₹${(x.borrowed * k.loan).toFixed(2)} a day`]]),
      x.raised && h("p", { class: "note" }, `Your stop-loss has moved up to ${price(x.stop)}. Update the order in ${BROKER} too.`),
      x.stop != null && kit.wantsGuard() && guardBox(x),
      steps, has && whatIf(steps, lo, hi, Math.min(Math.max(q.price, lo), hi), v => x.qty * (v - x.entry) - x.costs - charge(k, "SELL", x.qty * v) - (x.borrowed > 0 ? k.pledge * (1 + k.gst) : 0)),
      more("hold-" + x.sym, "Chart", () => chartBox(x.sym, orderLines(x.entry, "Paid", x.stop, x.targets || [])), true),
      h("div", { class: "row stick" }, kit.sellButton(x, sell), kit.moreButton(x)), kit.fixLink(x));
    dlg.classList.add("tall");
    return dlg;
  }
  // One reminder for every stop-loss order that hasn't been ticked off yet.
  function unguarded(rows) {
    const open = kit.wantsGuard() ? rows.filter(r => r.x.stop != null && !r.sell && !r.x.waiting && !guarded(r.x)) : [];
    if (!open.length) return null;
    return h("button", { type: "button", class: "remind", onclick: () => {
      const d = dialog("Stop-loss orders to place", h("p", { class: "soft" }, `Place these in ${BROKER} (GTT, delivery), then tick them off. They sell for you if a price falls, even when you aren't looking.`), open.map(r => guardBox(r.x, r.x.sym)), h("div", { class: "row stick" }, button("Done", () => d.close(), "main")));
      d.classList.add("tall");
    } }, h("span", {}, h("b", {}, open.length === 1 ? `Stop-loss order for ${open[0].x.sym}` : `Stop-loss orders for ${open.length} shares`), h("small", {}, `Placed in ${BROKER}? Tick them off here.`)));
  }
  function guardBox(x, title) {
    const box = h("input", { type: "checkbox", checked: guarded(x), onchange: () => { guard(x, box.checked); draw(); } });
    return h("div", { class: "guard" }, h("h3", {}, title || `Stop-loss order in ${BROKER}`), gtt(x), h("label", { class: "tickbox" }, box, h("span", {}, "I've placed this order")));
  }
  const gtt = x => h("dl", { class: "gtt" }, h("div", {}, h("dt", {}, "Sell, trigger"), h("dd", {}, price(x.stop))), h("div", {}, h("dt", {}, "Limit"), h("dd", {}, price(x.stop * 0.97))), h("div", {}, h("dt", {}, "Shares"), h("dd", {}, x.qty)));

  // After recording: it's in the portfolio already, and this is the one thing left to do.
  function saved(sym, more_) {
    const x = st.desk.holds.find(y => y.sym === sym);
    const d = dialog(more_ ? `${sym} updated` : `${sym} is in your portfolio`, x?.stop != null ? [h("p", {}, more_ ? `Now change the stop-loss order in ${BROKER} (GTT) to:` : `Now place a stop-loss order in ${BROKER} (GTT), so a fall is limited even when you aren't looking:`), guardBox(x)] : h("p", {}, "The stop-loss price appears here in a few seconds."),
      h("div", { class: "row" }, button("See portfolio", () => { d.close(); show("holds"); }), button("Done", () => d.close(), "main")));
    return d;
  }

  // ---- Orders ----
  const NAMES = { bought: "Buy", sold: "Sell", add: "Add", take: "Take", cash: "Cash", fix: "Fix", remove: "Undo", note: "Note" };
  function orders(rows, before) {
    const days = [...new Set(rows.map(o => o.at.slice(0, 10)))], today = india().day;
    const one = o => h("li", { class: "order " + o.state }, h("span", { class: "side " + o.do }, NAMES[o.do] || o.do), h("span", { class: "what" }, h("b", {}, o.title), h("small", {}, o.line), o.why && h("small", { class: "why" }, o.why)),
      h("span", { class: "how" }, h("em", { class: "flag " + ({ saving: "busy", failed: "bad", refused: "bad", waiting: "ask" }[o.state] || "ok") }, { saving: "Saving", failed: "Not saved", refused: "Not saved", waiting: "Waiting" }[o.state] || o.word || "Saved"), h("small", {}, o.time)),
      o.act && h("div", { class: "row" }, o.act));
    return h("section", { class: "panel" }, before, rows.length ? days.map(d => h("div", { class: "day" }, h("h3", {}, d === today ? "Today" : dayName(d)), h("ul", {}, rows.filter(o => o.at.slice(0, 10) === d).map(one))))
      : h("div", { class: "empty" }, h("p", {}, "Nothing here yet. Everything you buy, sell or add shows up in this list.")));
  }

  // ---- Funds ----
  function funds({ paid, result, note }) {
    const x = split();
    return h("section", { class: "panel" }, h("div", { class: "card" }, moneyBar()), h("div", { class: "row" }, button("Take out", () => kit.moneySheet("take")), button("Add money", () => kit.moneySheet("add"), "main")),
      facts([["You've put in", rs(paid)], ["Profit or loss so far", rs(result, true)], ["Cash in all", rs(st.desk.money.cash)], st.desk.money.borrowed > 0 && ["Borrowed", rs(st.desk.money.borrowed)]]),
      h("p", { class: "soft" }, `${percent(st.desk.money.reserve)} of your portfolio (${rs(x.safe)}) always stays in cash. It covers charges, surprises and mistakes, and it's never offered for a trade.`), note);
  }

  // ---- Results ----
  function tally(closed) {
    const r = stats(closed), t = x => `${x.sym}, ${dayName(x.closed)}`;
    return facts([["Finished trades", r.n], ["Won", pct(r.rate, 0, false), `${closed.filter(x => x.pnl > 0).length} of ${r.n}`], ["Result after charges", rs(r.made, true)], ["Average win", r.win == null ? "none yet" : rs(r.win, true)], ["Average loss", r.loss == null ? "none yet" : rs(r.loss)],
      r.n > 1 && ["Best trade", rs(r.best.pnl, true), t(r.best)], r.n > 1 && ["Worst trade", rs(r.worst.pnl, true), t(r.worst)]]);
  }
  const finished = closed => h("ul", { class: "quotes" }, [...closed].reverse().map(t => h("li", {}, h("span", { class: "name" }, t.sym, h("small", {}, `${t.qty} × ${price(t.entry)}, sold at ${price(t.exit)} on ${dayName(t.closed)}`)), h("b", { class: tone(t.pnl) }, rs(t.pnl, true)))));
  function results({ line, closed, extra }) {
    return h("section", { class: "panel" }, h("h2", {}, "You against the Nifty 500"), line ? h("div", { class: "hero card" }, compare(line, { width: plotWidth(true) })) : h("p", { class: "soft" }, "Your chart starts after the next trading day."),
      h("h2", { class: "gap" }, "Finished trades"), closed.length ? [tally(closed), finished(closed)] : h("p", { class: "soft" }, "Win rate and averages appear after your first sale."), extra);
  }

  // What needs doing, above the tabs, on every one of them.
  const todo = rows => { const must = rows.filter(r => r.sell && !r.x.waiting); return must.length > 0 && h("ul", { class: "todo" }, must.map(r => h("li", {}, h("button", { type: "button", class: "act", onclick: () => sheet(r.x.sym) }, h("b", {}, r.x.sym), " ", r.hit ? `reached its stop at ${price(r.x.stop)}. Check in ${BROKER} that it sold.` : plain(r.x.say).replace(/^SELL/, "Sell").replace(/\.?$/, "."))))); };

  return { holdNow, all, split, moneyBar, top, screen, show, holdings, sheet, saved, orders, funds, results, todo, bar, GUEST };
}

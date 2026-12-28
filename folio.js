// Your portfolio, the way a trading app shows it: Holdings, Orders, Funds and Results.
import { rs, price, pct, charge, india, dayName, when, phases, targetLimit, stopLimit } from "./money.js?v=2612281335";
import { stats } from "./book.js?v=2612281335";
import { h, change, ladder, whatIf, compare } from "./draw.js?v=2612281335";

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

  // ---- booking profit: a part of the shares at each target ----
  // `at` says when a target was first crossed: a time, a day, or true if only the price shows it.
  function aims({ x, q }) {
    const T = x.targets || [], H = st.market?.hits?.[x.sym], mine = H?.opened === x.opened, ch = st.desk.charts?.[x.sym], split = phases(x.qty + (x.sold || 0)), sold = x.sold || 0;
    let before = 0;
    return T.map((t, i) => {
      const upto = before + split[i], left = Math.max(upto - Math.max(sold, before), 0), j = ch?.h ? ch.d.findIndex((d, n) => d > x.opened && ch.h[n] >= t) : -1;
      const at = (mine && Math.abs((H.targets?.[i] ?? 0) - t) < t * 0.002 && H.at[i]) || (j > -1 && ch.d[j]) || (q.today && x.opened < q.day && q.high >= t && q.day) || (q.price >= t || (mine && H.high >= t) ? true : null);
      before = upto;
      return { n: i + 1, price: t, part: split[i], left, at, kept: (x.kept || []).includes(i + 1), booked: split[i] > 0 && left === 0 };
    });
  }
  const crossed = r => (r.sell || r.x.waiting || r.x.pending ? [] : aims(r).filter(a => a.at && a.left > 0 && !a.kept));       // still waiting for your answer
  const net = (x, n, p) => n * (p - x.entry) - x.costs * n / x.qty - charge(st.desk.costs, "SELL", n * p);
  const atWhen = at => (at === true ? "" : at.includes("T") ? (at.slice(0, 10) === india().day ? ` at ${when(at)}` : ` on ${when(at)}`) : at === india().day ? " today" : ` on ${dayName(at)}`);
  const whichOnes = c => (c.length === 1 ? `target ${c[0].n} (${price(c[0].price)})${atWhen(c[0].at)}` : `targets ${c.slice(0, -1).map(a => a.n).join(", ")} and ${c.at(-1).n}`);

  // "It crossed target 1. Did you book profit?"
  function askBox(r, close) {
    const c = crossed(r), { x, q } = r;
    if (!c.length) return null;
    const n = c.reduce((t, a) => t + a.left, 0), last = c.at(-1), top = st.market?.hits?.[x.sym], high = top?.opened === x.opened && top.high > last.price ? ` It went up to ${price(top.high)}.` : "", all = n === x.qty;
    return h("div", { class: "goal ask" }, h("h3", {}, `${x.sym} crossed ${whichOnes(c)}. Did you book profit?`),
      h("p", {}, `The plan was to sell ${all ? (n === 1 ? "your share" : `all ${n}`) : `${n} of your ${x.qty} shares`} there.${high} The price is ${price(q.price)} now, and selling ${n} at that ${net(x, n, q.price) < 0 ? "loses" : "makes"} about ${rs(Math.abs(net(x, n, q.price)))} after charges.`),
      !x.hold && !GUEST && h("p", { class: "soft" }, "This share is held until it weakens. In past tests, that made more when nothing was sold early."),
      h("div", { class: "row" }, button("No, keep holding", () => { close?.(); kit.keepOn(x, last.n); }), kit.book(x, n, c.length === 1 && c[0].at !== true ? c[0].price : q.price, close)));
  }
  function askSheet(sym) {
    const x = st.desk.holds.find(y => y.sym === sym), d = x && dialog(sym, askBox(holdNow(x), () => d.close()), h("p", { class: "center" }, h("button", { type: "button", class: "link", onclick: () => { d.close(); sheet(sym); } }, "See the chart and all targets")));
  }
  // What each target is for, and how it went.
  const aimList = r => { const L = aims(r).filter(a => a.part > 0); return L.length > 0 && h("div", { class: "aims" }, h("h3", {}, "Booking profit"), h("ul", {}, L.map(a => h("li", {}, h("b", {}, `Target ${a.n}`), h("span", {}, `${price(a.price)}, sell ${a.part}`),
    a.booked ? h("em", { class: "flag ok" }, "Booked") : a.kept ? h("em", { class: "flag" }, "Keeping") : a.at ? h("em", { class: "flag ask" }, `Crossed${atWhen(a.at)}`) : h("small", {}, `${pct(a.price / r.q.price - 1)} away`))))); };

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
  // Ticks are remembered for one stop-loss price and one set of targets, so a change asks again. Selling a part doesn't.
  const guardId = x => [x.sym, x.opened, x.qty + (x.sold || 0), x.stop].join("|"), aimId = x => ["T", x.sym, x.opened, x.qty + (x.sold || 0), x.hold || 0, Math.round(x.entry)].join("|");
  const ticked = id => (keep.get("guards") || []).includes(id);
  function tick(id, on) { const now = (keep.get("guards") || []).filter(i => i !== id); keep.set("guards", (on ? [...now, id] : now).slice(-120)); }
  const openAims = r => aims(r).filter(a => a.left > 0 && !a.kept);
  const noStop = r => r.x.stop != null && !ticked(guardId(r.x)), noAims = r => openAims(r).some(a => !a.at) && !ticked(aimId(r.x));
  const left = x => (x.hold ? x.hold - x.days : null);

  // Where the price stands between the stop-loss and the next target.
  function band({ x, q }) {
    if (x.stop == null || !x.targets?.length) return h("span", { class: "band none" });
    const lo = x.stop, next = aims({ x, q }).find(a => !a.at && !a.booked && a.price > Math.max(q.price, x.stop))?.price ?? x.targets.find(t => t > Math.max(q.price, x.stop)) ?? x.targets.at(-1), hi = Math.max(next, q.price, lo * 1.001), at = v => Math.min(Math.max((v - lo) / (hi - lo), 0), 1) * 100;
    const paid = h("i", { class: "paid" }), now = h("i", { class: "at " + (q.price < x.entry ? "down" : "up") }), fill = h("i", { class: "fill " + (q.price < x.entry ? "down" : "up") }), a = at(x.entry), b = at(q.price);
    paid.style.left = a + "%"; now.style.left = b + "%"; fill.style.left = Math.min(a, b) + "%"; fill.style.width = Math.abs(a - b) + "%";
    return h("span", { class: "band", role: "img", "aria-label": `Price ${price(q.price)}, between the stop-loss at ${price(lo)} and the next target at ${price(next)}` }, h("small", {}, price(lo)), h("span", { class: "line" }, fill, paid, now), h("small", {}, price(next)));
  }
  function flag(r) {
    const { x, hit, sell } = r, d = left(x), c = crossed(r), done = (x.sold || 0) > 0 && aims(r).filter(a => a.booked).length;
    return x.pending ? h("em", { class: "flag busy" }, "Saving") : hit || x.reached ? h("em", { class: "flag bad" }, "Stop reached") : sell ? h("em", { class: "flag bad" }, "Sell") : x.waiting ? h("em", { class: "flag" }, "Selling")
      : d != null && d <= 1 ? h("em", { class: "flag bad" }, "Last day") : c.length ? h("em", { class: "flag ask" }, `Target ${c.at(-1).n} crossed`) : done ? h("em", { class: "flag ok" }, `${done} of ${aims(r).filter(a => a.part > 0).length} booked`) : null;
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
      askBox(r, () => dlg.close()),
      h("p", { class: "state " + (sell ? "act" : "") }, x.pending ? "Saving this now. You can carry on." : words),
      liveLink(x.sym),
      facts([["Shares", x.qty], ["Paid each", price(x.entry)], ["Invested", rs(r.put)], ["Worth now", rs(r.worth)], [!q.day || q.day === india().day ? "Today" : dayName(q.day), rs(r.today, true)], ["Bought", dayName(x.opened), d != null ? (d > 0 ? `${x.plan} plan, ${d} trading ${d === 1 ? "day" : "days"} left` : `${x.plan} plan is over`) : "sells when it weakens"],
        x.borrowed > 0 && ["Borrowed", rs(x.borrowed), `costs ₹${(x.borrowed * k.loan).toFixed(2)} a day`]]),
      x.raised && h("p", { class: "note" }, `Your stop-loss has moved up to ${price(x.stop)}. Update the order in ${BROKER} too.`),
      kit.planLink(x), aimList(r), x.stop != null && kit.wantsGuard() && orderBox(r),
      steps, has && whatIf(steps, lo, hi, Math.min(Math.max(q.price, lo), hi), v => x.qty * (v - x.entry) - x.costs - charge(k, "SELL", x.qty * v) - (x.borrowed > 0 ? k.pledge * (1 + k.gst) : 0)),
      more("hold-" + x.sym, "Chart", () => chartBox(x.sym, orderLines(x.entry, "Paid", x.stop, x.targets || [])), true),
      h("div", { class: "row stick" }, kit.sellButton(x, sell), kit.moreButton(x)), kit.fixLink(x));
    dlg.classList.add("tall");
    return dlg;
  }
  // One reminder for every sell order that hasn't been ticked off: stop-loss orders and profit orders.
  const DDPI = () => h("p", { class: "soft" }, `A GTT sell only goes through if DDPI is active on your ${BROKER === "Angel One" ? "Angel One" : "broker"} account. Without it, you must approve it with your T-PIN every day.`);
  function unguarded(rows) {
    const mine = kit.wantsGuard() ? rows.filter(r => r.x.stop != null && !r.sell && !r.x.waiting) : [], stops = mine.filter(noStop), goals = mine.filter(noAims), open = mine.filter(r => stops.includes(r) || goals.includes(r));
    if (!open.length) return null;
    return h("button", { type: "button", class: "remind", onclick: () => {
      const d = dialog("Sell orders to place", h("p", {}, `Place these in ${BROKER}, then tick them off here. They sell for you, even when you aren't looking.`), how(), DDPI(), open.map(r => orderBox(r, r.x.sym)), kit.alerts(), h("div", { class: "row stick" }, button("Done", () => d.close(), "main")));
      d.classList.add("tall");
    } }, h("span", {}, h("b", {}, open.length === 1 ? `Are the sell orders for ${open[0].x.sym} set?` : `Are the sell orders for ${open.length} shares set?`), h("small", {}, "Not ticked yet: " + [stops.length && `${stops.length} stop-loss`, goals.length && `${goals.length} profit booking`].filter(Boolean).join(", "))));
  }
  const how = () => h("p", { class: "soft" }, "Use one GTT sell order for each row, delivery, with both the target and the stop-loss (OCO). When one side sells, the other cancels itself. First cancel any older stop-loss order for that share, or the orders add up to more shares than you hold.");
  // The orders for one share: a row for each part, each with its target and the same stop-loss.
  function orderBox(r, title) {
    const { x } = r, open = openAims(r), rest = x.qty - open.reduce((t, a) => t + a.left, 0), rows = [...open.map(a => [a.left, a.price]), ...(rest > 0 ? [[rest, null]] : [])];
    const box = (id, text) => { const e = h("input", { type: "checkbox", checked: ticked(id), onchange: () => { tick(id, e.checked); draw(); } }); return h("label", { class: "tickbox" }, e, h("span", {}, text)); };
    return h("div", { class: "guard" }, h("h3", {}, title || `Sell orders in ${BROKER}`),
      h("table", { class: "gtt" }, h("thead", {}, h("tr", {}, ["Shares", "Target", "Stop-loss", "Profit"].map(t => h("th", { scope: "col" }, t)))),
        h("tbody", {}, rows.map(([n, t]) => h("tr", {}, h("td", {}, n), h("td", {}, t ? price(t) : "none", t && h("small", {}, "limit " + price(targetLimit(t, x.price)))), h("td", {}, price(x.stop), h("small", {}, "limit " + price(stopLimit(x.stop, x.price)))), h("td", { class: "gain" }, t ? rs(net(x, n, t), true) : "–"))))),
      h("p", { class: "soft" }, "The big price is the trigger. The limit is the lowest price you'll accept. Profit is after charges."),
      box(guardId(x), "The stop-loss is set"), open.some(a => !a.at) && box(aimId(x), "The profit targets are set"),
      open.length > 0 && h("p", { class: "center" }, h("button", { type: "button", class: "link", onclick: e => { document.querySelectorAll("dialog").forEach(d => d.contains(e.target) && d.close()); kit.keepOn(x, 0); } }, "No profit orders, let it run")));
  }
  // After recording: it's in the portfolio already, and this is the one thing left to do.
  function saved(sym, more_) {
    const x = st.desk.holds.find(y => y.sym === sym);
    const d = dialog(more_ ? `${sym} updated` : `${sym} is in your portfolio`, x?.stop != null ? [h("p", {}, more_ ? `Now change the sell orders in ${BROKER} to these:` : `Now place these sell orders in ${BROKER}. They limit a fall and book your profit, even when you aren't looking.`), how(), orderBox(holdNow(x), "Sell orders to place"), DDPI()] : h("p", {}, "The stop-loss price appears here in a few seconds."),
      h("div", { class: "row stick" }, button("See portfolio", () => { d.close(); show("holds"); }), button("Done", () => d.close(), "main")));
    d.classList.add("tall");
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
  const todo = rows => { const must = rows.filter(r => r.sell && !r.x.waiting), goals = rows.filter(r => crossed(r).length); return must.length + goals.length > 0 && h("ul", { class: "todo" }, must.map(r => h("li", {}, h("button", { type: "button", class: "act", onclick: () => sheet(r.x.sym) }, h("b", {}, r.x.sym), " ", r.hit ? `reached its stop at ${price(r.x.stop)}. Check in ${BROKER} that it sold.` : plain(r.x.say).replace(/^SELL/, "Sell").replace(/\.?$/, ".")))),
    goals.map(r => h("li", {}, h("button", { type: "button", class: "goal", onclick: () => askSheet(r.x.sym) }, h("b", {}, r.x.sym), ` crossed ${whichOnes(crossed(r))}. Did you book profit?`)))); };

  return { crossed, aims, holdNow, all, split, moneyBar, top, screen, show, holdings, sheet, saved, orders, funds, results, todo, bar, GUEST };
}

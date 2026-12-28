// The desk of someone who was invited. Everything they record stays in their own private record.
import { CLOUD } from "./config.js?v=2612281335";
import { Cloud } from "./cloud.js?v=2612281335";
import * as book from "./book.js?v=2612281335";
import { Trouble } from "./github.js?v=2612281335";
import { rs, price, pct, charge, india, inHours, dayName, when, listIsOld, readAmount, snap } from "./money.js?v=2612281335";
import { h, change } from "./draw.js?v=2612281335";

const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/;

export function guest(kit) {
  const { st, keep, draw, go, button, choice, dialog, tell, say, number, buySheet, sellSheet, F, side, ownKey } = kit;
  const me = { cloud: null, list: null, prices: {}, data: null, time: null, phase: "loading", trouble: "", busy: false, news: null };
  const acct = () => me.data[me.data.mode], practice = () => me.data.mode === "practice", costs = () => me.list.brokers[me.data.broker] || me.list.brokers.angelone;
  const close = s => { const c = me.prices[s]; return c ? { price: c.c.at(-1), prev: c.c.at(-2), day: c.d.at(-1), high: c.h.at(-1), low: c.l.at(-1) } : null; };

  // ---- opening ----
  async function start() {
    if (!CLOUD) { me.phase = "setup"; return draw(); }
    draw();
    me.cloud = new Cloud(CLOUD);
    await me.cloud.ready();
    if (!me.cloud.user) { me.phase = "out"; return draw(); }
    return load();
  }
  async function signIn() {
    me.trouble = "";
    try { if (!await me.cloud.signIn()) return; } catch (e) { me.trouble = e.message; return draw(); }
    me.phase = "loading"; draw();
    return load();
  }
  const mine = () => "books/" + me.cloud.user.uid;

  async function load(quiet = false) {
    if (me.busy) return;
    me.busy = true;
    try {
      const [list, rec] = await Promise.all([me.cloud.get("shared/list"), me.cloud.get(mine())]);
      if (!list) { me.phase = "nolist"; return; }
      if (ownKey() && !keep.get("side")) {                    // your own trades are on your own desk: open that side the first time
        const who = await isOwner();
        if (who) return side("own");
        if (who === false) keep.set("side", "practice");
      }
      if (list.value.version !== 1) throw new Trouble("other", "The engine sent something this page doesn't understand. Reload the page.");
      me.list = list.value;
      if (!rec) { me.phase = "agree"; return; }
      me.data = rec.value; me.time = rec.time;
      const before = JSON.stringify(me.data);
      if (keep.get("want")) { me.data.mode = keep.get("want"); keep.set("want", null); }
      await fetchPrices();
      settle();
      const today = india().day, v = me.data.visits;
      if (v.last !== today) me.data.visits = { prev: v.last, last: today };
      if (JSON.stringify(me.data) !== before) me.time = await me.cloud.set(mine(), me.data, me.time).catch(e => { if (e.kind === "conflict" || e.kind === "offline") return me.time; throw e; });
      me.phase = "in"; st.trouble = null; st.loadedAt = Date.now();
      show();
    } catch (e) {
      if (e.kind === "denied") { me.phase = "denied"; st.desk = null; }
      else if (e.kind === "signin") { me.phase = "out"; me.trouble = e.message; st.desk = null; }
      else if (st.desk) { me.busy = false; if (!quiet) kit.failed(e); return; }
      else { if (!(e instanceof Trouble)) console.error(e); me.phase = "stuck"; me.trouble = e instanceof Trouble ? e.message : "Something went wrong. Try again."; }
    } finally { me.busy = false; draw(); }
    if (me.phase === "in" && keep.get("open")) { keep.set("open", null); settings(); }
  }
  // Only the owner may read the guest list, so this answers "is this the owner?". No answer means the line dropped.
  const isOwner = () => me.cloud.list("invites").then(() => true, e => (e.kind === "denied" ? false : null));
  const accounts = () => [me.data.practice, me.data.real].filter(Boolean);
  async function fetchPrices(extra = []) {
    const want = new Set([...accounts().flatMap(a => [...a.holds, ...a.orders].map(x => x.sym)), ...me.data.watch, ...me.list.good.map(c => c.sym), ...me.list.cautions.map(c => c.sym), ...extra]);
    const need = [...want].filter(s => me.list.symbols.includes(s) && me.prices[s]?.d.at(-1) !== me.list.signals);
    await Promise.all(need.map(async s => { const d = await me.cloud.get("prices/" + s); if (d) me.prices[s] = d.value; }));
  }
  const settle = () => { for (const a of accounts()) book.catchUp(a, me.list, me.prices, costs()); };

  // The shape the shared screens read, made from the evening list and this person's record.
  function show() {
    const d = me.data, a = acct(), L = me.list, v = book.value(a), r = book.picks(L, a, d.risk, costs()), sold = new Set(a.orders.filter(o => o.do === "sell").map(o => o.sym));
    const quotes = {};
    for (const s of Object.keys(me.prices)) { const q = close(s); quotes[s] = { price: q.price, prev: q.prev, change: q.prev ? q.price / q.prev - 1 : null, day: q.day, today: false }; }
    st.market = { ...L.prices, made: L.made, today: false, quotes, indices: L.prices.indices.map(i => ({ ...i, today: false })), sectors: L.prices.sectors.map(i => ({ ...i, today: false })) };
    st.desk = {
      version: 1, made: L.made, signals: L.signals, market: L.market, money: { total: v.total, cash: a.cash, shares: v.shares, borrowed: 0, tied: waiting(a), reserve: L.rules.reserve },
      risk: { name: d.risk, per_trade: r.profile.per_trade, most: r.profile.most, weight: r.profile.weight, widest_stop: L.rules.widest_stop }, levels: L.levels, costs: costs(),
      picks: r.picks.map(snap), passed: r.passed.map(([x, why]) => [x, why, book.whyNot(x, why, L, a, d.risk, costs())]), cautions: L.cautions, near: L.near, funnel: L.funnel, notes: L.notes, odds: L.odds, past: [], paper: null, margins: {}, watch: d.watch, symbols: L.symbols, charts: me.prices,
      closed: a.closed, holds: a.holds.map(x => snap({
        sym: x.sym, qty: x.qty, entry: x.entry, price: x.price, stop: x.stop, opened: x.opened, days: x.days, borrowed: 0, costs: x.costs, raised: !practice() && x.stop > x.first_stop * 1.005, kept: x.kept || [], sold: a.closed.filter(t => t.sym === x.sym && t.opened === x.opened).reduce((n, t) => n + t.qty, 0),
        targets: L.rules.steps.map(m => x.entry + m * (x.entry - x.first_stop)), sell: !sold.has(x.sym) && !!(x.x || x.hit), reached: !sold.has(x.sym) && !!x.hit, waiting: sold.has(x.sym),
        say: sold.has(x.sym) ? "Your practice sale goes through at the next market open." : x.hit ? `Your stop-loss of ${price(x.stop)} was reached on ${dayName(x.hit)}. Check in your broker app that it sold.` : x.x ? `Sell ${inHours(india()) ? "today" : "at the next market open"}: ${L.rules.why[x.x]}.` : "Hold" })),
    };
    me.news = book.since(a, d.visits.prev);
  }

  // ---- what the buttons do ----
  async function change_(edit, extra = []) {
    if (me.busy) { say("One moment, the last change is still saving."); return false; }
    me.busy = true;
    const old = JSON.stringify(me.data);
    try {
      await fetchPrices(extra);
      const no = edit();
      if (no) { me.data = JSON.parse(old); tell("Nothing changed", [no]); return false; }
      me.time = await me.cloud.set(mine(), me.data, me.time);
      show();
      return true;
    } catch (e) {
      me.data = JSON.parse(old);
      if (!(e instanceof Trouble)) console.error(e);
      if (e.kind === "conflict") { me.busy = false; await load(); tell("Not saved", ["This was changed on another phone or tab a moment ago. I've loaded the latest. Please do that again."]); }
      else tell("Not saved", [e instanceof Trouble ? e.message : "Something went wrong, so nothing was saved. Try again."]);
      return false;
    } finally { me.busy = false; draw(); }
  }

  const waiting = a => a.orders.filter(o => o.do === "buy").reduce((t, o) => t + o.qty * o.limit, 0);
  function setCash(a, cash) {
    if (cash < waiting(a)) return `${rs(waiting(a))} is set aside for orders that are waiting. Cancel them first, or take out less.`;
    const total = book.value(a).shares + cash;
    if (total < 10000) return "The portfolio needs at least ₹10,000. Charges eat smaller amounts.";
    book.setTotal(a, total);
  }
  async function act(a) {
    const box = acct(), today = india().day;
    if (a.do === "find") {
      if (st.finding) return;
      st.finding = true; draw();
      document.querySelector(".scan")?.scrollIntoView({ block: "center" });
      const shown = new Promise(r => setTimeout(r, 1200));                 // long enough to see that something happened
      let ok = false;
      try {
        ok = await change_(() => {
          const no = a.add > 0 && setCash(box, box.cash + a.add);
          if (no) return no;
          me.data.risk = a.risk;
        });
        if (ok) await shown;
      } finally { st.finding = false; }
      if (ok) { st.qty = {}; st.form.add = ""; st.adding = false; }
      draw();
      if (ok) {
        document.getElementById("found")?.scrollIntoView({ block: "start" });
        const n = st.desk.picks.length;
        const total = rs(st.desk.money.total);
        say(n ? `Done. ${n} ${n === 1 ? "share fits" : "shares fit"} your ${total} portfolio at ${a.risk.replace("_", " ")} risk.` : `Done. Nothing on the list fits your ${total} portfolio right now.`);
      }
    } else if (a.do === "add") {
      if (await change_(() => setCash(box, box.cash + a.amount))) { st.form.add = ""; draw(); say("Your portfolio money is updated."); }
    } else if (a.do === "keep") {
      if (await change_(() => { const x = box.holds.find(y => y.sym === a.sym); if (x) x.kept = [1, 2, 3].filter(n => (x.kept || []).includes(n) || n <= (a.target || 3)); })) say(`Noted. You're keeping ${a.sym}.`);
    } else if (a.do === "watch" || a.do === "unwatch") {
      if (await change_(() => { me.data.watch = a.do === "watch" ? [...me.data.watch, a.sym] : me.data.watch.filter(x => x !== a.sym); }, [a.sym])) say(`${a.sym} is ${a.do === "watch" ? "on" : "off"} your watchlist.`);
    } else if (a.do === "bought") {
      const ok = await change_(() => {
        const c = me.list.good.find(x => x.sym === a.sym), now = close(a.sym), t = me.prices[a.sym]?.t.at(-1);
        if (!now) return `There are no prices for ${a.sym} yet, so it can't be followed.`;
        const stop = Math.min(c ? c.stop : now.price - (t || now.price * 0.6) * me.list.rules.stop_part, a.price * 0.97);
        const no = book.buy(box, costs(), { sym: a.sym, sector: c?.sector || "", qty: a.qty, price: a.price, stop: Math.max(stop, 0.05), day: today });
        if (no) return no;
        book.log(box, today, "bought", a.sym, `You bought ${a.qty} ${a.sym} at ${price(a.price)}.`);
        Object.assign(box.holds.at(-1), { price: now.price, ref: [now.day, now.price], x: me.prices[a.sym].x.at(-1) });
      }, [a.sym]);
      if (ok) { delete st.qty[a.sym]; draw(); F.saved(a.sym); }
    } else if (a.do === "sold") {
      let made;
      if (await change_(() => { made = book.sell(box, costs(), a.sym, a.qty, a.price, today, "you sold it"); book.log(box, today, "sold", a.sym, `You sold ${a.qty} ${a.sym} at ${price(a.price)}. Result ${rs(made, true)}.`); })) { tell("Sale recorded", [`${a.qty} ${a.sym} at ${price(a.price)}. Result after charges: ${rs(made, true)}.`, "Cancel the old stop-loss order for it in your broker app."]); }
    }
  }

  const nextFill = () => { const t = book.timing(); return t.how === "close" ? "at today's closing price" : "at the next market open"; };
  function practiceBuy(c, n) {
    const a = acct(), tied = a.orders.filter(o => o.do === "buy").reduce((t, o) => t + o.qty * o.limit, 0), need = n * c.limit;
    if (!(Number.isInteger(n) && n > 0)) return say("Enter at least 1 share.");
    if (need + tied + charge(costs(), "BUY", need) > a.cash) return tell("Not enough practice money", [`That could cost up to ${rs(need)}, and ${rs(Math.max(a.cash - tied, 0))} is free. Choose fewer shares.`]);
    const d = dialog(`Practice buy ${c.sym}`, h("p", {}, `${n} ${n === 1 ? "share" : "shares"}, ${nextFill()}, at ${price(c.limit)} or less. If it costs more than that, the order is cancelled.`), h("p", { class: "soft" }, `The stop-loss at ${price(c.stop)} is placed for you. No real money is used. The result shows after the evening update.`),
      h("div", { class: "row" }, button("Cancel", () => d.close()), button("Place practice order", async () => {
        d.close();
        if (await change_(() => { a.orders.push({ id: a.next++, do: "buy", sym: c.sym, sector: c.sector || "", qty: n, limit: c.limit, stop: c.stop, ...book.timing() }); })) { document.querySelector("dialog")?.close(); F.show("orders"); say(`Practice order placed for ${n} ${c.sym}.`); }
      }, "main")));
  }
  function practiceSell(x, qty = x.qty) {
    const d = dialog(`Practice sell ${x.sym}`, h("p", {}, `${qty === x.qty ? "All " : ""}${qty} ${qty === 1 ? "share" : "shares"}, ${nextFill()}.`), h("div", { class: "row" }, button("Cancel", () => d.close()), button("Place practice order", async () => {
      d.close();
      if (await change_(() => { acct().orders.push({ id: acct().next++, do: "sell", sym: x.sym, qty, ...book.timing() }); })) say(`Practice sale placed for ${x.sym}.`);
    }, "main")));
  }
  const cancel = o => change_(() => { acct().orders = acct().orders.filter(x => x.id !== o.id); }).then(ok => ok && say(`Order for ${o.sym} cancelled.`));

  // ---- pieces the shared screens ask for ----
  const which = () => choice("mode", [["practice", "Practice money"], ["real", "Real trades"]], me.data.mode, v => (v === "real" ? toReal() : swap(v)), "Account", true);
  async function toReal() {
    if (ownKey() || !me.data.real) {
      draw();
      if (await isOwner()) {
        if (ownKey()) return side("own");
        const d = dialog("Your real trades", h("p", {}, "You record these on your own desk. This browser needs your key for it once. Open your own desk, paste the key there, then come back to this page."),
          h("div", { class: "row" }, button("Not now", () => d.close()), h("a", { class: "btn main", href: "../" }, "Open my own desk")));
        return;
      }
    }
    return me.data.real ? swap("real") : goReal();
  }
  async function swap(v) { if (await change_(() => { me.data.mode = v; })) { st.qty = {}; st.form.add = ""; draw(); } }
  function goReal() {
    const amount = number("Total money for shares", "", { inputmode: "numeric", placeholder: "50,000" }), ok = h("input", { type: "checkbox", id: "sure" }), bad = h("p", { class: "bad", role: "alert" }), o = me.list.odds.recent;
    const d = dialog("Track real trades", h("p", {}, `You buy and sell in your own broker app, then record it here. Since 2025 only ${pct(o.win, 0, false)} of this rule's signals made money, so practise first if you're new.`), amount.box,
      h("label", { class: "tickbox" }, ok, h("span", {}, "I can afford to lose part of this money, and each trade is my own decision.")), bad,
      h("div", { class: "row" }, button("Not now", () => d.close()), button("Start", async () => {
        const v = readAmount(amount.input.value);
        bad.textContent = !(v >= 10000) ? "Enter at least ₹10,000. Charges eat smaller amounts." : v > 1e7 ? "Enter less than ₹1 crore." : !ok.checked ? "Tick the box to go on." : "";
        if (bad.textContent) return;
        d.close();
        if (await change_(() => { me.data.real = book.open("real", v, me.list.signals); me.data.mode = "real"; })) { st.qty = {}; st.form.add = ""; draw(); }
      }, "main")));
  }
  function word(c, { oldList, open }) {
    if (oldList) return "Old list";
    return `${open ? "Buy today" : "Buy when the market opens"}, only at ${price(c.limit)} or less`;
  }
  const buyButton = (c, n, now) => (practice() ? button("Practice buy", () => practiceBuy(c, Math.floor(Number(n()))), "main") : button("I bought it", () => buySheet({ sym: c.sym, qty: n(), price: now, stop: c.stop }), "main"));
  function sellButton(x, sell) {
    if (!practice()) return button("I sold it", () => sellSheet(x), sell ? "main" : "");
    const o = acct().orders.find(y => y.do === "sell" && y.sym === x.sym);
    return o ? button("Cancel the sale", () => { document.querySelector("dialog")?.close(); cancel(o); }) : button("Practice sell", () => practiceSell(x), sell ? "main" : "");
  }

  // The answer to "did you book profit?"
  const bookPart = (x, n, p, done) => (practice() ? button(`Practice sell ${n}`, () => { done?.(); practiceSell(x, n); }, "main") : button("Yes, I sold", () => { done?.(); sellSheet(x, { qty: n, price: p }); }, "main"));

  // ---- Portfolio ----
  const SIDE = { buy: "bought", sell: "sold" }, DID = { bought: "bought", sold: "sold", stop: "sold" };
  function orders(a) {
    const wait = a.orders.map(o => ({ at: o.placed || india().day, time: "", state: "waiting", do: SIDE[o.do], title: o.sym, line: o.do === "buy" ? `${o.qty} × ${price(o.limit)} or less, ${o.how === "close" ? `at the close on ${dayName(o.from)}` : "at the next market open"}` : `${o.qty}, ${o.how === "close" ? `at the close on ${dayName(o.from)}` : "at the next market open"}`, act: [button("Cancel", () => cancel(o))] }));
    const done = [...a.events].reverse().map(e => ({ at: e.day, time: "", state: "saved", word: DID[e.kind] ? "Done" : e.kind === "missed" ? "Not filled" : "Note", do: DID[e.kind] || "note", title: e.sym || "", line: e.text }));
    return [...wait, ...done];
  }
  function view() {
    const d = st.desk, a = acct(), v = book.value(a), now = F.all(), n = me.news, record = !practice() && button("Record a purchase", () => buySheet(null), "small"), before = v.total / (1 + v.gain), quiet = n.day === dayName(india().day) || (!n.events.length && n.change == null);
    return F.screen({
      top: [F.top({ lead: which(), value: v.total, today: v.total - v.total / (1 + v.day), day: a.hist.length > 1 && dayName(me.list.signals), result: v.total - before, base: `Since ${dayName(a.started)}`, basis: before }), F.todo(now),
        !quiet && h("p", { class: "since" }, `Since ${n.day}: `, n.change != null && ["your account moved ", change(n.change, 1), ". "], n.events.length > 0 && h("button", { type: "button", class: "link", onclick: () => F.show("orders") }, `${n.events.length} ${n.events.length === 1 ? "update" : "updates"}`))],
      counts: { holds: d.holds.length, orders: a.orders.length },
      panels: {
        holds: () => F.holdings(now, { add: record, empty: h("div", { class: "empty" }, h("p", {}, a.orders.length ? "Your order is waiting for the market. It moves here once it's bought." : practice() ? "No shares yet. Pick one from the buy list and place a practice order." : "No shares yet. Buy one in your broker app, then record it here."),
          h("div", { class: "row" }, !practice() && button("Record a purchase", () => buySheet(null)), a.orders.length > 0 && button("See the order", () => F.show("orders")), button("Find trades", () => go("find"), "main"))) }),
        orders: () => F.orders(orders(a), record && h("div", { class: "tools" }, h("p", { class: "soft" }, "What you've recorded here"), record)),
        funds: () => F.funds({ paid: before, result: v.total - before }),
        results: () => F.results({ line: book.versus(a, me.list.index), closed: a.closed, extra: h("p", { class: "soft gap" }, "This shows what a tested rule says. It isn't personal advice, and past results don't promise future ones.") }),
      },
    });
  }
  const status = () => (me.busy ? "Loading…" : `Closing prices from ${dayName(me.list.signals)}`);

  // ---- before the desk opens ----
  function door() {
    const page = (...x) => h("main", { class: "lock" }, h("h1", {}, "Trade desk"), x), bad = me.trouble && h("p", { class: "bad", role: "alert" }, me.trouble), who = me.cloud?.user?.email;
    const out = button("Use another account", async () => { keep.set("side", null); await me.cloud.signOut(); me.phase = "out"; me.trouble = ""; draw(); });
    if (me.phase === "loading") return h("p", { class: "boot" }, "Opening your desk…");
    if (me.phase === "setup") return page(h("p", {}, "Sign-in for friends and family isn't switched on yet."), h("p", { class: "soft" }, "Is this your site? ", h("a", { href: "../setup/" }, "Finish the setup"), " or ", h("a", { href: "../" }, "open your own desk"), "."));
    if (me.phase === "denied") return page(h("p", {}, "You're signed in, but this email hasn't been invited yet:"), h("p", { class: "code" }, who), h("p", {}, "Send it to the person who shared this page. Once they've added it, try again."), h("div", { class: "row" }, button("Try again", () => { me.phase = "loading"; draw(); load(); }, "main"), out));
    if (me.phase === "nolist") return page(h("p", {}, "You're in. The engine hasn't sent its first list yet. It arrives around 10 pm on trading days."), h("div", { class: "row" }, button("Try again", () => { me.phase = "loading"; draw(); load(); }, "main"), out));
    if (me.phase === "stuck") return page(bad, h("div", { class: "row" }, button("Try again", () => { me.phase = "loading"; me.trouble = ""; draw(); load(); }, "main"), who && out));
    if (me.phase === "agree") return agree(page);
    return page(h("p", {}, "Your own dashboard for a tested share-trading rule on the NSE. Start with practice money, see when to buy and sell, and watch how you're doing."), bad,
      h("div", { class: "row" }, button("Sign in with Google", signIn, "main tall")), h("p", { class: "soft" }, "Only people who were invited can come in."));
  }
  function agree(page) {
    const amount = number("Practice money to start with", "50,000", { inputmode: "numeric" }), ok = h("input", { type: "checkbox", id: "agree" }), bad = h("p", { class: "bad", role: "alert" }), o = me.list.odds;
    const begin = button("Start practising", async () => {
      const v = readAmount(amount.input.value);
      bad.textContent = !(v >= 10000) ? "Enter at least ₹10,000. Charges eat smaller amounts." : v > 1e7 ? "Enter less than ₹1 crore." : !ok.checked ? "Tick the box to go on." : "";
      if (bad.textContent) return;
      begin.disabled = true;
      const today = india().day, data = { v: 1, agreed: today, mode: "practice", risk: "medium", broker: "angelone", watch: [], visits: { prev: today, last: today }, practice: book.open("practice", v, me.list.signals), real: null };
      try { me.time = await me.cloud.set(mine(), data, null); } catch (e) { if (e.kind !== "conflict") { bad.textContent = e.message; begin.disabled = false; return; } }
      me.phase = "loading"; draw(); load();
    }, "main tall");
    return page(h("p", {}, `Hello${me.cloud.user.displayName ? ", " + me.cloud.user.displayName.split(" ")[0] : ""}. Before you start:`),
      h("ul", { class: "points" }, h("li", {}, "The buy list comes from a fixed rule, the same for everyone. It isn't advice for you, and nobody here is a SEBI-registered adviser."),
        h("li", {}, `Most trades lose. Since 2012, ${pct(o.all.win, 0, false)} of signals made money. Since 2025, ${pct(o.recent.win, 0, false)}.`), h("li", {}, "You place any real order yourself, in your own broker app.")),
      h("p", { class: "soft" }, "Other guests can't see your trades. The person who invited you runs this site and can look up your record if needed."),
      amount.box, h("label", { class: "tickbox" }, ok, h("span", {}, "I'm 18 or older. I've read this, my decisions are my own, and I know I can lose money.")), bad, begin);
  }

  // ---- settings, and the owner's guest list ----
  function settings() {
    const k = keep.get("theme") || "auto", people = h("div", {});
    const d = dialog("Settings", choice("theme", [["auto", "Same as phone"], ["light", "Light"], ["dark", "Dark"]], k, v => { keep.set("theme", v); kit.theme(v); }, "Colours"),
      choice("broker", [["angelone", "Angel One"], ["zerodha", "Zerodha"]], me.data.broker, v => change_(() => { me.data.broker = v; }), "Charges like"), h("p", { class: "soft" }, "Used to work out charges. Pick the closer one if you use another broker."), people,
      h("p", {}, "Signed in as ", h("b", {}, me.cloud.user.email), "."),
      h("div", { class: "row" }, button("Sign out", async () => { d.close(); keep.set("side", null); await me.cloud.signOut(); st.desk = null; me.phase = "out"; me.prices = {}; draw(); }), button(`Restart ${practice() ? "practice" : "real"} account`, () => { d.close(); restart(); }), button("Delete everything I saved", () => { d.close(); wipe(); })),
      h("div", { class: "row" }, button("Done", () => d.close(), "main")));
    me.cloud.list("invites").then(l => people.replaceChildren(guests(l))).catch(() => {});      // only the owner is allowed to read this
  }
  function guests(list) {
    const box = h("div", { class: "guests" }), input = h("input", { type: "email", autocomplete: "off", autocapitalize: "off", placeholder: "name@gmail.com" }), bad = h("p", { class: "bad", role: "alert" }), link = new URL("./", location.href).href.split("#")[0];
    const paint = () => box.replaceChildren(h("h3", {}, "People you invited"), list.length ? h("ul", { class: "quotes" }, [...list].sort().map(e => h("li", {}, h("span", { class: "name" }, e), button("Remove", async () => {
      try { await me.cloud.remove("invites/" + e); list = list.filter(x => x !== e); paint(); say(`${e} can't open the desk any more.`); } catch (x) { bad.textContent = x.message; }
    })))) : h("p", { class: "soft" }, "Nobody yet. Add the Google email each person uses."),
      h("form", { novalidate: true, onsubmit: async ev => {
        ev.preventDefault();
        const e = input.value.trim().toLowerCase();
        bad.textContent = !EMAIL.test(e) ? "Enter a full email address." : list.includes(e) ? "They're already invited." : list.length >= 25 ? "Twenty-five is the most. This is meant for a small private group." : "";
        if (bad.textContent) return;
        try { await me.cloud.set("invites/" + e, { added: india().day }); list = [...list, e]; input.value = ""; paint(); say(`${e} can sign in now. Send them the link.`); } catch (x) { bad.textContent = x.message; }
      } }, h("label", { class: "field" }, h("span", {}, "Add someone"), input), bad, h("div", { class: "row" }, h("button", { type: "submit", class: "btn main" }, "Invite"), button("Send the link", async () => {
        const text = "Here's the trade desk. Sign in with the Google email you gave me.";
        try { if (navigator.share) await navigator.share({ title: "Trade desk", text, url: link }); else { await navigator.clipboard.writeText(link); say("Link copied."); } } catch { /* closed the share menu */ }
      }))), h("p", { class: "soft" }, "Keep it free. Charging for buy and sell calls, even through gifts or a share of profits, needs SEBI registration."));
    paint();
    return box;
  }
  function restart() {
    const amount = number("Start again with", Math.round(book.value(acct()).total).toLocaleString("en-IN"), { inputmode: "numeric" }), bad = h("p", { class: "bad", role: "alert" }), kind = me.data.mode;
    const d = dialog(`Restart your ${kind} account?`, h("p", {}, "This clears its shares, orders, results and chart. It can't be undone."), amount.box, bad, h("div", { class: "row" }, button("Keep it", () => d.close()), button("Clear and restart", async () => {
      const v = readAmount(amount.input.value);
      if (!(v >= 10000 && v <= 1e7)) { bad.textContent = "Enter between ₹10,000 and ₹1 crore."; return; }
      d.close();
      if (await change_(() => { me.data[kind] = book.open(kind, v, me.list.signals); })) { st.qty = {}; st.form.add = ""; draw(); }
    }, "main")));
  }
  function wipe() {
    const d = dialog("Delete everything you saved?", h("p", {}, "This deletes both accounts, your watchlist and your results from the site, then signs you out. It can't be undone."), h("div", { class: "row" }, button("Keep it", () => d.close()), button("Delete everything", async () => {
      d.close();
      try { await me.cloud.remove(mine()); await me.cloud.signOut(); } catch (e) { return tell("Not deleted", [e.message]); }
      for (const k of ["form", "times"]) keep.set(k, null);
      me.data = null; st.desk = null; me.phase = "out"; me.trouble = ""; draw();
      say("Everything you saved was deleted.");
    }, "main")));
  }
  const refresh = quiet => (me.phase === "in" ? load(quiet) : undefined);
  return { start, door, act, view, which, word, buyButton, sellButton, book: bookPart, settings, status, refresh, wantsGuard: () => !practice() };
}

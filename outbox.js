// What you record shows at once. It is sent in the background and ticked off when your record has it.
// Each item carries a ticket, and the engine acts on a ticket only once, so sending it again is always safe.
import { charge, india, snap } from "./money.js?v=2612281335";

const PLAN = { btst: " btst", week: " 1 week", short: " 10-15 days", long: " 15-30 days", rule: "" };
export const words = a =>
  a.do === "find" ? `find${a.add > 0 ? " add " + a.add : ""} ${a.risk.replace("_", " ")}${a.pay === "later" ? " pay later" : ""}${PLAN[a.hold] || ""}`
  : a.do === "add" ? (a.amount > 0 ? `add ${a.amount}` : `take out ${-a.amount}`)
  : a.do === "bought" ? `bought ${a.sym} ${a.qty} ${a.price}${a.times ? ` pay later ${a.times}x` : ""}${PLAN[a.hold] || ""}`
  : a.do === "keep" ? `keep ${a.sym} ${a.target || "all"}`
  : a.do === "plan" ? `plan ${a.sym}${PLAN[a.hold] || " until it weakens"}`
  : a.do === "sold" || a.do === "fix" ? `${a.do} ${a.sym} ${a.qty} ${a.price}` : `${a.do} ${a.sym}`;

const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const moved = (d, cash, more = {}) => ({ ...d.money, cash: d.money.cash + cash, total: d.money.total + cash, ...more });

// The desk as it will be once this is saved. The engine's own sums replace it a few seconds later.
export function apply(d, a, at = Date.now()) {
  const k = d.costs, old = d.holds.find(h => h.sym === a.sym), rest = d.holds.filter(h => h !== old), day = india(at).day, buyFee = v => charge(k, "BUY", v);
  if (a.do === "add") return { ...d, money: moved(d, a.amount, { paid_in: (d.money.paid_in ?? d.money.total) + a.amount }) };
  if (a.do === "watch") return { ...d, watch: [...d.watch.filter(x => x !== a.sym), a.sym] };
  if (a.do === "unwatch") return { ...d, watch: d.watch.filter(x => x !== a.sym) };
  if (a.do === "bought") {
    const v = a.qty * a.price, lent = a.times ? v * (1 - 1 / a.times) : 0, fee = buyFee(v) + (lent ? k.pledge * (1 + k.gst) : 0), kind = d.kinds?.[a.hold];
    const money = moved(d, lent - v - fee, { borrowed: (d.money.borrowed || 0) + lent });
    if (old) {
      const qty = old.qty + a.qty;
      return { ...d, money, holds: d.holds.map(h => (h !== old ? h : { ...h, qty, entry: r2((h.qty * h.entry + v) / qty), costs: h.costs + fee, borrowed: h.borrowed + lent, pending: true })) };
    }
    const stop = a.stop ? r2(Math.min(a.stop, a.price * 0.97)) : null;
    return { ...d, money, holds: [...d.holds, { sym: a.sym, qty: a.qty, entry: a.price, price: a.price, stop, say: "Hold", sell: false, opened: day, days: 0, raised: false, borrowed: lent, costs: fee, hold: kind?.days || 0, plan: kind?.days ? kind.label : "",
      targets: stop ? (kind?.reach || [0.5, 1, 2]).map(m => r2(a.price + m * (a.price - stop))) : [], since: new Date(at + 5.5 * 3600e3).toISOString().slice(0, 19) + "+05:30", sold: 0, kept: [], pending: true }] };
  }
  if (!old) return d;
  const change = more => ({ ...d, holds: d.holds.map(h => (h === old ? { ...h, ...more } : h)) });
  if (a.do === "keep") return change({ kept: [1, 2, 3].filter(n => (old.kept || []).includes(n) || n <= (a.target || 3)) });
  if (a.do === "plan") {
    const K = d.kinds || {}, was = Object.values(K).find(x => x.days && x.days === old.hold) || K.rule, now = K[a.hold], risk = was && old.targets?.length ? (old.targets[0] - old.entry) / was.reach[0] : 0;
    return now && risk ? change({ hold: now.days, plan: now.days ? now.label : "", kept: [], targets: now.reach.map(m => r2(old.entry + m * risk)) }) : d;
  }
  if (a.do === "sold") {
    const n = Math.min(a.qty, old.qty), part = n / old.qty, fee = charge(k, "SELL", n * a.price) + (old.borrowed > 0 ? k.pledge * (1 + k.gst) : 0), lent = old.borrowed * part;
    const pnl = r2(n * (a.price - old.entry) - old.costs * part - fee), left = { ...old, qty: old.qty - n, sold: (old.sold || 0) + n, costs: old.costs * (1 - part), borrowed: old.borrowed - lent, pending: true };
    return { ...d, money: moved(d, n * a.price - fee - lent, { borrowed: (d.money.borrowed || 0) - lent }), holds: n === old.qty ? rest : d.holds.map(h => (h === old ? left : h)),
      closed: [...d.closed, { sym: a.sym, qty: n, entry: old.entry, exit: a.price, pnl, opened: old.opened, closed: day }] };
  }
  const was = old.qty * old.entry;
  if (a.do === "remove") return { ...d, money: moved(d, was + old.costs - old.borrowed, { borrowed: (d.money.borrowed || 0) - old.borrowed }), holds: rest };
  if (a.do === "fix") {
    const now = a.qty * a.price, costs = old.costs - buyFee(was) + buyFee(now), lent = old.borrowed * now / was;
    return { ...d, money: moved(d, was + old.costs - old.borrowed - (now + costs - lent), { borrowed: (d.money.borrowed || 0) - old.borrowed + lent }), holds: d.holds.map(h => (h !== old ? h : { ...h, qty: a.qty, entry: a.price, costs, borrowed: lent, stop: h.stop && r2(Math.min(h.stop, a.price * 0.97)), pending: true })) };
  }
  return d;
}

// The last scan, what you own, and what is still on its way, as one desk.
export function compose(scan, own, items) {
  if (!scan) return null;
  let d = { orders: [], ...scan };
  if (own) d = { ...d, money: { ...scan.money, ...own.money }, holds: own.holds, watch: own.watch, margins: own.margins, closed: own.closed, history: own.history, orders: own.orders };
  const have = new Set(d.orders.map(o => o.ticket));
  for (const x of items) if (x.state !== "failed" && !have.has(x.ticket)) d = apply(d, x.a, x.at);
  const list = k => (d[k] ? { [k]: d[k].map(snap) } : {});
  return { ...d, ...list("holds"), ...list("picks"), ...list("bigger"), ...list("ready") };
}

const nap = ms => new Promise(r => setTimeout(r, ms));
export class Outbox {
  // on: { gh() → connection or null, save(items), changed(), own(file), done(item, order), failed(item) }
  constructor(items, on, pace = 3000) { this.items = (items || []).filter(x => x?.ticket && x.a); this.on = on; this.pace = pace; this.running = false; }
  get open() { return this.items.filter(x => x.state === "saving"); }
  get failed() { return this.items.filter(x => x.state === "failed"); }
  keep() { this.on.save(this.items.length ? this.items : null); }

  add(a) {
    const x = { ticket: "w" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), a, text: words(a), at: Date.now(), state: "saving", sent: 0, tries: 0 };
    this.items.push(x); this.keep(); this.on.changed(); this.pump();
    return x;
  }
  again(ticket) { const x = this.items.find(i => i.ticket === ticket); if (x) { Object.assign(x, { state: "saving", sent: 0, tries: 0, why: "" }); this.keep(); this.on.changed(); this.pump(); } }
  drop(ticket) { this.items = this.items.filter(i => i.ticket !== ticket); this.keep(); this.on.changed(); }
  async idle() { while (this.open.length) await nap(300); }

  // A new copy of the record arrived: tick off what it contains. A saved item is kept for two minutes more,
  // so an older copy of the file can never make a purchase vanish from the screen.
  seen(own) {
    for (const x of this.items) {
      const o = x.state !== "saved" && own.orders?.find(o => o.ticket === x.ticket);
      if (!o) continue;
      x.state = "saved"; x.savedAt = Date.now();
      if (!o.ok) x.refused = true;
      this.on.done(x, o);
    }
    this.items = this.items.filter(x => !(x.state === "saved" && (x.refused || Date.now() - x.savedAt > 120000)));
    this.keep();
  }

  async pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.open.length && this.on.gh()) {
        const gh = this.on.gh();
        for (const x of this.open.filter(x => !x.sent)) {
          try { await gh.record(x.text, x.ticket); x.sent = Date.now(); x.tries++; }
          catch (e) {
            if (e.kind !== "offline") { x.state = "failed"; x.why = e.message; this.keep(); this.on.failed(x, e); }
            else if (++x.tries >= 40) { x.state = "failed"; x.why = "There was no connection for too long."; this.keep(); this.on.failed(x, e); }
          }
          this.keep();
        }
        if (!this.open.length) break;
        await nap(this.pace);
        const own = await gh.portfolio().catch(() => null);
        if (gh !== this.on.gh()) break;
        if (own) { this.on.own(own); this.seen(own); this.on.changed(); }
        for (const x of this.open.filter(x => x.sent && Date.now() - x.sent > 90000)) {          // it usually takes 20 seconds
          const run = (await gh.runs("record.yml").catch(() => [])).find(r => (r.display_title || "").endsWith("#" + x.ticket));
          if (run && run.status !== "completed" && Date.now() - x.sent < 600000) continue;
          if (x.tries >= 3) { x.state = "failed"; x.why = "GitHub didn't save it after three tries."; x.link = run?.html_url; this.keep(); this.on.failed(x); }
          else x.sent = 0;                                                                        // send it again: the ticket stops it counting twice
        }
      }
    } finally { this.running = false; }
    this.on.changed();
  }
}

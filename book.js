// One person's money: what to buy, what is held, and how it's going. Pure sums, no screen and no internet.
// The rules are the engine's own (risk.py, desk.py, fills.py). Tests run both on the same days and compare.
import { charge, india, dayName, price as money, rs, pct } from "./money.js?v=2612281041";

const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
export const YEAR = 252;

// ---- how much may be bought ------------------------------------------------------------------
export function profile(level, total, reserve) {
  const n = Math.max(3, Math.min(level.most, Math.floor(total * level.exposure / 10000)));
  const k = n >= level.most ? 1 : level.most / n;
  return { ...level, most: n >= level.most ? level.most : n, weight: 1, per_trade: k === 1 ? level.per_trade : Math.min(level.per_trade * k, 0.045), exposure: Math.min(level.exposure, 1 - reserve) };
}

export function size({ total, fall, cash, invested, open, price, stop, p, day = 0, month = 0, regime = 1, turnover = 0, least = 0 }) {
  if (!(price > 0 && stop > 0 && stop < price)) return [0, "bad stop"];
  if (!(total > 0)) return [0, "no money recorded"];
  let scale = 1;
  for (const [at, mult] of p.brake) if (fall >= at) scale = mult;
  if (scale === 0) return [0, "paused: your account has fallen to its limit"];
  if (day <= -p.day) return [0, "paused for today: daily loss limit"];
  if (month <= -p.month) return [0, "paused this month: monthly loss limit"];
  if (open >= p.most) return [0, "you already hold enough shares"];
  scale *= regime;
  if (scale <= 0) return [0, "market filter is off"];
  let q = Math.min(total * p.per_trade * scale / (price - stop), total * p.weight * scale / price, (total * p.exposure * regime - invested) / price, cash * 0.99 / price);
  if (turnover) q = Math.min(q, 0.01 * turnover / price);
  q = Math.floor(Math.max(q, 0));
  if (q === 0) return [0, "too small for one share"];
  if (q * price < least) return [0, "below minimum order size, charges would eat it"];
  return [q, "ok"];
}

export function picks(list, acct, risk, k) {
  const v = value(acct), total = v.total, R = list.rules, p = profile(list.levels[risk], total, R.reserve);
  const waiting = acct.orders.filter(o => o.do === "buy"), have = new Set([...acct.holds, ...waiting].map(x => x.sym));
  const held = waiting.reduce((a, o) => a + o.qty * o.limit, 0);
  let spend = Math.max(acct.cash - held * 1.002 - R.reserve * total, 0), invested = v.shares + held, open = have.size;
  const sectors = {}, out = [], passed = [];
  for (const h of [...acct.holds, ...waiting]) { const s = h.sector || h.sym; sectors[s] = (sectors[s] || 0) + 1; }
  for (const c of list.good) {
    if (have.has(c.sym)) continue;
    const [q, why] = size({ total, fall: v.fall, cash: spend * c.price / (c.limit * 1.003), invested, open, price: c.price, stop: c.stop, p, day: v.day, month: v.month, regime: list.market.regime, turnover: c.turnover, least: R.min_order });
    if (!q) { passed.push([c.sym, why]); continue; }
    if (c.sector && (sectors[c.sector] || 0) >= R.sector_most) { passed.push([c.sym, `already ${R.sector_most} from ${c.sector}, kept out for spread`]); continue; }
    out.push({ ...c, qty: q, safe: Math.floor(total * p.per_trade / (c.price - c.stop)), state: "open", news: [] });
    spend -= q * c.limit * 1.002; invested += q * c.price; open++;
    sectors[c.sector || c.sym] = (sectors[c.sector || c.sym] || 0) + 1;
  }
  return { picks: out, passed, profile: p };
}

// Why a share that passed the checks isn't bought, in this person's own numbers.
export function whyNot(sym, why, list, acct, risk, k) {
  const c = list.good.find(x => x.sym === sym), total = value(acct).total, p = profile(list.levels[risk], total, list.rules.reserve), name = risk.replace("_", " ");
  if (!c) return null;
  if (why !== "too small for one share") return { price: c.price };
  const free = Math.max(acct.cash - acct.orders.filter(o => o.do === "buy").reduce((t, o) => t + o.qty * o.limit, 0) - list.rules.reserve * total, 0), lose = total * p.per_trade, drop = c.price - c.stop, lines = [`One share costs about ${rs(c.price)}, and you can't buy part of a share.`];
  if (free < c.price) lines.push(`Your balance to trade is ${rs(free)}.`);
  else if (lose < drop) lines.push(`It could lose ${rs(drop)} at its stop-loss. With ${rs(total)} at ${name} risk, one trade may lose about ${rs(lose)}.`);
  else lines.push("Your other shares and orders leave too little free money for it.");
  for (let t = Math.ceil((total + 1) / 5000) * 5000; t <= 1000000; t += 5000) {
    const a = JSON.parse(JSON.stringify(acct));
    setTotal(a, t);
    if (picks(list, a, risk, k).picks.some(x => x.sym === sym)) { lines.push(`It would fit a total of about ${rs(t)} at this risk. That's not a reason to add money or raise the risk. Skipping it is fine.`); break; }
  }
  return { price: c.price, lines };
}

// ---- the account -----------------------------------------------------------------------------
export function open(kind, total, day) {
  return { kind, started: day, last: day, cash: total, units: total / 100, holds: [], orders: [], closed: [], hist: [[day, r2(total), 100]], events: [], next: 1 };
}
export function value(a) {
  const shares = a.holds.reduce((s, h) => s + h.qty * h.price, 0), total = a.cash + shares, nav = a.units > 0 ? total / a.units : 0;
  const H = a.hist, prev = H.length > 1 ? H[H.length - 2][2] : nav, last = H[H.length - 1];
  const before = [...H].reverse().find(x => x[0].slice(0, 7) < last[0].slice(0, 7)), start = before ? before[2] : H[0][2];
  const peak = Math.max(...H.slice(-YEAR).map(x => x[2]));
  return { total, shares, nav, gain: nav / 100 - 1, fall: peak > 0 ? Math.max(1 - last[2] / peak, 0) : 0, day: prev > 0 ? last[2] / prev - 1 : 0, month: start > 0 ? last[2] / start - 1 : 0 };
}
// Money added or taken out changes the units, not the result.
export function setTotal(a, total) {
  const v = value(a), cash = Math.max(total - v.shares, 0);
  if (Math.abs(cash - a.cash) < 0.5) return;
  const nav = v.nav > 0 ? v.nav : 100;
  a.units += (cash - a.cash) / nav;
  a.cash = cash;
  if (!(a.units > 0)) a.units = (a.cash + v.shares) / nav;
  const last = a.hist[a.hist.length - 1];
  last[1] = r2(a.cash + v.shares);
}

export const log = (a, day, kind, sym, text) => note(a, day, kind, sym, text);
const note = (a, day, kind, sym, text) => { a.events.push({ day, kind, sym, text }); if (a.events.length > 120) a.events.splice(0, a.events.length - 120); };

export function buy(a, k, { sym, sector = "", qty, price, stop, day, limitCash = true }) {
  const fee = charge(k, "BUY", qty * price);
  if (limitCash && qty * price + fee > a.cash * 1.02) return `That needs ${rs(qty * price + fee)} but only ${rs(a.cash)} is free. Nothing was recorded. If you added money, add it under Funds first.`;
  a.cash -= qty * price + fee;
  a.holds.push({ sym, sector, qty, entry: price, stop: r2(stop), first_stop: r2(stop), told: r2(stop), price, high: price, opened: day, days: 0, costs: fee, x: 0, hit: "" });
  return "";
}
export function sell(a, k, sym, qty, price, day, why) {
  const h = a.holds.find(x => x.sym === sym), n = Math.min(qty, h.qty), part = n / h.qty, fee = charge(k, "SELL", n * price), cost = h.costs * part + fee, pnl = n * (price - h.entry) - cost;
  a.cash += n * price - fee;
  a.closed.push({ sym, qty: n, entry: r2(h.entry), exit: r2(price), pnl: r2(pnl), charges: r2(cost), opened: h.opened, closed: day, why });
  if (n === h.qty) a.holds.splice(a.holds.indexOf(h), 1);
  else { h.qty -= n; h.costs *= 1 - part; }
  return pnl;
}

// When a practice order fills: before 9:15 at that day's open, during the day at its close, later at the next open.
export function timing(now = Date.now()) {
  const t = india(now), work = t.weekday > 0 && t.weekday < 6;
  if (work && t.min < 555) return { from: t.day, how: "open" };
  if (work && t.min < 930) return { from: t.day, how: "close" };
  return { from: new Date(Date.parse(t.day) + 86400e3).toISOString().slice(0, 10), how: "open" };
}

// ---- bring the account up to the latest evening ------------------------------------------------
// prices: {sym: {d,o,h,l,c,x,t}}. Practice orders and stops fill here. A real account is only valued.
export function catchUp(a, list, prices, k) {
  const R = list.rules, practice = a.kind === "practice", at = {};
  for (const [s, c] of Object.entries(prices)) at[s] = new Map(c.d.map((d, i) => [d, i]));
  const bar = (s, d) => { const i = at[s]?.get(d), c = prices[s]; return i == null || c.c[i] == null ? null : { o: c.o[i] ?? c.c[i], h: c.h[i] ?? c.c[i], l: c.l[i] ?? c.c[i], c: c.c[i], x: c.x[i], t: c.t[i], pc: i ? c.c[i - 1] : null }; };
  // a split or bonus since last time rewrites old prices: move the holding with it
  for (const h of a.holds) {
    const i = h.ref ? at[h.sym]?.get(h.ref[0]) : null, now = i == null ? null : prices[h.sym].c[i];
    if (!now || Math.abs(now / h.ref[1] - 1) < 0.04) continue;
    const m = now / h.ref[1], q = Math.max(Math.round(h.qty / m), 1);
    Object.assign(h, { entry: h.entry * h.qty / q, stop: r2(h.stop * m), first_stop: r2(h.first_stop * m), told: r2(h.told * m), high: h.high * m, price: now, ref: [h.ref[0], now], qty: q });
    note(a, a.last, "split", h.sym, `${h.sym} had a split or bonus. You now hold ${q} shares. Check your stop-loss order: it should be ${money(h.stop)}.`);
  }
  for (const day of list.index.d.filter(d => d > a.last && d <= list.signals)) {
    if (practice) {
      for (const o of a.orders.filter(o => o.do === "sell" && o.from <= day)) {
        const h = a.holds.find(x => x.sym === o.sym), b = bar(o.sym, day);
        if (!h) { a.orders.splice(a.orders.indexOf(o), 1); continue; }
        if (!b || (b.h === b.l && b.pc != null && b.c < b.pc) || (o.how === "close" && o.from === day)) continue;       // locked at the lower limit, or a daytime order
        a.orders.splice(a.orders.indexOf(o), 1);
        const p = b.o * (1 - R.slip), r = sell(a, k, o.sym, o.qty, p, day, "you sold it");
        note(a, day, "sold", o.sym, `Sold ${o.qty} ${o.sym} at ${money(p)}. Result ${rs(r, true)}.`);
      }
    }
    for (const h of [...a.holds]) {
      const b = bar(h.sym, day);
      if (!b || day < h.opened) continue;
      h.days++;
      const after = day > h.opened;
      if (b.l <= h.stop && after) {
        if (practice && !(b.h === b.l && b.pc != null && b.c < b.pc)) {
          const p = Math.min(b.o, h.stop) * (1 - R.slip_stop), n = h.qty, r = sell(a, k, h.sym, h.qty, p, day, "stop-loss");
          note(a, day, "stop", h.sym, `The stop-loss sold ${n} ${h.sym} at ${money(p)}. Result ${rs(r, true)}.`);
          continue;
        }
        if (!practice && !h.hit) { h.hit = day; note(a, day, "stop", h.sym, `${h.sym} reached your stop-loss of ${money(h.stop)}. Check that your order sold it.`); }
      }
      if (b.x && !h.x) note(a, day, "sell", h.sym, `Time to sell ${h.sym}: ${R.why[b.x]}.`);
      Object.assign(h, { x: b.x, price: b.c, high: Math.max(h.high, b.c), ref: [day, b.c] });
      if (b.t) h.stop = Math.max(h.stop, r2(h.high - b.t));
      if (h.stop >= h.told * 1.01) { note(a, day, "raise", h.sym, `Raise your ${h.sym} stop-loss from ${money(h.told)} to ${money(h.stop)}.`); h.told = h.stop; }
    }
    if (practice) {
      for (const o of [...a.orders].filter(o => o.from <= day)) {
        const b = bar(o.sym, day), late = o.how === "close" && o.from === day;
        if (o.do === "sell") {
          const h = a.holds.find(x => x.sym === o.sym);
          if (!late || !h || !b) continue;
          a.orders.splice(a.orders.indexOf(o), 1);
          const p = b.c * (1 - R.slip), r = sell(a, k, o.sym, o.qty, p, day, "you sold it");
          note(a, day, "sold", o.sym, `Sold ${o.qty} ${o.sym} at ${money(p)}. Result ${rs(r, true)}.`);
          continue;
        }
        a.orders.splice(a.orders.indexOf(o), 1);
        const at0 = b && (late ? b.c : b.o);
        if (!b || at0 > o.limit || (b.h === b.l && b.pc != null && b.c > b.pc)) { note(a, day, "missed", o.sym, `Your order for ${o.sym} didn't fill. ${b ? `It traded above your ${money(o.limit)} limit.` : "It didn't trade that day."}`); continue; }
        const p = at0 * (1 + R.slip);
        let q = o.qty;
        if (q * p + charge(k, "BUY", q * p) > a.cash) q = Math.floor((a.cash - charge(k, "BUY", q * p)) / p);
        if (q <= 0 || o.stop >= p) { note(a, day, "missed", o.sym, `Your order for ${o.sym} didn't fill. ${q <= 0 ? "There wasn't enough money left." : "It opened below its stop-loss."}`); continue; }
        buy(a, k, { sym: o.sym, sector: o.sector, qty: q, price: p, stop: o.stop, day, limitCash: false });
        const h = a.holds[a.holds.length - 1];
        note(a, day, "bought", o.sym, `Bought ${q} ${o.sym} at ${money(p)}, stop-loss ${money(o.stop)}.`);
        if (!late && b.l <= h.stop) {
          const x = h.stop * (1 - R.slip_stop), r = sell(a, k, o.sym, q, x, day, "stop-loss");
          note(a, day, "stop", o.sym, `The stop-loss sold ${q} ${o.sym} the same day at ${money(x)}. Result ${rs(r, true)}.`);
        } else {
          Object.assign(h, { price: b.c, high: Math.max(p, b.c), x: b.x, ref: [day, b.c] });
          if (b.t) h.stop = Math.max(h.stop, r2(h.high - b.t));
        }
      }
    }
    const v = value(a);
    a.hist.push([day, r2(v.total), Math.round(v.nav * 1e4) / 1e4]);
    a.last = day;
  }
  if (a.hist.length > 800) a.hist.splice(1, a.hist.length - 800);
  return a;
}

// ---- results ---------------------------------------------------------------------------------
export function stats(closed) {
  const won = closed.filter(t => t.pnl > 0), lost = closed.filter(t => t.pnl <= 0), sum = l => l.reduce((a, t) => a + t.pnl, 0), best = [...closed].sort((x, y) => y.pnl - x.pnl);
  return { n: closed.length, made: sum(closed), rate: closed.length ? won.length / closed.length : null, win: won.length ? sum(won) / won.length : null, loss: lost.length ? sum(lost) / lost.length : null, best: best[0], worst: best[best.length - 1] };
}

// Your value against the Nifty 500, both starting at 100 on the same day.
export function versus(a, index) {
  const at = new Map(index.d.map((d, i) => [d, index.c[i]])), H = a.hist.filter(x => at.has(x[0]));
  if (H.length < 2) return null;
  const y0 = H[0][2], n0 = at.get(H[0][0]);
  return H.map(([d, total, nav]) => ({ d, total, you: nav / y0 * 100, nifty: at.get(d) / n0 * 100 }));
}

// What changed after the day of the last visit.
export function since(a, day) {
  const then = [...a.hist].reverse().find(x => x[0] <= day), now = a.hist[a.hist.length - 1];
  return { events: a.events.filter(e => e.day > day).reverse(), change: then && now[0] > then[0] ? now[2] / then[2] - 1 : null, day: dayName(day) };
}

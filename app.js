import { Github, REPO, Trouble } from "./github.js?v=2612281316";
import { rs, price, pct, lossAtStop, charge, loan, validTimes, fitRisk, readAmount, india, inHours, dayName, when, listIsOld } from "./money.js?v=2612281316";
import { Outbox, compose, words } from "./outbox.js?v=2612281316";
import { folio } from "./folio.js?v=2612281316";
import { h, s, change, ladder, whatIf, dayRange, dial, candles, dayLine, tiles, share2 } from "./draw.js?v=2612281316";

const app = document.getElementById("app");
const RISKS = [["low", "Low"], ["medium", "Medium"], ["high", "High"], ["very_high", "Very high"]];
const PAYS = [["full", "Full payment"], ["later", "Pay later"], ["intraday", "Intraday"]];
const JOIN = document.body.dataset.mode === "guest";        // the page for people you invite: same screens, their own record
const peek = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const OWN = JOIN && peek("guest.side") === "own" && !!peek("desk.key");      // the owner signed in there, and this browser has the key: show their own desk
const GUEST = JOIN && !OWN;
const TABS = [["trades", "Portfolio"], ["find", "Find trades"], ["market", "Market"], ["watch", "Watchlist"]];
const HOME = TABS[0][0], BROKER = GUEST ? "your broker app" : "Angel One", STORE = GUEST ? "guest." : "desk.";
let G = null;
const KEY_PAGE = `https://github.com/settings/personal-access-tokens/new?name=Trade+desk&description=Lets+my+phone+open+the+trade+desk&target_name=${REPO.split("/")[0]}&expires_in=90&contents=read&actions=write`;

// ---- what this phone remembers -------------------------------------------------------------
const keep = {
  get(k) { try { return JSON.parse(localStorage.getItem(STORE + k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(STORE + k) : localStorage.setItem(STORE + k, JSON.stringify(v)); } catch { /* private mode: works until the tab closes */ } },
};
const st = {
  gh: null, scan: null, own: null, desk: null, market: null, tab: HOME, sub: "holds", adding: false, known: null, index: "Nifty 50", sector: null, movers: "up", trouble: null, wait: keep.get("wait"), pricing: false, loadedAt: 0,
  form: { add: "", risk: "", pay: "full", hold: "rule", ...(keep.get("form") || {}), add: "" }, times: keep.get("times") || {}, qty: {}, open: new Set(), seen: new Set(), range: 65,
};

// ---- small pieces --------------------------------------------------------------------------
const ICON = {
  market: "M4 19V11M10 19V5M16 19V13M22 19V8", find: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 21 21", trades: "M11 4.1A8.5 8.5 0 1 0 19.9 13H11ZM15 3.6A8.5 8.5 0 0 1 20.4 9H15Z",
  watch: "M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", refresh: "M20 11a8 8 0 0 0-14.5-3.6L3 10M3 4v6h6M4 13a8 8 0 0 0 14.5 3.6L21 14M21 20v-6h-6",
  gear: "M4 7h9M19 7h1M4 17h1M11 17h9M16 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
};
const icon = n => s("svg", { viewBox: "0 0 24 24", width: 24, height: 24, class: "icon", "aria-hidden": "true" }, s("path", { d: ICON[n] }));
const button = (text, onclick, cls = "") => h("button", { type: "button", class: "btn " + cls, onclick }, text);
const facts = rows => h("dl", { class: "facts" }, rows.filter(Boolean).map(([k, v, note]) => h("div", {}, h("dt", {}, k), h("dd", {}, h("b", {}, v), note && h("small", {}, note)))));
const plain = t => String(t).replace(/\*\*|`|^#+ /gm, "").replace(/\bRs (?=[\d-])/g, "₹");
const wide = () => Math.min(app.clientWidth || 360, 1100);
const plotWidth = card => (wide() >= 900 ? (wide() - 24) / 2 : wide()) - (card ? 60 : 32);

function choice(name, list, value, pick, label, quiet) {
  return h("fieldset", { class: "choice" + (quiet ? " plainly" : "") }, h("legend", {}, label), h("div", {}, list.map(([v, t]) =>
    h("label", {}, h("input", { type: "radio", name, value: v, checked: v === value, onchange: () => pick(v) }), h("span", {}, t)))));
}
function more(id, title, make, first = false) {
  if (first && !st.seen.has(id)) { st.seen.add(id); st.open.add(id); }
  const d = h("details", { open: st.open.has(id) }, h("summary", {}, title));
  const fill = () => { if (d.open && d.childElementCount === 1) d.append(make()); };
  d.addEventListener("toggle", () => { d.open ? st.open.add(id) : st.open.delete(id); fill(); });
  fill();
  return d;
}

// ---- data ----------------------------------------------------------------------------------
// Today's move of a share the price file doesn't have yet, from its chart.
function moveOf(sym, now) {
  const ch = st.desk?.charts?.[sym], before = ch && ch.c.at(ch.d.at(-1) === st.desk.made?.slice(0, 10) ? -2 : -1);
  return before && st.desk.made.slice(0, 10) === india().day ? now / before - 1 : null;
}
// The newest price known for a share: the market file, or the last scan if that is newer.
function live(sym, fallback) {
  const q = st.market?.quotes?.[sym];
  const newer = q && q.price && (!st.desk?.made || fallback?.price == null || st.market.made > st.desk.made);
  if (newer) return q;
  if (fallback?.price != null) return { change: moveOf(sym, fallback.price), ...(q || {}), price: fallback.price };
  const c = st.desk?.charts?.[sym]?.c?.at(-1);
  return q?.price ? q : { price: c ?? null, change: null, today: false };
}
const age = made => (made ? (Date.now() - Date.parse(made)) / 60000 : Infinity);

// Three files make the desk: the last scan, what you own, and whatever you recorded a moment ago.
const outbox = new Outbox(GUEST ? [] : keep.get("out"), {
  gh: () => st.gh, save: v => keep.set("out", v), own: f => { if (f.version === 1) { st.own = f; store(); } }, changed: () => { compose_(); draw(); if (st.unpriced && !outbox.open.length && !st.pricing) { st.unpriced = false; newPrices(); } },
  done: (x, o) => { if (!o.ok) tell(x.a.do === "sold" ? "Sale not saved" : x.a.do === "bought" ? "Purchase not saved" : "Not saved", [plain(o.text)]); else if (x.a.sym && (x.a.do === "bought" || x.a.do === "watch") && !st.market?.quotes?.[x.a.sym]) st.unpriced = true; },
  failed: (x, e) => { if (e && (e.kind === "key" || e.kind === "access")) failed(e); else say(`${x.a.sym || "That"} wasn't saved. Open Orders to try again.`); },
});
function compose_() { if (!GUEST) st.desk = compose(st.scan, st.own, outbox.items); }
function store() { keep.set("last", { scan: st.scan, own: st.own, market: st.market }); }

async function reload() {
  if (!st.gh) return;
  try {
    const gh = st.gh, quiet = e => { if (e.kind === "key") throw e; return null; }, [d, own, m] = await Promise.all([gh.desk(), gh.portfolio().catch(quiet), gh.market().catch(quiet)]);
    if (gh !== st.gh) return;
    if (d?.version !== 1) throw new Trouble("other", "The engine sent something this page doesn't understand. Reload the page.");
    st.scan = d;
    if (own?.version === 1) { st.own = own; outbox.seen(own); }
    if (m) st.market = m;
    st.trouble = null;
    st.loadedAt = Date.now();
    compose_(); store();
  } catch (e) { failed(e); return; }
  draw();
}

function failed(e) {
  if (!(e instanceof Trouble)) { console.error(e); e = new Trouble("other", "Something went wrong on this page. Reload it and try again."); }
  st.trouble = e;
  if (G) { draw(); return; }
  if (e.kind === "key" || (e.kind === "missing" && !st.desk)) { st.gh = null; keep.set("key", null); }
  draw();
}

// Ask GitHub for new prices, then wait for the file to change.
async function newPrices(asked = false) {
  if (st.pricing || !st.gh) return;
  st.pricing = true;
  drawTop();
  const gh = st.gh, before = st.market?.made, t0 = Date.now();
  try {
    await gh.press("market.yml");
    let got = null;
    while (!got && Date.now() - t0 < 180000 && gh === st.gh) {
      await new Promise(r => setTimeout(r, 5000));
      const m = await gh.market().catch(() => null);
      if (m && m.made !== before) got = m;
    }
    if (got) { st.market = got; store(); if (st.trouble && st.trouble.kind !== "failed") st.trouble = null; }
    else if (asked && gh === st.gh) say(`New prices didn't arrive. Showing ${before ? when(before) : "the last scan"}.`);
  } catch (e) { if (asked || e.kind === "access" || e.kind === "key") failed(e); }
  finally { st.pricing = false; compose_(); draw(); }
}
function freshen(limit) {
  if (st.gh && !st.pricing && !st.wait && document.visibilityState === "visible" && inHours(india()) && age(st.market?.made) > limit) newPrices();
}

// What a button asks for. Your own desk writes it down and sends it in the background. An invited person's desk does it on the spot.
function ask(a, label) {
  document.activeElement?.blur?.();
  if (G) return G.act(a, label);
  if (a.do === "find") return send(a, label);
  st.trouble = null;
  return outbox.add(a);
}

// A scan: send it, follow it, show the answer.
async function send(a, label) {
  if (st.wait) { say("A scan is already running."); return; }
  const text = words(a), wait = { ticket: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, kind: "find", label, at: Date.now(), stage: "sending", unsure: false };
  st.wait = wait; st.trouble = null;
  const first = outbox.open.length > 0;
  if (first) wait.label = "Saving your last entry first";
  draw();
  if (first) { await outbox.idle(); wait.label = label; wait.at = Date.now(); }        // the scan must know about it
  keep.set("wait", wait); swapWait();
  try { await st.gh.press("site.yml", { text, ticket: wait.ticket }); }
  catch (e) {
    if (e.kind !== "offline") { st.wait = null; keep.set("wait", null); return failed(e); }
    wait.unsure = true; keep.set("wait", wait);                 // the signal dropped: look whether it arrived
  }
  return finish(wait);
}

async function finish(wait) {
  const gh = st.gh;
  try {
    const d = await gh.follow(wait, stage => { wait.stage = stage; tick(); }), own = await gh.portfolio().catch(() => null);
    if (gh !== st.gh) return;
    st.wait = null; keep.set("wait", null);
    st.scan = d; st.loadedAt = Date.now();
    if (own?.version === 1) { st.own = own; outbox.seen(own); }
    compose_(); store();
    answered(d.reply);
  } catch (e) {
    if (gh !== st.gh) return;
    st.wait = null; keep.set("wait", null);
    failed(e);
  }
}

function answered(reply) {
  if (reply.ok) { st.qty = {}; st.form.add = ""; st.adding = false; }        // the new money is in the balance now, so it must not be added twice
  if (st.tab !== "find" && reply.ok) { draw(); return say(st.desk.picks.length ? "Your scan is ready. Open Find trades." : "Your scan is done. Nothing new to buy right now."); }
  st.tab = "find"; draw();
  if (!reply.ok) return tell("Nothing changed", [plain(reply.text.split("\n\n")[0])]);
  document.getElementById("found")?.scrollIntoView({ block: "start" });
}

// ---- messages and dialogs ------------------------------------------------------------------
let sayTimer;
function say(text) {
  document.querySelector(".toast")?.remove();
  const t = h("div", { class: "toast", role: "status" }, text);
  document.body.append(t);
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => t.remove(), 6000);
}
function dialog(title, ...body) {
  document.querySelector("dialog")?.remove();
  const d = h("dialog", { "aria-label": title }, h("div", { class: "sheet" }, h("h2", {}, title), body));
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", e => { if (e.target === d) d.close(); });
  document.body.append(d);
  d.showModal();
  return d;
}
function tell(title, lines) {
  const d = dialog(title, lines.map(t => h("p", {}, t)), h("div", { class: "row" }, button("Done", () => d.close(), "main")));
}

// ---- money ---------------------------------------------------------------------------------
function moneySheet(way = "add") {
  const m = st.desk.money, amount = number("Amount", "", { inputmode: "numeric", placeholder: "10,000" }), out = h("div", {}), bad = h("p", { class: "bad", role: "alert" });
  const sum = () => { bad.textContent = ""; const v = readAmount(amount.input.value) || 0; out.replaceChildren(F.moneyBar(way === "add" ? v : -Math.min(v, m.cash))); };
  const d = dialog("Add or take out money", h("p", { class: "soft" }, G ? "Change how much this portfolio has." : `Move the money in ${BROKER} first. This keeps the numbers here the same as your account. It isn't counted as profit or loss.`),
    choice("way", [["add", "Add"], ["take", "Take out"]], way, v => { way = v; sum(); }, "What you did", true), amount.box, out, bad,
    h("div", { class: "row" }, button("Cancel", () => d.close()), button("Save", () => {
      if (!d.open) return;
      const v = readAmount(amount.input.value);
      bad.textContent = !(v > 0) ? "Enter an amount." : way === "take" && v > m.cash ? `Only ${rs(m.cash)} is in cash.` : v > 1e7 ? "Enter less than ₹1 crore." : "";
      if (bad.textContent) return;
      d.close();
      ask({ do: "add", amount: way === "add" ? v : -v });
      if (!G) say(way === "add" ? `${rs(v)} added.` : `${rs(v)} taken out.`);
    }, "main")));
  d.addEventListener("input", sum);
  sum();
}

// How long to hold, with what testing showed.
function pickPeriod(value, pick) {
  const K = st.desk.kinds, order = ["btst", "week", "short", "long", "rule"], line = h("p", { class: "soft" }), year = h("p", { class: "year" });
  const tell_ = v => { const k = K[v], a = k.all, r = k.recent; line.textContent = `${v === "rule" ? "Sells when the share loses strength, usually after about 6 weeks. The best tested of the five. " : v === "btst" ? "Buy today, sell tomorrow. " : ""}After charges, ${pct(a.win, 0, false)} of past signals made money, average ${pct(a.avg)}. Since 2025: ${pct(r.win, 0, false)}, average ${pct(r.avg)}.`;
    const y = k.year;
    year.replaceChildren(...(y ? [h("b", {}, `In tests, ₹50,000 at High risk ${y.all < 0 ? "lost" : "made"} ${pct(Math.abs(y.all), 1, false)} a year`), ` this way since 2012, and ${y.recent < 0 ? "lost" : "made"} ${pct(Math.abs(y.recent), 1, false)} a year since 2025.`] : [])); };
  tell_(value);
  return h("div", { class: "period" }, choice("hold", order.map(v => [v, K[v].label.replace(" to ", "–")]), value, v => { pick(v); tell_(v); }, "How long to hold"), year, line);
}

// ---- record a purchase or a sale -----------------------------------------------------------
function number(label, value, props = {}, hint) {
  const input = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", value: value ?? "", ...props });
  return { input, get v() { return Number(input.value.replace(/[₹,\s x]/gi, "")) || NaN; }, box: h("label", { class: "field" }, h("span", {}, label), input, hint && h("small", {}, hint)) };
}
const paise = v => (v == null || !isFinite(v) ? "" : Number(v).toFixed(2));

function symbolBox(label, value, chosen = () => {}) {
  const list = h("ul", { class: "matches" }), input = h("input", { type: "text", autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "For example KOTAKBANK", value: value || "" });
  const known = st.desk.symbols || [];
  const show = () => {
    const t = input.value.trim().toUpperCase();
    const hits = !t || known.includes(t) ? [] : [...known.filter(x => x.startsWith(t)), ...known.filter(x => !x.startsWith(t) && x.includes(t))].slice(0, 5);
    list.replaceChildren(...hits.map(x => h("li", {}, h("button", { type: "button", onclick: () => { input.value = x; list.replaceChildren(); chosen(x); } }, x))));
    if (known.includes(t)) chosen(t);
  };
  input.addEventListener("input", show);
  return { input, get v() { const t = input.value.trim().toUpperCase(); return known.includes(t) ? t : null; }, box: h("div", { class: "field" }, h("label", {}, h("span", {}, label), input), list) };
}

// Last closing price and the rule's stop for every NSE share, so any purchase can be checked and shown at once.
async function learn() {
  if (GUEST || st.known || !st.gh) return;
  try { st.known = (await st.gh.shares()).shares || null; } catch { /* only a help: the engine checks it again */ }
}
const guess = sym => live(sym).price ?? st.known?.[sym]?.[0] ?? null;

function buySheet(pick, extra = {}) {
  const k = st.desk.costs, sym = pick?.sym, old = sym && st.desk.holds.find(x => x.sym === sym);
  learn();
  const share = sym ? null : symbolBox("Share", "", x => { if (!cost.input.value || cost.input.value === cost.filled) cost.input.value = cost.filled = paise(guess(x)); sum(); });
  const qty = number("Shares bought", pick?.qty ?? "", { inputmode: "numeric" }), cost = number("Price paid each", paise(pick?.price));
  const times = number("X shown in Angel One", st.times[sym] || st.desk.margins?.[sym] || "", {}, "For example 4.4");
  let pay = !G && st.form.pay === "later" ? "later" : "full";
  let hold = pick?.hold || "rule";
  const out = h("p", { class: "sum" }), bad = h("p", { class: "bad", role: "alert" });
  const sum = () => {
    times.box.hidden = pay !== "later";
    bad.textContent = "";
    const v = qty.v * cost.v, more_ = st.desk.holds.find(x => x.sym === (sym || share.v));
    out.textContent = !(v > 0) ? "" : (pay === "later" ? (validTimes(times.v) ? `You paid ${rs(v / times.v)} and Angel One lent ${rs(v - v / times.v)}.` : "") : `You paid ${rs(v)}, plus about ${rs(charge(k, "BUY", v))} in charges.`)
      + (more_ && !G ? ` With the ${more_.qty} you hold, that makes ${more_.qty + qty.v} at ${price((more_.qty * more_.entry + v) / (more_.qty + qty.v))} on average.` : "");
  };
  const save = () => {
    if (!d.open) return;                                       // a second tap on the same button
    const x = sym || share.v, p = cost.v, n = qty.v, ref = x && (live(x, sym === x ? pick : null).price ?? guess(x)), lent = pay === "later" && validTimes(times.v) ? 1 - 1 / times.v : 0, need = n * p * (1 - lent), cash = st.desk.money.cash;
    const wrong = !x ? "Choose the share from the list." : !(Number.isInteger(n) && n > 0) ? "Enter a whole number of shares." : !(p > 0) ? "Enter the price you paid."
      : pay === "later" && !validTimes(times.v) ? "Enter the X from Angel One, between 1 and 6." : ref && (p < ref * 0.7 || p > ref * 1.3) ? `${x} trades near ${price(ref)}. Check the price you typed.`
      : G && st.desk.holds.some(b => b.sym === x) ? `${x} is already in your portfolio. Record it as sold first if you need to correct it.`
      : need > cash * 1.02 ? `That needs ${rs(need)}, but only ${rs(cash)} is in cash. If you added money, record it under Funds first.` : "";
    if (wrong) { bad.textContent = wrong; return; }
    if (pay === "later") { st.times[x] = times.v; keep.set("times", st.times); }
    d.close();
    const more_ = st.desk.holds.some(y => y.sym === x), stop = pick?.stop ?? st.known?.[x]?.[1] ?? null;
    ask({ do: "bought", sym: x, qty: n, price: p, times: pay === "later" ? times.v : null, hold: more_ ? "rule" : hold, stop }, `Recording ${n} ${x}`);
    if (!G) { delete st.qty[x]; draw(); F.saved(x, more_); }
  };
  const d = dialog(extra.title || (sym ? (old && !G ? `Bought more ${sym}` : `Bought ${sym}`) : "Record a purchase"), h("p", { class: "soft" }, `Buy in ${BROKER} first. This only writes it down, so the engine can watch it for you.`),
    share?.box, h("div", { class: "two" }, qty.box, cost.box), !G && choice("paid", PAYS.slice(0, 2), pay, v => { pay = v; sum(); }, "How you paid"), times.box, !G && !old && st.desk.kinds && pickPeriod(hold, v => { hold = v; }), out, bad,
    h("div", { class: "row stick" }, button("Cancel", () => d.close()), button("Save purchase", save, "main")));
  d.addEventListener("input", sum);
  sum();
}

// A purchase typed wrong: put it right, or take it back.
function fixSheet(x) {
  const qty = number("Shares", x.qty, { inputmode: "numeric" }), cost = number("Price paid each", paise(x.entry)), bad = h("p", { class: "bad", role: "alert" });
  const d = dialog(`Correct ${x.sym}`, h("p", { class: "soft" }, "Use this only for a typing mistake. If you sold the share, record a sale instead."), h("div", { class: "two" }, qty.box, cost.box), bad,
    h("div", { class: "row" }, button("Cancel", () => d.close()), button("Save", () => {
      if (!d.open) return;
      const n = qty.v, p = cost.v, ref = live(x.sym, x).price;
      bad.textContent = !(Number.isInteger(n) && n > 0) ? "Enter a whole number of shares." : !(p > 0) ? "Enter the price you paid." : ref && (p < ref * 0.65 || p > ref * 1.5) ? `${x.sym} trades near ${price(ref)}. Check the price.` : n * p - x.qty * x.entry > st.desk.money.cash ? `Only ${rs(st.desk.money.cash)} more is in cash.` : "";
      if (bad.textContent) return;
      d.close();
      ask({ do: "fix", sym: x.sym, qty: n, price: p });
      say(`${x.sym} corrected.`);
    }, "main")), h("p", { class: "center" }, h("button", { type: "button", class: "link bad", onclick: () => {
      const sure = dialog(`Remove ${x.sym}?`, h("p", {}, `This takes back the purchase of ${x.qty} ${x.sym}, as if it was never recorded. The money returns to your balance. Your shares in ${BROKER} aren't touched.`),
        h("div", { class: "row" }, button("Keep it", () => sure.close()), button("Remove it", () => { sure.close(); ask({ do: "remove", sym: x.sym }); say(`${x.sym} removed.`); }, "main")));
    } }, "I never bought this. Remove it")));
}

function sellSheet(hold, part = {}) {
  const now = live(hold.sym, hold), qty = number("Shares sold", part.qty ?? hold.qty, { inputmode: "numeric" }), got = number("Price got each", paise(part.price ?? now.price));
  const out = h("p", { class: "sum" }), bad = h("p", { class: "bad", role: "alert" });
  const sum = () => {
    bad.textContent = "";
    const n = qty.v, p = got.v;
    if (!(n > 0 && p > 0)) { out.textContent = ""; return; }
    const part = n / hold.qty, pledge = hold.borrowed > 0 ? st.desk.costs.pledge * (1 + st.desk.costs.gst) : 0;
    out.textContent = `Result after charges: ${rs(n * (p - hold.entry) - hold.costs * part - charge(st.desk.costs, "SELL", n * p) - pledge, true)}`;
  };
  const save = () => {
    if (!d.open) return;
    const n = qty.v, p = got.v;
    const wrong = !(Number.isInteger(n) && n > 0 && n <= hold.qty) ? `Enter a whole number up to ${hold.qty}.` : !(p > 0) ? "Enter the price you got." : now.price && (p < now.price * 0.7 || p > now.price * 1.3) ? `${hold.sym} trades near ${price(now.price)}. Check the price you typed.` : "";
    if (wrong) { bad.textContent = wrong; return; }
    d.close();
    ask({ do: "sold", sym: hold.sym, qty: n, price: p }, `Recording the sale of ${n} ${hold.sym}`);
    if (!G) { const made = st.desk.closed.at(-1)?.pnl; tell(`${hold.sym} sold`, [`${n} at ${price(p)}. Result after charges: ${rs(made ?? 0, true)}.`, n < hold.qty ? `You still hold ${hold.qty - n}. If one stop-loss order covered all ${hold.qty}, change it to ${hold.qty - n}.` : `Cancel any order still open for it in ${BROKER}.`]); }
  };
  const d = dialog(`Sold ${hold.sym}`, h("p", { class: "soft" }, `Sell in ${BROKER} first. This only writes it down.`), h("div", { class: "two" }, qty.box, got.box), out, bad,
    h("div", { class: "row" }, button("Cancel", () => d.close()), button("Save sale", save, "main")));
  d.addEventListener("input", sum);
  sum();
}

// A different plan for a share you hold: its targets move with it.
function planSheet(x) {
  const K = st.desk.kinds, was = Object.keys(K).find(k => K[k].days === (x.hold || 0)) || "rule"; let plan = was;
  const d = dialog(`How long to hold ${x.sym}`, pickPeriod(was, v => { plan = v; }), h("p", { class: "soft" }, "The stop-loss stays the same. The targets change with the plan."),
    h("div", { class: "row" }, button("Cancel", () => d.close()), button("Save plan", () => {
      if (!d.open) return;
      d.close();
      if (plan === was) return;
      ask({ do: "plan", sym: x.sym, hold: plan });
      say(`${x.sym}: ${K[plan].label.replace(" to ", "–").replace(/^U/, "u")}. Its targets have changed.`);
    }, "main")));
}

// The friends' desk may not show live prices itself, so it opens a page that does.
const liveLink = sym => G && h("a", { class: "btn live", href: `https://www.google.com/finance/quote/${encodeURIComponent(sym)}:NSE`, target: "_blank", rel: "noopener noreferrer", "aria-label": `See the live price of ${sym} on Google Finance` }, "See live price");

// ---- charts --------------------------------------------------------------------------------
function chartBox(sym, lines) {
  const ch = st.desk.charts?.[sym];
  if (!ch) return h("p", { class: "soft" }, "The chart arrives with the next scan.");
  const box = h("div", {});
  const paint = () => box.replaceChildren(
    choice("range-" + sym, [[22, "1 month"], [65, "3 months"], [130, "6 months"]], st.range, v => { st.range = v; paint(); }, "Period", true),
    candles(ch, { width: plotWidth(true), bars: st.range, live: st.market?.quotes?.[sym], lines, name: sym }));
  paint();
  return box;
}
const orderLines = (buy, buyName, stop, targets) => [{ name: "Stop", kind: "stop", price: stop }, { name: buyName, kind: "buy", price: buy }, ...targets.map((t, i) => ({ name: "T" + (i + 1), kind: "goal", price: t }))];

// ---- Market --------------------------------------------------------------------------------
function marketView() {
  const m = st.market, d = st.desk;
  if (G && !m?.indices?.length) return [h("section", { class: "empty-page" }, h("h2", {}, "Closing prices aren't in yet"), h("p", {}, "Index levels, sectors and movers arrive around 10 pm on trading days."))];
  if (!m) return [h("section", { class: "empty" }, h("h2", {}, "No prices yet"), h("p", {}, "Get today's index levels, sectors and movers."), button(st.pricing ? "Getting prices…" : "Get prices", () => newPrices(true), "main"))];
  const ix = m.indices.find(i => i.name === st.index) || m.indices[0], L = ix.levels, sector = m.sectors.find(x => x.name === st.sector);
  const names = [["r2", "Resistance 2"], ["r1", "Resistance 1"], ["p", "Middle"], ["s1", "Support 1"], ["s2", "Support 2"]], up = d.market.regime >= 1;
  const list = m.movers?.[st.movers] || [];
  return [
    h("section", { class: "hero" },
      h("div", { class: "strip" }, m.indices.map(i => h("button", { type: "button", "aria-pressed": String(i === ix), onclick: () => { st.index = i.name; draw(); } }, h("span", {}, i.name), change(i.change)))),
      h("p", { class: "big" }, h("b", {}, price(ix.price)), change(ix.change)),
      (!ix.today || !(ix.line?.length > 1)) && h("p", { class: "soft" }, `${ix.day === india().day && !ix.today ? "Close today" : "Last close"}, ${dayName(ix.day)}`),
      ix.line?.length > 1 && (ix.today || G) && dayLine(ix.line, ix.prev, { width: plotWidth(false), name: ix.name, base: G ? "the close before" : "yesterday's close" }),
      dayRange(ix)),
    L && h("section", {}, h("h2", {}, `${ix.name} levels ${ix.today ? "today" : G ? "for the next session" : "for the last session"}`),
      ladder(names.map(([k, n]) => ({ name: n, price: L[k], note: pct(L[k] / ix.price - 1, 1) })), ix.price),
      h("p", { class: "soft" }, `Worked out from the ${G ? "last trading day" : "day before"}: high, low and close. Traders watch these prices, but the engine doesn't trade on them.`)),
    h("section", { class: "mood" }, h("h2", {}, up ? "The engine is buying" : "The engine is waiting"), dial(d.market.breadth),
      h("p", {}, "of the busiest shares are above their 200-day average. The engine buys when that is over 50% and the Nifty 500 is above its own.")),
    h("section", {}, h("h2", {}, "Sectors"), tiles(m.sectors, st.sector, n => { st.sector = st.sector === n ? null : n; draw(); }),
      sector ? h("div", { class: "detail" }, h("p", {}, h("b", {}, sector.name), " ", price(sector.price), !sector.today && ` at the close on ${dayName(sector.day)}`), dayRange(sector)) : h("p", { class: "soft" }, "Tap a sector for its price.")),
    m.movers?.up?.length > 0 && h("section", {}, h("h2", {}, "The 250 busiest shares"), share2(m.movers.rising, m.movers.falling),
      h("p", { class: "split-names" }, h("span", {}, `${m.movers.rising} rising`), h("span", {}, `${m.movers.falling} falling`)),
      choice("movers", [["up", "Biggest gains"], ["down", "Biggest falls"]], st.movers, v => { st.movers = v; draw(); }, "Show", true),
      h("ul", { class: "quotes" }, list.map(q => h("li", {}, h("span", { class: "name" }, q.sym), h("b", {}, price(q.price)), change(q.change, 1)))),
      h("p", { class: "soft" }, "Big movers aren't suggestions. The engine's own list is under Find trades.")),
    m.missing?.length > 0 && h("p", { class: "soft foot" }, `Didn't arrive this time: ${m.missing.join(", ")}.`),
  ];
}

// ---- Find trades ---------------------------------------------------------------------------
const riskName = v => RISKS.find(r => r[0] === v)?.[1] || v;
function findView() {
  const d = st.desk, f = st.form;
  const save = () => keep.set("form", { ...f, add: "" });
  if (!f.risk) f.risk = d.risk.name;
  if (!d.kinds || G || !d.kinds[f.hold]) f.hold = "rule";
  if (G) f.pay = "full";
  const busy = st.wait?.kind === "find" || st.finding, shown = d.funnel?.length > 0;
  const bad = h("p", { class: "bad", role: "alert" }), hint = h("div", {}), pot = h("b", {}), main = h("button", { class: "btn main tall", type: "submit", disabled: !!st.wait || st.finding });
  const extra = () => (f.add.trim() ? readAmount(f.add) : 0);
  const amount = h("input", { type: "text", inputmode: "numeric", autocomplete: "off", value: f.add, id: "amount", placeholder: "0", oninput: () => { f.add = amount.value; paint(); },
    onblur: () => { const v = readAmount(amount.value); if (v) { f.add = amount.value = v.toLocaleString("en-IN"); } } });
  const paint = () => {
    bad.textContent = "";
    const x = F.split(extra() || 0), r = d.levels?.[f.risk] ? fitRisk(d.levels[f.risk], x.total) : null, have = d.holds.length;
    pot.textContent = rs(x.free);
    main.textContent = busy ? "Finding trades…" : x.free < 5000 || (r && have >= r.most) ? "Scan the market anyway" : `Find trades for ${rs(x.free)}`;
    hint.replaceChildren(...[r && have >= r.most ? h("p", { class: "note" }, `You hold ${have} ${have === 1 ? "share" : "shares"}, and ${riskName(f.risk)} risk allows ${r.most} at this size. A scan can show what qualifies, but there's no room for more until you sell one${f.risk === "very_high" ? "" : ", add money or raise the risk"}.`)
      : x.free < 5000 ? h("p", { class: "note" }, `${rs(x.free)} is too little for a new trade, because charges eat orders under ₹5,000. Add money, or wait until you sell something.`)
      : r && h("p", { class: "soft" }, `Room for ${r.most - have} more ${r.most - have === 1 ? "share" : "shares"}. One trade can lose about ${Number((r.per_trade * 100).toFixed(2))}% of your portfolio (${rs(r.per_trade * x.total)}), with at most ${r.most} shares at a time.`)].filter(Boolean));
  };
  const go_ = () => {
    const v = extra(), x = F.split(v || 0);
    if (Number.isNaN(v) || v < 0) { st.adding = true; bad.textContent = "Enter the new money as a number, or leave it empty."; amount.focus(); return; }
    if (v > 1e7) { bad.textContent = "Enter less than ₹1 crore."; return; }
    if (x.total < 10000) { bad.textContent = "The portfolio needs at least ₹10,000. Charges eat smaller amounts."; return; }
    ask({ do: "find", add: v, risk: f.risk, pay: f.pay, hold: f.hold }, `Finding trades for ${rs(x.free)}`);
  };
  paint();
  const plan = [!G && d.kinds && d.kinds[f.hold]?.label.replace(" to ", "–"), riskName(f.risk) + " risk", !G && PAYS.find(x => x[0] === f.pay)?.[1]].filter(Boolean).join(", ");
  const form = h("form", { class: "ask", onsubmit: e => { e.preventDefault(); go_(); } },
    h("div", { class: "ready" }, h("p", {}, h("span", {}, "Balance to trade"), pot), button(st.adding ? "Close" : "Add money", () => { st.adding = !st.adding; if (!st.adding) f.add = ""; draw(); if (st.adding) document.getElementById("amount")?.focus(); }, "small")),
    st.adding && h("div", { class: "adding" }, h("label", { class: "field", for: "amount" }, h("span", {}, "New money for shares"), h("span", { class: "rupee" }, h("i", { "aria-hidden": "true" }, "₹"), amount)),
      h("div", { class: "chips" }, [10000, 25000, 50000, 100000].map(v => button("+" + rs(v), () => { f.add = amount.value = ((extra() || 0) + v).toLocaleString("en-IN"); paint(); })))),
    more("settings", h("span", {}, h("small", {}, "Scan settings"), h("b", {}, plan)), () => h("div", {}, !G && d.kinds && pickPeriod(f.hold, v => { f.hold = v; save(); }), choice("risk", RISKS, f.risk, v => { f.risk = v; save(); paint(); name(); }, "Risk"), !G && choice("pay", PAYS, f.pay, v => { f.pay = v; save(); draw(); }, "How you'll pay")), !shown || G),
    hint, bad, f.pay !== "intraday" && main);
  const name = () => { const b = form.querySelector("summary b"); if (b) b.textContent = [!G && d.kinds && d.kinds[f.hold]?.label.replace(" to ", "–"), riskName(f.risk) + " risk", !G && PAYS.find(x => x[0] === f.pay)?.[1]].filter(Boolean).join(", "); };
  form.addEventListener("change", name);
  if (f.pay === "intraday") return [h("section", {}, form), intraday()];
  if (busy) return [h("section", {}, form), h("section", { class: "scan", role: "status" }, h("div", { class: "beam", "aria-hidden": "true" }, Array.from({ length: 17 }, () => h("i", {}))), h("p", {}, G ? `Fitting the engine's scan of ${scanned(d)} NSE shares to your money and risk.` : inHours(india()) ? `Reading ${scanned(d)} NSE shares at this minute's prices, then redoing the charts, indicators and levels.` : `Reading ${scanned(d)} NSE shares, then checking charts and company numbers.`), !G && h("p", { class: "soft" }, "You can use the other screens meanwhile."))];
  return [h("section", {}, G ? G.which() : ownSwitch(), form), ...found()];
}

function intraday() {
  return h("section", {}, h("h2", {}, "No intraday trades, and here's why"),
    h("p", {}, "I tested 22 same-day setups on NSE shares. None made money after charges. Buying this engine's own picks and selling them the same day lost 7 to 12% a year."),
    h("p", {}, "So it won't suggest any until a setup passes the same tests as the swing rule."), h("div", { class: "row" }, button("Switch to full payment", () => { st.form.pay = "full"; keep.set("form", st.form); draw(); }, "main")));
}

const scanned = d => Number(d.funnel[0]?.[1] || 2500).toLocaleString("en-IN");
function found() {
  const d = st.desk, old = listIsOld(d.made), held = new Set(d.holds.map(x => x.sym)), fresh = l => (l || []).filter(c => !held.has(c.sym));
  const picks = fresh(d.picks), big = fresh(d.bigger), ready = fresh(d.ready), taken = d.picks.filter(c => held.has(c.sym)), n = picks.length, plan = d.kinds?.[d.hold], mins = Math.round((Date.now() - Date.parse(d.made)) / 60000);
  const listed = new Set([...d.picks, ...(d.bigger || []), ...(d.ready || [])].map(c => c.sym)), passed = d.passed.filter(([x]) => !listed.has(x) && !held.has(x));
  const title = n ? `${n} ${n === 1 ? "share" : "shares"} to buy` : d.market.regime < 1 ? "The engine is waiting" : taken.length ? "You've bought everything on this list" : "Nothing to buy right now";
  return [
    h("section", { id: "found" }, h("h2", {}, title), h("p", { class: "soft" }, `${G ? "List" : "Scan"} from ${when(d.made)}, ${d.risk.name.replace("_", " ")} risk${plan && d.hold !== "rule" ? `, for ${plan.label}` : ""}.`),
      !G && d.live && !old && inHours(india()) && mins >= 20 && h("p", { class: "note" }, `This scan is ${mins} minutes old. Tap Find trades again for fresh levels.`),
      old && h("p", { class: "note" }, G ? "This list has expired. The next one arrives around 10 pm on trading days." : "This list has expired. Find trades again before you buy."), d.notes.map(t => h("p", { class: "note" }, plain(t))),
      taken.length > 0 && h("p", { class: "taken" }, `In your portfolio now: ${taken.map(c => c.sym).join(", ")}. `, h("button", { type: "button", class: "link", onclick: () => F.show("holds") }, "See holdings")),
      !n && !taken.length && h("p", {}, d.market.regime < 1 ? "The market is weak, so it isn't buying. Cash is a position too." : ready.length ? `Some shares qualify, but ${short()}. They're below.` : big.length ? "One or more shares passed, but each risks more than your usual limit. They're below, and it's your call." : passed.length ? "Some shares passed the checks, but none suits your money and risk right now. The reasons are below." : "No share passes every check. Waiting is part of the rule. Look again tomorrow."),
      n > 0 && st.form.pay === "later" && h("p", { class: "note" }, "Pay later doesn't raise the safe quantity, because the stop decides what you can lose. In tests, borrowing to buy 4 times as much took the worst typical fall from 25% to 77%."),
      picks.map(c => pickCard(c))),
    big.length > 0 && h("section", { class: "bigger" }, h("h2", {}, "Passed, but bigger than your usual risk"), h("p", { class: "soft" }, "Even one share could lose more than your limit for one trade. The engine won't pick these for you. It's your call."), big.map(c => pickCard(c, "big"))),
    ready.length > 0 && h("section", { class: "bigger" }, h("h2", {}, `Also qualify, but ${short()}`), h("p", { class: "soft" }, `These passed every check. ${short() === "your portfolio is full" ? "Sell a share or add money, then scan again to get a quantity." : "Add money or sell a share, then scan again to get a quantity."}`), ready.map(c => pickCard(c, "ready"))),
    passed.length > 0 && h("section", { class: "unfit" }, h("h2", {}, ready.length ? "More that passed" : "Passed the checks, but not for you now"),
      passed.filter(p => p[2]).map(([x, why, more_]) => h("article", { class: "slip" },
        h("header", {}, h("h3", {}, x), h("div", { class: "now" }, h("b", {}, price(more_.price)), h("small", { class: "closed" }, `close, ${dayName(d.signals)}`))),
        more_.lines ? more_.lines.map(t => h("p", {}, t)) : h("p", {}, sentence(why)), liveLink(x))),
      [...new Set(passed.filter(p => !p[2]).map(p => p[1]))].map(why => { const list = passed.filter(p => !p[2] && p[1] === why).map(p => p[0]); return h("p", { class: "same" }, h("b", {}, list.join(", ")), h("span", {}, sentence(why))); })),
    h("section", { class: "about" }, h("h2", {}, "Know the odds"), h("p", {}, `Since 2012, ${pct(d.odds.all.win, 0, false)} of ${d.odds.all.calls.toLocaleString("en-IN")} signals made money, average ${pct(d.odds.all.avg)}. Since 2025, ${pct(d.odds.recent.win, 0, false)}, average ${pct(d.odds.recent.avg)}. That's before charges. More trades lose than win, so the stop-loss matters on every one.`),
      h("p", { class: "soft" }, "This is what a tested rule says, not personal advice."),
      d.near.length > 0 && more("near", `Close to qualifying (${d.near.length})`, nearList),
      d.cautions.length > 0 && more("cautions", `Left out for safety (${d.cautions.length})`, () => h("ul", { class: "reasons" }, d.cautions.map(c => h("li", {}, h("b", {}, c.sym), " ", plain(c.warn[0] || ""))))),
      more("made", "How the list was made", () => h("div", {}, h("p", { class: "soft" }, G ? `The engine scanned ${scanned(d)} NSE shares after the close on ${dayName(d.signals)}. It scans again around 10 pm on trading days, so the shares stay the same until then. Your amount and risk change how many to buy.`
        : d.live && d.trading ? `Prices, charts, indicators and levels are from ${when(d.made)}, as if the day ended then. About 1 in ${Math.round(1 / (1 - (d.still || 0.65)))} picks made during the day no longer qualify by the close.` : `Prices, charts and levels are from the close on ${dayName(d.signals)}. Scan while the market is open for levels at that moment.`),
        h("ol", { class: "funnel" }, d.funnel.map(([t, v]) => h("li", {}, h("b", {}, Number(v).toLocaleString("en-IN")), " ", plain(t))))))),
  ];
}

function nearList() {
  return h("ul", { class: "near" }, st.desk.near.map(w => { const q = live(w.sym); return h("li", {}, h("b", {}, w.sym), h("span", {}, `now ${price(q.price)}`), h("small", {}, `Joins the list if it closes below ${price(w.below)}`)); }));
}

const sentence = t => plain(t).replace(/^./, c => c.toUpperCase()).replace(/\.?$/, ".");
// Why a share that qualifies isn't offered: too many shares already, or too little money.
const short = () => { const d = st.desk, r = d.levels?.[d.risk.name]; return r && d.holds.length >= fitRisk(r, F.split().total).most ? "your portfolio is full" : "your balance is too low"; };
const verdict = (c, now, kind) => {
  const open = inHours(india()), oldList = listIsOld(st.desk.made);
  const word = oldList ? "Old list" : now > c.limit ? "Above your limit. Don't chase it" : now <= c.stop ? "Fell through the stop. Skip it" : kind === "ready" ? `Qualifies, but ${short()}` : open ? (kind ? "In its buying range. Your call" : "Buy now") : "Buy when the market opens";
  return { word: (G && !kind && G.word(c, { oldList, open })) || word, good: !kind && !oldList && now <= c.limit && now > c.stop };
};
// One share on the list: what matters for the decision. Everything else opens in a sheet.
function pickCard(c, kind = "") {
  const q = live(c.sym, c), v = verdict(c, q.price, kind), n = st.qty[c.sym] ?? c.qty, later = st.form.pay === "later";
  return h("article", { class: "slip pick" },
    h("header", {}, h("div", {}, h("h3", {}, c.sym), h("p", {}, c.company + (c.sector ? `, ${c.sector}` : ""))), h("div", { class: "now" }, h("b", {}, price(q.price)), change(q.change), G && q.day && h("small", { class: "closed" }, `close, ${dayName(q.day)}`))),
    h("p", { class: "state " + (v.good ? "go" : "") }, v.word),
    h("dl", { class: "levels" }, h("div", { class: "buy" }, h("dt", {}, "Buy up to"), h("dd", {}, price(c.limit))), h("div", { class: "stop" }, h("dt", {}, "Stop-loss"), h("dd", {}, price(c.stop)), h("small", {}, pct(c.stop / q.price - 1))), h("div", { class: "goal" }, h("dt", {}, "Target 1"), h("dd", {}, price(c.targets[0])), h("small", {}, pct(c.targets[0] / q.price - 1)))),
    kind !== "ready" && h("p", { class: "take" }, h("b", {}, `${n} ${n === 1 ? "share" : "shares"}`), ` for about ${rs(n * q.price)}. If the stop is hit, you lose about ${rs(lossAtStop(st.desk.costs, n, q.price, c.stop))}.`, later && " Open the details for pay later."),
    liveLink(c.sym),
    h("div", { class: "row" }, button("Chart and details", () => pickSheet(c, kind)), kind !== "ready" && (G ? G.buyButton(c, () => st.qty[c.sym] ?? c.qty, q.price) : button("I bought it", () => buySheet(bought(c)), kind ? "" : "main"))));
}
const bought = c => ({ sym: c.sym, qty: st.qty[c.sym] ?? c.qty, price: live(c.sym, c).price, hold: st.desk.hold, stop: c.stop });

function pickSheet(c, kind) {
  const d = st.desk, k = d.costs, q = live(c.sym, c), now = q.price, later = st.form.pay === "later", total = d.money.total;
  const v = verdict(c, now, kind);
  const rows = [...c.targets.map((t, i) => ({ name: "Target " + (i + 1), price: t, note: pct(t / now - 1), kind: "goal" })), { name: "Buy up to", price: c.limit, note: "limit", kind: "buy" }, { name: "Stop-loss", price: c.stop, note: pct(c.stop / now - 1), kind: "stop" }];
  const steps = ladder(rows, now), size = () => Math.max(Math.floor(Number(field.value)) || 0, 0), pledge = () => (later ? 2 * k.pledge * (1 + k.gst) : 0);
  const figures = h("div", {}), field = h("input", { type: "text", inputmode: "numeric", "aria-label": "Number of shares", value: st.qty[c.sym] ?? c.qty });
  const times = h("input", { type: "text", inputmode: "decimal", id: "x-" + c.sym, placeholder: "4.4", value: st.times[c.sym] || d.margins?.[c.sym] || "" });
  const imagine = whatIf(steps, c.stop, c.targets.at(-1), c.targets[0], v => size() * (v - now) - charge(k, "BUY", size() * now) - charge(k, "SELL", size() * v) - pledge());
  const paint = () => {
    imagine.refresh();
    const n = Math.floor(Number(field.value)), x = Number(times.value.replace(/[x\s]/gi, ""));
    if (!(n > 0)) { figures.replaceChildren(h("p", { class: "bad" }, "Enter at least 1 share.")); return; }
    st.qty[c.sym] = n;
    const L = later && validTimes(x) ? loan(k, n, now, c.stop, x) : null, loss = lossAtStop(k, n, now, c.stop) + (L ? 2 * k.pledge * (1 + k.gst) : 0), need = L ? L.own : n * now;
    if (L) { st.times[c.sym] = x; keep.set("times", st.times); }
    const most = Math.max(c.safe || 0, 0);
    figures.replaceChildren(
      facts([["Money you need", rs(need), L ? `of ${rs(n * now)}` : `${pct(need / total, 0, false)} of your portfolio`], ["Loss if the stop is hit", rs(loss), `${pct(loss / total, 1, false)} of your money, charges included`],
        L && ["Angel One lends", rs(L.borrowed), `costs ${rs(L.aDay * 30)} a month, ₹${L.aDay.toFixed(2)} a day`], L && ["Keep free for falls", rs(L.spare), "Angel One can ask for it, or sell your shares"], L && ["To break even in 30 days", price(L.even30), `${pct(L.even30 / now - 1)} from here`]]),
      n > most && most === 0 ? h("p", { class: "note strong" }, `${n === 1 ? "Even 1 share" : `${n} shares`} could lose ${rs(loss)} at the stop, ${pct(loss / total, 1, false)} of your portfolio. Your limit at ${d.risk.name.replace("_", " ")} risk is ${Number((d.risk.per_trade * 100).toFixed(2))}%.`)
        : n > most ? h("p", { class: "note strong" }, `${n} shares is too many. The stop would cost ${rs(loss)}, or ${pct(loss / total, 1, false)} of your money. At ${d.risk.name.replace("_", " ")} risk the limit is ${Number((d.risk.per_trade * 100).toFixed(2))}%, which is ${most} ${most === 1 ? "share" : "shares"}.`)
        : n > c.qty ? h("p", { class: "note" }, `The engine chose ${c.qty}, to fit your balance and leave room for the other shares.`) : "",
      kind !== "ready" && need > F.split().free ? h("p", { class: "note strong" }, `That's more than your ${rs(F.split().free)} balance to trade. The rest is in shares or kept for safety.`) : "");
  };
  const step = by => { field.value = Math.max((Math.floor(Number(field.value)) || 0) + by, 1); paint(); };
  field.addEventListener("input", paint);
  times.addEventListener("input", paint);
  paint();
  const reach = d.odds.all.reach, ok = a => a.filter(x => x[1]).length, plan = d.kinds?.[d.hold], timed = plan && plan.days > 0;
  const dlg = dialog(c.sym, h("header", { class: "pos" }, h("p", {}, h("b", {}, price(now)), change(q.change), h("small", {}, G && q.day ? `close, ${dayName(q.day)}` : `scan at ${when(d.made)}`)), h("p", { class: "soft" }, c.company + (c.sector ? `, ${c.sector}` : ""))),
    h("p", { class: "state " + (v.good ? "go" : "") }, v.word),
    liveLink(c.sym),
    more("chart-" + c.sym, "Chart", () => chartBox(c.sym, orderLines(c.limit, "Buy", c.stop, c.targets)), true),
    h("div", { class: "qty" }, h("span", {}, "Shares"), button("−", () => step(-1), "sq"), field, button("+", () => step(1), "sq")),
    later && h("div", { class: "qty" }, h("label", { for: "x-" + c.sym }, "Angel One gives", h("small", {}, "the X on the order screen")), times, h("span", { "aria-hidden": "true" }, "X")),
    figures, steps, imagine,
    h("p", { class: "soft" }, timed ? `Plan: ${plan.label}. ${d.hold === "btst" ? "Sell tomorrow before the close" : `Sell within ${plan.days} trading days`}. In that time, half of past signals reached target 1, a quarter reached target 2 and a tenth reached target 3.`
      : `How often past signals got there: target 1, ${pct(reach["0.5"], 0, false)}. Target 2, ${pct(reach["1"], 0, false)}. Target 3, ${pct(reach["2"], 0, false)}.`),
    more("tech-" + c.sym, `Chart checks: ${ok(c.tech)} of ${c.tech.length} passed`, () => checks(c.tech)),
    c.checks.length > 0 && more("co-" + c.sym, `Company checks: ${ok(c.checks)} of ${c.checks.length} passed`, () => h("div", {}, checks(c.checks), c.news.length > 0 && h("div", {}, h("h4", {}, "In the news"), h("ul", { class: "reasons" }, c.news.map(t => h("li", {}, t)))))),
    more("how-" + c.sym, G ? "How to buy it" : "How to buy it in Angel One", () => h("ol", { class: "steps" }, h("li", {}, `Open ${c.sym} (NSE) in ${BROKER} and tap Buy.`), h("li", {}, `Choose ${later ? "Pay Later" : "Delivery"}, and enter the number of shares.`), h("li", {}, `Choose Limit and enter ${price(c.limit)}. You usually pay the market price, never more than this.`), h("li", {}, "When it's bought, tap “I bought it” here. You'll get the stop-loss order to place."))),
    h("div", { class: "row stick" }, button("Close", () => dlg.close()), G ? G.buyButton(c, () => st.qty[c.sym] ?? c.qty, now) : button("I bought it", () => buySheet(bought(c)), kind ? "" : "main")));
  dlg.classList.add("tall");
  dlg.addEventListener("close", () => { if (!document.querySelector("dialog[open]")) draw(); });          // the short card shows the quantity you chose here
}
const checks = list => h("ul", { class: "checks" }, list.map(([t, yes]) => h("li", { class: yes ? "yes" : "no" }, h("span", { class: "sr" }, yes ? "Passed: " : "Failed: "), plain(t))));

// ---- Portfolio -----------------------------------------------------------------------------
const F = folio({ st, keep, button, facts, more, dialog, plain, live, plotWidth, chartBox, orderLines, liveLink, BROKER, GUEST, moneySheet, draw: () => draw(), go: t => go(t), wantsGuard: () => (G ? G.wantsGuard() : true),
  sellButton: (x, sell) => (G ? G.sellButton(x, sell) : button("I sold it", () => sellSheet(x), sell ? "main" : "")),
  book: (x, n, p, done) => (G ? G.book(x, n, p, done) : button("Yes, I sold", () => { done?.(); sellSheet(x, { qty: n, price: p }); }, "main")),
  keepOn: (x, target) => { ask({ do: "keep", sym: x.sym, target }); if (!G) say(target ? `Noted. You're keeping ${x.sym}.` : `Noted. ${x.sym} runs without profit orders.`); },
  alerts: () => !GUEST && !keep.get("alerts") && h("p", {}, "Want to know the moment a target is crossed? ", h("a", { href: (JOIN ? "../" : "") + "alerts/" }, "Set up phone alerts"), "."),
  planLink: x => !G && st.desk.kinds && !x.pending && h("p", {}, h("button", { type: "button", class: "link", onclick: () => planSheet(x) }, "Change how long to hold")),
  moreButton: x => !G && button("Bought more", () => buySheet({ sym: x.sym, qty: "", price: live(x.sym, x).price })),
  fixLink: x => !G && h("p", { class: "center" }, h("button", { type: "button", class: "link", onclick: () => fixSheet(x) }, "Correct a typing mistake")) });

const PLAN_NAME = { btst: "BTST", week: "1 week", short: "10–15 days", long: "15–30 days" };
// Everything you recorded: what the engine has, and what is still on its way.
function myOrders() {
  const have = new Set(st.desk.orders.map(o => o.ticket)), clock_ = at => when(at).replace(/^.*, /, "");
  const text = o => (["bought", "sold", "fix"].includes(o.do) ? `${o.qty} × ${price(o.price)}${PLAN_NAME[o.hold] && o.do === "bought" ? `, ${PLAN_NAME[o.hold]}` : ""}${o.pnl != null ? `, result ${rs(o.pnl, true)}` : ""}` : o.do === "remove" ? "Purchase taken back" : "");
  const line = o => { const amount = o.do === "add" ? o.moved ?? o.amount : o.moved; return { do: amount < 0 ? "take" : o.do === "cash" ? "add" : o.do, title: o.sym || (amount < 0 ? "Money taken out" : "Money added"), line: o.sym ? text(o) : rs(Math.abs(amount ?? 0)) }; };
  const sent = st.desk.orders.filter(o => !["watch", "unwatch", "margin", "keep", "plan"].includes(o.do)).map(o => ({ at: o.at, time: clock_(o.at), state: o.ok ? "saved" : "refused", why: o.ok ? "" : plain(o.text), ...line(o) }));
  const mine = outbox.items.filter(x => !have.has(x.ticket) && (x.state === "failed" || !["watch", "unwatch", "keep", "plan"].includes(x.a.do))).map(x => { const at = new Date(x.at + 5.5 * 3600e3).toISOString().slice(0, 19) + "+05:30"; return { at, time: clock_(at), state: x.state === "failed" ? "failed" : "saving", why: x.why, ...line({ ...x.a, moved: x.a.amount }),
    act: x.state === "failed" && [button("Discard", () => outbox.drop(x.ticket)), button("Try again", () => outbox.again(x.ticket), "main")] }; });
  return [...sent, ...mine].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
const ownSwitch = () => OWN && choice("mode", [["practice", "Practice money"], ["real", "Real trades"]], "real", v => v === "practice" && side("practice"), "Account", true);
function tradesView() {
  if (G) return G.view();
  const d = st.desk, now = F.all(), x = F.split(), m = st.market, paid = d.money.paid_in ?? x.total - now.reduce((a, r) => a + r.money, 0) - d.closed.reduce((a, t) => a + t.pnl, 0), H = d.history || [];
  const line = H.length > 1 ? H.map(([day, equity, nav, ix]) => ({ d: day, total: equity, you: nav / H[0][2] * 100, nifty: ix / H[0][3] * 100 })) : null, bad = outbox.failed.length;
  const record = button("Record a purchase", () => buySheet(null), "small");
  return F.screen({
    top: [F.top({ lead: OWN ? ownSwitch() : m?.indices?.length > 0 && h("button", { type: "button", class: "tape", onclick: () => go("market"), "aria-label": "Open the market screen" }, m.indices.slice(0, 3).map(i => h("span", {}, i.name, " ", change(i.change)))),
      value: x.total, today: now.reduce((a, r) => a + r.today, 0), day: now.length > 0 && (m?.today ? "Today" : "Last session"), result: x.total - paid, base: "Overall", basis: paid }), F.todo(now),
      bad > 0 && h("div", { class: "note strong alert", role: "alert" }, h("p", {}, `${bad} ${bad === 1 ? "entry wasn't" : "entries weren't"} saved.`), button("Open Orders", () => F.show("orders"), "small"))],
    counts: { holds: d.holds.length, orders: outbox.open.length + bad }, alarm: bad ? "orders" : "",
    panels: {
      holds: () => F.holdings(now, { add: record, empty: h("div", { class: "empty" }, h("p", {}, "No shares yet. Find a trade, buy it in Angel One, then tap “I bought it”. The engine checks it every evening and says when to sell."), h("div", { class: "row" }, button("Record a purchase", () => buySheet(null)), button("Find trades", () => go("find"), "main"))) }),
      orders: () => F.orders(myOrders(), h("div", { class: "tools" }, h("p", { class: "soft" }, "What you've recorded here"), record)),
      funds: () => F.funds({ paid, result: x.total - paid }),
      results: () => F.results({ line, closed: d.closed, extra: [
        d.past?.length > 0 && h("div", {}, h("h2", { class: "gap" }, "What earlier suggestions did"), h("ul", { class: "quotes" }, [...d.past].reverse().map(([sym, day, v]) => h("li", {}, h("span", { class: "name" }, sym, h("small", {}, `suggested ${dayName(day)}`)), change(v, 1))))),
        d.paper && h("div", {}, h("h2", { class: "gap" }, "Practice account"), h("p", {}, "The same rule trades pretend money every evening, so you can judge it without risk."),
          facts([["Value", rs(d.paper.value)], ["Evenings so far", d.paper.nights], ["Finished trades", d.paper.trades]]),
          d.paper.holds.length > 0 && h("ul", { class: "quotes" }, d.paper.holds.map(p => { const q = live(p.sym); return h("li", {}, h("span", { class: "name" }, p.sym, h("small", {}, `${p.qty} × ${price(p.entry)}`)), h("b", {}, price(q.price)), change(q.price ? q.price / p.entry - 1 : null, 1)); }))) ] }),
    },
  });
}

// ---- Watchlist -----------------------------------------------------------------------------
function watchView() {
  const d = st.desk, box = symbolBox("Add a share", ""), bad = h("p", { class: "bad", role: "alert" });
  const add = e => {
    e.preventDefault();
    const x = box.v;
    bad.textContent = !x ? "Choose the share from the list as you type." : d.watch.includes(x) ? `${x} is already here.` : d.watch.length >= 20 ? "Twenty is the most. Remove one first." : "";
    if (!bad.textContent) ask({ do: "watch", sym: x }, `Adding ${x}`);
  };
  return [
    h("section", {}, h("form", { onsubmit: add }, box.box, bad, h("div", { class: "row" }, h("button", { class: "btn main", type: "submit", disabled: false }, "Add to watchlist")))),
    h("section", {}, h("h2", {}, "Shares you follow"), d.watch.length ? d.watch.map(x => {
      const q = live(x);
      return h("article", { class: "follow" }, h("header", {}, h("h3", {}, x), h("div", { class: "now" }, h("b", {}, price(q.price)), change(q.change))),
        q.today ? dayRange(q) : h("p", { class: "soft" }, "Last close"),
        liveLink(x),
        more("watch-" + x, "Chart", () => h("div", {}, chartBox(x, []), h("div", { class: "row" }, button(`Remove ${x}`, () => ask({ do: "unwatch", sym: x }, `Removing ${x}`))))));
    }) : h("p", {}, "Add shares to see their price and chart here. Following a share doesn't make the engine buy it.")),
    d.near.length > 0 && h("section", {}, h("h2", {}, "The engine is watching"), h("p", { class: "soft" }, "Strong shares that need one more dip to join the buy list."), nearList()),
  ];
}

// ---- opening the desk ----------------------------------------------------------------------
function lockView() {
  const input = h("input", { type: "password", autocomplete: "off", spellcheck: "false", placeholder: "github_pat_…", id: "key" }), bad = h("p", { class: "bad", role: "alert" }, st.trouble?.message || "");
  const open = async e => {
    e.preventDefault();
    const key = input.value.trim();
    if (/^gh[pous]_/.test(key)) { bad.textContent = "That kind of key opens everything you own on GitHub. Make the limited one with the button above."; return; }
    if (!/^github_pat_\w{20,}$/.test(key)) { bad.textContent = "That doesn't look like the whole key. It starts with github_pat_"; return; }
    bad.textContent = "";
    go1.disabled = true; go1.textContent = "Opening…";
    const gh = new Github(key);
    try {
      const [d, own] = await Promise.all([gh.desk(), gh.portfolio().catch(() => null)]);
      if (d?.version !== 1) throw new Trouble("other", "The engine hasn't made its first list for this site yet.");
      st.gh = gh; st.scan = d; st.own = own; compose_(); st.trouble = null; keep.set("key", key);
      st.market = await gh.market().catch(() => null);
      st.loadedAt = Date.now(); store(); draw(); freshen(5);
    } catch (e2) { bad.textContent = e2 instanceof Trouble ? e2.message : "Something went wrong. Try again."; go1.disabled = false; go1.textContent = "Open my desk"; }
  };
  const go1 = h("button", { class: "btn main tall", type: "submit" }, "Open my desk"), repo = REPO.split("/")[1];
  return h("main", { class: "lock" }, h("h1", {}, "Trade desk"), h("p", {}, "Your trades live in your private GitHub repository. This page needs a key to open it, once on each phone."),
    h("ol", { class: "steps" }, h("li", {}, h("a", { class: "btn", href: KEY_PAGE, target: "_blank", rel: "noopener noreferrer" }, "Make a key on GitHub")),
      h("li", {}, "Under Repository access, choose ", h("b", {}, "Only select repositories"), " and pick ", h("b", {}, repo), "."),
      h("li", {}, "Under Permissions, check that Contents says Read-only and Actions says Read and write. Tap ", h("b", {}, "Generate token"), " and copy the key."),
      h("li", {}, "Come back and paste it here.")),
    h("form", { onsubmit: open }, h("label", { class: "field", for: "key" }, h("span", {}, "Your key"), input), bad, go1),
    h("p", { class: "soft" }, "Were you invited? ", h("a", { href: JOIN ? "./" : "join/" }, "Sign in with Google instead"), "."),
    h("p", { class: "soft" }, "The key stays in this browser and is sent only to GitHub. It can read your trade desk and press its buttons. It can't place an order or reach your Angel One account. Don't use it on a shared phone."));
}
function theme(v) { v === "auto" ? delete document.documentElement.dataset.theme : document.documentElement.dataset.theme = v; }
function settings() {
  const d = dialog("Settings", choice("theme", [["auto", "Same as phone"], ["light", "Light"], ["dark", "Dark"]], keep.get("theme") || "auto", v => { keep.set("theme", v); theme(v); }, "Colours"), h("p", {}, "This phone holds a key to your private repository."), facts([["Engine's last scan", when(st.desk.made)], ["Last prices", st.market ? when(st.market.made) : "none yet"]]),
    h("p", { class: "soft" }, "While the market is open, prices refresh when you open this page, every 10 minutes while you keep it open, and when you tap refresh."),
    h("div", { class: "row" }, h("a", { class: "btn", href: (JOIN ? "../" : "") + "alerts/" }, "Phone alerts for targets and stops")),
    h("div", { class: "row" }, h("a", { class: "btn", href: `https://github.com/${REPO}`, target: "_blank", rel: "noopener noreferrer" }, "Open repository"), OWN ? button("Invite friends and family", () => side("practice", "settings")) : h("a", { class: "btn", href: "join/" }, "Invite friends and family"), button("Remove key from this phone", () => { d.close(); forget(); })),
    h("div", { class: "row" }, button("Done", () => d.close(), "main")));
}
function forget() {
  for (const k of ["key", "last", "wait", "times", "form", "out", "guards", "sort"]) keep.set(k, null);
  outbox.items = [];
  Object.assign(st, { gh: null, scan: null, own: null, known: null, desk: null, market: null, wait: null, trouble: null, times: {}, qty: {}, form: { add: "", risk: "", pay: "full", hold: "rule" }, tab: HOME });
  if (JOIN) return side(null);
  draw();
}
// On the join page the owner has two desks: practice, like everyone else, and their own. Each starts cleanly.
async function side(v, open = null) {
  for (let i = 0; i < 20 && outbox.open.some(x => !x.sent); i++) await new Promise(r => setTimeout(r, 250));        // let a purchase leave first
  for (const [k, x] of [["side", v], ["want", v === "practice" ? "practice" : null], ["open", open]]) try { x ? localStorage.setItem("guest." + k, JSON.stringify(x)) : localStorage.removeItem("guest." + k); } catch { /* private mode */ }
  location.hash = ""; location.reload();
}

// An open page would go on showing the version it started with, so it looks for a newer one and changes over when nothing is in progress.
const BUILD = Number(new URL(import.meta.url).searchParams.get("v")) || 0;
let newer = 0, looked = 0;
async function renew() {
  if (!BUILD || document.visibilityState !== "visible") return;
  if (Date.now() - looked > 300000) {
    looked = Date.now();
    const t = await fetch(location.pathname, { cache: "no-store" }).then(r => (r.ok ? r.text() : "")).catch(() => "");
    newer = Number(t.match(/app\.js\?v=(\d+)/)?.[1]) || 0;
  }
  if (newer <= BUILD || document.querySelector("dialog[open]") || document.activeElement?.matches?.("input[type=text],input[type=email]") || st.wait || st.finding || st.pricing || outbox.open.length) return;
  try { if (sessionStorage.getItem("tried") === String(newer)) return; sessionStorage.setItem("tried", newer); } catch { return; }              // once for each version, never round in circles
  location.reload();
}

// ---- the frame -----------------------------------------------------------------------------
function status() {
  const m = st.market, open = inHours(india());
  if (G) return G.status();
  if (st.pricing) return "Getting prices…";
  if (!m) return "No prices yet";
  if (open && !m.today) return "No trading today, or prices are late";
  return `${open ? "Market open" : "Market closed"}. Prices ${when(m.made)}`;
}
function topBar() {
  return h("header", { class: "top" }, h("div", {}, h("h1", {}, "Trade desk"), h("p", { role: "status" }, status())),
    h("button", { type: "button", class: "round" + (st.pricing ? " busy" : ""), "aria-label": G ? "Refresh" : "Refresh prices", disabled: st.pricing, onclick: () => { if (G) return G.refresh(); reload(); newPrices(true); } }, icon("refresh")),
    h("button", { type: "button", class: "round", "aria-label": "Settings", onclick: () => (G ? G.settings() : settings()) }, icon("gear")));
}
function drawTop() { document.querySelector(".top")?.replaceWith(topBar()); }
function waitBar() {
  const w = st.wait;
  return w && h("div", { class: "wait", role: "status" }, h("p", {}, w.label, h("span", {})), h("span", { class: "track" }, h("i", {})));
}
function tick() {
  const e = document.querySelector(".wait"), w = st.wait;
  if (!e || !w) return;
  const sec = Math.round((Date.now() - w.at) / 1000);
  e.querySelector("p span").textContent = sec > 150 ? `${sec} s, slower than usual` : `${sec} s of about 90`;
  e.querySelector("i").style.width = Math.min(96, sec / 96 * 100) + "%";
}
function go(tab) {
  if (location.hash.slice(1) === tab) { st.tab = tab; draw(); scrollTo(0, 0); } else location.hash = tab;
}
const VIEWS = { market: marketView, find: findView, trades: tradesView, watch: watchView };

let later = false;
function draw() {
  if (GUEST && !st.desk) { app.replaceChildren(G ? G.door() : h("p", { class: "boot" }, "Opening…")); return; }
  if (!GUEST && !st.gh) { app.replaceChildren(lockView()); return; }
  if (!st.desk) { app.replaceChildren(topBar(), h("main", {}, st.trouble ? trouble() : h("p", { class: "boot" }, "Opening your desk…"))); return; }
  const typing = document.activeElement;
  if (typing && app.contains(typing) && typing.matches("input[type=text]") && app.dataset.tab === st.tab) {      // never pull the keyboard away
    later = true; drawTop(); swapWait(); return;
  }
  later = false;
  const y = app.dataset.tab === st.tab ? scrollY : 0, alarm = outbox.failed.length > 0 || st.desk.holds.some(x => { const r = F.holdNow(x); return r.sell || F.crossed(r).length; });
  let view;
  try { view = VIEWS[st.tab](); } catch (e) { console.error(e); view = [h("p", { class: "note strong" }, "This screen couldn't be shown. Tap refresh.")]; }
  app.replaceChildren(topBar(), h("nav", {}, TABS.map(([id, t]) => h("button", { type: "button", "aria-current": st.tab === id ? "page" : null, onclick: () => go(id) }, icon(id), t, id === "trades" && alarm && h("span", { class: "alarm" }, h("span", { class: "sr" }, "needs attention"))))),
    h("main", { class: st.tab }, st.trouble && trouble(), view), waitBar() || "");
  app.dataset.tab = st.tab;
  tick();
  scrollTo(0, y);
}
function swapWait() { document.querySelector(".wait")?.remove(); const w = waitBar(); if (w) app.append(w); tick(); }
function trouble() {
  const t = st.trouble;
  return h("div", { class: "note strong", role: "alert" }, h("p", {}, t.message), h("div", { class: "row" }, t.link?.startsWith("https://github.com/") && h("a", { class: "btn", href: t.link, target: "_blank", rel: "noopener noreferrer" }, "See what happened"),
    t.kind === "access" || t.kind === "missing" ? button("Use a new key", forget) : button("Try again", () => { st.trouble = null; draw(); G ? G.refresh() : reload(); })));
}

function start() {
  if (window.top !== window.self) { app.replaceChildren(h("p", { class: "boot" }, "Open this page on its own.")); return; }
  theme(keep.get("theme") || "auto");
  const key = GUEST ? null : keep.get("key"), last = GUEST ? null : keep.get("last"), hash = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : HOME);
  if (key) st.gh = new Github(key);
  if (key && (last?.scan || last?.desk)?.version === 1) { st.scan = last.scan || last.desk; st.own = last.own || null; st.market = last.market; compose_(); }
  st.tab = hash();
  draw();
  addEventListener("hashchange", () => { st.tab = hash(); document.activeElement?.blur?.(); draw(); scrollTo(0, 0); });
  app.addEventListener("focusout", () => setTimeout(() => { if (later) draw(); }, 150));
  let w = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== w) { w = innerWidth; draw(); } });
  document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible" && (st.gh || G) && Date.now() - st.loadedAt > 60000) { if (G) await G.refresh(true); else { await reload(); freshen(5); } } renew(); });
  setInterval(() => { if ((!st.gh && !G) || !st.desk) return; if (!st.pricing && document.activeElement?.closest?.(".top") == null) drawTop(); freshen(10); renew(); }, 60000);
  setInterval(tick, 1000);
  renew();
  if (GUEST) {
    const kit = { st, app, keep, draw, go, button, facts, choice, more, dialog, tell, say, number, symbolBox, plain, live, buySheet, sellSheet, plotWidth, failed, theme, moneySheet, F, side, ownKey: () => !!peek("desk.key") };
    import("./guest.js?v=2612281316").then(m => { G = m.guest(kit); return G.start(); }).catch(e => { console.error(e); app.replaceChildren(h("p", { class: "boot" }, "This page couldn't start. Check your connection and reload it.")); });
    return;
  }
  if (st.gh) {
    if (st.wait && Date.now() - st.wait.at < 10 * 60000) finish(st.wait);           // the page was closed while a request ran
    else { st.wait = null; keep.set("wait", null); }
    reload().then(() => { outbox.pump(); freshen(5); });
  }
}
start();

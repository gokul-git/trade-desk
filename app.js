import { Github, REPO, Trouble } from "./github.js?v=2612241653";
import { rs, price, pct, lossAtStop, charge, loan, validTimes, fitRisk, readAmount, india, inHours, dayName, when, listIsOld } from "./money.js?v=2612241653";
import { stats } from "./book.js?v=2612241653";
import { h, s, change, ladder, whatIf, dayRange, dial, candles, compare, dayLine, tiles, share2 } from "./draw.js?v=2612241653";

const app = document.getElementById("app");
const RISKS = [["low", "Low"], ["medium", "Medium"], ["high", "High"], ["very_high", "Very high"]];
const PAYS = [["full", "Full payment"], ["later", "Pay later"], ["intraday", "Intraday"]];
const GUEST = document.body.dataset.mode === "guest";       // the page for people you invite: same screens, their own record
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
  gh: null, desk: null, market: null, tab: HOME, index: "Nifty 50", sector: null, movers: "up", trouble: null, wait: keep.get("wait"), pricing: false, loadedAt: 0,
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
// The newest price known for a share: the market file, or the last scan if that is newer.
function live(sym, fallback) {
  const q = st.market?.quotes?.[sym];
  const newer = q && q.price && (!st.desk?.made || fallback?.price == null || st.market.made > st.desk.made);
  if (newer) return q;
  if (fallback?.price != null) return { ...(q || {}), price: fallback.price };
  const c = st.desk?.charts?.[sym]?.c?.at(-1);
  return q?.price ? q : { price: c ?? null, change: null, today: false };
}
const age = made => (made ? (Date.now() - Date.parse(made)) / 60000 : Infinity);

function store() { keep.set("last", { desk: st.desk, market: st.market }); }

async function reload() {
  if (!st.gh) return;
  try {
    const gh = st.gh, [d, m] = await Promise.all([gh.desk(), gh.market().catch(e => { if (e.kind === "key") throw e; return null; })]);
    if (gh !== st.gh) return;
    if (d?.version !== 1) throw new Trouble("other", "The engine sent something this page doesn't understand. Reload the page.");
    st.desk = d;
    if (m) st.market = m;
    st.trouble = null;
    st.loadedAt = Date.now();
    store();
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
  finally { st.pricing = false; draw(); }
}
function freshen(limit) {
  if (st.gh && !st.pricing && !st.wait && document.visibilityState === "visible" && inHours(india()) && age(st.market?.made) > limit) newPrices();
}

// What a button asks for. Your own desk sends it to GitHub as words. An invited person's desk does it on the spot.
const PLAN = { btst: " btst", week: " 1 week", short: " 10-15 days", long: " 15-30 days", rule: "" };
const words = a => a.do === "find" ? `find${a.cash != null ? " cash " + a.cash : ""} ${a.risk.replace("_", " ")}${a.pay === "later" ? " pay later" : ""}${PLAN[a.hold] || ""}`
  : a.do === "cash" ? `cash ${a.cash}`
  : a.do === "bought" ? `bought ${a.sym} ${a.qty} ${a.price}${a.times ? ` pay later ${a.times}x` : ""}${PLAN[a.hold] || ""}` : a.do === "sold" ? `sold ${a.sym} ${a.qty} ${a.price}` : `${a.do} ${a.sym}`;
function ask(a, label) { document.activeElement?.blur?.(); return G ? G.act(a, label) : send(words(a), a.do === "unwatch" ? "watch" : a.do, label); }

// One button press: send it, follow it, show the answer. One at a time, so nothing gets lost.
async function send(text, kind, label) {
  if (st.wait) { say("Wait for the last request to finish first."); return; }
  const wait = { ticket: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, kind, label, at: Date.now(), stage: "sending", unsure: false };
  st.wait = wait; st.trouble = null; keep.set("wait", wait); draw();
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
    const d = await gh.follow(wait, stage => { wait.stage = stage; tick(); });
    if (gh !== st.gh) return;
    st.wait = null; keep.set("wait", null);
    st.desk = d; st.loadedAt = Date.now(); store();
    answered(wait, d.reply);
  } catch (e) {
    if (gh !== st.gh) return;
    st.wait = null; keep.set("wait", null);
    failed(e);
  }
}

function answered(wait, reply) {
  const [first, ...rest] = reply.text.split("\n\n");
  if (wait.kind === "find") {
    if (reply.ok) { st.qty = {}; st.form.add = ""; }        // the new money is in the balance now, so it must not be added twice
    st.tab = "find"; draw();
    if (!reply.ok) return tell("Nothing changed", [plain(first)]);
    document.getElementById("found")?.scrollIntoView({ block: "start" });
  } else if (wait.kind === "bought" || wait.kind === "sold") {
    if (reply.ok) st.tab = "trades";
    draw();
    const extra = rest.filter(t => /scan after it failed/.test(t));
    tell(reply.ok ? (wait.kind === "bought" ? "Purchase recorded" : "Sale recorded") : "Not recorded", [plain(first), ...extra.map(plain)]);
    if (reply.ok) newPrices();
  } else if (wait.kind === "cash") {
    st.tab = "trades"; draw();
    reply.ok ? say("Your portfolio money is updated.") : tell("Nothing changed", [plain(first)]);
  } else { draw(); say(plain(first)); if (reply.ok) newPrices(); }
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
// What is where: in shares, kept safe, and free to trade. `extra` is money about to be added.
function split(extra = 0) {
  const m = st.desk.money, inShares = st.desk.holds.reduce((a, x) => a + x.qty * live(x.sym, x).price, 0), tied = m.tied || 0, used = inShares - (m.borrowed || 0), cash = m.cash + extra, total = cash + used;       // tied: practice orders waiting to be filled
  const safe = Math.min(m.reserve * total, cash);
  return { total, used: used + tied, safe: Math.min(safe, Math.max(cash - tied, 0)), free: Math.max(cash - safe - tied, 0), short: cash - tied < m.reserve * total - 1 };
}
const percent = v => Math.round(v * 100) + "%";
function moneyBar(extra = 0) {
  const x = split(extra), rows = [["used", "In running trades", x.used], ["safe", `Kept for safety (${percent(st.desk.money.reserve)})`, x.safe], ["free", "Balance to trade", x.free]];
  const bar = h("div", { class: "stack", role: "img", "aria-label": rows.map(r => `${r[1]} ${rs(r[2])}`).join(", ") }, rows.filter(r => r[2] > 0).map(([k, , v]) => { const e = h("i", { class: k }); e.style.flexGrow = v; return e; }));
  return h("div", { class: "money" }, bar, h("ul", {}, rows.map(([k, t, v]) => h("li", { class: k }, h("span", {}, t), h("b", {}, rs(v)), h("small", {}, x.total > 0 ? percent(v / x.total) : "")))),
    x.short && h("p", { class: "note" }, "Your cash is below the safety amount, so there's nothing left to trade until you sell something or add money."));
}
function moneySheet() {
  const m = st.desk.money, amount = number("Amount", "", { inputmode: "numeric", placeholder: "10,000" }), out = h("div", {}), bad = h("p", { class: "bad", role: "alert" });
  let way = "add";
  const sum = () => { bad.textContent = ""; const v = readAmount(amount.input.value) || 0; out.replaceChildren(moneyBar(way === "add" ? v : -Math.min(v, m.cash))); };
  const d = dialog("Add or take out money", h("p", { class: "soft" }, G ? "Change how much this portfolio has." : `Move the money in ${BROKER} first. This keeps the numbers here the same as your account. It isn't counted as profit or loss.`),
    choice("way", [["add", "Add"], ["take", "Take out"]], way, v => { way = v; sum(); }, "What you did", true), amount.box, out, bad,
    h("div", { class: "row" }, button("Cancel", () => d.close()), button("Save", () => {
      const v = readAmount(amount.input.value);
      bad.textContent = !(v > 0) ? "Enter an amount." : way === "take" && v > m.cash ? `Only ${rs(m.cash)} is in cash.` : v > 1e7 ? "Enter less than ₹1 crore." : "";
      if (bad.textContent) return;
      d.close();
      ask({ do: "cash", cash: Math.round((m.cash + (way === "add" ? v : -v)) * 100) / 100 }, way === "add" ? `Adding ${rs(v)}` : `Taking out ${rs(v)}`);
    }, "main")));
  d.addEventListener("input", sum);
  sum();
}

// How long to hold, with what testing showed.
function pickPeriod(value, pick) {
  const K = st.desk.kinds, order = ["btst", "week", "short", "long", "rule"], line = h("p", { class: "soft" });
  const tell_ = v => { const k = K[v], a = k.all, r = k.recent; line.textContent = `${v === "rule" ? "Sells when the share loses strength, usually after about 6 weeks. The best tested of the five. " : v === "btst" ? "Buy today, sell tomorrow. " : ""}After charges, ${pct(a.win, 0, false)} of past signals made money, average ${pct(a.avg)}. Since 2025: ${pct(r.win, 0, false)}, average ${pct(r.avg)}.`; };
  tell_(value);
  return h("div", { class: "period" }, choice("hold", order.map(v => [v, K[v].label.replace(" to ", "–")]), value, v => { pick(v); tell_(v); }, "How long to hold"), line);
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

function buySheet(pick) {
  const k = st.desk.costs, sym = pick?.sym;
  const share = sym ? null : symbolBox("Share", "", x => { if (!cost.input.value) cost.input.value = paise(live(x).price); sum(); });
  const qty = number("Shares bought", pick?.qty ?? "", { inputmode: "numeric" }), cost = number("Price paid each", paise(pick?.price));
  const times = number("X shown in Angel One", st.times[sym] || st.desk.margins?.[sym] || "", {}, "For example 4.4");
  let pay = !G && st.form.pay === "later" ? "later" : "full";
  let hold = pick?.hold || "rule";
  const out = h("p", { class: "sum" }), bad = h("p", { class: "bad", role: "alert" });
  const sum = () => {
    times.box.hidden = pay !== "later";
    bad.textContent = "";
    const v = qty.v * cost.v;
    out.textContent = !(v > 0) ? "" : pay === "later" ? (validTimes(times.v) ? `You paid ${rs(v / times.v)} and Angel One lent ${rs(v - v / times.v)}.` : "") : `You paid ${rs(v)}, plus about ${rs(charge(k, "BUY", v))} in charges.`;
  };
  const save = () => {
    const x = sym || share.v, p = cost.v, n = qty.v, ref = x && live(x, sym === x ? pick : null).price;
    const wrong = !x ? "Choose the share from the list." : !(Number.isInteger(n) && n > 0) ? "Enter a whole number of shares." : !(p > 0) ? "Enter the price you paid."
      : pay === "later" && !validTimes(times.v) ? "Enter the X from Angel One, between 1 and 6." : ref && (p < ref * 0.7 || p > ref * 1.3) ? `${x} trades near ${price(ref)}. Check the price you typed.`
      : st.desk.holds.some(b => b.sym === x) ? `${x} is already in your portfolio. Record it as sold first if you need to correct it.` : "";
    if (wrong) { bad.textContent = wrong; return; }
    if (pay === "later") { st.times[x] = times.v; keep.set("times", st.times); }
    d.close();
    ask({ do: "bought", sym: x, qty: n, price: p, times: pay === "later" ? times.v : null, hold }, `Recording ${n} ${x}`);
  };
  const d = dialog(sym ? `Bought ${sym}` : "Record a purchase", h("p", { class: "soft" }, `Buy in ${BROKER} first. This only writes it down, so the engine can watch it for you.`),
    share?.box, h("div", { class: "two" }, qty.box, cost.box), !G && choice("paid", PAYS.slice(0, 2), pay, v => { pay = v; sum(); }, "How you paid"), times.box, !G && st.desk.kinds && pickPeriod(hold, v => { hold = v; }), out, bad,
    h("div", { class: "row" }, button("Cancel", () => d.close()), button("Record purchase", save, "main")));
  d.addEventListener("input", sum);
  sum();
}

function sellSheet(hold) {
  const now = live(hold.sym, hold), qty = number("Shares sold", hold.qty, { inputmode: "numeric" }), got = number("Price got each", paise(now.price));
  const out = h("p", { class: "sum" }), bad = h("p", { class: "bad", role: "alert" });
  const sum = () => {
    bad.textContent = "";
    const n = qty.v, p = got.v;
    if (!(n > 0 && p > 0)) { out.textContent = ""; return; }
    const part = n / hold.qty, pledge = hold.borrowed > 0 ? st.desk.costs.pledge * (1 + st.desk.costs.gst) : 0;
    out.textContent = `Result after charges: ${rs(n * (p - hold.entry) - hold.costs * part - charge(st.desk.costs, "SELL", n * p) - pledge, true)}`;
  };
  const save = () => {
    const n = qty.v, p = got.v;
    const wrong = !(Number.isInteger(n) && n > 0 && n <= hold.qty) ? `Enter a whole number up to ${hold.qty}.` : !(p > 0) ? "Enter the price you got." : now.price && (p < now.price * 0.7 || p > now.price * 1.3) ? `${hold.sym} trades near ${price(now.price)}. Check the price you typed.` : "";
    if (wrong) { bad.textContent = wrong; return; }
    d.close();
    ask({ do: "sold", sym: hold.sym, qty: n, price: p }, `Recording the sale of ${n} ${hold.sym}`);
  };
  const d = dialog(`Sold ${hold.sym}`, h("p", { class: "soft" }, `Sell in ${BROKER} first. This only writes it down.`), h("div", { class: "two" }, qty.box, got.box), out, bad,
    h("div", { class: "row" }, button("Cancel", () => d.close()), button("Record sale", save, "main")));
  d.addEventListener("input", sum);
  sum();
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
function findView() {
  const d = st.desk, f = st.form;
  const save = () => keep.set("form", { ...f, add: "" });
  if (!f.risk) f.risk = d.risk.name;
  if (!d.kinds || G || !d.kinds[f.hold]) f.hold = "rule";
  if (G) f.pay = "full";
  const busy = st.wait?.kind === "find" || st.finding;
  const bad = h("p", { class: "bad", role: "alert" }), hint = h("p", { class: "soft" }), pot = h("div", {}), main = h("button", { class: "btn main tall", type: "submit", disabled: !!st.wait || st.finding });
  const extra = () => { const v = f.add.trim() ? readAmount(f.add) : 0; return v; };
  const amount = h("input", { type: "text", inputmode: "numeric", autocomplete: "off", value: f.add, id: "amount", placeholder: "0", oninput: () => { f.add = amount.value; paint(); },
    onblur: () => { const v = readAmount(amount.value); if (v) { f.add = amount.value = v.toLocaleString("en-IN"); } } });
  const paint = () => {
    bad.textContent = "";
    const x = split(extra() || 0), r = d.levels?.[f.risk] ? fitRisk(d.levels[f.risk], x.total) : null;
    pot.replaceChildren(h("p", { class: "ready" }, h("span", {}, "Balance to trade"), h("b", {}, rs(x.free))), moneyBar(extra() || 0));
    main.textContent = busy ? "Finding trades…" : `Find trades for ${rs(x.free)}`;
    hint.textContent = r ? `One trade can lose about ${Number((r.per_trade * 100).toFixed(2))}% of your portfolio (${rs(r.per_trade * x.total)}), with at most ${r.most} shares at a time.` : "";
  };
  const go = () => {
    const v = extra(), x = split(v || 0);
    if (Number.isNaN(v) || v < 0) { bad.textContent = "Enter the new money as a number, or leave it empty."; amount.focus(); return; }
    if (v > 1e7) { bad.textContent = "Enter less than ₹1 crore."; return; }
    if (x.total < 10000) { bad.textContent = "The portfolio needs at least ₹10,000. Charges eat smaller amounts."; amount.focus(); return; }
    ask({ do: "find", cash: v > 0 ? Math.round((d.money.cash + v) * 100) / 100 : null, add: v, risk: f.risk, pay: f.pay, hold: f.hold }, `Finding trades for ${rs(x.free)}`);
  };
  paint();
  const form = h("form", { class: "ask", onsubmit: e => { e.preventDefault(); go(); } }, pot,
    h("label", { class: "field", for: "amount" }, h("span", {}, "Add new money (optional)"), h("span", { class: "rupee" }, h("i", { "aria-hidden": "true" }, "₹"), amount)),
    h("div", { class: "chips" }, [10000, 25000, 50000, 100000].map(v => button("+" + rs(v), () => { f.add = amount.value = ((extra() || 0) + v).toLocaleString("en-IN"); paint(); }))),
    !G && d.kinds && pickPeriod(f.hold, v => { f.hold = v; save(); }),
    choice("risk", RISKS, f.risk, v => { f.risk = v; save(); paint(); }, "Risk"), hint,
    !G && choice("pay", PAYS, f.pay, v => { f.pay = v; save(); draw(); }, "How you'll pay"), bad, f.pay !== "intraday" && main);
  if (f.pay === "intraday") return [h("section", {}, form), intraday()];
  if (busy) return [h("section", {}, form), h("section", { class: "scan", role: "status" }, h("div", { class: "beam", "aria-hidden": "true" }, Array.from({ length: 17 }, () => h("i", {}))), h("p", {}, G ? `Fitting the engine's scan of ${scanned(d)} NSE shares to your money and risk.` : inHours(india()) ? `Reading ${scanned(d)} NSE shares at this minute's prices, then redoing the charts, indicators and levels.` : `Reading ${scanned(d)} NSE shares, then checking charts and company numbers.`))];
  return [h("section", {}, G && G.which(), form), ...found()];
}

function intraday() {
  return h("section", {}, h("h2", {}, "No intraday trades, and here's why"),
    h("p", {}, "I tested 22 same-day setups on NSE shares. None made money after charges. Buying this engine's own picks and selling them the same day lost 7 to 12% a year."),
    h("p", {}, "So it won't suggest any until a setup passes the same tests as the swing rule."), h("div", { class: "row" }, button("Switch to full payment", () => { st.form.pay = "full"; keep.set("form", st.form); draw(); }, "main")));
}

const scanned = d => Number(d.funnel[0]?.[1] || 2500).toLocaleString("en-IN");
function found() {
  const d = st.desk, old = listIsOld(d.made), n = d.picks.length, big = d.bigger || [], plan = d.kinds?.[d.hold], mins = Math.round((Date.now() - Date.parse(d.made)) / 60000);
  const title = n ? `${n} ${n === 1 ? "share" : "shares"} to buy` : d.market.regime < 1 ? "The engine is waiting" : "Nothing to buy right now";
  return [
    h("section", { id: "found" }, h("h2", {}, title), h("p", { class: "soft" }, `${G ? "List" : "Scan"} from ${when(d.made)}, ${d.risk.name.replace("_", " ")} risk${plan && d.hold !== "rule" ? `, for ${plan.label}` : ""}, portfolio ${rs(d.money.total)}.`),
      G && h("p", { class: "soft" }, `The engine scanned ${scanned(d)} NSE shares after the close on ${dayName(d.signals)}. It scans again around 10 pm on trading days, so the shares stay the same until then. Your amount and risk change how many to buy.`),
      !G && h("p", { class: "soft" }, d.live && d.trading ? `Prices, charts, indicators and levels are from ${when(d.made)}, as if the day ended then. About 1 in ${Math.round(1 / (1 - (d.still || 0.65)))} picks made during the day no longer qualify by the close.` : `Prices, charts and levels are from the close on ${dayName(d.signals)}. Scan while the market is open for levels at that moment.`),
      !G && d.live && !old && inHours(india()) && mins >= 20 && h("p", { class: "note" }, `This scan is ${mins} minutes old. Tap Find trades again for fresh levels.`),
      old && h("p", { class: "note" }, G ? "This list has expired. The next one arrives around 10 pm on trading days." : "This list has expired. Find trades again before you buy."), d.notes.map(t => h("p", { class: "note" }, plain(t))),
      !n && h("p", {}, d.market.regime < 1 ? "The market is weak, so it isn't buying. Cash is a position too." : big.length ? "One or more shares passed, but each risks more than your usual limit. They're below, and it's your call." : d.passed.length ? "Some shares passed the checks, but none suits your money and risk right now. The reasons are below." : "No share passes every check. Waiting is part of the rule. Look again tomorrow."),
      n > 0 && st.form.pay === "later" && h("p", { class: "note" }, "Pay later doesn't raise the safe quantity, because the stop decides what you can lose. In tests, borrowing to buy 4 times as much took the worst typical fall from 25% to 77%."),
      d.picks.map(c => pickCard(c))),
    big.length > 0 && h("section", { class: "bigger" }, h("h2", {}, "Passed, but bigger than your usual risk"), h("p", { class: "soft" }, "Even one share could lose more than your limit for one trade. The engine won't pick these for you. It's your call."), big.map(c => pickCard(c, true))),
    h("section", {}, h("h2", {}, "How often this works"), facts([
      ["Since 2012", pct(d.odds.all.win, 0, false), `of ${d.odds.all.calls.toLocaleString("en-IN")} signals made money, average ${pct(d.odds.all.avg)}`],
      ["Since 2025", pct(d.odds.recent.win, 0, false), `of ${d.odds.recent.calls} signals made money, average ${pct(d.odds.recent.avg)}`]]),
      h("p", { class: "soft" }, "Before charges. More trades lose than win, so the stop-loss matters on every one. This is what a tested rule says, not personal advice.")),
    d.passed.length > 0 && h("section", { class: "unfit" }, h("h2", {}, "Passed the checks, but not for you now"), d.passed.map(([x, why, more]) => h("article", { class: "slip" },
      h("header", {}, h("h3", {}, x), more && h("div", { class: "now" }, h("b", {}, price(more.price)), h("small", { class: "closed" }, `close, ${dayName(d.signals)}`))),
      more?.lines ? more.lines.map(t => h("p", {}, t)) : h("p", {}, plain(why).replace(/^./, c => c.toUpperCase()) + "."), liveLink(x)))),
    d.cautions.length > 0 && h("section", {}, h("h2", {}, "Left out for safety"), h("ul", { class: "reasons" }, d.cautions.map(c => h("li", {}, h("b", {}, c.sym), " ", plain(c.warn[0] || ""))))),
    d.near.length > 0 && h("section", {}, h("h2", {}, "Close to qualifying"), nearList()),
    h("section", {}, h("h2", {}, "How the list was made"), h("ol", { class: "funnel" }, d.funnel.map(([t, v]) => h("li", {}, h("b", {}, Number(v).toLocaleString("en-IN")), " ", plain(t))))),
  ];
}

function nearList() {
  return h("ul", { class: "near" }, st.desk.near.map(w => { const q = live(w.sym); return h("li", {}, h("b", {}, w.sym), h("span", {}, `now ${price(q.price)}`), h("small", {}, `Joins the list if it closes below ${price(w.below)}`)); }));
}

function pickCard(c, big = false) {
  const d = st.desk, k = d.costs, q = live(c.sym, c), now = q.price, later = st.form.pay === "later", total = d.money.total;
  const held = d.holds.some(x => x.sym === c.sym), open = inHours(india()), oldList = listIsOld(d.made);
  const word = held ? "You hold this" : oldList ? "Old list" : now > c.limit ? "Above your limit. Don't chase it" : now <= c.stop ? "Fell through the stop. Skip it" : open ? (big ? "In its buying range. Your call" : "Buy now") : "Buy when the market opens";
  const word2 = G && G.word(c, { held, oldList, open });
  const good = !held && !oldList && now <= c.limit && now > c.stop;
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
      need > split().free ? h("p", { class: "note strong" }, `That's more than your ${rs(split().free)} balance to trade. The rest is in shares or kept for safety.`) : "");
  };
  const step = by => { field.value = Math.max((Math.floor(Number(field.value)) || 0) + by, 1); paint(); };
  field.addEventListener("input", paint);
  times.addEventListener("input", paint);
  paint();
  const reach = d.odds.all.reach, ok = a => a.filter(x => x[1]).length, plan = d.kinds?.[d.hold], timed = plan && plan.days > 0;
  return h("article", { class: "slip" },
    h("header", {}, h("div", {}, h("h3", {}, c.sym), h("p", {}, c.company + (c.sector ? `, ${c.sector}` : ""))), h("div", { class: "now" }, h("b", {}, price(now)), change(q.change), G && q.day && h("small", { class: "closed" }, `close, ${dayName(q.day)}`))),
    h("p", { class: "state " + (good ? "go" : "") }, word2 || word),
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
    !held && h("div", { class: "row" }, G ? G.buyButton(c, () => st.qty[c.sym] ?? c.qty, now) : button("I bought it", () => buySheet({ sym: c.sym, qty: st.qty[c.sym] ?? c.qty, price: now, hold: d.hold }), big ? "tall" : "main tall")));
}
const checks = list => h("ul", { class: "checks" }, list.map(([t, yes]) => h("li", { class: yes ? "yes" : "no" }, h("span", { class: "sr" }, yes ? "Passed: " : "Failed: "), plain(t))));

// ---- My trades -----------------------------------------------------------------------------
function holdNow(x) {
  const q = live(x.sym, x), hit = q.price <= x.stop || (q.today && q.low != null && q.low <= x.stop && x.opened < q.day);
  return { q, hit, sell: hit || x.sell, gain: q.price / x.entry - 1, money: x.qty * (q.price - x.entry) - x.costs };
}
function results(closed) {
  const r = stats(closed), t = x => `${x.sym}, ${dayName(x.closed)}`;
  return facts([["Finished trades", r.n], ["Won", pct(r.rate, 0, false), `${closed.filter(x => x.pnl > 0).length} of ${r.n}`], ["Result after charges", rs(r.made, true)], ["Average win", r.win == null ? "none yet" : rs(r.win, true)], ["Average loss", r.loss == null ? "none yet" : rs(r.loss)],
    r.n > 1 && ["Best trade", rs(r.best.pnl, true), t(r.best)], r.n > 1 && ["Worst trade", rs(r.worst.pnl, true), t(r.worst)]]);
}
const finished = closed => h("ul", { class: "quotes" }, [...closed].reverse().map(t => h("li", {}, h("span", { class: "name" }, t.sym, h("small", {}, `${t.qty} at ${price(t.entry)}, sold at ${price(t.exit)} on ${dayName(t.closed)}`)), h("b", { class: t.pnl < 0 ? "down" : "up" }, rs(t.pnl, true)))));
// Today's move of one holding: from what you paid if you bought today, otherwise from the last close.
function dayMove(x, q) {
  const from = q.day && x.opened >= q.day ? x.entry : q.prev;
  return from ? x.qty * (q.price - from) : 0;
}
function holdRow(r) {
  const { x, q, sell, gain, money } = r, id = "row-" + x.sym;
  const d = h("details", { class: "hold" + (sell ? " act" : ""), open: st.open.has(id) }, h("summary", {}, h("span", { class: "name" }, h("b", {}, x.sym), h("small", {}, `${x.qty} at ${price(x.entry)}${x.hold ? (x.hold > x.days ? `, ${x.hold - x.days} trading ${x.hold - x.days === 1 ? "day" : "days"} left` : ", time to sell") : ""}`)),
    h("span", { class: "now" }, h("b", { class: money < 0 ? "down" : "up" }, rs(money, true)), h("small", {}, `${price(q.price)} `, change(gain, 1))), sell && h("em", {}, "Sell")));
  const fill = () => { if (d.open && d.childElementCount === 1) d.append(holdCard(r)); };
  d.addEventListener("toggle", () => { d.open ? st.open.add(id) : st.open.delete(id); fill(); });
  fill();
  return d;
}
// Value, today's move and the whole result, the way a trading app opens.
function topline({ total, today, day, paid, result, base }) {
  return [h("p", { class: "soft" }, "Portfolio value"), h("p", { class: "big" }, h("b", {}, rs(total))),
    h("div", { class: "moves" }, day && h("p", {}, h("span", {}, day), h("b", { class: today < 0 ? "down" : today > 0 ? "up" : "" }, rs(today, true)), change(total - today > 0 ? today / (total - today) : 0, 2)),
      h("p", {}, h("span", {}, base), h("b", { class: result < 0 ? "down" : result > 0 ? "up" : "" }, rs(result, true)), change(paid > 0 ? result / paid : 0, 2)))];
}
function running(now, empty, extra) {
  const put = now.reduce((a, r) => a + r.x.qty * r.x.entry, 0), worth = now.reduce((a, r) => a + r.x.qty * r.q.price, 0), result = now.reduce((a, r) => a + r.money, 0);
  return h("section", {}, h("h2", {}, `Running trades${now.length ? ` (${now.length})` : ""}`), now.length ? [facts([["Invested", rs(put)], ["Worth now", rs(worth)], ["Result", rs(result, true), "after charges so far"]]), h("div", { class: "holds" }, now.map(holdRow))] : empty, extra);
}
const todo = now => { const must = now.filter(r => r.sell); return must.length > 0 && h("section", {}, h("h2", {}, "To do"), h("ul", { class: "todo" }, must.map(r => h("li", { class: "act" }, h("b", {}, r.x.sym), " ", r.hit ? `reached its stop at ${price(r.x.stop)}. Check in ${BROKER} that it sold.` : plain(r.x.say).replace(/^SELL/, "Sell") + ".")))); };
function tradesView() {
  if (G) return G.view();
  const d = st.desk, now = d.holds.map(x => ({ x, ...holdNow(x) })), x = split(), m = st.market;
  const today = now.reduce((a, r) => a + dayMove(r.x, r.q), 0), made = d.closed.reduce((a, t) => a + t.pnl, 0), paid = d.money.paid_in ?? x.total - now.reduce((a, r) => a + r.money, 0) - made, H = d.history || [];
  const line = H.length > 1 ? H.map(([day, equity, nav, ix]) => ({ d: day, total: equity, you: nav / H[0][2] * 100, nifty: ix / H[0][3] * 100 })) : null;
  return [
    h("section", { class: "hero" }, topline({ total: x.total, today, day: now.length > 0 && (m?.today ? "Today" : "Last session"), paid, result: x.total - paid, base: "Overall" }),
      m?.indices?.length > 0 && h("button", { type: "button", class: "tape", onclick: () => go("market"), "aria-label": "Open the market screen" }, m.indices.slice(0, 3).map(i => h("span", {}, i.name, " ", change(i.change))))),
    h("section", { class: "pot" }, moneyBar(), h("div", { class: "row" }, button("Add or take out money", moneySheet), button(`Find trades for ${rs(x.free)}`, () => go("find"), "main"))),
    todo(now),
    running(now, h("div", { class: "empty" }, h("p", {}, "No running trades. Find a trade, buy it in Angel One, then tap “I bought it”. The engine checks it every evening and says when to sell.")),
      h("div", { class: "row" }, button("Record a purchase", () => buySheet(null)))),
    line && h("section", {}, h("h2", {}, "You against the Nifty 500"), h("div", { class: "hero card" }, compare(line, { width: plotWidth(true) }))),
    d.closed.length > 0 && h("section", {}, h("h2", {}, "Your results"), results(d.closed), more("closed", "Every finished trade", () => finished(d.closed), true)),
    d.past.length > 0 && h("section", {}, h("h2", {}, "What earlier suggestions did"), h("ul", { class: "quotes" }, [...d.past].reverse().map(([sym, day, v]) => h("li", {}, h("span", { class: "name" }, sym, h("small", {}, `suggested ${dayName(day)}`)), change(v, 1))))),
    d.paper && h("section", {}, h("h2", {}, "Practice account"), h("p", {}, "The same rule trades pretend money every evening, so you can judge it without risk."),
      facts([["Value", rs(d.paper.value)], ["Evenings so far", d.paper.nights], ["Finished trades", d.paper.trades]]),
      d.paper.holds.length > 0 && h("ul", { class: "quotes" }, d.paper.holds.map(p => { const q = live(p.sym); return h("li", {}, h("span", { class: "name" }, p.sym, h("small", {}, `${p.qty} at ${price(p.entry)}`)), h("b", {}, price(q.price)), change(q.price ? q.price / p.entry - 1 : null, 1)); }))),
  ];
}
function holdCard({ x, q, hit, sell, gain, money }) {
  const rows = [...x.targets.map((t, i) => ({ name: "Target " + (i + 1), price: t, note: pct(t / q.price - 1), kind: "goal" })), { name: "You paid", price: x.entry, note: "", kind: "buy" }, { name: "Stop-loss", price: x.stop, note: pct(x.stop / q.price - 1), kind: "stop" }];
  const k = st.desk.costs, steps = ladder(rows, q.price), top = Math.max(x.targets.at(-1), q.price * 1.05), low = Math.min(x.stop, q.price * 0.97);
  const imagine = whatIf(steps, low, top, Math.min(Math.max(q.price, low), top), v => x.qty * (v - x.entry) - x.costs - charge(k, "SELL", x.qty * v) - (x.borrowed > 0 ? k.pledge * (1 + k.gst) : 0));
  return h("div", { class: "inside" }, h("p", { class: "soft" }, `Bought ${dayName(x.opened)} at ${price(x.entry)}.${x.plan ? ` Plan: ${x.plan}.` : ""}`),
    h("p", { class: "state " + (sell ? "act" : "") }, hit ? `The stop at ${price(x.stop)} was reached. Check in ${BROKER} that your stop-loss order sold it. If not, sell now.` : x.sell || !/^hold/i.test(x.say) ? plain(x.say).replace(/^SELL/, "Sell") : "Hold. No reason to sell yet."),
    liveLink(x.sym),
    steps, imagine,
    x.raised && h("p", { class: "note" }, `Your stop-loss has moved up to ${price(x.stop)}. Update the order in ${BROKER} too.`),
    x.borrowed > 0 && facts([["Borrowed", rs(x.borrowed), `costs ₹${(x.borrowed * st.desk.costs.loan).toFixed(2)} a day`]]),
    more("hold-" + x.sym, "Chart", () => chartBox(x.sym, orderLines(x.entry, "Paid", x.stop, x.targets)), true),
    h("div", { class: "row" }, G ? G.sellButton(x, sell) : button("I sold it", () => sellSheet(x), sell ? "main tall" : "tall")));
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
    h("section", {}, h("form", { onsubmit: add }, box.box, bad, h("div", { class: "row" }, h("button", { class: "btn main", type: "submit", disabled: !!st.wait }, "Add to watchlist")))),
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
      const d = await gh.desk();
      if (d?.version !== 1) throw new Trouble("other", "The engine hasn't made its first list for this site yet.");
      st.gh = gh; st.desk = d; st.trouble = null; keep.set("key", key);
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
    h("p", { class: "soft" }, "Were you invited? ", h("a", { href: "join/" }, "Sign in with Google instead"), "."),
    h("p", { class: "soft" }, "The key stays in this browser and is sent only to GitHub. It can read your trade desk and press its buttons. It can't place an order or reach your Angel One account. Don't use it on a shared phone."));
}
function theme(v) { v === "auto" ? delete document.documentElement.dataset.theme : document.documentElement.dataset.theme = v; }
function settings() {
  const d = dialog("Settings", choice("theme", [["auto", "Same as phone"], ["light", "Light"], ["dark", "Dark"]], keep.get("theme") || "auto", v => { keep.set("theme", v); theme(v); }, "Colours"), h("p", {}, "This phone holds a key to your private repository."), facts([["Engine's last scan", when(st.desk.made)], ["Last prices", st.market ? when(st.market.made) : "none yet"]]),
    h("p", { class: "soft" }, "While the market is open, prices refresh when you open this page, every 10 minutes while you keep it open, and when you tap refresh."),
    h("div", { class: "row" }, h("a", { class: "btn", href: `https://github.com/${REPO}`, target: "_blank", rel: "noopener noreferrer" }, "Open repository"), h("a", { class: "btn", href: "join/" }, "Invite friends and family"), button("Remove key from this phone", () => { d.close(); forget(); })),
    h("div", { class: "row" }, button("Done", () => d.close(), "main")));
}
function forget() {
  for (const k of ["key", "last", "wait", "times", "form"]) keep.set(k, null);
  Object.assign(st, { gh: null, desk: null, market: null, wait: null, trouble: null, times: {}, qty: {}, form: { add: "", risk: "", pay: "full", hold: "rule" }, tab: HOME });
  draw();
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
  const y = app.dataset.tab === st.tab ? scrollY : 0, alarm = st.desk.holds.some(x => holdNow(x).sell);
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
  if (key && last?.desk?.version === 1) { st.desk = last.desk; st.market = last.market; }
  st.tab = hash();
  draw();
  addEventListener("hashchange", () => { st.tab = hash(); document.activeElement?.blur?.(); draw(); scrollTo(0, 0); });
  app.addEventListener("focusout", () => setTimeout(() => { if (later) draw(); }, 150));
  let w = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== w) { w = innerWidth; draw(); } });
  document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible" && (st.gh || G) && Date.now() - st.loadedAt > 60000) { if (G) return G.refresh(true); await reload(); freshen(5); } });
  setInterval(() => { if ((!st.gh && !G) || !st.desk) return; if (!st.pricing && document.activeElement?.closest?.(".top") == null) drawTop(); freshen(10); }, 60000);
  setInterval(tick, 1000);
  if (GUEST) {
    const kit = { st, app, keep, draw, go, button, facts, choice, more, dialog, tell, say, number, symbolBox, plain, holdCard, holdNow, buySheet, sellSheet, results, finished, plotWidth, failed, theme, split, moneyBar, moneySheet, topline, running, todo };
    import("./guest.js?v=2612241653").then(m => { G = m.guest(kit); return G.start(); }).catch(e => { console.error(e); app.replaceChildren(h("p", { class: "boot" }, "This page couldn't start. Check your connection and reload it.")); });
    return;
  }
  if (st.gh) {
    if (st.wait && Date.now() - st.wait.at < 10 * 60000) finish(st.wait);           // the page was closed while a request ran
    else { st.wait = null; keep.set("wait", null); }
    reload().then(() => freshen(5));
  }
}
start();

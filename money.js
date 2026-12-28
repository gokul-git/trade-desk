// Every sum the site shows. It must match the engine's own sums, and a test checks that it does.

const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MINUS = "\u2212";

const signed = (v, f, plus) => (v < 0 ? MINUS : plus && v > 0 ? "+" : "") + f(Math.abs(v));

export const rs = (v, plus = false) => signed(Math.round(v) || 0, x => "₹" + whole.format(x), plus);
export const price = v => (v == null || !isFinite(v) ? "–" : exact.format(v));
export const pct = (v, places = 1, plus = true) => {
  const r = Number((v * 100).toFixed(places));
  return signed(r || 0, x => x.toFixed(places) + "%", plus);
};

// Charges on one executed delivery order, in rupees. k is desk.costs, which the engine sends.
export function charge(k, side, value) {
  if (!(value > 0)) return 0;
  const brokerage = k.pct === 0 ? 0 : Math.max(Math.min(value * k.pct, k.cap), k.low);
  const exch = value * k.exch;
  return brokerage + exch + k.gst * (brokerage + exch) + value * k.stt
    + (side === "BUY" ? value * k.stamp : k.dp * (1 + k.gst));
}

export const lossAtStop = (k, qty, buy, stop) =>
  qty * (buy - stop) + charge(k, "BUY", qty * buy) + charge(k, "SELL", qty * stop);

// Pay later: Angel One lends the rest, and charges for it every calendar day.
export function loan(k, qty, buy, stop, times) {
  const value = qty * buy, own = value / times, borrowed = value - own;
  const fees = charge(k, "BUY", value) + charge(k, "SELL", value) + 2 * k.pledge * (1 + k.gst);
  const aDay = borrowed * k.loan;
  return { own, borrowed, aDay, spare: qty * (buy - stop), even30: buy + (fees + 30 * aDay) / qty };
}

// Small accounts hold fewer, larger positions, because fixed charges eat small orders. Same rule as the engine.
export function fitRisk(level, money) {
  const n = Math.max(3, Math.min(level.most, Math.floor(money * level.exposure / 10000)));
  return n >= level.most ? { per_trade: level.per_trade, most: level.most } : { per_trade: Math.min(level.per_trade * level.most / n, 0.045), most: n };
}

// NSE takes orders only in fixed price steps, bigger for dearer shares. A price off the step is rejected, so round down to one.
const step = v => (v < 250 ? 0.01 : v <= 1000 ? 0.05 : v <= 5000 ? 0.1 : v <= 10000 ? 0.5 : v <= 20000 ? 1 : 5);
export function onStep(v, now = v) {
  if (!(v > 0)) return v;
  const s = Math.max(step(v), step(now || v));
  return Number((Math.floor(v / s + 1e-6) * s).toFixed(2));
}
export const snap = x => ({ ...x, ...(x.stop != null && { stop: onStep(x.stop, x.price) }), ...(x.limit != null && { limit: onStep(x.limit, x.price) }), ...(x.targets && { targets: x.targets.map(t => onStep(t, x.price)) }) });
// The lowest price to accept once the trigger is reached: about 0.1% under a target, 3% under a stop-loss.
export const targetLimit = (t, now) => onStep(t - (t < 250 ? Math.ceil(t / 100) / 10 : Math.ceil(t / 1000)), now);
export const stopLimit = (v, now) => onStep(v * 0.97, now);

// Booking profit in steps: a third of the shares at each target, the odd ones first.
export const phases = n => [0, 1, 2].map(i => Math.floor(n / 3) + (i < n % 3 ? 1 : 0));

export const validTimes = t => isFinite(t) && t > 1 && t <= 6;

// "50,000", "₹50000", "50k", "1.5 lakh"
export function readAmount(text) {
  const m = String(text).toLowerCase().replace(/[₹,\s]|rs\.?/g, "").match(/^(\d+(?:\.\d+)?)(k|l|lakhs?|lacs?)?$/);
  return m ? Math.round(Number(m[1]) * (!m[2] ? 1 : m[2] === "k" ? 1000 : 100000)) : NaN;
}

// India's clock, whatever the phone is set to.
export function india(ms = Date.now()) {
  const d = new Date(ms + 5.5 * 3600e3);
  return { day: d.toISOString().slice(0, 10), weekday: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
export const inHours = t => t.weekday > 0 && t.weekday < 6 && t.min >= 555 && t.min < 930;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayName = iso => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
export const clock = min => `${((Math.floor(min / 60) + 11) % 12) + 1}:${String(min % 60).padStart(2, "0")} ${min < 720 ? "am" : "pm"}`;
export function when(iso, now = Date.now()) {
  const t = india(Date.parse(iso));
  return (t.day === india(now).day ? "" : dayName(t.day) + ", ") + clock(t.min);
}

// A list made before 3:30 pm is for that day. One made after the close is for the next trading day.
export function listIsOld(iso, now = Date.now()) {
  const made = india(Date.parse(iso)), t = india(now);
  let last = made.day;
  if (made.min >= 930 || made.weekday === 0 || made.weekday === 6) {
    let d = Date.parse(made.day + "T00:00:00Z");
    do { d += 86400e3; } while ([0, 6].includes(new Date(d).getUTCDay()));
    last = new Date(d).toISOString().slice(0, 10);
  }
  return t.day > last || (t.day === last && t.min >= 930);
}

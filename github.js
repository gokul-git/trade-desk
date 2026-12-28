// Talks to your private repository, and to nothing else. The key never leaves this phone except to GitHub.

const API = "https://api.github.com/repos/";
export const REPO = "gokul-git/Automated_Trading_Engine_GG";
const nap = ms => new Promise(r => setTimeout(r, ms));

export class Trouble extends Error {
  constructor(kind, words, link) { super(words); this.kind = kind; this.link = link; }
}

export class Github {
  constructor(key) { this.key = key; }

  async call(path, { method = "GET", body, raw = false } = {}) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
    let r;
    try {
      r = await fetch(API + REPO + path, {
        method, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: stop.signal,
        headers: { Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", Authorization: "Bearer " + this.key, "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (r.ok) return r.status === 204 ? null : JSON.parse((await r.text()) || "null");
    } catch (e) {
      throw new Trouble("offline", navigator.onLine === false ? "No internet connection." : "GitHub didn't answer. Check your connection and try again.");
    } finally { clearTimeout(timer); }
    if (r.status === 401) throw new Trouble("key", "GitHub no longer accepts this key. It may have expired. Make a new one below.");
    if (r.status === 429 || (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0")) throw new Trouble("busy", "Too many requests in the last hour. Try again in a few minutes.");
    if (r.status === 403 && method === "POST") throw new Trouble("access", "Your key can read but not press buttons. Make a new key with Actions set to “Read and write”.");
    if (r.status === 403 || r.status === 404) throw new Trouble("missing", "This key can't open your trading repository. Make a new one and select that repository.");
    if (r.status >= 500) throw new Trouble("offline", "GitHub is having trouble right now. Try again in a minute.");
    throw new Trouble("other", `GitHub refused the request (${r.status}). Nothing changed.`);
  }

  desk() { return this.call("/contents/calls/desk.json", { raw: true }); }
  portfolio() { return this.call("/contents/calls/portfolio.json", { raw: true }).catch(e => { if (e.kind === "missing") return null; throw e; }); }
  shares() { return this.call("/contents/calls/shares.json", { raw: true }); }
  record(text, ticket) { return this.press("record.yml", { text, ticket }); }
  market() { return this.call("/contents/market.json?ref=live", { raw: true }); }
  press(file, inputs) { return this.call(`/actions/workflows/${file}/dispatches`, { method: "POST", body: { ref: "main", ...(inputs ? { inputs } : {}) } }); }
  runs(file) { return this.call(`/actions/workflows/${file}/runs?per_page=8`).then(r => r.workflow_runs || []); }

  // Follow one button press to its end. `tell` gets "waiting" or "running". Resolves with the new desk data.
  // `unsure` means the signal dropped while sending, so it may never have arrived.
  async follow({ ticket, at, unsure }, tell = () => {}, pace = 4000) {
    let misses = 0, looks = 0;
    while (Date.now() - at < 10 * 60000 && looks < 90) {
      await nap(pace);
      let run;
      try {
        run = (await this.runs("site.yml")).find(r => (r.display_title || "").endsWith("#" + ticket));
        misses = 0;
      } catch (e) {
        if (e.kind !== "offline" || ++misses > 8) throw e;       // a phone loses signal for a moment: keep waiting
        continue;
      }
      if (!run) {
        if (unsure && ++looks >= 6) throw new Trouble("offline", "The connection dropped before that was sent. Nothing changed. Try again.");
        continue;
      }
      looks++;
      tell(run.status === "in_progress" ? "running" : "waiting");
      if (run.status !== "completed") continue;
      if (run.conclusion !== "success") throw new Trouble("failed", "That didn't finish on GitHub. Check your portfolio before you send it again.", run.html_url);
      for (let i = 0; i < 6; i++) {
        const d = await this.desk().catch(() => null);
        if (d && d.reply && d.reply.ticket === ticket) return d;
        await nap(pace / 2);
      }
      throw new Trouble("late", "It finished, but the answer hasn't arrived. Tap refresh.");
    }
    throw new Trouble("late", "This is taking longer than usual and may still finish. Check your portfolio before you send it again.");
  }
}

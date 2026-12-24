// Google sign-in and each person's private record. Only talks to Google's Firebase.
import * as fb from "./vendor/firebase-auth.js?v=2612241402";
import { Trouble } from "./github.js?v=2612241402";

const SAY = {
  "auth/popup-blocked": "Chrome blocked the sign-in window. Allow pop-ups for this site, then try again.",
  "auth/network-request-failed": "Google didn't answer. Check your connection and try again.",
  "auth/unauthorized-domain": "This website isn't on the project's list of allowed addresses yet. The owner can add it in Firebase.",
  "auth/operation-not-allowed": "Google sign-in isn't switched on in Firebase yet.",
  "auth/configuration-not-found": "Sign-in isn't switched on in Firebase yet.",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "The project's key isn't right. Copy the settings from Firebase again.",
  "auth/user-disabled": "This account was switched off by the owner.",
};

export class Cloud {
  constructor(config) {
    this.base = `https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents`;
    this.app = fb.initializeApp(config, "desk-" + Math.random().toString(36).slice(2));
    this.auth = fb.initializeAuth(this.app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence], popupRedirectResolver: fb.browserPopupRedirectResolver });
    this.user = null;
  }
  ready() { return new Promise(done => { const stop = fb.onAuthStateChanged(this.auth, u => { this.user = u; stop(); done(u); }, () => done(null)); }); }
  async signIn() {
    const g = new fb.GoogleAuthProvider();
    g.setCustomParameters({ prompt: "select_account" });
    try { this.user = (await fb.signInWithPopup(this.auth, g)).user; return this.user; }
    catch (e) {
      if (["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"].includes(e.code)) return null;
      throw new Trouble("signin", SAY[e.code] || `Sign-in didn't work (${String(e.code || "unknown").replace("auth/", "")}). Try again.`);
    }
  }
  async signOut() { this.user = null; await fb.signOut(this.auth); }

  async call(path, { method = "GET", body, query = "", open = false } = {}) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
    let r, out;
    try {
      const token = open ? null : await this.user.getIdToken();
      r = await fetch(`${this.base}/${path.split("/").map(encodeURIComponent).join("/")}${query}`, {
        method, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: stop.signal,
        headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
      out = JSON.parse((await r.text()) || "null");
    } catch (e) {
      if (["auth/user-token-expired", "auth/user-disabled", "auth/invalid-user-token", "auth/user-not-found"].includes(e.code)) throw new Trouble("signin", "Your sign-in has ended. Sign in again.");
      throw new Trouble("offline", navigator.onLine === false ? "No internet connection." : "Google didn't answer. Check your connection and try again.");
    } finally { clearTimeout(timer); }
    if (r.ok) return out;
    const why = out?.error?.status || "";
    if (r.status === 404 && method === "GET" && why === "NOT_FOUND" && !/database.*does not exist/i.test(out.error.message || "")) return null;      // nothing saved there yet
    if (r.status === 404) throw new Trouble("other", "The storage isn't ready yet. The owner needs to create the Firestore database.");
    if (r.status === 403) throw new Trouble("denied", "This account hasn't been invited.");
    if (r.status === 401) throw new Trouble("signin", "Your sign-in has ended. Sign in again.");
    if (r.status === 409 || why === "FAILED_PRECONDITION" || why === "ABORTED") throw new Trouble("conflict", "This was changed on another phone a moment ago.");
    if (r.status === 429) throw new Trouble("busy", "Today's free limit is used up. It resets tomorrow.");
    throw new Trouble("other", `The database refused that (${r.status}). Nothing changed.`);
  }
  // Records are stored as one piece of text. `time` guards against two phones saving at once.
  async get(path) {
    const d = await this.call(path);
    return d && { value: JSON.parse(d.fields.data.stringValue), time: d.updateTime };
  }
  async set(path, value, time) {
    const guard = time === undefined ? "" : time ? `&currentDocument.updateTime=${encodeURIComponent(time)}` : "&currentDocument.exists=false";
    const d = await this.call(path, { method: "PATCH", query: "?updateMask.fieldPaths=data" + guard, body: { fields: { data: { stringValue: JSON.stringify(value) } } } });
    return d.updateTime;
  }
  remove(path) { return this.call(path, { method: "DELETE" }); }
  async list(name) {
    const out = [];
    let page = "";
    do {
      const r = await this.call(name, { query: "?pageSize=100" + page }) || {};
      out.push(...(r.documents || []).map(d => decodeURIComponent(d.name.split("/").pop())));
      page = r.nextPageToken ? "&pageToken=" + encodeURIComponent(r.nextPageToken) : "";
    } while (page);
    return out;
  }
}

// Walks the owner through Firebase once, then tests the real project. Nothing typed here leaves this
// browser, except the sign-in and the test requests that go to the owner's own Firebase project.
import { h } from "../draw.js?v=2612241417";
import { Cloud } from "../cloud.js?v=2612241417";
import { CLOUD } from "../config.js?v=2612241417";
import { REPO } from "../github.js?v=2612241417";

const app = document.getElementById("app"), link = (href, text) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
const rules = await fetch("rules.txt", { cache: "no-store" }).then(r => (r.ok ? r.text() : "")).catch(() => "");
const EMAIL = /^[^\s@'"\\]+@[^\s@'"\\]+\.[^\s@'"\\]{2,}$/, box = (label, props, hint) => { const input = h("input", { type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", ...props }); return { input, box: h("label", { class: "field" }, h("span", {}, label), input, hint && h("small", {}, hint)) }; };
const note = () => h("p", { class: "soft", role: "status" });
function copier(text, label, said) {
  const b = h("button", { type: "button", class: "btn", onclick: async () => {
    const t = text();
    if (!t) return;
    try { await navigator.clipboard.writeText(t); said.textContent = "Copied."; } catch { said.textContent = "Couldn't copy. Press and hold the text to copy it."; }
  } }, label);
  return b;
}

// Reads the firebaseConfig block as it is shown in Firebase, whatever the quotes or spacing.
export function readConfig(text) {
  const out = {};
  for (const k of ["apiKey", "authDomain", "projectId", "appId"]) { const m = String(text).match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`)); if (m) out[k] = m[1].trim(); }
  const ok = /^AIza[\w-]{20,}$/.test(out.apiKey || "") && /^[a-z0-9-]+$/.test(out.projectId || "") && /^[a-z0-9.-]+$/.test(out.authDomain || "") && out.appId;
  return ok ? out : null;
}

const mail = box("Your own Google email", { type: "email", placeholder: "you@gmail.com" }, "The account that will manage the guest list."), ruleText = h("textarea", { readonly: true, rows: 7, "aria-label": "Privacy rules" }), ruleSaid = note();
const filled = () => { const e = mail.input.value.trim().toLowerCase(); return EMAIL.test(e) ? rules.replace("OWNER_EMAIL", e) : ""; };
mail.input.addEventListener("input", () => { ruleText.value = filled(); ruleSaid.textContent = ruleText.value ? "" : "Type your email first."; });

const secret = h("p", { class: "code" }), secretSaid = note();
const bytes = crypto.getRandomValues(new Uint8Array(24));
secret.textContent = [...bytes].map(b => "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"[b % 57]).join("");
const engineSaid = note(), siteSaid = note();

const area = h("textarea", { rows: 8, placeholder: "const firebaseConfig = {\n  apiKey: ...\n};", "aria-label": "Firebase settings" }), results = h("ul", { class: "checks" }), saidAll = h("p", { class: "note", hidden: true }), said = note();
area.value = CLOUD ? JSON.stringify(CLOUD, null, 1) : "";
let cloud = null, used = "";
function prepare() {
  const c = readConfig(area.value);
  if (!c) { cloud = null; used = ""; return; }
  if (JSON.stringify(c) !== used) { used = JSON.stringify(c); try { cloud = new Cloud(c); } catch { cloud = null; } }
}
area.addEventListener("input", () => { said.textContent = ""; prepare(); });
prepare();

const line = (yes, text) => results.append(h("li", { class: yes ? "yes" : "no" }, h("span", { class: "sr" }, yes ? "Passed: " : "Failed: "), text));
const attempt = async f => { try { return { ok: true, value: await f() }; } catch (e) { return { ok: false, kind: e.kind, message: e.message }; } };

async function check() {
  results.replaceChildren(); saidAll.hidden = true;
  if (!cloud) { said.textContent = "Paste the whole firebaseConfig block from Firebase first."; return; }
  said.textContent = "Choose your own Google account.";
  const signed = await attempt(() => cloud.signIn());
  if (!signed.ok) { said.textContent = signed.message; return; }
  if (!signed.value) { said.textContent = "The sign-in window was closed. Try again."; return; }
  said.textContent = "Testing…";
  let bad = 0;
  const test = (yes, good, wrong) => { line(yes, yes ? good : wrong); if (!yes) bad++; };
  line(true, `Google sign-in works for ${cloud.user.email}`);
  const probe = `setup-test-${Math.random().toString(36).slice(2, 8)}@example.com`, own = "books/" + cloud.user.uid;
  const invite = await attempt(() => cloud.set("invites/" + probe, { test: true }));
  test(invite.ok, "You can manage the guest list", invite.kind === "denied" ? "You can't manage the guest list. Check that the email in the rules is exactly the one you signed in with, and that you tapped Publish" : `The database didn't answer as expected: ${invite.message}`);
  if (invite.ok) { const l = await attempt(() => cloud.list("invites")); test(l.ok && l.value.includes(probe), "The guest list saves and loads", "The guest list didn't load"); await attempt(() => cloud.remove("invites/" + probe)); }
  // what must be refused
  const other = await attempt(() => cloud.get("books/someone-else"));
  test(!other.ok && other.kind === "denied", "You can't open another person's record", "Another person's record could be opened. Publish the rules above before you invite anyone");
  const write = await attempt(() => cloud.set("shared/setup-test", { test: true }));
  test(!write.ok && write.kind === "denied", "Nobody but the engine can change the list", "The evening list could be changed by a person. Publish the rules above");
  if (write.ok) await attempt(() => cloud.remove("shared/setup-test"));
  for (const [path, good] of [["shared/list", "Strangers can't read the list"], [own, "Strangers can't read your record"], ["invites/" + probe, "Strangers can't read the guest list"]]) {
    const r = await attempt(() => cloud.call(path, { open: true }));
    test(!r.ok && (r.kind === "denied" || r.kind === "signin"), good, `${path.split("/")[0]} can be read without signing in. Publish the rules above`);
  }
  const list = await attempt(() => cloud.get("shared/list"));
  line(list.ok && !!list.value, list.ok && list.value ? `The engine has sent a list, from ${list.value.value.signals}` : "The engine hasn't sent a list yet. That's normal until I've connected it");
  await cloud.signOut().catch(() => {});
  said.textContent = "";
  saidAll.hidden = false;
  saidAll.className = "note" + (bad ? " strong" : "");
  saidAll.textContent = bad ? `${bad} ${bad === 1 ? "check" : "checks"} failed. Fix ${bad === 1 ? "it" : "them"}, then test again. Don't invite anyone yet.` : CLOUD ? "All the privacy checks passed, and the site is connected. You can invite people now." : "All the privacy checks passed. Now paste the same Firebase settings into your chat with Claude.";
}

const steps = [
  ["Create the project", [h("p", {}, "Open ", link("https://console.firebase.google.com/", "Firebase"), " with your own Google account. Create a project called ", h("b", {}, "trade-desk"), ". Google Analytics isn't needed. Stay on the free plan and don't add a card."),
    h("p", {}, "On the project's front page, tap the web icon ", h("b", {}, "</>"), ", name the app ", h("b", {}, "site"), " and register it. Leave Hosting off. Keep the firebaseConfig block it shows. You'll need it in step 5.")]],
  ["Switch on sign-in", [h("p", {}, "Go to ", h("b", {}, "Security, then Authentication"), " and tap Get started. Under ", h("b", {}, "Sign-in method"), ", switch on ", h("b", {}, "Google"), ", then ", h("b", {}, "Email/Password"), " (the engine uses that one)."),
    h("p", {}, "Under ", h("b", {}, "Settings, Authorized domains"), ", add this address:"), h("p", { class: "code" }, location.hostname), copier(() => location.hostname, "Copy address", siteSaid), siteSaid]],
  ["Give the engine its own sign-in", [h("p", {}, "Under ", h("b", {}, "Users"), ", tap Add user. Use this email and password. It's a made-up address that can only write the evening list."), h("p", { class: "code" }, "engine@example.com"), secret, h("div", { class: "row" }, copier(() => "engine@example.com", "Copy email", engineSaid), copier(() => secret.textContent, "Copy password", secretSaid)), engineSaid, secretSaid,
    h("p", {}, "Save the same password in ", link(`https://github.com/${REPO}/settings/secrets/actions/new`, "your private repository's secrets"), ". Name it ", h("b", {}, "PEOPLE_PASSWORD"), ". Don't paste it into any chat. This page makes a new one each time you open it, so finish this step before you leave.")]],
  ["Make the private storage", [h("p", {}, "Go to ", h("b", {}, "Databases & Storage, then Firestore"), " and create a database. Choose Standard, the ", h("b", {}, "Mumbai (asia-south1)"), " location and ", h("b", {}, "production mode"), "."), h("p", {}, "Type your Gmail in the box below, tap ", h("b", {}, "Copy rules"), ", then open the ", h("b", {}, "Rules"), " tab in Firestore. Replace everything there with what you copied, and tap Publish."), mail.box, ruleText, copier(filled, "Copy rules", ruleSaid), ruleSaid]],
  ["Test it", [h("p", {}, "Paste the firebaseConfig block from step 1. These settings only name your project, so they aren't secret."), area, h("button", { type: "button", class: "btn main tall", onclick: check }, "Sign in and test"), said, results, saidAll]],
];
app.replaceChildren(h("h1", {}, "Set up sign-in"), h("p", {}, "For the owner, once. It takes five steps in Firebase and is easier on a computer. Menu names can differ a little."), ...steps.map(([t, body], i) => h("section", { id: "step" + (i + 1) }, h("h2", {}, `${i + 1}. ${t}`), body)));
// A link such as setup/?go=rules opens right at that box
const go = new URLSearchParams(location.search).get("go");
if (go === "rules") { mail.box.scrollIntoView({ block: "start" }); mail.input.focus({ preventScroll: true }); }
else if (/^step[1-5]$/.test(go || "")) document.getElementById(go).scrollIntoView({ block: "start" });

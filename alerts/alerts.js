// Puts this phone's own key into the alert script and copies it. Nothing is sent anywhere.
const said = document.getElementById("said"), button = document.getElementById("copy");
const peek = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const theme = peek("desk.theme");
if (theme && theme !== "auto") document.documentElement.dataset.theme = theme;

const key = peek("desk.key"), script = fetch("watch.txt", { cache: "no-store" }).then(r => (r.ok ? r.text() : Promise.reject(new Error("missing"))));
script.catch(() => {});
if (!/^github_pat_\w{20,}$/.test(key || "")) {
  button.disabled = true;
  said.textContent = "This browser doesn't have your key yet. Open your desk here first and paste your key, then come back.";
}
button.addEventListener("click", async () => {
  let text;
  try { text = (await script).replace("PASTE-YOUR-KEY", key); } catch { said.textContent = "The script didn't load. Check your connection and reload this page."; return; }
  try { await navigator.clipboard.writeText(text); }
  catch { said.textContent = "Your browser didn't allow copying. Open this page in Chrome and try again."; return; }
  said.textContent = "Copied. Now go to step 2.";
  try { localStorage.setItem("desk.alerts", "true"); } catch { /* private mode */ }
});

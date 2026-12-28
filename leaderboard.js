// Global reaction leaderboard (Supabase REST API, no dependencies).
(() => {
  const TABLE = "reaction_scores";
  const MIN_MS = 100, MAX_MS = 2000, SIZE = 10, REFRESH = 60000; // MIN/MAX must match the SQL
  const NAME = /^[A-Za-z0-9_.-]{3,16}$/;

  const T = {
    en: { loading: "Loading…", empty: "No results yet. Be the first.", error: "Could not load the leaderboard.", off: "Leaderboard coming soon.",
          you: "you", del: "delete", confirm: "delete?", deleted: "Deleted.", delFailed: "Could not delete. Try again.", name: "Username", publish: "Publish", sending: "Sending…", sent: "Published.", offer: ms => `${ms} ms makes the top 10.`,
          invalid: "3–16 characters: letters, numbers, . _ -", slow: "Too many results right now. Try again shortly.", failed: "Could not publish. Try again.",
          fast: `Under ${MIN_MS} ms is a guess, so it doesn't count for the leaderboard.`, out: "Not in the top 10 this time." },
    pt: { loading: "A carregar…", empty: "Ainda sem resultados. Sê o primeiro.", error: "Não foi possível carregar a classificação.", off: "Classificação disponível em breve.",
          you: "tu", del: "apagar", confirm: "apagar mesmo?", deleted: "Apagado.", delFailed: "Não foi possível apagar. Tenta outra vez.", name: "Nome de utilizador", publish: "Publicar", sending: "A enviar…", sent: "Publicado.", offer: ms => `${ms} ms entra no top 10.`,
          invalid: "3–16 caracteres: letras, números, . _ -", slow: "Demasiados resultados agora. Tenta daqui a pouco.", failed: "Não foi possível publicar. Tenta outra vez.",
          fast: `Abaixo de ${MIN_MS} ms é um palpite, por isso não conta para a classificação.`, out: "Desta vez ficou fora do top 10." }
  };

  const $ = id => document.getElementById(id);
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }
  };

  const { supabaseUrl = "", supabaseKey = "" } = window.ITECH_CONFIG || {};
  const url = supabaseUrl.trim().replace(/\/+$/, ""), key = supabaseKey.trim();
  const configured = Boolean(url && key) && !key.startsWith("sb_secret_");

  let lang = "en", rows = null, failed = false, pending = null, note = null, request = 0, confirming = null;
  // Ids of results published from this browser: identifies the current player
  let mine = [];
  try { const v = JSON.parse(store.get("myScores")); if (Array.isArray(v)) mine = v; } catch {}

  // Secret tokens that allow this browser to delete the results it published
  let tokens = {};
  try { const v = JSON.parse(store.get("myTokens")); if (v && typeof v === "object") tokens = v; } catch {}

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  }

  async function api(path, options = {}) {
    const headers = { apikey: key, ...options.headers };
    if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`; // legacy anon key
    const res = await fetch(`${url}/rest/v1/${path}`, { ...options, headers, cache: "no-store", signal: AbortSignal.timeout?.(10000) });
    if (!res.ok) throw Object.assign(new Error(res.statusText), { status: res.status });
    return res.json();
  }

  function cell(className, text) {
    const el = document.createElement("span");
    el.className = className; el.textContent = text; // textContent: usernames are never parsed as HTML
    return el;
  }

  function render() {
    const t = T[lang], list = $("board");
    list.replaceChildren(...(rows || []).map((r, i) => {
      const li = document.createElement("li");
      const who = cell("who", "");
      who.append(cell("name", r.username));
      if (mine.includes(r.id)) {
        li.className = "me"; li.setAttribute("aria-current", "true");
        who.append(cell("tag", t.you));
      }
      if (tokens[r.id]) {
        const button = document.createElement("button");
        button.type = "button"; button.className = "del";
        button.textContent = confirming === r.id ? t.confirm : t.del;
        button.onclick = () => remove(r.id);
        who.append(button);
      }
      const date = new Date(r.created_at).toLocaleDateString(lang === "pt" ? "pt-PT" : "en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
      li.append(cell("pos", `#${i + 1}`), who, cell("ms", `${r.reaction_ms} ms`), cell("date", date));
      return li;
    }));
    $("boardStatus").textContent = !configured ? t.off : rows ? (rows.length ? "" : t.empty) : failed ? t.error : t.loading;
    $("note").textContent = note ? (note[0] === "offer" ? t.offer(note[1]) : t[note[0]]) : "";
    $("publish").hidden = pending === null;
    $("username").placeholder = t.name;
    $("username").setAttribute("aria-label", t.name);
    $("send").textContent = $("send").disabled ? t.sending : t.publish;
  }

  async function load() {
    if (!configured) return;
    const n = ++request;
    try {
      const data = await api(`${TABLE}?select=id,username,reaction_ms,created_at&order=reaction_ms.asc,created_at.asc,id.asc&limit=${SIZE}`);
      if (n !== request) return; // a newer request already answered
      rows = data; failed = false;
    } catch { if (n !== request) return; failed = true; }
    render();
  }

  // First tap asks for confirmation, second tap deletes
  async function remove(id) {
    if (confirming !== id) {
      confirming = id; render();
      setTimeout(() => { if (confirming === id) { confirming = null; render(); } }, 4000);
      return;
    }
    confirming = null;
    try {
      const done = await api("rpc/delete_reaction_score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ p_id: id, p_token: tokens[id] })
      });
      if (!done) throw new Error("not deleted");
      delete tokens[id]; store.set("myTokens", JSON.stringify(tokens));
      rows = rows.filter(r => r.id !== id); note = ["deleted"];
      await load();
    } catch { note = ["delFailed"]; }
    render();
  }

  // Called when a new attempt starts
  function clear() { pending = null; note = null; render(); }

  // Called with every finished attempt
  function offer(ms) {
    pending = null;
    if (ms < MIN_MS) note = ["fast"];
    else if (!configured || ms > MAX_MS) note = null;
    else if (rows && rows.length >= SIZE && ms >= rows[SIZE - 1].reaction_ms) note = ["out"];
    else { pending = ms; note = ["offer", ms]; }
    render();
  }

  $("publish").addEventListener("submit", async e => {
    e.preventDefault();
    const username = $("username").value.trim(), ms = pending;
    if (ms === null || $("send").disabled) return;
    if (!NAME.test(username)) { note = ["invalid"]; render(); $("username").focus(); return; }
    $("send").disabled = true; render();
    try {
      const token = uuid();
      const [row] = await api(`${TABLE}?select=id`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ username, reaction_ms: ms, delete_token: token })
      });
      mine = [...mine, row.id].slice(-100);
      tokens[row.id] = token; store.set("myTokens", JSON.stringify(tokens));
      store.set("myScores", JSON.stringify(mine)); store.set("username", username);
      if (pending === ms) { pending = null; note = ["sent"]; }
      await load();
    } catch (err) {
      note = [err.status === 429 ? "slow" : "failed"];
    }
    $("send").disabled = false; render();
  });

  $("username").value = store.get("username") || "";
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  setInterval(() => { if (!document.hidden) load(); }, REFRESH);

  window.Leaderboard = { offer, clear, setLang: l => { lang = l; render(); } };
  load();
})();

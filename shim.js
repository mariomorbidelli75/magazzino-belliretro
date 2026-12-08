// Ponte tra l'app e Supabase: login, database, foto, AI, dettatura e download.
// L'app usa window.claude.use("db" | "assets" | "sample" | ...): qui quelle
// funzioni sono realizzate con Supabase, così il codice dell'app resta lo stesso.
(() => {
  const C = window.MAGAZZINO_CONFIG || {};
  const configured = /^https:\/\/.+\.supabase\.co/.test(C.supabaseUrl || "") && (C.supabaseAnonKey || "").length > 20;
  const sb = configured ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
  window.sb = sb;
  const BUCKET = C.bucket || "foto";
  window.MAG_IMG = id => `${C.supabaseUrl}/storage/v1/object/public/${BUCKET}/${encodeURIComponent(id)}`;

  // ---------- login ----------
  let resolveSession;
  const sessionReady = new Promise(r => (resolveSession = r));
  const css = `
  .lg-wrap{position:fixed;inset:0;z-index:100;background:var(--bg,#f6f3ee);display:grid;place-items:center;padding:16px}
  .lg{width:min(380px,100%);background:var(--surface,#fff);border:1px solid var(--line,#ddd);border-radius:14px;padding:24px;display:grid;gap:12px}
  .lg h1{margin:0;font-family:var(--display,serif);font-size:26px}
  .lg p{margin:0;color:var(--muted,#777);font-size:14px}
  .lg .err{color:var(--bad,#b23a3a);font-size:14px;min-height:1em}
  .lg a{color:var(--accent,#1f6b5c);font-size:14px;cursor:pointer}
  #btn-esci,#btn-pw{padding:6px 10px;font-size:13px}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  function loginBox(mode) {
    document.querySelector(".lg-wrap")?.remove();
    const w = document.createElement("div"); w.className = "lg-wrap";
    if (!configured) {
      w.innerHTML = `<div class="lg"><h1>Belli Retrò</h1><p>L'app non è ancora collegata al database: inserisci URL e chiave di Supabase nel file <b>config.js</b>.</p></div>`;
      document.body.appendChild(w); return;
    }
    const nuova = mode === "nuova";
    w.innerHTML = `<form class="lg"><h1>Belli Retrò</h1><p>${nuova ? "Scegli la nuova password." : "Magazzino · accedi con la tua email."}</p>
      ${nuova ? "" : `<label class="f">Email<input name="email" type="email" autocomplete="username" required></label>`}
      <label class="f">${nuova ? "Nuova password" : "Password"}<input name="pw" type="password" autocomplete="${nuova ? "new-password" : "current-password"}" required minlength="6"></label>
      <button class="primary" type="submit">${nuova ? "Salva password" : "Entra"}</button>
      <div class="err" aria-live="polite"></div>
      ${nuova ? "" : `<a data-reset>Password dimenticata?</a>`}</form>`;
    document.body.appendChild(w);
    const f = w.querySelector("form"), err = w.querySelector(".err");
    f.addEventListener("submit", async e => {
      e.preventDefault(); err.textContent = "";
      const b = f.querySelector("button"); b.disabled = true;
      try {
        if (nuova) {
          const { error } = await sb.auth.updateUser({ password: f.pw.value }); if (error) throw error;
          w.remove(); const { data } = await sb.auth.getSession(); resolveSession(data.session);
        } else {
          const { data, error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.pw.value });
          if (error) throw error; w.remove(); resolveSession(data.session);
        }
      } catch (ex) { err.textContent = /Invalid login/i.test(ex.message) ? "Email o password sbagliate." : ex.message; }
      finally { b.disabled = false; }
    });
    w.querySelector("[data-reset]")?.addEventListener("click", async () => {
      const email = f.email.value.trim(); if (!email) { err.textContent = "Scrivi prima la tua email."; return; }
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      err.textContent = error ? error.message : "Ti ho mandato una mail per scegliere una nuova password.";
    });
    setTimeout(() => w.querySelector("input")?.focus(), 50);
  }

  async function startAuth() {
    if (!sb) { loginBox(); return; }
    sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") loginBox("nuova"); if (ev === "SIGNED_OUT") location.reload(); });
    if (/type=recovery/.test(location.hash)) return; // gestito dall'evento PASSWORD_RECOVERY
    const { data } = await sb.auth.getSession();
    if (data.session) resolveSession(data.session); else loginBox();
  }
  const whenDom = fn => document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn) : fn();
  whenDom(() => {
    startAuth();
    const b = document.createElement("button"); b.type = "button"; b.id = "btn-esci"; b.textContent = "Esci";
    b.addEventListener("click", () => sb?.auth.signOut());
    const pw = document.createElement("button"); pw.type = "button"; pw.id = "btn-pw"; pw.textContent = "Password";
    pw.addEventListener("click", () => loginBox("nuova"));
    document.querySelector("header.top .wrap")?.append(pw, b);
    sessionReady.then(checkImport);
    addEventListener("hashchange", () => { if (location.hash === "#importa") importBox(); });
  });

  // ---------- importazione dal vecchio magazzino (file .json esportato da claude.ai) ----------
  async function checkImport() {
    if (location.hash === "#importa") return importBox();
    const { count } = await sb.from("docs").select("id", { count: "exact", head: true }).eq("col", "oggetti");
    if (count === 0) importBox();
  }
  function importBox() {
    document.querySelector(".lg-wrap")?.remove();
    const w = document.createElement("div"); w.className = "lg-wrap";
    w.innerHTML = `<div class="lg"><h1>Importa il magazzino</h1>
      <p>Scegli il file <b>magazzino-belliretro-export-….json</b> scaricato dal Magazzino su claude.ai (Cruscotto → «Esporta per la nuova app»).</p>
      <input type="file" accept=".json,application/json">
      <div class="err" aria-live="polite"></div>
      <a data-chiudi>Chiudi</a></div>`;
    document.body.appendChild(w);
    const out = w.querySelector(".err"), inp = w.querySelector("input");
    w.querySelector("[data-chiudi]").addEventListener("click", () => { w.remove(); if (location.hash === "#importa") location.hash = ""; });
    inp.addEventListener("change", async () => {
      const f = inp.files[0]; if (!f) return; inp.disabled = true;
      try {
        out.textContent = "Leggo il file…";
        const j = JSON.parse(await f.text());
        if (!j || !j.cols) throw new Error("File non riconosciuto");
        const foto = j.foto || []; let ok = 0, ko = 0;
        for (let i = 0; i < foto.length; i += 4) {
          out.textContent = `Carico le foto: ${Math.min(i + 4, foto.length)} di ${foto.length}…`;
          await Promise.all(foto.slice(i, i + 4).map(async x => {
            const bin = Uint8Array.from(atob(x.b64), c => c.charCodeAt(0));
            const { error } = await sb.storage.from(BUCKET).upload(x.id, new Blob([bin], { type: x.type }), { contentType: x.type, upsert: true, cacheControl: "31536000" });
            if (error) ko++; else ok++;
          }));
        }
        const rows = []; for (const [col, docs] of Object.entries(j.cols)) for (const d of docs) rows.push({ col, id: d.id, data: d.data, updated_at: new Date().toISOString() });
        for (let i = 0; i < rows.length; i += 200) {
          out.textContent = `Salvo le schede: ${Math.min(i + 200, rows.length)} di ${rows.length}…`;
          const { error } = await sb.from("docs").upsert(rows.slice(i, i + 200)); if (error) throw error;
        }
        Object.keys(j.cols).forEach(bump);
        out.textContent = `Fatto: ${rows.length} schede e ${ok} foto importate${ko ? `, ${ko} foto non caricate (riprova lo stesso file)` : ""}.`;
        w.querySelector("[data-chiudi]").textContent = "Apri il magazzino";
      } catch (e) { out.textContent = "Importazione non riuscita: " + (e.message || e); }
      finally { inp.disabled = false; }
    });
  }

  // ---------- database ("db") ----------
  const rid = (n = 20) => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => "abcdefghijklmnopqrstuvwxyz0123456789"[x % 36]).join("");
  const clean = d => JSON.parse(JSON.stringify(d ?? {}));
  const snap = rows => ({ docs: rows.map(r => ({ id: r.id, exists: true, data: () => r.data })), size: rows.length, empty: !rows.length });
  const listeners = new Map(); // col -> Set(refresh)
  const bump = col => listeners.get(col)?.forEach(f => f());
  async function fetchAll(col) {
    let out = [], from = 0;
    for (;;) {
      const { data, error } = await sb.from("docs").select("id,data").eq("col", col).order("id").range(from, from + 999);
      if (error) throw error;
      out = out.concat(data); if (data.length < 1000) break; from += 1000;
    }
    return out;
  }
  function collection(col) {
    return {
      doc(id) {
        id = id || rid();
        return {
          id,
          async get() {
            const { data, error } = await sb.from("docs").select("data").eq("col", col).eq("id", id).maybeSingle();
            if (error) throw error; return { id, exists: !!data, data: () => data?.data };
          },
          async set(d) {
            const { error } = await sb.from("docs").upsert({ col, id, data: clean(d), updated_at: new Date().toISOString() });
            if (error) throw error; bump(col);
          },
          async update(d) { const cur = await this.get(); await this.set({ ...(cur.data() || {}), ...d }); },
          async delete() {
            const { error } = await sb.from("docs").delete().eq("col", col).eq("id", id);
            if (error) throw error; bump(col);
          }
        };
      },
      async add(d) { const ref = this.doc(); await ref.set(d); return ref; },
      async get() { return snap(await fetchAll(col)); },
      onSnapshot(cb, onErr) {
        let alive = true, timer = null, running = false, again = false;
        const refresh = () => {
          clearTimeout(timer);
          timer = setTimeout(async () => {
            if (!alive) return; if (running) { again = true; return; }
            running = true;
            try { cb(snap(await fetchAll(col))); } catch (e) { onErr?.(e); }
            running = false; if (again) { again = false; refresh(); }
          }, 250);
        };
        if (!listeners.has(col)) listeners.set(col, new Set());
        listeners.get(col).add(refresh);
        const ch = sb.channel("docs-" + col + "-" + rid(6))
          .on("postgres_changes", { event: "*", schema: "public", table: "docs", filter: "col=eq." + col }, refresh)
          .subscribe();
        refresh();
        const onVis = () => { if (document.visibilityState === "visible") refresh(); };
        document.addEventListener("visibilitychange", onVis);
        return () => { alive = false; listeners.get(col)?.delete(refresh); sb.removeChannel(ch); document.removeEventListener("visibilitychange", onVis); };
      }
    };
  }
  const dbApi = { collection, doc: path => { const [c, i] = path.split("/"); return collection(c).doc(i); } };

  // ---------- foto ("assets") ----------
  const assetsApi = {
    async upload(blob, opt = {}) {
      const id = rid(32), type = opt.type || blob.type || "image/jpeg";
      const { error } = await sb.storage.from(BUCKET).upload(id, blob, { contentType: type, upsert: false, cacheControl: "31536000" });
      if (error) { const e = new Error(error.message); e.code = /size|large/i.test(error.message) ? "too_large" : "store_unavailable"; throw e; }
      return { id, url: window.MAG_IMG(id), sizeBytes: blob.size, contentType: type };
    },
    async delete(id) { await sb.storage.from(BUCKET).remove([id]); }
  };

  // ---------- AI ("sample") tramite la funzione Supabase "ai" ----------
  const toB64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res({ media_type: b.type || "image/jpeg", data: String(r.result).split(",")[1] }); r.onerror = rej; r.readAsDataURL(b); });
  async function callAI(prompt, o = {}) {
    const { data: { session } } = await sb.auth.getSession();
    const images = await Promise.all((o.images || []).slice(0, 4).map(toB64));
    let r;
    try {
      r = await fetch(`${C.supabaseUrl}/functions/v1/ai`, {
        method: "POST", signal: o.signal,
        headers: { "Content-Type": "application/json", apikey: C.supabaseAnonKey, Authorization: "Bearer " + session?.access_token },
        body: JSON.stringify({ prompt, images })
      });
    } catch (e) { const x = new Error(e.name === "AbortError" ? "Interrotto" : "Rete non disponibile"); x.code = e.name === "AbortError" ? "cancelled" : "upstream_error"; throw x; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const x = new Error(j.error === "no_key" ? "Manca la chiave API Anthropic nelle impostazioni di Supabase (segreto ANTHROPIC_API_KEY)." : (j.message || j.error || "Errore AI")); x.code = r.status === 429 ? "rate_limited" : "upstream_error"; throw x; }
    return j.text || "";
  }
  const sampleApi = Object.assign(async (input, o) => ({ text: await callAI(typeof input === "string" ? input : input.map(m => m.content).join("\n\n"), o), truncated: false }), {
    async limits() { return { images: { maxCount: 4, mediaTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"] } }; },
    async json(prompt, o) {
      const t = await callAI(prompt + "\n\nRispondi solo con il JSON, senza testo prima o dopo.", o);
      const m = t.match(/\{[\s\S]*\}/);
      try { return JSON.parse(m ? m[0] : t); } catch { const x = new Error("Risposta non valida"); x.code = "invalid_json"; throw x; }
    }
  });

  // ---------- dettatura (riconoscimento vocale del browser) ----------
  function dictationApi() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return null;
    let r = null; const P = [], Fi = [], S = [];
    const emit = (arr, v) => arr.forEach(f => { try { f(v); } catch {} });
    return {
      onPartial: f => P.push(f), onFinal: f => Fi.push(f), onState: f => S.push(f),
      async start() {
        r = new SR(); r.lang = "it-IT"; r.interimResults = true; r.continuous = true;
        r.onstart = () => emit(S, { state: "listening" });
        r.onend = () => emit(S, { state: "idle" });
        r.onresult = e => { let interim = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) emit(Fi, { text: t.trim() }); else interim += t; } emit(P, { text: interim }); };
        r.start();
      },
      async stop() { r?.stop(); }
    };
  }

  // ---------- download file ----------
  const downloadsApi = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: /\.csv$/i.test(filename) ? "text/csv;charset=utf-8" : "application/octet-stream" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
  };

  window.claude = {
    async use(name) {
      if (!sb) return null;
      await sessionReady;
      switch (name) {
        case "db": return dbApi;
        case "assets": return assetsApi;
        case "sample": return sampleApi;
        case "dictation": return dictationApi();
        case "downloads": return downloadsApi;
        default: return null;
      }
    }
  };
})();

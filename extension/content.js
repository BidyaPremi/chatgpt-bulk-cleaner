(() => {
  "use strict";
  if (window.__bulkCleanerLoaded) return;
  window.__bulkCleanerLoaded = true;

  const ORIGIN = location.origin;
  const PAGE = 100;          // chats per list request
  const DELETE_WORKERS = 3;  // parallel delete requests

  const state = {
    chats: [],               // [{id, title}]
    selected: new Set(),
    busy: false,
    token: null,
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------------- API helpers ---------------- */

  async function refreshToken() {
    const r = await fetch(`${ORIGIN}/api/auth/session`, { cache: "no-store" });
    if (!r.ok) throw new Error("Could not read session. Are you logged in?");
    const j = await r.json();
    if (!j || !j.accessToken) throw new Error("No access token. Please log in again.");
    state.token = j.accessToken;
    return state.token;
  }

  // fetch with bearer token, 401 refresh and 429/5xx backoff
  async function api(path, opts = {}) {
    if (!state.token) await refreshToken();
    let refreshed = false;
    for (let attempt = 0; attempt < 6; attempt++) {
      const headers = { ...(opts.headers || {}), Authorization: `Bearer ${state.token}` };
      const r = await fetch(`${ORIGIN}${path}`, { ...opts, headers });
      if (r.status === 401 && !refreshed) {
        refreshed = true;
        await refreshToken();
        continue;
      }
      if (r.status === 429 || r.status >= 500) {
        const ra = Number(r.headers.get("retry-after"));
        await sleep((ra > 0 ? ra * 1000 : 2000 * (attempt + 1)));
        continue;
      }
      return r;
    }
    throw new Error("Too many retries (rate limited?). Wait a bit and try again.");
  }

  async function loadAllChats(onProgress) {
    const map = new Map();
    let offset = 0;
    for (;;) {
      const r = await api(
        `/backend-api/conversations?offset=${offset}&limit=${PAGE}&order=updated&is_archived=false`
      );
      if (!r.ok) throw new Error(`List failed: HTTP ${r.status}`);
      const j = await r.json();
      const items = j.items || [];
      for (const c of items) map.set(c.id, { id: c.id, title: c.title || "Untitled chat" });
      offset += items.length;
      onProgress(map.size, j.total);
      if (!items.length || (typeof j.total === "number" && offset >= j.total)) break;
      await sleep(250);
    }
    return [...map.values()];
  }

  // Returns true if the chat is gone afterwards.
  async function deleteChat(id) {
    let r = await api(`/backend-api/conversation/${id}`, { method: "DELETE" });
    if (r.ok || r.status === 404) return true;
    // Fallback: the standard "delete" the ChatGPT UI itself uses
    r = await api(`/backend-api/conversation/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_visible: false }),
    });
    return r.ok;
  }

  /* ---------------- UI (Shadow DOM) ---------------- */

  const host = document.createElement("div");
  host.id = "bulk-cleaner-host";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
      .fab { position: fixed; right: 18px; bottom: 18px; z-index: 2147483000;
        background: #111827; color: #fff; border: 0; border-radius: 999px;
        padding: 10px 16px; font-size: 14px; cursor: pointer; box-shadow: 0 6px 24px rgba(0,0,0,.35); }
      .panel { position: fixed; right: 18px; bottom: 66px; z-index: 2147483000;
        width: min(380px, calc(100vw - 36px)); max-height: min(620px, calc(100vh - 100px));
        display: none; flex-direction: column; background: #fff; color: #111827;
        border: 1px solid #e5e7eb; border-radius: 14px; box-shadow: 0 16px 60px rgba(0,0,0,.35); overflow: hidden; }
      .panel.open { display: flex; }
      header { padding: 12px 14px; font-weight: 700; border-bottom: 1px solid #e5e7eb; }
      .bar { display: flex; gap: 8px; padding: 10px 14px; flex-wrap: wrap; }
      button.b { border: 1px solid #d1d5db; background: #f9fafb; color: #111827; border-radius: 9px;
        padding: 7px 11px; font-size: 13px; cursor: pointer; }
      button.b:hover:not(:disabled) { background: #f3f4f6; }
      button.b:disabled { opacity: .5; cursor: not-allowed; }
      button.danger { background: #dc2626; border-color: #dc2626; color: #fff; }
      button.danger:hover:not(:disabled) { background: #b91c1c; }
      .status { padding: 0 14px 8px; font-size: 12.5px; color: #4b5563; min-height: 20px; white-space: pre-wrap; }
      .list { overflow-y: auto; border-top: 1px solid #e5e7eb; flex: 1; min-height: 60px; }
      label.row { display: flex; align-items: center; gap: 9px; padding: 7px 14px; font-size: 13px; cursor: pointer; }
      label.row:hover { background: #f3f4f6; }
      label.row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .empty { padding: 18px 14px; font-size: 13px; color: #6b7280; }
      .tabs { display: flex; border-bottom: 1px solid #e5e7eb; }
      .tab { flex: 1; border: 0; background: transparent; color: inherit; padding: 9px 6px; font-size: 13px;
        cursor: pointer; border-bottom: 2px solid transparent; opacity: .65; }
      .tab.active { opacity: 1; font-weight: 700; border-bottom-color: #dc2626; }
      .sec { display: flex; flex-direction: column; flex: 1; min-height: 0; }
      .sec.hide { display: none; }
      .note { padding: 0 14px 12px; font-size: 12px; color: #6b7280; line-height: 1.5; }
      @media (prefers-color-scheme: dark) {
        .panel { background: #1f2937; color: #f3f4f6; border-color: #374151; }
        header, .list, .tabs { border-color: #374151; }
        .note { color: #9ca3af; }
        button.b { background: #374151; color: #f3f4f6; border-color: #4b5563; }
        button.b:hover:not(:disabled) { background: #4b5563; }
        button.danger { background: #dc2626; border-color: #dc2626; color: #fff; }
        .status, .empty { color: #9ca3af; }
        label.row:hover { background: #374151; }
      }
    </style>
    <button class="fab" id="fab">🗑 Bulk Cleaner</button>
    <div class="panel" id="panel">
      <header>ChatGPT Bulk Cleaner</header>
      <div class="tabs">
        <button class="tab active" id="tabChats">Chats</button>
        <button class="tab" id="tabLib">Library files</button>
      </div>
      <div class="sec" id="secChats">
        <div class="bar">
          <button class="b" id="load">Load all chats</button>
          <button class="b" id="selall" disabled>Select all</button>
          <button class="b danger" id="del" disabled>Delete permanently</button>
        </div>
        <div class="status" id="status">Click “Load all chats” to begin.</div>
        <div class="list" id="list"><div class="empty">No chats loaded yet.</div></div>
      </div>
      <div class="sec hide" id="secLib">
        <div class="bar">
          <button class="b danger" id="lstart">Auto-delete all files</button>
          <button class="b" id="lselect">Load &amp; select all</button>
          <button class="b" id="lstop" disabled>Stop</button>
        </div>
        <div class="status" id="lstatus">Open Library → “All” tab, then press the red button. It loads every file, ticks the select-all box and presses Delete for you, round after round.</div>
        <div class="note">Deleted files may stay in the Trash for up to 30 days. If storage is still full afterwards, empty the Trash (🗑 icon in the Library header).</div>
      </div>
    </div>`;
  document.documentElement.appendChild(host);

  const $ = (id) => root.getElementById(id);
  const els = {
    fab: $("fab"), panel: $("panel"), load: $("load"), selall: $("selall"),
    del: $("del"), status: $("status"), list: $("list"),
  };

  const setStatus = (t) => { els.status.textContent = t; };

  function render() {
    els.list.textContent = "";
    if (!state.chats.length) {
      const d = document.createElement("div");
      d.className = "empty";
      d.textContent = "No chats loaded.";
      els.list.appendChild(d);
    } else {
      const frag = document.createDocumentFragment();
      for (const c of state.chats) {
        const label = document.createElement("label");
        label.className = "row";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = state.selected.has(c.id);
        cb.addEventListener("change", () => {
          cb.checked ? state.selected.add(c.id) : state.selected.delete(c.id);
          updateButtons();
        });
        const span = document.createElement("span");
        span.textContent = c.title;
        span.title = c.title;
        label.append(cb, span);
        frag.appendChild(label);
      }
      els.list.appendChild(frag);
    }
    updateButtons();
  }

  function updateButtons() {
    const n = state.chats.length, s = state.selected.size;
    els.load.disabled = state.busy;
    els.selall.disabled = state.busy || !n;
    els.selall.textContent = n && s === n ? "Deselect all" : "Select all";
    els.del.disabled = state.busy || !s;
    els.del.textContent = s ? `Delete permanently (${s})` : "Delete permanently";
  }

  els.fab.addEventListener("click", () => els.panel.classList.toggle("open"));

  els.load.addEventListener("click", async () => {
    if (state.busy) return;
    state.busy = true; updateButtons();
    setStatus("Loading chats…");
    try {
      state.chats = await loadAllChats((n, total) =>
        setStatus(`Loading chats… ${n}${typeof total === "number" ? " / " + total : ""}`)
      );
      state.selected = new Set([...state.selected].filter((id) => state.chats.some((c) => c.id === id)));
      setStatus(`Loaded ${state.chats.length} chats.`);
    } catch (e) {
      setStatus("Error: " + e.message);
    } finally {
      state.busy = false; render();
    }
  });

  els.selall.addEventListener("click", () => {
    if (state.selected.size === state.chats.length) state.selected.clear();
    else state.selected = new Set(state.chats.map((c) => c.id));
    render();
  });

  els.del.addEventListener("click", async () => {
    if (state.busy || !state.selected.size) return;
    const ids = [...state.selected];
    if (!confirm(`Permanently delete ${ids.length} chat(s)?\n\nThis cannot be undone.`)) return;

    state.busy = true; updateButtons();
    let done = 0, ok = 0;
    const failed = [];
    const queue = ids.slice();
    const deleted = new Set();

    async function worker() {
      while (queue.length) {
        const id = queue.shift();
        try {
          if (await deleteChat(id)) { ok++; deleted.add(id); } else failed.push(id);
        } catch (e) {
          failed.push(id);
          if (/Too many retries/.test(e.message)) queue.length = 0; // stop on persistent rate limit
        }
        done++;
        setStatus(`Deleting… ${done}/${ids.length}  (ok: ${ok}, failed: ${failed.length})`);
      }
    }

    try {
      await Promise.all(Array.from({ length: Math.min(DELETE_WORKERS, ids.length) }, worker));
    } finally {
      state.chats = state.chats.filter((c) => !deleted.has(c.id));
      for (const id of deleted) state.selected.delete(id);
      state.busy = false;
      render();
      const notDone = ids.length - ok;
      setStatus(`Done. Deleted ${ok}.` + (notDone ? ` ${notDone} not deleted — try again.` : ""));
      const cur = location.pathname.match(/\/c\/([\w-]+)/);
      if (cur && deleted.has(cur[1])) location.assign("/");
    }
  });

  /* ---------------- Library files mode (DOM automation) ---------------- */

  const LIB_CAP = 300; // max files to load/select per round

  const tabEls = {
    chats: $("tabChats"), lib: $("tabLib"),
    secChats: $("secChats"), secLib: $("secLib"),
    lstart: $("lstart"), lselect: $("lselect"), lstop: $("lstop"), lstatus: $("lstatus"),
  };
  const libState = { running: false, stop: false };
  const lset = (t) => { tabEls.lstatus.textContent = t; };

  function showTab(which) {
    const lib = which === "lib";
    tabEls.chats.classList.toggle("active", !lib);
    tabEls.lib.classList.toggle("active", lib);
    tabEls.secChats.classList.toggle("hide", lib);
    tabEls.secLib.classList.toggle("hide", !lib);
  }
  tabEls.chats.addEventListener("click", () => showTab("chats"));
  tabEls.lib.addEventListener("click", () => showTab("lib"));

  // Follow the SPA route: on /library show the Library tab, elsewhere the Chats tab.
  let lastPath = null;
  setInterval(() => {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    showTab(/^\/library/.test(location.pathname) ? "lib" : "chats");
  }, 500);

  const txt = (el) => (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const CB_SEL = 'input[type="checkbox"],[role="checkbox"]';
  const isChecked = (el) =>
    el.checked === true || el.getAttribute("aria-checked") === "true" || el.getAttribute("data-state") === "checked";

  async function waitFor(fn, ms = 8000, step = 200) {
    const t = Date.now();
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() - t > ms) return null;
      await sleep(step);
    }
  }

  // The checkbox in the table header (same line as the "Name" column title)
  function findHeaderCb() {
    const nameEl = [...document.querySelectorAll("div,span,p,th")]
      .find((e) => e.children.length === 0 && e.textContent.trim() === "Name" && visible(e));
    if (!nameEl) return null;
    const nb = nameEl.getBoundingClientRect();
    let p = nameEl;
    for (let i = 0; i < 7 && p; i++, p = p.parentElement) {
      for (const cb of p.querySelectorAll(CB_SEL)) {
        if (!visible(cb)) continue;
        const a = cb.getBoundingClientRect();
        if (Math.abs(a.top + a.height / 2 - (nb.top + nb.height / 2)) < 20) return cb;
      }
    }
    return null;
  }

  // Checkboxes of the individual file rows
  function fileRowCbs() {
    const h = findHeaderCb();
    if (!h) return [];
    return [...document.querySelectorAll(CB_SEL)].filter(
      (c) => c !== h && visible(c) && !c.closest('[role="dialog"],[role="alertdialog"]')
    );
  }

  function rowSig() {
    const c = fileRowCbs()[0];
    if (!c) return "";
    const row = c.closest('[role="row"],tr,li') || c.parentElement.parentElement;
    return row.textContent.replace(/\s+/g, " ").trim().slice(0, 80);
  }

  // The "40 selected" label of the floating action bar
  function selectedInfo() {
    for (const e of document.querySelectorAll("div,span,p")) {
      if (e.children.length || !visible(e)) continue;
      const m = e.textContent.trim().match(/^(\d+)\s+selected$/i);
      if (m) return { el: e, n: Number(m[1]) };
    }
    return null;
  }

  function findDeleteBtn() {
    const pick = (scope) =>
      [...scope.querySelectorAll('button,[role="button"]')].find((b) => visible(b) && /^delete$/i.test(txt(b)));
    const info = selectedInfo();
    if (info) {
      let p = info.el;
      for (let i = 0; i < 6 && p; i++, p = p.parentElement) {
        const b = pick(p);
        if (b) return b;
      }
    }
    return pick(document) || null;
  }

  async function confirmDialog() {
    const dlg = await waitFor(
      () => [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].find(visible),
      4000
    );
    if (!dlg) return false; // some UIs delete without asking
    const btns = [...dlg.querySelectorAll("button")].filter(
      (b) => visible(b) && /delete|confirm|remove|yes/i.test(txt(b)) && !/^(cancel|no|close)$/i.test(txt(b))
    );
    const b = btns[btns.length - 1];
    if (!b) return false;
    b.click();
    return true;
  }

  function findScroller() {
    let el = fileRowCbs()[0] || findHeaderCb();
    while (el && el !== document.documentElement) {
      const st = getComputedStyle(el);
      if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 5) return el;
      el = el.parentElement;
    }
    return document.scrollingElement;
  }

  async function loadRows() {
    let last = -1, same = 0;
    for (let i = 0; i < 80 && !libState.stop; i++) {
      const n = fileRowCbs().length;
      if (n >= LIB_CAP) break;
      if (n === last) { if (++same >= 3) break; } else same = 0;
      last = n;
      lset(`Loading files… ${n}`);
      const more = [...document.querySelectorAll("button")]
        .find((b) => visible(b) && /^(load|show|find|see) more/i.test(txt(b)));
      if (more) more.click();
      const sc = findScroller();
      if (sc) sc.scrollTop = sc.scrollHeight;
      await sleep(900);
    }
    const sc = findScroller();
    if (sc) sc.scrollTop = 0;
    await sleep(300);
    return fileRowCbs().length;
  }

  async function selectAllRows() {
    const h = findHeaderCb();
    if (!h) throw new Error("Select-all checkbox not found. Open Library → “All” tab first.");
    if (isChecked(h)) { h.click(); await sleep(350); } // reset, so newly loaded rows are included too
    h.click();
    const info = await waitFor(selectedInfo, 4000);
    return info ? info.n : 0;
  }

  async function runLibrary(deleteToo) {
    if (libState.running) return;
    if (!/^\/library/.test(location.pathname)) {
      lset("Please open the Library page first (chatgpt.com/library), “All” tab.");
      return;
    }
    if (deleteToo && !confirm("Delete ALL files in your Library, round after round?\n\nFiles go to the Trash (30 days). Use Stop to cancel.")) return;

    libState.running = true; libState.stop = false;
    tabEls.lstart.disabled = tabEls.lselect.disabled = true; tabEls.lstop.disabled = false;
    let total = 0, stuck = 0, round = 0;
    try {
      while (!libState.stop && round < 500) {
        round++;
        const rows = await loadRows();
        if (!rows) { lset(`Finished. No more files. Deleted about ${total}.`); break; }
        if (libState.stop) break;

        lset(`Round ${round}: selecting ${rows} files…`);
        const n = await selectAllRows();
        if (!n) {
          if (++stuck >= 3) { lset("Could not select files. Make sure the Library “All” tab is open."); break; }
          continue;
        }
        if (!deleteToo) { lset(`Selected ${n} files. Press Delete in the bar below when ready.`); break; }

        const btn = findDeleteBtn();
        if (!btn) { lset("Delete button not found."); break; }
        const before = rowSig();
        lset(`Round ${round}: deleting ${n} files… (total so far ${total})`);
        btn.click();
        await confirmDialog();
        await waitFor(() => !selectedInfo(), 40000, 400);
        await sleep(2000);

        if (rowSig() === before && before !== "") {
          if (++stuck >= 3) {
            lset(`Stopped: files are not disappearing after Delete (server may be rejecting it). Deleted about ${total}.`);
            break;
          }
        } else {
          stuck = 0; total += n;
        }
      }
      if (libState.stop) lset(`Stopped. Deleted about ${total} files.`);
    } catch (e) {
      lset("Error: " + e.message);
    } finally {
      libState.running = false;
      tabEls.lstart.disabled = tabEls.lselect.disabled = false; tabEls.lstop.disabled = true;
    }
  }

  tabEls.lstart.addEventListener("click", () => runLibrary(true));
  tabEls.lselect.addEventListener("click", () => runLibrary(false));
  tabEls.lstop.addEventListener("click", () => { libState.stop = true; lset("Stopping…"); });
})();

// Muse（Meta）のフルスタックのスペースで、ボックスに Claude の Artifact と同じ形の window.claude を渡す部品。
//  ページは Claude でも Muse でも window.claude.use(name) だけを呼び、基盤の違いはこの部品の中に閉じる。
//  scripts/build-muse.mjs が、ページの束より前に置く。スペースが持つ公開アクションと DB の約束は docs/platform-muse.md
//
// 渡すもの：
//  db：ページの中の表。開くときに db_load で全部の文書を読み込み、書くたびに db_put / db_del でスペースの DB に写す（写せなければ書き込みを失敗にする）
//  user：いつも持ち主（Muse のスペースは公開リンクを持たず、自分だけのボックスではサインアウトが起きない）
//  sample：読み取りの依頼を put_job で置き、チャットの Muse が put_answer で書いた答えを get_answer で拾う。同じ指示と絵には同じ id を付ける
//  assets：絵を put_frame / get_frame / del_frame で置く。/_blob/<id> の fetch をそこから返す
//  comments、mcp、downloads：無い（画面は「この画面では使えない」の形で出す。downloads を使う「画像で保存」は項目ごと出さない）
//  hints：ページが基盤に合わせる値（readParallel：読み取りを一度に並べる数、jpeg：canvas を JPEG にする関数、forgetReads：取っておいた読み取りの答えを捨てる関数、
//   ask：スペースからチャットへ知らせる道が無いので、人がチャットに送る文。consult は相談の写しを読む文、backup はバックアップを頼む文。チャットの側の手順は docs/muse-runbook.md）
//  infra：基盤の名前（進みの面の「基盤の状態」に出す）
// 画面の行き来（下の「履歴」）：Muse では履歴を積まない。端末の「戻る」はスペースを閉じ、面の行き来はパンくずと横の払いだけで行う
// 束の中のファイル（window.__MUSE_FILES__。build が dist/box の JSON、絵、CSS を path → {t: 種類, s: 文字} か {t, d: base64} で入れる）は、相対パスの fetch とリンクに答える。
//  束に入れたスクリプト（window.__MUSE_SCRIPTS__）は、ページが <script src> を足したときに読み終えたことにする。
//  ページの束は fetch を window.__boxFetch で呼ぶ（build の define）。スペースは束を読んだ後に window.fetch を入れ替えるので、ここで留める
(() => {
  // ── 履歴。Muse のアプリは、中の箱が縦に送るページで履歴が動くたびに、次の縦の 1 本を取りこぼす（2026-12-15 Pixel 8。Muse が素で作る形でも同じ）。
  //  ページ（面の行き来、作業の画面、重なりを「戻る」で閉じる部品）は Claude と同じに history を呼ぶので、ここで何もしない形に替える。
  //  history.state はいつも null のまま、popstate も来ないので、ページは「履歴が積めない基盤」として振る舞う（どの呼び出しも積めなければ閉じるだけの作り）。
  //  失うのは Muse での端末の「戻る」で前の面へ戻ること（スペースが閉じる）。2026-12-15 持ち主が受け入れた
  for (const k of ["pushState", "replaceState", "go", "back", "forward"]) {
    try { Object.defineProperty(history, k, { value: () => {}, configurable: true, writable: true }); } catch { /* 替えられなければ今のまま */ }
  }
  // ── 引っ張って更新。Muse のアプリは文書の位置が 0 のとき下向きの引きでスペースを読み込み直す（面の途中でも。ページの文書は送らないので位置はいつも 0）。
  //  アプリは html か body の overscroll-behavior-y が none か contain なら更新に譲らない（APK 20.0.0.12.143 の読み）。html にだけ弱い方（contain）を付ける
  //  （html と body の両方に none を付けた試しでは縦の送りが全部止まった）
  try { document.documentElement.style.setProperty("overscroll-behavior-y", "contain"); } catch { /* 無ければ今のまま */ }

  const EVENT = "box-infra", WHO = "Muse", ASK = "ボックスの読み取りを読んで";
  const FILES = window.__MUSE_FILES__ || {}, SCRIPTS = new Set(window.__MUSE_SCRIPTS__ || []);
  const of = window.fetch.bind(window);
  const err = (code, m) => Object.assign(new Error(m || code), { code });
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const say = (key, state) => dispatchEvent(new CustomEvent(EVENT, { detail: { key, state } }));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // ── 公開アクション。VM が起きていないと断られるので、間を空けて 3 回までやり直し、やり直している間は基盤の状態に出す
  // スペースの入口が SDK のアクション呼び出し（createActionClient）を window.__spaceActions に置いていれば、それを使う
  //  （iPhone の Muse アプリはページを独自の scheme で開き、ページ相対の ./actions に届かないことがある）。無ければ ./actions に POST する
  const call0 = async (action, args) => {
    const sa = window.__spaceActions;
    if (sa && typeof sa[action] === "function") return sa[action](args);
    const r = await of("./actions", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, args, actionCallId: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) }) });
    if (!r.ok) throw err("unavailable", `actions ${action} ${r.status}`);
    const j = await r.json();
    if (j && j.error) throw err("unavailable", String(j.error.message || j.error));
    return j ? j.data : null;
  };
  const call = async (action, args) => {
    const key = "muse-" + action, what = /^(put_job|get_answer)$/.test(action) ? "read" : "save";
    for (let i = 0; ; i++) {
      try { const r = await call0(action, args); if (i) say(key, null); return r; } catch (e) {
        const m = String((e && e.message) || e);
        if (i >= 3) { say(key, null); throw e; }
        say(key, { what, who: WHO, kind: "retry", n: i + 2, max: 4, reason: /could not confirm/i.test(m) ? "Muse が結果を確かめられませんでした" : m.slice(0, 60) });
        await wait(800 * 2 ** i);
      }
    }
  };
  const b64 = (blob) => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = () => ng(r.error); r.readAsDataURL(blob); });
  const unb64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const body = (f) => (f.s != null ? f.s : unb64(f.d)); // 束の中のファイル：文字のファイルは文字のまま（s）、ほかは base64（d）

  // ── 束の中のファイルと絵を fetch に答える
  const rel = (u) => { const s = String(u instanceof Request ? u.url : u); try { const x = new URL(s, location.href); return x.origin === location.origin ? x.pathname.replace(/^.*?\/(?=(?:data|calc|lib|img|uc5)\/)/, "") : null; } catch { return null; } };
  const boxFetch = async (u, o) => {
    const s = String(u instanceof Request ? u.url : u);
    const m = s.match(/\/_blob\/([^/?#]+)$/);
    if (m) {
      const f = await call("get_frame", { id: m[1] }).catch(() => null);
      return f && f.b64 ? new Response(unb64(f.b64), { headers: { "content-type": f.mime || "image/jpeg" } }) : new Response("", { status: 404 });
    }
    const p = rel(s), f = p && FILES[p];
    if (f) return new Response(body(f), { headers: { "content-type": f.t } });
    return of(u, o);
  };
  window.__boxFetch = boxFetch;
  window.fetch = boxFetch;
  // 束に入れたスクリプトは足さずに読み終えたことにし、束の中の CSS は <style> にして足す
  const pass = (n) => {
    if (n instanceof HTMLScriptElement) { const src = n.getAttribute("src") || ""; if (SCRIPTS.has(src) || [...SCRIPTS].some((x) => src.endsWith("/" + x))) { setTimeout(() => n.onload && n.onload(new Event("load"))); return null; } }
    if (n instanceof HTMLLinkElement && n.rel === "stylesheet") { const f = FILES[n.getAttribute("href") || ""]; if (f) { const st = document.createElement("style"); st.textContent = f.s != null ? f.s : new TextDecoder().decode(unb64(f.d)); setTimeout(() => n.onload && n.onload(new Event("load"))); return st; } }
    return n;
  };
  for (const proto of [Element.prototype]) {
    const ap = proto.append, ac = proto.appendChild;
    proto.append = function (...ns) { return ap.apply(this, ns.map(pass).filter(Boolean)); };
    proto.appendChild = function (n) { const x = pass(n); return x ? ac.call(this, x) : n; };
  }

  // ── db：ページの中の表に読み、書くたびにスペースへ写す
  const store = new Map(), listeners = new Set();
  let seq = 0;
  const notify = () => listeners.forEach((fn) => fn());
  const snap = (path) => { const d = store.get(path); return { id: path.split("/").pop(), exists: d !== undefined, data: () => clone(d), metadata: { fromCache: false, hasPendingWrites: false } }; };
  const inColl = (c) => [...store.keys()].filter((p) => p.startsWith(c + "/") && !p.slice(c.length + 1).includes("/")).sort();
  const cmp = (a, op, b) => ({ "==": a === b, "!=": a !== b, "<": a < b, "<=": a <= b, ">": a > b, ">=": a >= b, in: Array.isArray(b) && b.includes(a), "not-in": Array.isArray(b) && !b.includes(a), "array-contains": Array.isArray(a) && a.includes(b) }[op]);
  const DOC_MAX = 256 * 1024; // Claude の DB と同じく 1 文書 256KiB まで
  const size = (d) => { if (new TextEncoder().encode(JSON.stringify(d)).length > DOC_MAX) throw err("invalid_argument"); };
  const put = async (path, d) => { await call("db_put", { path, data: clone(d) }); store.set(path, clone(d)); notify(); };
  function query(coll, fs = [], order = null, lim = null) {
    const run = () => {
      let docs = inColl(coll).map(snap);
      for (const [f, op, v] of fs) docs = docs.filter((d) => cmp(d.data()[f], op, v));
      if (order) { const [f, dir] = order; docs.sort((x, y) => { const a = x.data()[f], b = y.data()[f]; if (a === b) return 0; if (a === undefined) return 1; if (b === undefined) return -1; return (a < b ? -1 : 1) * (dir === "desc" ? -1 : 1); }); }
      if (lim) docs = docs.slice(0, lim);
      return { docs, size: docs.length, empty: !docs.length, docChanges: () => docs.map((doc, i) => ({ type: "added", doc, oldIndex: -1, newIndex: i })), metadata: { fromCache: false, hasPendingWrites: false } };
    };
    return {
      where: (f, op, v) => query(coll, [...fs, [f, op, v]], order, lim),
      orderBy: (f, dir = "asc") => query(coll, fs, [f, dir], lim),
      limit: (n) => query(coll, fs, order, n),
      get: async () => run(),
      onSnapshot: (next) => { const fn = () => next(run()); listeners.add(fn); setTimeout(fn); return () => listeners.delete(fn); },
    };
  }
  function doc(path) {
    return {
      id: path.split("/").pop(), path,
      get: async () => snap(path),
      set: async (d) => { size(d); await put(path, d); },
      update: async (d) => { if (!store.has(path)) throw err("invalid_argument"); const v = { ...store.get(path), ...clone(d) }; size(v); await put(path, v); },
      delete: async () => { await call("db_del", { path }); store.delete(path); notify(); },
      onSnapshot: (next) => { const fn = () => next(snap(path)); listeners.add(fn); setTimeout(fn); return () => listeners.delete(fn); },
      collection: (c) => collection(`${path}/${c}`),
    };
  }
  function collection(path) {
    return Object.assign(query(path), { path, doc: (id) => doc(`${path}/${id || `m${Date.now().toString(36)}${++seq}`}`), add: async (d) => { const ref = doc(`${path}/m${Date.now().toString(36)}${++seq}`); await ref.set(d); return ref; } });
  }
  let dbReady = null;
  const openDb = async () => {
    const r = await call("db_load", {});
    for (const [p, d] of Object.entries((r && r.docs) || {})) store.set(p, d);
    return { doc, collection };
  };

  // ── user：いつも持ち主
  const ME = { id: "owner", name: "", avatarUrl: "data:,", color: "#888888", email: null, isOwner: true, canEdit: true };
  const user = { id: async () => ME.id, me: async () => ({ ...ME }), isOwner: async () => true, canEdit: async () => true, can: async () => true, profiles: async (ids) => Object.fromEntries(ids.map((id) => [id, { id, name: "", isMe: id === ME.id }])) };

  // ── sample：DB を通してチャットの Muse に読んでもらう。待つ間は「チャットに送る文」を基盤の状態に出す
  const waiting = new Set();
  let gen = 0; // forgetReads で増やす。待っている読み取りは、増えたら答えを待つのをやめる
  const badge = () => say("muse-ask", waiting.size ? { what: "read", who: WHO, kind: "ask", copy: ASK, n: waiting.size } : null);
  const done = (text, opts) => { if (opts.onText) opts.onText({ text, delta: text }); return { text, truncated: false, modelTierApplied: "muse" }; };
  const sample = Object.assign(async (text, opts = {}) => {
    const images = await Promise.all((opts.images || []).map(async (b) => ({ mime: b.type || "image/jpeg", b64: await b64(b) })));
    // 同じ指示と絵には同じ id を付け、答えがもうあれば待たずに返す（開き直して続けるとき、Muse に読み直させない）
    const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text + "\n" + images.map((x) => x.b64).join("\n")));
    const id = "h" + [...new Uint8Array(h)].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");
    const a0 = await call("get_answer", { id }).catch(() => null);
    if (a0 && a0.text != null) return done(a0.text, opts);
    const g = gen;
    await call("put_job", { id, text, images });
    waiting.add(id); badge();
    try {
      for (;;) {
        await wait(3000);
        if (g !== gen) throw err("aborted", "読み取りを捨てた");
        const a = await call("get_answer", { id }).catch(() => null);
        if (a && a.text != null) return done(a.text, opts);
      }
    } finally { waiting.delete(id); badge(); }
  }, { limits: async () => ({ maxPromptBytes: 100000, images: { maxCount: 4 } }), json: async () => null });

  // ── assets：絵をスペースの frames に置く（DB の文書にすると開くときの db_load が重くなる）
  const assets = {
    upload: async (blob) => {
      const id = "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), mime = blob.type || "image/jpeg";
      await call("put_frame", { id, mime, b64: await b64(blob) });
      return { id, url: "/_blob/" + id, sizeBytes: blob.size || 0, contentType: mime };
    },
    list: async () => ({ assets: [], usage: {} }),
    delete: async (id) => { await call("del_frame", { id }); }, // put_frame は空の b64 を断るので、消すのは del_frame
  };

  // ── hints.jpeg：Worker の OffscreenCanvas で JPEG にする。使えなければ toBlob
  const SRC = 'onmessage=async(e)=>{const{id,bmp,q}=e.data;try{const c=new OffscreenCanvas(bmp.width,bmp.height);c.getContext("2d").drawImage(bmp,0,0);bmp.close();postMessage({id,b:await c.convertToBlob({type:"image/jpeg",quality:q})})}catch(x){postMessage({id,err:String(x&&x.message||x)})}}';
  let w = null, wseq = 0; const wq = new Map();
  try {
    if (typeof OffscreenCanvas !== "undefined") {
      w = new Worker(URL.createObjectURL(new Blob([SRC], { type: "text/javascript" })));
      w.onmessage = (e) => { const p = wq.get(e.data.id); if (p) { wq.delete(e.data.id); e.data.err ? p.ng(new Error(e.data.err)) : p.ok(e.data.b); } };
      w.onerror = () => { w = null; for (const p of wq.values()) p.ng(new Error("worker")); wq.clear(); };
    }
  } catch { w = null; }
  const jpeg = async (c) => {
    if (w) {
      try { const bmp = await createImageBitmap(c), id = ++wseq; return await new Promise((ok, ng) => { wq.set(id, { ok, ng }); w.postMessage({ id, bmp, q: 0.85 }, [bmp]); }); }
      catch { w = null; }
    }
    return new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
  };

  // hints.forgetReads：取っておいた読み取りの依頼と答えを全部捨てる（ページが始め直すときと一括登録を取り消すときに呼ぶ）
  const forgetReads = async () => { gen++; waiting.clear(); badge(); await call("clear_jobs", {}); };

  const ns = { user, sample, assets, comments: null, mcp: null };
  window.claude = {
    infra: WHO,
    hints: { readParallel: 64, jpeg, forgetReads, ask: { consult: "ボックスの相談を読んで", backup: "ボックスをバックアップして" } },
    use: async (name) => (name === "db" ? (dbReady ??= openDb().catch((e) => { dbReady = null; throw e; })) : ns[name] ?? null),
  };
})();

// 偽の window.claude。Artifact の閲覧画面が渡す claude.use() の代わりに、場面（window.__SCENE__）が決めた答えを返す。
// 実物の挙動の正本は .claude/rules/artifact-runtime.md と型定義（契約 0.2.91）。ここで真似るのは、ページが使う範囲だけ。
(() => {
  const scene = window.__SCENE__ || {};
  const err = (code) => Object.assign(new Error(code), { code });
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

  // db：パスをキーにした文書の表。scene.db が null なら use("db") は null を返す
  const dbScene = scene.db;
  const store = new Map(Object.entries((dbScene && dbScene.docs) || {}));
  const listeners = new Set();
  let seq = 0;
  const notify = () => listeners.forEach((fn) => fn());
  const snap = (path) => {
    const d = store.get(path);
    return { id: path.split("/").pop(), exists: d !== undefined, data: () => clone(d), metadata: { fromCache: false, hasPendingWrites: false } };
  };
  const inCollection = (coll) => [...store.keys()].filter((p) => p.startsWith(coll + "/") && !p.slice(coll.length + 1).includes("/")).sort();
  const compare = (a, op, b) => ({ "==": a === b, "!=": a !== b, "<": a < b, "<=": a <= b, ">": a > b, ">=": a >= b, in: Array.isArray(b) && b.includes(a), "not-in": Array.isArray(b) && !b.includes(a), "array-contains": Array.isArray(a) && a.includes(b) }[op]);
  const guardRead = () => { if (dbScene && dbScene.fail) throw err(dbScene.fail); };
  const guardWrite = () => { if (dbScene && (dbScene.readonly || dbScene.fail)) throw err(dbScene.fail || "invalid_argument"); };
  // 1 文書は 256KiB まで（.claude/rules/artifact-runtime.md の「DB」）。超える set と update は断る（偽の DB が何でも受けると、
  //  大きい記録を分けて残す処理が上限を超えても試験で気づけない）。実物の断りの code は確かめていないので invalid_argument にする
  const DOC_MAX = 256 * 1024;
  const guardSize = (d) => { if (new TextEncoder().encode(JSON.stringify(d)).length > DOC_MAX) throw err("invalid_argument"); };

  function query(coll, filters = [], order = null, lim = null) {
    const run = () => {
      let docs = inCollection(coll).map(snap);
      for (const [f, op, v] of filters) docs = docs.filter((d) => compare(d.data()[f], op, v));
      if (order) {
        const [f, dir] = order;
        docs.sort((x, y) => { const a = x.data()[f], b = y.data()[f]; if (a === b) return 0; if (a === undefined) return 1; if (b === undefined) return -1; return (a < b ? -1 : 1) * (dir === "desc" ? -1 : 1); });
      }
      if (lim) docs = docs.slice(0, lim);
      return { docs, size: docs.length, empty: docs.length === 0, docChanges: () => docs.map((doc, i) => ({ type: "added", doc, oldIndex: -1, newIndex: i })), metadata: { fromCache: false, hasPendingWrites: false } };
    };
    return {
      where: (f, op, v) => query(coll, [...filters, [f, op, v]], order, lim),
      orderBy: (f, dir = "asc") => query(coll, filters, [f, dir], lim),
      limit: (n) => query(coll, filters, order, n),
      get: async () => { guardRead(); return run(); },
      onSnapshot: (next, error) => {
        if (dbScene && dbScene.fail) { setTimeout(() => error && error(err(dbScene.fail))); return () => {}; }
        const fn = () => next(run());
        listeners.add(fn); setTimeout(fn);
        return () => listeners.delete(fn);
      },
    };
  }
  function doc(path) {
    return {
      id: path.split("/").pop(), path,
      get: async () => { guardRead(); return snap(path); },
      set: async (d) => { guardWrite(); guardSize(d); store.set(path, clone(d)); notify(); },
      update: async (d) => { guardWrite(); if (!store.has(path)) throw err("invalid_argument"); const v = { ...store.get(path), ...clone(d) }; guardSize(v); store.set(path, v); notify(); },
      delete: async () => { guardWrite(); store.delete(path); notify(); },
      onSnapshot: (next, error) => {
        if (dbScene && dbScene.fail) { setTimeout(() => error && error(err(dbScene.fail))); return () => {}; }
        const fn = () => next(snap(path));
        listeners.add(fn); setTimeout(fn);
        return () => listeners.delete(fn);
      },
      collection: (c) => collection(`${path}/${c}`),
    };
  }
  function collection(path) {
    return Object.assign(query(path), {
      path,
      doc: (id) => doc(`${path}/${id || `mock${++seq}`}`),
      add: async (d) => { const ref = doc(`${path}/mock${++seq}`); await ref.set(d); return ref; },
    });
  }
  const db = { doc, collection };
  // 試験が、操作の後の DB の中身（場面の dbAfter）を確かめるための口
  window.__MOCK_DB__ = () => Object.fromEntries([...store.entries()].map(([k, v]) => [k, clone(v)]));

  // user：scene.user が null なら use("user") は null（サインアウトか、渡されない閲覧者）
  const u = scene.user;
  const user = u && {
    id: async () => u.id ?? null,
    me: async () => ({ id: u.id ?? null, name: u.name || "", avatarUrl: "data:,", color: "#888888", email: null, isOwner: !!u.isOwner, canEdit: !!u.canEdit }),
    isOwner: async () => !!u.isOwner,
    canEdit: async () => !!u.canEdit,
    can: async () => (u.canWrite === undefined ? null : !!u.canWrite),
    profiles: async (ids) => Object.fromEntries(ids.map((id) => [id, { id, name: "", isMe: id === u.id }])),
  };

  // sample：scene.sample が null なら use("sample") は null。text があれば決まった答えを返し、error があればそのコードで失敗する。
  //  fail（{ code, n }）は最初の n 回だけそのコードで失敗する。hold は text を onText で渡したまま返さない（長い呼び出しの途中の進みを撮る）。images は limits() に画像の数の上限（4 枚）を足す
  const s = scene.sample;
  let calls = 0;
  const sample = s && Object.assign(async (input, opts = {}) => {
    if (s.error) throw err(s.error);
    if (s.fail && calls++ < s.fail.n) throw err(s.fail.code);
    const text = s.text || "";
    if (opts.onText) opts.onText({ text, delta: text });
    if (s.hold) return new Promise(() => {});
    return { text, truncated: false, modelTierApplied: "quick" };
  }, {
    json: async () => { if (s.error) throw err(s.error); return clone(s.json ?? null); },
    limits: async () => ({ maxPromptBytes: 100000, ...(s.images ? { images: { maxCount: 4 } } : {}) }),
  });

  // assets：scene.assets が false なら use("assets") は null。置いた写真には決まった id と url を返す
  let assetSeq = 0;
  const assets = scene.assets === false || !dbScene ? null : {
    upload: async (blob) => { const id = `asset${++assetSeq}`; return { id, url: `/_blob/${id}`, sizeBytes: blob.size || 0, contentType: blob.type || "image/jpeg" }; },
    list: async () => ({ assets: [], usage: {} }),
    delete: async () => {},
  };

  // mcp：scene.mcp が無ければ use("mcp") は null。{ triggers: [...] } なら Claude Code Remote の list_triggers がその一覧を返し、
  //  { error: "<code>" } ならそのコードで失敗する。ほかの道具は blocked_by_policy（ページから呼べるのは list_triggers だけ。書き戻しの予定のタスクがあるかを、ページが確かめるのに使う）
  const m = scene.mcp;
  const mcp = m && {
    callTool: async (server, tool) => {
      if (m.error) throw err(m.error);
      if (server !== "Claude Code Remote" || tool !== "list_triggers") throw err("blocked_by_policy");
      return { payload: { data: clone(m.triggers || []), has_more: false } };
    },
  };
  // comments：scene.comments が無ければ use("comments") は null。{ status } は canSendToClaude の答え（既定 available）、
  //  { fail: "<code>" } なら sendToClaude がそのコードで失敗する。送った文は window.__SENT__ に残す（試験が中身を確かめる）
  const c = scene.comments;
  window.__SENT__ = [];
  const comments = c && {
    canSendToClaude: async () => c.status || "available",
    anchorFor: async (el) => ({ file: "index.html", path: el && el.id ? `#${el.id}` : "" }),
    sendToClaude: (input) => { if (c.fail) return Promise.reject(err(c.fail)); window.__SENT__.push(clone(input)); return Promise.resolve({ threadId: `thread${window.__SENT__.length}` }); },
    openComposer: async () => {},
  };
  const namespaces = { db: dbScene ? db : null, user: user || null, sample: sample || null, assets, mcp: mcp || null, comments: comments || null };
  window.claude = { use: async (name) => namespaces[name] ?? null };
})();

// collapsing tile の動きと HTML。決まり、状態の考え方、API は .claude/rules/design-system/collapsing-tile.md にある。

/**
 * collapsing tile を作る。
 * @param {HTMLElement} pane 縦に送る要素（scrollTop を持つ）
 * @param {{ enterAlways?: boolean, snap?: boolean, gap?: number,
 *   onState?: (shut: boolean) => void,
 *   onOffset?: (o: { offset: number, range: number, fraction: number, follow: number | null }) => void }} [opts]
 * @returns {{ attach(el: HTMLElement): void, toggle(): void, expand(): void, collapse(): void, reset(): void, readonly shut: boolean }}
 */
export function collapsingTile(pane, { enterAlways = false, snap = true, gap = 8, onState = null, onOffset = null } = {}) {
  let box = null, head = null, body = null, G = null, lastOff = null;
  let o = 0, sPrev = 0, hPrev = 0, anim = 0, stop = 0, prog = false, touching = false, pend = 0, det = false, quiet = false; // quiet：開閉の動きの後、利用者がまだ送っていない（指・ホイール・キーが触れていない）
  // Chrome のスクロールの位置合わせ（scroll anchoring）を切る。本体の形が変わるたびにブラウザが scrollTop を直し、その scroll を「下へ送った」と数えて、開いた直後に閉じうる
  pane.style.overflowAnchor = "none";
  // 面が送れる箱でない（overflow-y: visible）ときは、文書が送る形（1 枚ずつの幅で文書が縦に送る面）。位置と受け手は文書から取る
  const docOf = () => getComputedStyle(pane).overflowY === "visible" && !document.documentElement.classList.contains("shoot");
  const S = () => (docOf() ? document.scrollingElement : pane);
  const sNow = () => { const sc = S(); return Math.max(0, Math.min(sc.scrollTop, sc.scrollHeight - sc.clientHeight)); };
  const measure = () => {
    if (!head?.isConnected || !body?.isConnected) { G = null; return; }
    const mark = head.previousElementSibling, T = head.offsetHeight, B = body.offsetHeight;
    const base = !mark ? 0 : docOf()
      ? mark.getBoundingClientRect().top + S().scrollTop - (parseFloat(getComputedStyle(head).top) || 0) // 文書：頭が貼り付く高さ（帯の下）に印が来た所
      : mark.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - parseFloat(getComputedStyle(pane).paddingTop || 0);
    G = { T, B, H: T + B, Hc: B, base };
    room();
  };
  // 閉じるのに要る送りの余地：表が短く、面を送れる量が本体の高さに足りないと閉じきれない（animateTo は送れる分だけ閉じる）。
  //  入れ物の最後に余白の要素（.ct-room）を置き、面をいつも「印の位置＋本体の高さ」まで送れるようにする。面が縦に送れないとき（撮影の 1 本に並べた形など）は置かない。
  //  overflow: hidden の面（文書が送る形の隣の面。scrollTop が控えの位置）にも置く（外すと控えの位置が縮んだ高さに切られる）
  const room = () => {
    if (!box || !G) return;
    let sp = box.querySelector(":scope > .ct-room");
    const h0 = sp ? sp.offsetHeight : 0;
    const sc = S(), need = docOf() || /auto|scroll|hidden/.test(getComputedStyle(pane).overflowY) ? Math.max(0, Math.ceil(G.base + G.Hc - (sc.scrollHeight - h0 - sc.clientHeight))) : 0;
    if (!need) { sp?.remove(); return; }
    if (!sp) { sp = document.createElement("div"); sp.className = "ct-room"; sp.setAttribute("aria-hidden", "true"); box.append(sp); }
    if (Math.abs(need - h0) > 0.5) sp.style.height = `${need}px`;
  };
  const live = () => (head?.isConnected && G ? G : null);
  const tied = (g) => Math.max(0, Math.min(g.Hc, sNow() - g.base)); // くっついているときの開き具合（スクロールで決まる）
  const setDet = (v) => {
    if (det === v || !body) return;
    det = v; body.classList.toggle("ct-det", v);
    if (!v) { body.style.removeProperty("--ct-o"); box?.style.removeProperty("--ct-follow"); }
  };
  // 書き込み：1 フレームに 1 回。くっついている間は、JS で動かすものは無い（閉じた印だけ替える）
  const write = () => {
    pend = 0;
    const g = live(); if (!g) return;
    if (det && !prog && o >= tied(g) - 0.5) { o = tied(g); setDet(false); } // 閉じきった・上端に戻った：くっついている形へ（動かしている間は戻さない。終われば done が書き直す）
    if (det) {
      body.style.setProperty("--ct-o", `${o.toFixed(1)}px`);
      box.style.setProperty("--ct-follow", `${(g.H - o + gap).toFixed(1)}px`); // 本体の見えている下端と隙間の下（部品の下に貼り付かせる要素の top）
    }
    if (onOffset) { const off = { offset: o, range: g.Hc, fraction: g.Hc > 0 ? Math.min(1, o / g.Hc) : 0, follow: det ? g.H - o + gap : null }; if (!lastOff || Math.abs(off.offset - lastOff.offset) > 0.05 || off.follow !== lastOff.follow) { lastOff = off; onOffset(off); } }
    const part = o > 0.5; if (head.classList.contains("ct-part") !== part) head.classList.toggle("ct-part", part); // 一部でも隠れている：印は「開く」向き
    const shut = g.Hc > 0 && o >= g.Hc - 0.5;
    if (head.classList.contains("shut") !== shut) { head.classList.toggle("shut", shut); body.classList.toggle("shut", shut); head.querySelector("[data-ct-toggle]")?.setAttribute("aria-expanded", String(!shut)); onState?.(shut); }
  };
  const flush = (now) => { if (now) { cancelAnimationFrame(pend); write(); } else if (!pend) pend = requestAnimationFrame(write); };
  const ro = new ResizeObserver(() => { const d = det; if (d) setDet(false); measure(); if (d) setDet(true); flush(true); });
  // o と s を一緒に動かす（押したとき、寄せるとき）。s は o の増えた分だけ増やす（リストのスクロール量 s − o を保つ）。動かす間は離れた形
  const animateTo = (oT) => {
    // 動かし始めに測り直す（最初の描画のときだけ、面の中での位置の測り値がずれ、開ききらずに止まることがあった）
    if (!det) { measure(); const g0 = live(); if (g0) o = tied(g0); }
    const g = live(); if (!g) return;
    cancelAnimationFrame(anim);
    // 慣性で流れている途中なら止める（iOS は慣性スクロールの途中の scrollTop の書き換えを無視し、流れ続けた分で閉じてしまう。WebKit 187449）：スクロールを一瞬止めて戻す
    const sc = S();
    sc.style.overflowY = "hidden"; void sc.offsetHeight; sc.style.overflowY = "";
    const s0 = sNow(), o0 = o, max = sc.scrollHeight - sc.clientHeight;
    const sT = Math.max(0, Math.min(max, s0 + (oT - o0))); oT = o0 + (sT - s0); // 下に送る余地が無ければ、閉じられる分だけ
    if (Math.abs(oT - o0) < 0.5) return;
    const done = () => { anim = 0; prog = false; quiet = true; sPrev = sNow(); hPrev = S().scrollHeight; flush(true); };
    prog = true; setDet(true);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { o = oT; sc.scrollTop = sT; return done(); }
    const dur = Math.min(600, (Math.abs(oT - o0) / Math.max(1, g.H) + 1) * 150), t0 = performance.now();
    const step = (t) => {
      // rAF の t はそのコマの始まりの時刻で、t0（押したときの performance.now()）より前になりうる。k を 0〜1 に収める（マイナスの k で逆向きに動き、閉じた形と見なされて貼り付きが外れた）
      const k = Math.max(0, Math.min(1, (t - t0) / dur)), e = 1 - (1 - k) * (1 - k);
      o = o0 + (oT - o0) * e; sc.scrollTop = s0 + (sT - s0) * e; flush(true);
      if (k < 1) anim = requestAnimationFrame(step); else done();
    };
    anim = requestAnimationFrame(step);
  };
  const doSnap = () => {
    if (!snap || anim || touching || globalThis.__NOSNAP) return; // __NOSNAP：見本で途中の形を撮るとき
    const g = live(); if (!g || o <= 0.5 || o >= g.Hc - 0.5) return;
    animateTo(o < g.Hc / 2 ? 0 : g.Hc);
  };
  const onScroll = () => {
    if (prog) return;
    const g = live(); if (!g) { sPrev = sNow(); return; }
    const s = sNow(), h = S().scrollHeight, ds = h === hPrev ? s - sPrev : 0; sPrev = s; hPrev = h; // 中身の高さが変わった（描き直した）ときのスクロールは数えない
    if (!det && !(enterAlways && ds < 0)) o = tied(g); // くっついている：o はスクロールで決まる（動かすのはブラウザ）
    else if (quiet) { sPrev = s; /* 開閉の後、利用者がまだ送っていない間に届いたスクロール（ブラウザの位置合わせ、止めきれなかった慣性）は数えない（時間で区切らない） */ }
    else {
      if (ds > 0) o = Math.min(g.Hc, o + ds); // 離れている間に下へ送る：先に閉じる
      else if (ds < 0 && enterAlways) o = Math.max(0, o + ds); // 上へ戻す：enterAlways ならすぐ開く
      if (!det && o < tied(g) - 0.5) setDet(true); // enterAlways で開き始めた：離れた形へ
    }
    flush(false);
    clearTimeout(stop); if (!touching) stop = setTimeout(doSnap, 140); // 止まりの検出：scrollend が来なければ、最後の scroll から 140ms
  };
  // 面が送る形なら面の、文書が送る形なら文書の送りだけを受ける
  pane.addEventListener("scroll", () => { if (!docOf()) onScroll(); }, { passive: true });
  document.addEventListener("scroll", () => { if (docOf()) onScroll(); }, { passive: true });
  pane.addEventListener("scrollend", () => { if (!docOf()) { clearTimeout(stop); doSnap(); } });
  document.addEventListener("scrollend", () => { if (docOf()) { clearTimeout(stop); doSnap(); } });
  const halt = () => { if (anim) { cancelAnimationFrame(anim); anim = 0; prog = false; sPrev = sNow(); hPrev = S().scrollHeight; } };
  const user = () => { quiet = false; }; // 利用者が送り始めた：ここからのスクロールは数える
  pane.addEventListener("touchstart", () => { touching = true; user(); clearTimeout(stop); halt(); }, { passive: true });
  pane.addEventListener("keydown", user, { passive: true });
  pane.addEventListener("touchend", () => { touching = false; clearTimeout(stop); stop = setTimeout(doSnap, 140); }, { passive: true });
  pane.addEventListener("touchcancel", () => { touching = false; }, { passive: true });
  pane.addEventListener("wheel", () => { user(); halt(); }, { passive: true });
  return {
    attach(el) {
      const was = det; // 描き直す前の形を引き継ぐ（くっついていたなら、スクロールの位置が変わっていても、くっついたまま）
      ro.disconnect(); box = el; head = el?.querySelector(".ct-head") ?? null; body = el?.querySelector(".ct-body") ?? null; det = false;
      measure(); if (head && body) { ro.observe(head); ro.observe(body); ro.observe(pane); }
      sPrev = sNow(); hPrev = S().scrollHeight;
      const g = live(); if (g) { if (was && o < tied(g) - 0.5) setDet(true); else o = tied(g); }
      flush(true);
    },
    reset() { halt(); setDet(false); measure(); const g = live(); o = g ? tied(g) : 0; sPrev = sNow(); hPrev = S().scrollHeight; flush(true); },
    expand() { animateTo(0); },
    collapse() { const g = live(); if (g) animateTo(g.Hc); },
    toggle() { if (!det) { measure(); const g0 = live(); if (g0) o = tied(g0); } const g = live(); if (g) animateTo(o > 0.5 ? 0 : g.Hc); }, // 一部でも隠れていれば開く、開ききっていれば閉じる
    get shut() { return head?.classList.contains("shut") ?? false; },
  };
}
const ctEsc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/**
 * collapsing tile の HTML（印、頭の行、本体）を返す。body は呼ぶ側が escape した HTML。
 * @param {{ open: string, shut: string, label?: string, body?: string, cls?: string }} o
 * @returns {string}
 */
export function collapsingTileHtml({ open, shut, label = open, body = "", cls = "" }) {
  return `<div class="ct-mark"></div><div class="ct-head"><button type="button" class="ct-hb" data-ct-toggle aria-expanded="true" aria-label="${ctEsc(label)}"><span class="ct-t"><span class="ct-open">${ctEsc(open)}</span><span class="ct-shut">${ctEsc(shut)}</span></span><span class="disc" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg></span></button></div>
    <section class="ct-body${cls ? ` ${ctEsc(cls)}` : ""}" aria-label="${ctEsc(open)}">${body}</section>`;
}

// 機械で測れる体感の決まり（design-system.md の「この定義が決めること」の 7 と 11、「レイアウト」）。回帰（test/app.spec.mjs）の各場面と、
// 通し（scripts/walk.mjs）の各コマで、ページの中で測る。違反は利用者に聞かずに「直す」にする（別のエージェントの目を通さない）。
//  - 隙間 0：入れ子でない 2 つの部品（地が親と違う、罫線か影がある、または押せるもの）が、縦か横に隙間なく接する。
//    例外：上に留まる帯や見出しと、その下を流れる中身（送れば重なるのが決まり）。1 つの枠に入った並び（罫線で区切る一覧やメニュー）。
//    つながった組（segmented chip の .seg2、タブ、[role=radiogroup]、アプリが data-joined を付けた組）
//  - 押す所が小さい：押せるものが --touch（44px）に足りない
//  - 変な向きに送れる：縦に送る面が、横にも送れる
//  - 外枠：根（#app-root）が無い、根の外（body の直下）に絵を描いた、ページの一番外側が送れる（design-system.md の「外枠と送れる箱」）
//  - 決めていない送れる箱：overflow が visible でも clip でもない箱（hidden、auto、scroll）が、決めた部品（SCROLLERS）でも横に送る並びでもない。
//    見えている所の外（pane の下の方）の箱も測る。「…」で切る箱や角を切る箱は overflow: clip にする
// 今は合っていない違反は、アプリの test/feel-known.json（無くてよい。[{ "scene": "S1", "what": "…" }]）に書くと飛ばし、一覧に出す
export const FEEL = () => {
  const vw = innerWidth, vh = innerHeight, out = [];
  const sel = (e) => { const c = [...e.classList].slice(0, 2).join("."); return `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}${c ? "." + c : ""}`; };
  const label = (e) => (e.getAttribute("aria-label") || e.placeholder || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 14);
  const name = (e) => `「${label(e) || sel(e)}」（${sel(e)}）`;
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw && cs.visibility !== "hidden" && +cs.opacity > 0.05 && !e.closest("[inert],[hidden],[aria-hidden=true]"); };
  const ctrl = "button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab]";
  const under = (e) => { for (let x = e.parentElement; x; x = x.parentElement) { const b = getComputedStyle(x).backgroundColor; if (b !== "rgba(0, 0, 0, 0)") return b; } return "rgb(255, 255, 255)"; };
  const pinned = (e) => { for (let x = e; x && x !== document.body; x = x.parentElement) { const ps = getComputedStyle(x).position; if (ps === "fixed" || ps === "sticky") return x; } return null; };
  const boxy = (e) => { const c = getComputedStyle(e); return (c.backgroundColor !== "rgba(0, 0, 0, 0)" && c.backgroundColor !== under(e)) || parseFloat(c.borderTopWidth) > 0 || parseFloat(c.borderBottomWidth) > 0 || parseFloat(c.borderLeftWidth) > 0 || c.boxShadow !== "none"; };
  const joined = (p) => p && p.matches(".seg2,[role=tablist],[role=radiogroup],[data-joined]");
  const comps = [];
  for (const e of document.body.querySelectorAll("*")) {
    if (!vis(e)) continue; const r = e.getBoundingClientRect();
    if ((r.width > vw * 0.97 && r.height > vh * 0.4) || r.width < 12 || r.height < 12) continue;
    if (e.matches(ctrl) || boxy(e)) comps.push([e, r]);
  }
  const near = (a, b) => b - a > -0.5 && b - a < 1.5;
  for (const [a, ra] of comps) for (const [b, rb] of comps) {
    if (a === b || a.contains(b) || b.contains(a) || pinned(a) !== pinned(b)) continue;
    if (a.parentElement === b.parentElement && (joined(a.parentElement) || (a.tagName === b.tagName && boxy(a.parentElement)))) continue;
    const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (ox > 8 && near(ra.bottom, rb.top)) out.push({ kind: "隙間 0", what: `${name(a)}の下に${name(b)}が隙間なく付く` });
    if (oy > 8 && near(ra.right, rb.left)) out.push({ kind: "隙間 0", what: `${name(a)}の右に${name(b)}が隙間なく付く` });
  }
  for (const e of document.querySelectorAll(ctrl)) { if (!vis(e)) continue; const r = e.getBoundingClientRect(); if (r.width < 44 || r.height < 44) out.push({ kind: "押す所が小さい", what: `${name(e)}が ${Math.round(r.width)}×${Math.round(r.height)}` }); }
  for (const e of document.querySelectorAll("*")) { if (!vis(e)) continue; const c = getComputedStyle(e); if (/(auto|scroll)/.test(c.overflowY) && /(auto|scroll)/.test(c.overflowX) && !c.scrollSnapType.includes("x") && e.scrollWidth - e.clientWidth > 0) out.push({ kind: "変な向きに送れる", what: `${sel(e)} が縦に送る面なのに横に ${e.scrollWidth - e.clientWidth}px 送れる` }); }
  return [...new Map(out.map((x) => [x.kind + x.what, x])).values()];
};

// 外枠と送れる箱（上の「外枠」と「決めていない送れる箱」）。FEEL と同じ形の違反の並びを返す。ページの中で動くので、使う物は全部中に書く。
// 送れる箱にしてよい部品は、pane の並び、pane、重なる面と、アプリが data-scroller を付けた箱
export const FRAME = () => {
  const SCROLLERS = ".panes, .pane, .cmenu, .pop, .cdlg, .cdlg > div, .ddm, [data-scroller]";
  const OWN = "svg, svg *, img, video, canvas, iframe, textarea, select, input"; // 中身を自分で描く要素（ブラウザの既定で overflow を持つ。指の送りの箱ではない）と、入力欄
  const out = [], vh = innerHeight, vw = innerWidth;
  const sel = (e) => { const c = [...e.classList].slice(0, 2).join("."); return `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}${c ? "." + c : ""}`; };
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw && cs.visibility !== "hidden" && +cs.opacity > 0.05 && !e.closest("[inert],[hidden],[aria-hidden=true]"); };
  const name = (e) => `「${(e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 14) || sel(e)}」（${sel(e)}）`;
  const root = document.getElementById("app-root");
  if (!root) out.push({ kind: "外枠", what: "根（#app-root）が無い" });
  else for (const e of document.body.children) if (e !== root && !/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(e.tagName) && vis(e)) out.push({ kind: "外枠", what: `${name(e)}を根の外に描いた` });
  const se = document.scrollingElement;
  // 1 枚ずつの幅で文書が縦に送る形（html.docscroll）では、ページの一番外側が縦に送るのが正しい形
  const doc = document.documentElement.classList.contains("docscroll") && !document.documentElement.classList.contains("shoot");
  if (!doc && se.scrollHeight - se.clientHeight > 1) out.push({ kind: "外枠", what: `ページの一番外側が縦に ${se.scrollHeight - se.clientHeight}px 送れる` });
  if (se.scrollWidth - se.clientWidth > 1) out.push({ kind: "外枠", what: `ページの一番外側が横に ${se.scrollWidth - se.clientWidth}px 送れる` });
  const box = (v) => !/^(visible|clip)$/.test(v), move = (v) => /^(auto|scroll)$/.test(v);
  for (const e of [...(doc ? [] : [document.documentElement]), ...document.querySelectorAll("body, body *")]) {
    if (!e.getClientRects().length || e.closest("[hidden]")) continue;
    const c = getComputedStyle(e);
    if (!box(c.overflowX) && !box(c.overflowY)) continue;
    if (e.matches(SCROLLERS) || e.matches(OWN) || (move(c.overflowX) && !move(c.overflowY))) continue;
    out.push({ kind: "決めていない送れる箱", what: `${sel(e)} が overflow ${c.overflowX === c.overflowY ? c.overflowX : `${c.overflowX} ${c.overflowY}`}（clip にするか、送れる部品なら data-scroller）` });
  }
  return [...new Map(out.map((x) => [x.kind + x.what, x])).values()];
};

// 測った違反を、今は合っていない一覧（test/feel-known.json）と突き合わせる。{ fails, known } を返す
export function checkFeel(sceneId, found, known = []) {
  const k = new Set(known.filter((x) => x.scene === sceneId).map((x) => x.what));
  const tag = (x) => `${x.kind}：${x.what}`;
  return { fails: found.filter((x) => !k.has(x.what)).map(tag), known: found.filter((x) => k.has(x.what)).map(tag) };
}

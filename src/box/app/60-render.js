// ボックス 60-render.js：面の描き分け（3 枚目と 2 枚目の描画、育成計画の差し替え）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える
function renderGrowth() {
  const row = rows.find((r) => r.p.id === current);
  if (!row) { setGrowth(""); uc5Show(false); return; }
  setCrumb();
  if (third === "uc5") {
    // 食材活用は、同じ個体・同じ計算レベルの画面を取ってあれば描き直さずに見せる。個体か計算レベルが変わったときだけ作り直す。
    // #uc5box に置き、ほかの面にしている間も捨てない（50-uc5.js）
    if (uc5Frame()) { uc5Show(true); setGrowth(""); return; }
    if (uc5Ok(row.p.id)) {
      try { uc5Open(row.p); } catch (e) { setGrowth(`<div class="stack"><p class="note">計算できません：${esc(e?.message || e)}</p></div>`, ""); uc5Show(false); return; }
      uc5Show(true); setGrowth(""); return;
    }
  }
  uc5Show(false);
  let body;
  try { body = third === "skill" ? skillView(row.p) : third === "uc5" ? uc5No(row.p) : infoView(row.p); } catch (e) { body = `<p class="note">計算できません：${esc(e?.message || e)}</p>`; }
  // 育成計画と確率分布の頭にも個体の見出し。育成計画は おてつだいの面の外の 3 枚目
  if (third === "skill") body = identHead(calcP(row.p), { L: cond(row.p.id).lv ?? row.p.level }) + body;
  setGrowth(`<div class="stack">${body}</div>`, `${third}:${row.p.id}`);
}
// #growth の中身を差し替え、何を描いたか（3 枚目の面の種類と個体）を覚える。滑らせる前に、行き先と違う中身なら消すのに使う（70-actions.js の prep3）
function setGrowth(html, key = "") {
  const g = $("growth"); g.innerHTML = html;
  if (key) g.dataset.key = key; else delete g.dataset.key;
}

// おてつだいの面の頭は個体の見出し。見出し全体を押すと個体情報へ（導線を目立たせないよう、右端に › だけ）。
//  前の頭は、11-22 の見出しの形（とくいは 3 行目の先頭、食材は数なし、メインスキルは出さない）に替えた
// 計算レベルと進化ブーストに合わせた個体。見せるだけで、計算は loadInd が決める
function calcP(p) {
  const c = cond(p.id), lv = c.lv ?? p.level;
  let sp = p.species_ja;
  if (seedOn(p.id, "fevo") && seedRoom(p.id, "fevo")) { try { sp = c.evo ?? growthEvo(p).def ?? p.species_ja; } catch (e) { /* 進化先が引けなければ今の姿 */ } }
  return lv === p.level && sp === p.species_ja ? p : { ...p, level: lv, species_ja: sp };
}
function detailHead(p, pre = "", cls = "") {
  return `${identHead(calcP(p), { L: cond(p.id).lv ?? p.level, side: pre, cls, go: cls ? "" : "info" })}
    ${p.verified ? "" : `<p class="small">未確認の個体（RaenonX の登録値で、古い可能性がある）</p>`}`;
}
let DETAIL_PRE = []; // おてつだいの面の計算の前提（計算レベルの仮定）。20-detail.js の resultCells が preQ で「?」に置く
function renderDetail() {
  const row = rows.find((r) => r.p.id === current);
  if (!row) { $("detail").innerHTML = REMOVED.has(current) ? removedView(REMOVED.get(current).p) : ""; return; }
  const { p, block } = row;
  if (cond(p.id).lv != null) { try { loadInd(p.id); } catch (e) { cond(p.id).lv = null; } }
  // おてつだいの面の計算の前提：計算レベルを選んだときの育成後の仮定（この面に固有。銀種・金種は育成計画の toggle chip）。「?」は面の一番上の見出し（名前）の行の右端
  const c0 = cond(p.id), ev0 = c0.lv == null ? null : growthEvo(p), evTo = !c0.fevo ? p.species_ja : (c0.evo ?? ev0?.def); // 進化ブーストをオフにすると進化させない
  // 計算の前提（「?」）の中身は、UI に出ない前提だけを書き、数を固定しているものはその値も書く
  DETAIL_PRE = []; // 計算レベル・進化・銀種・金種・眠った時間はシミュレーション設定に出ている。Lv80 の仮定は道に「仮定」とあるので書かない
  const head = detailHead(p); // 計算の前提の「?」は、産量の見出しへ（20-detail.js の resultCells）
  // ステータスの帯、産量、条件、育成計画の入口
  let body;
  try { body = block ? `<p class="note">計算できません：${esc(block.message)}</p>` : `${statsStrip(p.id)}${resultView(p)}${condView(p)}`; }
  catch (e) { body = `<p class="note">計算できません：${esc(e?.message || e)}</p>`; }
  // 一番下の「この個体を削除」はやめた。外すのは個体情報の「⋮」から
  keepMotion($("detail"), p.id, () => { $("detail").innerHTML = `<div class="stack">${head}${body}</div>`; });
}
// 描き直しても、切り替えの動きを残す。
//  同じ個体を描き直すときだけ：
//  - 押せる部品（chip、区切りのボタン、道の点）は、前の状態で描いてから次のコマで今の状態にする（CSS の transition がそのまま動く）
//  - 値（data-v）は、文字が変わったものだけ --duration で薄く現す（デザインシステム「差し替わる絵」と同じ形）
//  動きを減らす設定では何もしない。稼働のスライダーで差し替える数（patchResult）は、動かしている間ちらつくので通さない
let motionId = null;
const MOTION_KEYS = ["data-det", "data-band", "data-seed", "data-mint", "data-act", "data-gs", "data-lv", "data-clv"];
const motionKey = (el) => MOTION_KEYS.map((k) => el.hasAttribute(k) ? `${k}=${el.getAttribute(k)}` : "").join("|");
function keepMotion(root, id, draw) {
  const sameId = motionId === id, same = sameId && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  motionId = id;
  if (!same) { if (sameId) swapKeep(root, draw); else { draw(); syncLoops(root); } return; }
  const st = new Map(), vs = new Map();
  for (const el of root.querySelectorAll("[aria-checked], [aria-pressed], [aria-expanded]")) st.set(motionKey(el), [el.getAttribute("aria-checked"), el.getAttribute("aria-pressed"), el.getAttribute("aria-expanded")]);
  for (const el of root.querySelectorAll("[data-v]")) vs.set(el.dataset.v, el.textContent);
  const hs = new Map(); for (const el of root.querySelectorAll("[data-h]")) hs.set(el.dataset.h, [el.offsetHeight, el.innerHTML]);
  swapKeep(root, draw);
  // 畳む・開く所（data-h）は、前の高さから今の高さへ動かす
  //  閉じて中身が空になるときは、前の中身を残したまま 0 まで畳み、畳み終えてから消す
  for (const el of root.querySelectorAll("[data-h]")) {
    const [h0, html0] = hs.get(el.dataset.h) ?? [], h1 = el.offsetHeight; if (h0 == null || h0 === h1) continue;
    if (h1 === 0 && !el.innerHTML.trim() && html0) {
      el.innerHTML = html0; el.inert = true;
      el.animate([{ height: h0 + "px", overflow: "clip", opacity: 1 }, { height: "0px", overflow: "clip", opacity: 0 }], { duration: 200, easing: "ease-out" }).onfinish = () => { if (el.inert && el.isConnected) { el.innerHTML = ""; el.inert = false; } };
    } else el.animate([{ height: h0 + "px", overflow: "clip" }, { height: h1 + "px", overflow: "clip" }], { duration: 200, easing: "ease-out" });
  }
  const flip = [];
  for (const el of root.querySelectorAll("[aria-checked], [aria-pressed], [aria-expanded]")) { // aria-expanded：産量の詳細の「▾」が回る
    const o = st.get(motionKey(el)); if (!o) continue;
    const [c0, p0, x0] = o, c1 = el.getAttribute("aria-checked"), p1 = el.getAttribute("aria-pressed"), x1 = el.getAttribute("aria-expanded");
    if (c0 === c1 && p0 === p1 && x0 === x1) continue;
    if (c0 != null) el.setAttribute("aria-checked", c0); if (p0 != null) el.setAttribute("aria-pressed", p0); if (x0 != null) el.setAttribute("aria-expanded", x0);
    flip.push([el, c1, p1, x1]);
  }
  if (flip.length) { void root.offsetWidth; for (const [el, c1, p1, x1] of flip) { if (c1 != null) el.setAttribute("aria-checked", c1); if (p1 != null) el.setAttribute("aria-pressed", p1); if (x1 != null) el.setAttribute("aria-expanded", x1); } }
  //  薄く現すのは今の濃さまで。CSS で隠している値（開いた枠の奥の枠の値）を 1 まで動かすと、一瞬見えてちらつく
  for (const el of root.querySelectorAll("[data-v]")) {
    if (!vs.has(el.dataset.v) || vs.get(el.dataset.v) === el.textContent) continue;
    const to = +getComputedStyle(el).opacity; if (!to) continue;
    el.animate([{ opacity: 0 }, { opacity: to }], { duration: 200, easing: "ease-out" });
  }
}
// 描き直した絵（同じ src の img と SVG の image）は、前の要素を差し戻して使う。新しい要素は絵を読み直す間の 1 コマが空になり、
//  開いた枠で時間帯を切り替えたときに絵がちらつく（属性は新しい要素のものに替える）
//  （動きを減らす設定でも同じ個体の描き直しなら行う。動きでなくちらつきを防ぐため）
function imagesOf(root) {
  const m = new Map();
  for (const el of root.querySelectorAll("img[src], image[href]")) { const u = el.getAttribute("src") ?? el.getAttribute("href"); if (!m.has(u)) m.set(u, []); m.get(u).push(el); }
  return m;
}
// 描き直し（draw）の前後で、同じ絵を使い回し、繰り返す動きをページの時計にそろえる。描き直す入口（keepMotion、patchResult）はここを通す
function swapKeep(root, draw) { const ims = imagesOf(root); draw(); keepImages(root, ims); syncLoops(root); }
function keepImages(root, ims) {
  for (const el of root.querySelectorAll("img[src], image[href]")) {
    const u = el.getAttribute("src") ?? el.getAttribute("href"), old = ims.get(u)?.shift();
    if (!old || old.tagName !== el.tagName || old.isConnected) continue;
    for (const a of [...old.attributes]) if (!el.hasAttribute(a.name)) old.removeAttribute(a.name);
    for (const a of el.attributes) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
    el.replaceWith(old);
  }
}
// 繰り返す CSS の動き（順位のきらめき、光る輪）は、描き直しても頭からやり直さず、ページの時計にそろえる（やり直すと光が一度消えてちらつく）
function syncLoops(root) {
  for (const a of root.getAnimations?.({ subtree: true }) ?? []) if (a.animationName && a.effect?.getTiming().iterations === Infinity) a.startTime = 0;
}

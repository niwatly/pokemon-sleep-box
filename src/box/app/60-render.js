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
  try { body = third === "skill" ? skillView(row.p) : third === "rank" ? anView(row.p) : third === "uc5" ? uc5No(row.p) : infoView(row.p); } catch (e) { body = `<p class="note">計算できません：${esc(e?.message || e)}</p>`; }
  // 確率分布と個体分析の頭にも個体の見出し
  if (third === "skill" || third === "rank") body = identHead(calcP(row.p), { L: cond(row.p.id).lv ?? row.p.level }) + body;
  setGrowth(`<div class="stack">${body}</div>`, thirdKey(row.p.id));
}
// 3 枚目に描いたものの名前。個体分析は、来た枠ごとに別の面
const thirdKey = (id) => `${third === "rank" ? `rank-${anK}` : third}:${id}`;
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
function renderDetail() {
  const row = rows.find((r) => r.p.id === current);
  if (!row) { $("detail").innerHTML = REMOVED.has(current) ? removedView(REMOVED.get(current).p) : ""; return; }
  const { p, block } = row;
  if (cond(p.id).lv != null) { try { loadInd(p.id); } catch (e) { cond(p.id).lv = null; } }
  const head = detailHead(p); // 「?」は産量の中（20-detail.js の resultCells と resultView）
  // ステータスの帯、産量、条件、育成計画の入口
  let body;
  try { body = block ? `<p class="note">計算できません：${esc(block.message)}</p>` : `${statsStrip(p.id)}${resultView(p)}${condView(p)}`; }
  catch (e) { body = `<p class="note">計算できません：${esc(e?.message || e)}</p>`; }
  // 一番下の「この個体を削除」はやめた。外すのは個体情報の「⋮」から
  morph($("detail"), `<div class="stack">${head}${body}</div>`, { id: p.id, fade: true });
  kiraCheck(); // 99.9 %ile が出たら光と星（23-kira.js）
}
// 描き直しても、切り替えの動きを残す（renderDetail と patchResult が通る）
//  別の個体を開いたときだけ丸ごと描き直す。同じ個体なら、描いてある木を新しい HTML に合わせ、違う属性と文字だけを替える：
//  - 要素を作り直さないので、絵（img、SVG の image）は読み直さず、繰り返す CSS の動き（きらめき、光る輪）も頭からやり直さない
//  - 押せる部品（chip、区切りのボタン）は属性だけが替わるので、CSS の transition がそのまま動く
//  - fade のとき、文字が変わった値（data-v）だけを、今の濃さまで --duration で薄く現す（CSS で隠している値は 0 のまま動かさない）
//  要素は、タグ、data-det、絵の場所が同じものを同じとみる
let motionId = null;
function morph(root, html, { id = null, fade = false } = {}) {
  if (id != null && motionId !== id) { motionId = id; root.innerHTML = html; return; }
  const t = document.createElement("template"); t.innerHTML = html;
  const changed = new Set(); morphKids(root, t.content, changed);
  if (!fade || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const el of changed) { const to = +getComputedStyle(el).opacity; if (to) el.animate([{ opacity: 0 }, { opacity: to }], { duration: 200, easing: "ease-out" }); }
}
const morphKey = (n) => n.nodeType === 1 ? `${n.tagName}|${n.dataset?.det ?? ""}|${n.getAttribute("href") ?? n.getAttribute("src") ?? ""}` : `#${n.nodeType}`;
function morphKids(a, b, changed) {
  const old = [...a.childNodes]; let at = a.firstChild;
  for (const y of [...b.childNodes]) {
    const i = old.findIndex((x) => morphKey(x) === morphKey(y)), x = i < 0 ? null : old.splice(i, 1)[0];
    if (!x) { a.insertBefore(y, at); continue; }
    if (x === at) at = at.nextSibling; else a.insertBefore(x, at);
    if (x.nodeType !== 1) { if (x.data !== y.data) { x.data = y.data; const v = a.closest?.("[data-v]"); if (v) changed.add(v); } continue; }
    for (const n of [...x.attributes]) if (!y.hasAttribute(n.name)) x.removeAttribute(n.name);
    for (const n of y.attributes) if (x.getAttribute(n.name) !== n.value) x.setAttribute(n.name, n.value);
    morphKids(x, y, changed);
    if (/^(INPUT|SELECT)$/.test(x.tagName) && x.value !== y.value) x.value = y.value;
  }
  for (const x of old) x.remove();
}

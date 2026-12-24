// ボックス 36-menu.js：「⋮」のメニュー（openCMenu、closeCMenu。比較の面の行、個体情報の見出し、パンくずの帯の歯車（70-actions.js）が使う）と、個体のメニューの項目。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  各行の右の「⋮」のメニューに「個体情報を見る」（55-info.js）、「レギュラーにする」⇔「育成候補にする」（status の変更の束）と「手放す」（48-remove.js の askRemove）。
const KEBAB = `<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="currentColor"><circle cx="8" cy="3" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="8" cy="13" r="1.5"/></svg>`;
// 「⋮」のメニュー：押した「⋮」のそばに出し、外を押すか Esc で閉じる（外を押したときは後ろに渡さない）。
//  パンくずの帯の歯車（70-actions.js）も同じ部品を使う。開いたボタンは aria-expanded="true" で覚える
// 個体の「⋮」のメニュー：レギュラー選抜の行と、個体情報の見出しに置く。
//  中身はどこでも「レギュラーにする／育成候補にする」「ボックスから外す」。選抜の行だけ「個体情報を見る」も（個体情報には入口がもうある）。個体情報だけ「画像で保存」も（56-card.js）
function indMenuItems(id, { info = false } = {}) {
  const p = data.db.pokemon.find((x) => x.id === id);
  const it = (cm, l, cls = "") => `<button type="button" role="menuitem"${cls ? ` class="${cls}"` : ""} data-cm="${cm}">${l}</button>`;
  return [info ? it("info", "個体情報を見る") : "", !info && cardShown(id) ? it("img", "画像で保存") : "", canRemove() ? it("reg", p && !isCand(p) ? "育成候補にする" : "レギュラーにする") : "", canRemove() ? it("rel", "ボックスから外す", "danger") : ""].join("");
}
const indKebab = (p) => (canRemove() || cardShown(p.id) ? `<button type="button" class="kebab" data-cmenu="${esc(p.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(p.nickname || p.species_ja)}の操作">${KEBAB}</button>` : "");
// 個体情報の見出しの「⋮」（#growth）
$("growth").addEventListener("click", (e) => { const k = e.target.closest?.(".info [data-cmenu]"); if (k) openCMenu(k, indMenuItems(k.dataset.cmenu)); });
let cmenuFor = null, cmenuOv = null;
// 端末の「戻る」は、面を動かさずにメニューだけを閉じる（デザインシステムの「重なりと戻る」。src/lib/overlay-back.js。byBack は「戻る」で閉じたとき）
function closeCMenu(refocus = true, byBack = false) {
  const m = $("cmenu"); if (!m) return;
  m.remove();
  if (!byBack) overlayClosed(cmenuOv);
  cmenuOv = null;
  const b = document.querySelector(`[aria-haspopup="menu"][aria-expanded="true"]`);
  if (b) { b.setAttribute("aria-expanded", "false"); if (refocus) b.focus({ preventScroll: true }); }
  cmenuFor = null;
}
function openCMenu(btn, html = `<button type="button" role="menuitem" data-cm="reg">レギュラーにする</button><button type="button" role="menuitem" class="danger" data-cm="rel">ボックスから外す</button>`) {
  closeCMenu(false);
  cmenuFor = btn.dataset.cmenu ?? null;
  const m = document.createElement("div");
  m.id = "cmenu"; m.className = "cmenu"; m.setAttribute("role", "menu");
  m.innerHTML = html;
  appRoot().append(m);
  cmenuOv = overlayOpen(() => closeCMenu(true, true));
  const r = btn.getBoundingClientRect(), W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
  const h = m.offsetHeight, top = r.bottom + 4 + h <= H - 8 ? r.bottom + 4 : Math.max(8, r.top - 4 - h);
  m.style.top = `${top}px`; m.style.right = `${Math.max(16, W - r.right)}px`;
  btn.setAttribute("aria-expanded", "true");
  m.querySelector("[role=menuitem]").focus({ preventScroll: true });
}
document.addEventListener("click", (e) => {
  const m = $("cmenu");
  if (m && !m.contains(e.target)) { e.stopPropagation(); e.preventDefault(); closeCMenu(); }
}, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("cmenu")) closeCMenu(); });
document.addEventListener("click", (e) => {
  const it = e.target.closest("#cmenu [role=menuitem]"); if (!it) return;
  const id = cmenuFor;
  // 会話を開く行（<a>）は、押した処理の後で閉じる（押した処理の中で外した a は、ページを開かない。デザインシステムの「メニュー」）
  if (it.tagName === "A") setTimeout(() => closeCMenu(false)); else closeCMenu(false);
  if (!it.dataset.cm) return; // 歯車のメニューの項目は、項目の data-act を受ける側（45-backup.js）が動かす
  if (it.dataset.cm === "info") openDetailFromCand(id, { info: true }); // おてつだいを通って個体情報へ（長押しと同じ。前は流れ candi で、間のおてつだいを補わなかった）
  else if (it.dataset.cm === "img") cardOpen(id);
  else if (it.dataset.cm === "reg") candRegular(id);
  else askRemove(id, { after: () => renderCand(), words: { ask: "ボックスから外しますか", yes: "ボックスから外す", busy: "ボックスから外しています…", err: "ボックスから外せませんでした" } });
});

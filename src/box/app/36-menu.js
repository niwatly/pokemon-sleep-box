// ボックス 36-menu.js：「⋮」のメニュー（openCMenu、closeCMenu。比較の面の行、個体情報の見出し、パンくずの帯の歯車（70-actions.js）が使う）と、個体のメニューの項目。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  各行の右の「⋮」のメニューに「個体情報を見る」（55-info.js）、「レギュラーにする」⇔「育成候補にする」（status の変更の束）と「手放す」（48-remove.js の askRemove）。
const KEBAB = `<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="currentColor"><circle cx="8" cy="3" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="8" cy="13" r="1.5"/></svg>`;
// 歯車のメニューの項目の左のアイコン（飾り。意味は右の文字が持つ）：相談は吹き出し、画像は絵、更新は回る矢印、バックアップは雲へ上げる矢印、ライセンスは文書
const mi = (d) => `<svg class="cmi" viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
const MI_CONSULT = mi('<path d="M3 2.5h10a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H8L4.5 14.5v-3H3A1.5 1.5 0 0 1 1.5 10V4A1.5 1.5 0 0 1 3 2.5z"/>'),
  MI_IMG = mi('<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M2 12l3.8-4 2.7 2.7L10.5 9l3.5 3.2"/><circle cx="10.6" cy="5.8" r=".5"/>'),
  MI_BULK = mi('<path d="M13.8 7A6 6 0 0 0 3 4.6L1.8 6M1.8 2.4V6h3.6M2.2 9A6 6 0 0 0 13 11.4l1.2-1.4M14.2 13.6V10h-3.6"/>'),
  MI_BACKUP = mi('<path d="M4.6 12.5H4A3 3 0 0 1 3.7 6.5 4.4 4.4 0 0 1 12.2 6.6 3 3 0 0 1 12 12.5h-.6M8 14V8.4M5.8 10.4L8 8.2l2.2 2.2"/>'),
  MI_LICENSE = mi('<path d="M4 1.5h5.5L13 5v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 13V3A1.5 1.5 0 0 1 4 1.5zM5.5 7.5h4.5M5.5 11h4.5"/>');
// 「⋮」のメニュー：押した「⋮」のそばに出し、外を押すか Esc で閉じる（外を押したときは後ろに渡さない）。
//  パンくずの帯の歯車（70-actions.js）も同じ部品を使う。開いたボタンは aria-expanded="true" で覚える
// 個体の「⋮」のメニュー：レギュラー選抜の行と、個体情報の見出しに置く。
//  中身はどこでも「レギュラーにする／育成候補にする」「ボックスから外す」。選抜の行だけ「個体情報を見る」も（個体情報には入口がもうある）
function indMenuItems(id, { info = false } = {}) {
  const p = data.db.pokemon.find((x) => x.id === id);
  const it = (cm, l, cls = "") => `<button type="button" role="menuitem"${cls ? ` class="${cls}"` : ""} data-cm="${cm}">${l}</button>`;
  return [info ? it("info", "個体情報を見る") : "", canRemove() ? it("reg", p && !isCand(p) ? "育成候補にする" : "レギュラーにする") : "", canRemove() ? it("rel", "ボックスから外す", "danger") : ""].join("");
}
const indKebab = (p) => (canRemove() ? `<button type="button" class="kebab" data-cmenu="${esc(p.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(p.nickname || p.species_ja)}の操作">${KEBAB}</button>` : "");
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
  else if (it.dataset.cm === "reg") candRegular(id);
  else askRemove(id, { after: () => renderCand(), words: { ask: "ボックスから外しますか", yes: "ボックスから外す", busy: "ボックスから外しています…", err: "ボックスから外せませんでした" } });
});

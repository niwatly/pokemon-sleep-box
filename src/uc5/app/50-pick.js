// 食材活用 50-pick.js：一覧の区画の描き分けと計算の前提の吹き出し、全体の描画。
// build（scripts/build.mjs）が src/uc5/app/*.js を名前の順につなぎ、1 つの関数 window.UC5MOUNT（'use strict'）に包んで dist/box/uc5/app.js にする。
// ファイルをまたいで同じ関数の中の名前として見える。
// ボックスが食材活用を開くたびに UC5MOUNT(B) を呼び、1 回分の画面を作る
function buildList() {
  if (S.focus === 'meal') return mealList();
  return memberList();
}
// 計算の前提。
//  一覧の見出しの行の右端に「?」を置き、押すと吹き出しで出す。中は、この画面に固有の条件だけ（共通の決まりは書かない）。
//  前は一覧の一番下に畳める行で置いたが、この面は外の面がスクロールしないので見えなかった
// 睡眠中（見出しに「起床中」）、おまかせの数、スキル（おてつだいの「?」）は書かない
// 文は で利用者が見本にコメントした形（「料理の値 ＝ …」は「削除（自明）」）
const PRE = () => [
  "食材のエナジーは料理倍率込で計算",
  "料理 1 回分が集まり切るまでは、あまりの食材をエナジーに含めない",
];
// 吹き出しはボックスのもの。「?」の data-pre="uc5" で、ボックスが PRE() を呼んで中身にする
const qBtn = '<button class="qb" type="button" data-pre="uc5" aria-haspopup="dialog" aria-expanded="false" aria-label="計算の前提"></button>';
if (B.pre) B.pre(PRE);
let shown = null;
function renderPick() {
  const list = byId('uc5list');
  if (shown) S.scroll[shown.key] = { top: list.scrollTop, sig: shown.sig };
  const key = fkey();
  const { tb, html, sig } = buildList();
  const m = S.scroll[key];
  // 並べ直した行は、前の位置から滑らせる。同じ一覧（sig が同じ）のときだけ
  const same = shown && shown.key === key && shown.sig === sig, reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 撮影の印（html.shoot）では止めない。前の中のページ（iframe）の html には付かず、この判定は効いていなかった（ページに取り込むと、コマ撮りの間も付いていて動きが消えた）
  const flip = same && !reduce;
  const rowKey = (el) => el.querySelector(':scope > [data-pick]')?.dataset.pick;
  const before = flip ? new Map([...list.querySelectorAll('.crow')].map((el) => [rowKey(el), el.getBoundingClientRect().top])) : null;
  // 前の行の写し。行が新しい位置へ滑る間、遠くへ行く行が空けた所に
  //  空白が見えないよう、前の並びの行の枠（中身は写さない。同じ行が 2 つ見えないように）を行の下に置き、--duration で薄く消す。行は写しより上に描く（.crow は position: relative）
  let ghost = null;
  if (before) {
    const lr = list.getBoundingClientRect(), st = list.scrollTop;
    ghost = document.createElement('div'); ghost.className = 'cghost'; ghost.setAttribute('aria-hidden', 'true');
    for (const el of list.querySelectorAll('.crow')) {
      const r = el.getBoundingClientRect(), c = document.createElement('div'); c.className = el.className;
      Object.assign(c.style, { position: 'absolute', top: (r.top - lr.top + st) + 'px', left: (r.left - lr.left) + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0', boxSizing: 'border-box' });
      ghost.append(c);
    }
  }
  if (B.closePop) B.closePop(); // 一覧を描き直したら吹き出しを閉じる
  const wasWait = !!list.querySelector('.loading'); // 「計算中…」から中身に替わるときは、中身を --duration で薄く現す
  list.innerHTML = tb + html;
  if (wasWait && !list.querySelector('.loading') && !matchMedia('(prefers-reduced-motion: reduce)').matches) list.querySelector('.mlist')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
  // 見出しの行の右端に「?」。右に別の見出し（単位など）があれば、そのすぐ右に
  //  見出しの行が無い一覧（料理の一覧）は、頭の段の右端（「起床中 15.5h」のすぐ右）に
  const cap = list.querySelector('.uc5-cap'), tbr = list.querySelector('.tb .tbr');
  if (cap) (cap.children.length > 1 ? cap.lastElementChild : cap).insertAdjacentHTML('beforeend', qBtn);
  else if (tbr) tbr.insertAdjacentHTML('beforeend', qBtn);
  list.scrollTop = m && m.sig === sig ? m.top : 0;
  shown = { key, sig };
  if (before) {
    let moved = false;
    for (const el of list.querySelectorAll('.crow')) {
      const y0 = before.get(rowKey(el)); if (y0 == null) continue;
      let dy = y0 - el.getBoundingClientRect().top; if (Math.abs(dy) < 1) continue;
      // 滑る長さは 1 行分（72px）までにする（遠くから来る行は 1 行手前から滑る）。長く滑ると、200ms の間ほとんどの所が空いた枠になった（M1）
      dy = Math.max(-72, Math.min(72, dy));
      moved = true;
      el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 200, easing: 'ease-out' });
    }
    if (moved && ghost && ghost.children.length) {
      list.prepend(ghost);
      const a = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
      const done = () => ghost.remove(); a.onfinish = done; setTimeout(done, 250);
    }
  }
}
// 料理を選んで図が出てくるときは、図を --duration で薄く現す
// 図を薄く出す .finは、終わったら外す
function render() { tidy(); renderTop(); const app = byId('app'), was = app.classList.contains('mealpick'); app.classList.toggle('mealpick', S.focus === 'meal'); if (was && S.focus !== 'meal') { const f = byId('fig'); f.classList.remove('fin'); void f.offsetWidth; f.classList.add('fin'); f.addEventListener('animationend', () => f.classList.remove('fin'), { once: true }); } renderFig(); renderMealbar(); renderSlots(); renderPick(); }
// 料理の一覧の裏の計算（前は描くたびに valAll を呼び、見えていなくても 40 品を測っていた）をやめた。料理の一覧が見えているときだけ mealList が呼ぶ

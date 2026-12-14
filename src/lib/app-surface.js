// ページをアプリの画面として扱い、ブラウザの右クリックと長押しのメニュー、絵のドラッグを止める。
// 決まりは .claude/rules/design-system.md の「ブラウザのメニューと文字の選択」。CSS の側（文字の選択、iOS の吹き出し）は src/ds.css。
// ページは最初に 1 回 import する（import "./lib/app-surface.js"）。

/** メニューと選択を残す要素（入力欄と、写して使う文字）。src/ds.css の同じ選び方とそろえる。 */
export const KEEP_MENU = "input, textarea, [contenteditable]:not([contenteditable='false']), .selectable";

const stop = (e) => { if (!e.target.closest?.(KEEP_MENU)) e.preventDefault(); };
document.addEventListener("contextmenu", stop);
document.addEventListener("dragstart", stop);

// 外枠（design-system.md の「外枠と送れる箱」）：画面いっぱいの外枠は根 1 つで、中身と重なる面は全部その中に描く。
// ページは中身を <div class="app-root" id="app-root"> で包む。host が根を置くときは、ページの根の中身をそこへ移し、class と id も移す。
// host で違うのはここだけにし、CSS と部品は host で書き分けない。

/** host が置く根。今は Muse のスペースの入口が置く箱だけ（position: fixed で画面いっぱい。外に描くと、絵の無い所で指を取られる） */
export const HOST_ROOT = "[data-generated-space-root]";

/** アプリの根。重なる面（メニュー、吹き出し、ダイアログ、選ぶ画面、通知）は document.body でなくここに足す */
export const appRoot = () => document.querySelector(".app-root") || document.body;

const adopt = () => {
  const host = document.querySelector(HOST_ROOT), own = document.querySelector(".app-root");
  if (!host || !own || host === own) return !!host;
  host.append(...own.childNodes);
  own.remove();
  host.id = "app-root";
  host.classList.add("app-root");
  return true;
};
if (!adopt()) document.addEventListener("DOMContentLoaded", adopt, { once: true });

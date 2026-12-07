// ページをアプリの画面として扱い、ブラウザの右クリックと長押しのメニュー、絵のドラッグを止める。
// 決まりは .claude/rules/design-system.md の「ブラウザのメニューと文字の選択」。CSS の側（文字の選択、iOS の吹き出し）は src/ds.css。
// ページは最初に 1 回 import する（import "./lib/app-surface.js"）。

/** メニューと選択を残す要素（入力欄と、写して使う文字）。src/ds.css の同じ選び方とそろえる。 */
export const KEEP_MENU = "input, textarea, [contenteditable]:not([contenteditable='false']), .selectable";

const stop = (e) => { if (!e.target.closest?.(KEEP_MENU)) e.preventDefault(); };
document.addEventListener("contextmenu", stop);
document.addEventListener("dragstart", stop);

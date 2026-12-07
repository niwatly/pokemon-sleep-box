// 偽の window.claude（test/mock-claude.js）に足す、このアプリだけの真似（test/lib/page.mjs が後に続けて差し込む。テンプレートの取り込み直しで上書きされない）
(() => {
  const scene = window.__SCENE__ || {};
  // 一括登録：scene.bulk（読み取りの結果）があれば、ページは切り出しと読み取りを飛ばして照合から始める（src/box/app/47-bulk.js）
  if (scene.bulk) window.__BULK__ = scene.bulk;
  // 撮影と健全性は、食材活用の料理の一覧の裏の計算（src/uc5/app/60-actions.js の window.__uc5Busy）が済むのも待つ（test/lib/page.mjs の IDLE と SETTLED が window.__busy を問う）。
  //  食材活用は関数に包んだ別の区画で、html[data-busy] を付けない（2026-11-06 前は中のページを押した後に 800ms 待っていた）
  window.__busy = () => !!window.__uc5Busy?.();
})();

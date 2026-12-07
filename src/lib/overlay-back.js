// 重なり（menu、説明の吹き出し、dropdown chip の選ぶ画面、押して開くダイアログ）を端末の「戻る」で閉じる。
// 仕組みと API は .claude/rules/design-system/overlay.md の「端末の「戻る」で閉じる仕組み」にある。ページの popstate の受け手より先に import する。
const KEY = "__ov";
// iOS の WebKit（iPadOS は「Mac で触れる画面」として見える）
const IOS = typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
let installed = false, pending = 0;
const stack = [], queue = [];
let orig = null;

function install() {
  if (installed) return;
  installed = true;
  const H = history;
  orig = { push: H.pushState.bind(H), replace: H.replaceState.bind(H), go: H.go.bind(H), back: H.back.bind(H), forward: H.forward.bind(H) };
  const wrap = (fn) => (...a) => { if (pending) queue.push([fn, a]); else fn(...a); };
  H.pushState = wrap(orig.push); H.replaceState = wrap(orig.replace); H.go = wrap(orig.go); H.back = wrap(orig.back); H.forward = wrap(orig.forward);
  addEventListener("popstate", (e) => {
    if (pending) { pending--; e.stopImmediatePropagation(); flush(); return; }
    if (!stack.length) return;
    // iOS：開いている重なりを全部閉じ、「戻る」はページに渡す
    if (IOS) { for (const h of stack.splice(0).reverse()) { try { h.close(); } catch (err) { console.error(err); } } return; }
    e.stopImmediatePropagation(); const top = stack.pop(); try { top.close(); } catch (err) { console.error(err); }
  }, true);
  // 読み込み直しで印の項目が残っていたら外す
  if (H.state && H.state[KEY]) { pending++; orig.back(); }
}
function flush() {
  while (!pending && queue.length) { const [fn, a] = queue.shift(); fn(...a); }
}

// 読み込んだ時点で据える（ページの popstate の受け手より先に受けるため。window に付けた受け手は付けた順に呼ばれる）
install();

export function overlayOpen(close) {
  const h = { close };
  stack.push(h);
  if (IOS) return h; // iOS は印を積まない
  // 前の重なりの印を外している間（閉じてすぐ開き直す）は、外し終えてから積む
  const push = () => { try { orig.push({ ...(history.state || {}), [KEY]: 1 }, ""); } catch (e) { const i = stack.indexOf(h); if (i >= 0) stack.splice(i, 1); } };
  if (pending) queue.push([push, []]); else push();
  return h;
}

export function overlayClosed(h) {
  const i = h ? stack.indexOf(h) : -1;
  if (i < 0) return; // 「戻る」で閉じた（もう外れている）
  stack.splice(i, 1);
  if (IOS) return;
  pending++;
  try { orig.back(); } catch (e) { pending--; flush(); }
}

// 開いている重なりの数（試験と、ページが「戻る」の扱いを決めるとき用）
export const overlayDepth = () => stack.length;

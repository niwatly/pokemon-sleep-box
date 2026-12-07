// stacked list item の動き、開閉、HTML。決まり、操作、API は .claude/rules/design-system/stacked-list-item.md にある。
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const sliEsc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ESC[c]);
const OUT = "cubic-bezier(.2, 0, 0, 1)"; // 出る・伸びる：速く始まり、ゆっくり止まる
const IN = "cubic-bezier(.3, 0, 1, 1)"; // 引く・畳む：ゆっくり始まり、速く終わる
const W = 52; // 右端の入口の区画の幅（src/ds.css の .sli-row と同じ）
const UNFOLD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4"/></svg>';

/** 選んでいる印の ✓（16px）の HTML を返す。行の中身の絵の中に置くと右下に出る。@returns {string} */
export function stackedItemCheck() {
  return '<i class="sli-ck" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M4.5 8.2l2.3 2.3 4.7-4.9"/></svg></i>';
}
const moreHtml = (n, name) => `<button type="button" class="sli-more" aria-expanded="false" aria-label="${sliEsc(name ? `${name}のほか ${n} を開く` : `ほか ${n} を開く`)}"><span class="sli-ic">${UNFOLD}<small>+${n}</small></span></button>`;
const mainHtml = (o, i, on, open) => `<button type="button" class="sli-main" data-sli-i="${i}"${open ? "" : ` aria-pressed="${!!on}"`} aria-label="${sliEsc(open ? `${o.label}（代表）を選ぶ` : o.label)}">${o.html}</button>`;
const optHtml = (o, i) => `<button type="button" class="sli-opt" data-sli-i="${i}" aria-label="${sliEsc(`${o.label}を選ぶ`)}">${o.html}</button>`;
// 外の枠の中身（行と、開いていればほかの候補）
const innerHtml = (opts, rep, on, open, name) => {
  const n = opts.length - 1, o = opts[rep];
  const row = `<div class="sli-row${n > 0 && !open ? "" : " solo"}">${mainHtml(o, rep, on, open)}${n > 0 && !open ? moreHtml(n, name) : ""}</div>`;
  if (!open || n < 1) return row;
  return `${row}<div class="sli-opts">${opts.map((x, i) => (i === rep ? "" : optHtml(x, i))).join("")}</div>`;
};
/**
 * 1 行の HTML を返す。options の html と attrs は呼ぶ側が escape する。
 * @param {{ options?: { html: string, label: string, value: string }[], rep?: number, on?: boolean, open?: boolean, name?: string, cls?: string, attrs?: string }} o
 * @returns {string}
 */
export function stackedItemHtml({ options = [], rep = 0, on = false, open = false, name = "", cls = "", attrs = "" }) {
  rep = Math.max(0, Math.min(options.length - 1, rep | 0));
  open = open && options.length > 1;
  const tpl = options.map((o) => `<div data-sli-v="${sliEsc(o.value ?? "")}" data-sli-l="${sliEsc(o.label ?? "")}">${o.html}</div>`).join("");
  return `<div class="sli${on ? " on" : ""}${open ? " open" : ""}${cls ? ` ${sliEsc(cls)}` : ""}" data-sli data-sli-rep="${rep}" data-sli-name="${sliEsc(name)}"${attrs ? ` ${attrs}` : ""}>${innerHtml(options, rep, on, open, name)}<template class="sli-tpl">${tpl}</template></div>`;
}

/**
 * 入れ物の中の行の押す操作をまとめて受ける。
 * @param {HTMLElement} root
 * @param {{ onToggle?: (e: { el: HTMLElement, value: string, index: number, on: boolean }) => void,
 *   onOpen?: (e: { el: HTMLElement }) => void,
 *   onPick?: (e: { el: HTMLElement, value: string, index: number }) => void }} [opts]
 * @returns {{ destroy(): void }}
 */
export function stackedItem(root, { onToggle = null, onOpen = null, onPick = null } = {}) {
  const busy = new WeakSet(); // 動いている間の部品（押す操作を受けない）
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 候補の並びは、部品の中の template から読む（描き直しても、部品だけで開き直せる）
  const optsOf = (el) => [...el.querySelector(":scope > .sli-tpl").content.children].map((d) => ({ html: d.innerHTML, label: d.dataset.sliL, value: d.dataset.sliV }));
  const stateOf = (el) => ({ rep: +el.dataset.sliRep || 0, on: el.classList.contains("on"), open: el.classList.contains("open"), name: el.dataset.sliName || "" });
  // 中身を描き直す（外の枠と template は残す）
  const draw = (el, opts, s) => {
    el.dataset.sliRep = String(s.rep);
    el.classList.toggle("on", s.on); el.classList.toggle("open", s.open);
    el.querySelectorAll(":scope > .sli-row, :scope > .sli-opts").forEach((x) => x.remove());
    el.insertAdjacentHTML("afterbegin", innerHtml(opts, s.rep, s.on, s.open, s.name));
  };
  const focusMain = (el) => el.querySelector(":scope > .sli-row > .sli-main")?.focus({ preventScroll: true });
  const done = (el) => { el.getAnimations({ subtree: true }).forEach((a) => a.cancel()); el.style.removeProperty("height"); busy.delete(el); };
  // 閉じた後に入口を薄く現す
  const moreIn = (el) => { const m = el.querySelector(".sli-more .sli-ic"); if (m && !reduce()) m.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 80, easing: OUT, fill: "backwards" }); };

  function open(el) {
    const opts = optsOf(el), s = stateOf(el);
    if (s.open || opts.length < 2) return;
    if (reduce()) { draw(el, opts, { ...s, open: true }); focusMain(el); onOpen?.({ el }); return; }
    busy.add(el);
    // 入口：区画の位置に写しを残して薄く消す
    const m = el.querySelector(".sli-more"), r = m.getBoundingClientRect(), o = el.getBoundingClientRect(), g = m.cloneNode(true);
    g.removeAttribute("aria-label"); g.tabIndex = -1; g.setAttribute("aria-hidden", "true");
    g.style.cssText = `position:absolute;left:${r.left - o.left - el.clientLeft}px;top:${r.top - o.top - el.clientTop}px;width:${r.width}px;height:${r.height}px;pointer-events:none`;
    // 代表の行のボタンは残したまま（押した所とフォーカスを動かさない）、入口を外し、ほかの候補を足す
    const main = el.querySelector(":scope > .sli-row > .sli-main");
    m.remove(); el.append(g);
    el.classList.add("open"); el.querySelector(":scope > .sli-row").classList.add("solo");
    main.removeAttribute("aria-pressed"); main.setAttribute("aria-label", `${opts[s.rep].label}（代表）を選ぶ`);
    el.querySelector(":scope > .sli-row").insertAdjacentHTML("afterend", `<div class="sli-opts">${opts.map((x, i) => (i === s.rep ? "" : optHtml(x, i))).join("")}</div>`);
    const box = el.querySelector(":scope > .sli-opts"), h = box.offsetHeight;
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 80, easing: IN, fill: "forwards" }).finished.then(() => g.remove(), () => g.remove());
    main.animate([{ paddingRight: `${W}px` }, { paddingRight: "0px" }], { duration: 200, easing: OUT });
    box.querySelectorAll(".sli-opt").forEach((x) => x.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 160, delay: 40, easing: OUT, fill: "backwards" }));
    box.animate([{ height: "0px" }, { height: `${h}px` }], { duration: 200, easing: OUT }).finished.then(() => { g.remove(); done(el); }, () => done(el));
    main.focus({ preventScroll: true });
    onOpen?.({ el }); // 形を替えたらすぐ知らせる（動いている間に呼ぶ側が描き直しても、開いたまま描ける）
  }

  async function pick(el, i) {
    const opts = optsOf(el), s = stateOf(el), next = { ...s, rep: i, on: true, open: false };
    const finish = () => { draw(el, opts, next); done(el); focusMain(el); moreIn(el); onPick?.({ el, value: opts[i].value, index: i }); };
    if (reduce()) return finish();
    busy.add(el);
    const row = el.querySelector(":scope > .sli-row"), box = el.querySelector(":scope > .sli-opts");
    try {
      if (i === s.rep) {
        // 代表を選ぶ：開いたときの逆。下の入れ物が畳まれ、代表の中身は区画の分だけ縮む
        el.classList.add("on");
        row.querySelector(".sli-main").animate([{ paddingRight: "0px" }, { paddingRight: `${W}px` }], { duration: 200, easing: IN, fill: "forwards" });
        box.querySelectorAll(".sli-opt").forEach((x) => x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: IN, fill: "forwards" }));
        await box.animate([{ height: `${box.offsetHeight}px` }, { height: "0px" }], { duration: 200, easing: IN, fill: "forwards" }).finished;
      } else {
        // ほかを選ぶ：選んだ行だけが残り、代表の位置へ詰まる。ほかの行は薄く消え、外の枠は 1 行の高さへ縮む
        const ch = box.querySelector(`.sli-opt[data-sli-i="${i}"]`), dy = ch.offsetTop - row.offsetTop, h0 = el.offsetHeight, h1 = row.offsetHeight + (el.offsetHeight - el.clientHeight);
        ch.classList.add("sli-sel"); el.classList.add("sli-going");
        [row.querySelector(".sli-main"), ...box.querySelectorAll(`.sli-opt:not([data-sli-i="${i}"])`)].forEach((x) => x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: IN, fill: "forwards" }));
        ch.animate([{ transform: "none" }, { transform: `translateY(${-dy}px)` }], { duration: 200, easing: OUT, fill: "forwards" });
        ch.animate([{ paddingRight: "0px" }, { paddingRight: `${W}px` }], { duration: 200, easing: OUT, fill: "forwards" });
        await el.animate([{ height: `${h0}px` }, { height: `${h1}px` }], { duration: 200, easing: OUT, fill: "forwards" }).finished;
      }
    } catch { /* 途中で外された（呼ぶ側が描き直した） */ }
    el.classList.remove("sli-going");
    if (el.isConnected) finish(); else { busy.delete(el); onPick?.({ el, value: opts[i].value, index: i }); }
  }

  function toggle(el, b) {
    const on = !el.classList.contains("on");
    el.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); // 描き直さずに印を替える（✓ が CSS の transition で現れ、消える）
    const i = +b.dataset.sliI;
    onToggle?.({ el, value: optsOf(el)[i]?.value, index: i, on });
  }

  const click = (e) => {
    const b = e.target.closest(".sli-main, .sli-more, .sli-opt"), el = b?.closest("[data-sli]");
    if (!el || !root.contains(el)) return;
    if (busy.has(el)) return;
    if (b.classList.contains("sli-more")) open(el);
    else if (b.classList.contains("sli-opt") || el.classList.contains("open")) pick(el, +b.dataset.sliI);
    else toggle(el, b);
  };
  root.addEventListener("click", click);
  return { destroy() { root.removeEventListener("click", click); } };
}

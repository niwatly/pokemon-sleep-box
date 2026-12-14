// dropdown chip の選ぶ画面。決まり、操作、API は .claude/rules/design-system/dropdown-chip.md にある。
import { overlayOpen, overlayClosed } from "./overlay-back.js";
import { appRoot } from "./app-surface.js";
const KEYS_OPEN = new Set(["Enter", " ", "ArrowDown", "ArrowUp", "F4"]);
const EDGE = 16, GAP = 4, MAXW = 320;

/**
 * 入れ物の中の .tchip.sel を受け持ち、押すと選ぶ画面を出す。描き直してもそのまま効く。
 * @param {HTMLElement} root
 * @returns {{ destroy(): void }}
 */
export function dropdownChip(root) {
  let cur = null; // { chip, sel, menu, bg, key }
  const html = document.documentElement;
  html.dataset.dd = "";

  // 開いている間に置き場が描き直される（select の change を受けて面を描き直す、裏の計算が終わって描き直す）と、
  //  開いた chip と select は DOM から外れる。同じ chip は、select の名前（aria-label）と data-* の受け口が同じものとして探し直す
  const sigOf = (sel) => [sel.getAttribute("aria-label") || "", ...[...sel.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `${a.name}=${a.value}`).sort()].join("|");
  const find = (sig) => [...root.querySelectorAll(".tchip.sel select")].find((x) => sigOf(x) === sig) || null;
  // 外れていたら付け替える（見つからなければ閉じる）。付け替えたら置き直す
  function follow() {
    if (!cur || cur.sel.isConnected) return !!cur;
    const sel = find(cur.sig), chip = sel?.closest(".tchip.sel");
    if (!sel || !chip) { close(false); return false; }
    cur.sel = sel; cur.chip = chip;
    chip.classList.add("open"); sel.setAttribute("aria-expanded", "true");
    place(chip, cur.menu);
    return true;
  }
  let raf = 0;
  const watch = () => { raf = 0; if (follow()) raf = requestAnimationFrame(watch); };
  const optsOf = (sel) => [...sel.options].map((o, i) => ({ i, label: o.textContent, value: o.value, disabled: o.disabled, selected: o.selected }));
  const items = () => (cur ? [...cur.menu.querySelectorAll(".ddm-opt")] : []);
  const enabled = () => items().filter((b) => b.getAttribute("aria-disabled") !== "true");

  function place(chip, menu) {
    const vv = window.visualViewport, vw = vv ? vv.width : innerWidth, vh = vv ? vv.height : innerHeight;
    const r = chip.getBoundingClientRect();
    const maxW = Math.min(MAXW, vw - EDGE * 2);
    menu.style.maxWidth = `${maxW}px`;
    menu.style.minWidth = `${Math.min(r.width, maxW)}px`;
    menu.style.maxHeight = "";
    const h = menu.scrollHeight + (menu.offsetHeight - menu.clientHeight), w = menu.offsetWidth;
    const below = vh - r.bottom - GAP - EDGE / 2, above = r.top - GAP - EDGE / 2;
    let top;
    if (h <= below) top = r.bottom + GAP;
    else if (h <= above) top = r.top - GAP - h;
    else if (below >= above) { top = r.bottom + GAP; menu.style.maxHeight = `${Math.max(0, below)}px`; }
    else { menu.style.maxHeight = `${Math.max(0, above)}px`; top = r.top - GAP - Math.max(0, above); }
    const left = Math.max(EDGE, Math.min(r.left, vw - EDGE - w));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  }

  function open(chip, key = false) {
    const sel = chip.querySelector("select");
    if (!sel || sel.disabled || chip.getAttribute("aria-disabled") === "true") return;
    close(false);
    const opts = optsOf(sel);
    const bg = document.createElement("div");
    bg.className = "ddm-bg";
    const menu = document.createElement("div");
    menu.className = "ddm";
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", sel.getAttribute("aria-label") || chip.textContent.trim());
    menu.innerHTML = opts.map((o) => `<button type="button" class="ddm-opt" role="option" tabindex="-1" data-i="${o.i}" aria-selected="${o.selected}"${o.disabled ? ' aria-disabled="true"' : ""}></button>`).join("");
    menu.querySelectorAll(".ddm-opt").forEach((b, k) => { b.textContent = opts[k].label; });
    appRoot().append(bg, menu); // 重なる面も根の中に描く（design-system.md の「外枠と送れる箱」）
    cur = { chip, sel, menu, bg, key, sig: sigOf(sel) };
    cur.ov = overlayOpen(() => close(true, true)); // 端末の「戻る」は、面を動かさずにこの選ぶ画面だけを閉じる（src/lib/overlay-back.js）
    raf = requestAnimationFrame(watch);
    chip.classList.add("open");
    sel.setAttribute("aria-expanded", "true");
    place(chip, menu);
    const on = menu.querySelector('.ddm-opt[aria-selected="true"]') || enabled()[0];
    if (on) { on.scrollIntoView({ block: "nearest" }); on.focus({ preventScroll: true }); }
  }

  function close(refocus = true, byBack = false) {
    if (!cur) return;
    const { chip, sel, menu, bg, key, ov } = cur;
    cur = null;
    if (!byBack) overlayClosed(ov);
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    menu.remove(); bg.remove();
    chip.classList.remove("open");
    sel.setAttribute("aria-expanded", "false");
    // フォーカスはキーボードで開いたとき（refocus が "key"）か Tab のとき（"always"）だけ select に戻す（指で開いたときは戻さない。フォーカスの枠を残さない）
    if (refocus === "always" || (refocus && key)) refocusSel(sel);
  }

  // select にフォーカスを戻す。change を受けて面が描き直されたら、次のコマで描き直した後の同じ select に戻す
  function refocusSel(sel) {
    const sig = sigOf(sel);
    if (sel.isConnected) sel.focus({ preventScroll: true });
    requestAnimationFrame(() => { if (sel.isConnected && document.activeElement === sel) return; find(sig)?.focus({ preventScroll: true }); });
  }
  function pick(b) {
    if (!cur || !b || b.getAttribute("aria-disabled") === "true" || !follow()) return;
    const { sel } = cur, i = +b.dataset.i, changed = sel.selectedIndex !== i;
    close(true);
    if (!changed) return;
    sel.selectedIndex = i;
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }

  const onClick = (e) => {
    if (cur) {
      if (e.target.closest?.(".ddm-bg")) { e.preventDefault(); e.stopPropagation(); close(true); return; }
      const b = e.target.closest?.(".ddm-opt");
      if (b && cur.menu.contains(b)) { e.preventDefault(); e.stopPropagation(); pick(b); return; }
    }
    const chip = e.target.closest?.(".tchip.sel");
    if (!chip || !root.contains(chip) || !chip.querySelector("select")) return;
    e.preventDefault(); // label が select にフォーカスを移す（スマホで端末の選ぶ画面が開く）のを止める
    open(chip);
  };
  const onKey = (e) => {
    if (cur) {
      const list = enabled(), k = list.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); return; }
      if (e.key === "Tab") { close("always"); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
        e.preventDefault();
        const n = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : Math.max(0, Math.min(list.length - 1, (k < 0 ? 0 : k) + (e.key === "ArrowDown" ? 1 : -1)));
        list[n]?.focus({ preventScroll: true }); list[n]?.scrollIntoView({ block: "nearest" });
        return;
      }
      if ((e.key === "Enter" || e.key === " ") && document.activeElement?.classList.contains("ddm-opt")) { e.preventDefault(); pick(document.activeElement); }
      return;
    }
    const sel = e.target.closest?.(".tchip.sel select");
    if (!sel || !root.contains(sel)) return;
    if (KEYS_OPEN.has(e.key) || (e.key === "ArrowDown" && e.altKey)) { e.preventDefault(); open(sel.closest(".tchip.sel"), true); }
  };
  const onScroll = (e) => { if (cur && !cur.menu.contains(e.target)) close(false); };
  const onResize = () => close(false);

  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", onResize);
  return {
    close: () => close(false),
    destroy() {
      close(false);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      delete html.dataset.dd;
    },
  };
}

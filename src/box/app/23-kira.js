// ボックス 23-kira.js：99.9 %ile が出たときに、枠の輪から光と星が枠の外まであふれる演出（絵は src/box/detail.css の .kira）。
//  出すのは、閉じた形の枠に 99.9 %ile（.yv.top。22-rating.js）が新しく出たとき：個体を開いて順位が出た、条件や時間帯を替えて届いた。
//  初めての枠では画面いっぱい（KIRA_BIG）、この端末で 1 度見た枠では輪の周りだけ（KIRA_SMALL）。動きを減らす設定では出さない
//  動かすのは transform と opacity だけ（Web Animations）。1 回ごとに重ねる面を作り、終わったら外す。面は押す操作を受けない。送るか、枠を押すか、作業の画面を開くか、出ている枠が 99.9 でなくなると、すぐ消える
//  1 度に出すのは 1 枠で、まだ見ていない枠を先にする
//  長さ（1〜2 秒）は操作に応える動きでなく飾りの動きなので、--duration の決まりの外（test/motion.test.mjs と test/app.spec.mjs は、このファイルを見ない）
const KIRA_BIG = { ms: 1900, wait: 350, stars: 54, glow: 3.6, waves: [[0, 0.85], [140, 0.45]], waveMs: 800 };
const KIRA_SMALL = { ms: 1000, wait: 350, stars: 14, glow: 1.9, waves: [[0, 0.5]], waveMs: 500 };
const KIRA_KEY = "kira-seen"; // localStorage：この端末で見た枠（「個体|枠」の並び）。残せなければ、開いている間だけ覚える
const kiraSeen = new Set((() => { try { return JSON.parse(localStorage.getItem(KIRA_KEY)) ?? []; } catch { return []; } })());
let kiraWas = { id: null, on: new Set() }; // 直前の描き直しで 99.9 だった「時間帯|枠」
let kiraEl = null, kiraTimer = 0, kiraLook = 0; // 出ている面、あふれるまでと消すまでの待ち、面が止まるのを待つ見回り
const kiraBtn = (k) => $("detail").querySelector(`.yv.top[data-det="${k}"][aria-expanded="false"]`);
function kiraStop(fade = 150) {
  clearTimeout(kiraTimer); clearTimeout(kiraLook);
  const el = kiraEl; kiraEl = null;
  if (!el) return;
  if (!fade) { el.remove(); return; }
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: fade, fill: "forwards" }).finished.then(() => el.remove(), () => el.remove());
}
// 描き直しと順位の計算が済むたびに呼ぶ（renderDetail と patchResult）
function kiraCheck() {
  if (kiraWas.id !== current) { kiraStop(); kiraWas = { id: current, on: new Set() }; }
  const ks = [...$("detail").querySelectorAll(".yv.top")].map((b) => b.dataset.det);
  if (kiraEl && (kiraEl.dataset.bandOn !== BAND || !ks.includes(kiraEl.dataset.k))) kiraStop();
  const fresh = ks.filter((x) => !kiraWas.on.has(`${BAND}|${x}`)), k = fresh.find((x) => !kiraSeen.has(`${current}|${x}`)) ?? fresh[0];
  kiraWas.on = new Set(ks.map((x) => `${BAND}|${x}`));
  if (k && !DET && !matchMedia("(prefers-reduced-motion: reduce)").matches) kiraWatch(k, current, null, 20);
}
// 面が横に滑り終えて、輪が画面の中で止まったら始める（2 秒待っても見えなければ出さない）
function kiraWatch(k, id, was, left) {
  clearTimeout(kiraLook);
  const b = current === id && !DET && !document.documentElement.dataset.work && kiraBtn(k);
  if (!b || !left) return;
  const { cx, cy } = yRingOf(b), still = was && Math.abs(was[0] - cx) < 1 && Math.abs(was[1] - cy) < 1;
  if (still && cx > 0 && cx < innerWidth && cy > 0 && cy < innerHeight) return kiraPlay(k, id);
  kiraLook = setTimeout(() => kiraWatch(k, id, [cx, cy], left - 1), 100);
}
function kiraPlay(k, id) {
  kiraStop(0);
  const key = `${id}|${k}`, big = !kiraSeen.has(key), o = big ? KIRA_BIG : KIRA_SMALL;
  const el = kiraEl = document.createElement("div");
  el.className = "kira"; el.dataset.bandOn = BAND; el.dataset.k = k; el.setAttribute("aria-hidden", "true");
  appRoot().append(el);
  // 輪の真ん中を中心に、w の幅の部品を置く
  const mk = (cls, { cx, cy }, w, css = "") => { const e = document.createElement("i"); e.className = cls; e.style.cssText = `left:${cx - w / 2}px;top:${cy - w / 2}px;width:${w}px;height:${w}px;${css}`; el.append(e); return e; };
  let veil = null;
  if (big) { // ため：輪の周りを残して、ほかを地の色に薄める
    const { cx, cy } = yRingOf(kiraBtn(k));
    veil = document.createElement("i"); veil.className = "kv"; veil.style.cssText = `--cx:${cx}px;--cy:${cy}px`; el.append(veil);
    veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: o.wait, easing: "ease-in", fill: "forwards" });
  }
  kiraTimer = setTimeout(() => {
    const b = current === id && kiraBtn(k);
    if (!b) return kiraStop();
    kiraSeen.add(key);
    try { localStorage.setItem(KIRA_KEY, JSON.stringify([...kiraSeen])); } catch { /* 残せなければ、次に開いたときも画面いっぱいで出る */ }
    const at = yRingOf(b), r = at.d / 2, far = big ? Math.hypot(innerWidth, innerHeight) * 0.42 : r + 34;
    veil?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: o.ms, fill: "forwards" });
    // 光：輪の外側だけ（丸の中の絵を隠さない）
    mk("kg", at, 2 * r * o.glow, `--r:${100 / o.glow}%`).animate([{ opacity: 0 }, { opacity: big ? 1 : 0.75, offset: 0.07 }, { opacity: big ? 0.5 : 0.38, offset: 0.4 }, { opacity: 0 }], { duration: o.ms });
    // 波：輪から外へ広がる
    const W = big ? far : r + 30;
    for (const [delay, op] of o.waves) mk("kw", at, 2 * W, `border-width:${big ? 9 : 3}px`).animate([{ transform: `scale(${r / W})`, opacity: op }, { transform: "scale(1)", opacity: 0 }], { duration: o.waveMs, delay, easing: "cubic-bezier(.15, .7, .3, 1)", fill: "backwards" });
    // 星：止まる場所は、枠の値と %ile の文字を避ける
    const keep = [...b.querySelectorAll(":scope > b, .odds")].map((e) => e.getBoundingClientRect());
    const hit = (x, y, m) => keep.some((q) => x > q.left - m && x < q.right + m && y > q.top - m && y < q.bottom + m);
    for (let i = 0, n = 0; n < o.stars && i < o.stars * 8; i++) {
      const a = n * 2.39996 + Math.random() * 0.6, d = r + 12 + (far - r) * Math.random() ** 1.15, z = big ? 12 + 26 * Math.random() ** 2 : 8 + 9 * Math.random(); // 2.39996 は黄金角（どの向きにもむらなく散る）
      if (hit(at.cx + Math.cos(a) * d, at.cy + Math.sin(a) * d, z / 2)) continue;
      n++;
      const tf = (u, s) => `translate(${Math.cos(a) * (r + (d - r) * u)}px, ${Math.sin(a) * (r + (d - r) * u)}px) scale(${s})`;
      mk("ks", at, z).animate([
        { transform: tf(0, 0.4), opacity: 0, easing: "cubic-bezier(.1, .7, .3, 1)" }, { transform: tf(0.55, 1.1), opacity: 1, offset: 0.14, easing: "cubic-bezier(.1, .6, .4, 1)" },
        { transform: tf(0.96, 0.7), opacity: 0.45, offset: 0.48 }, { transform: tf(1, 1), opacity: 1, offset: 0.68 }, { transform: tf(1.03, 0.3), opacity: 0 },
      ], { duration: o.ms * (0.72 + 0.28 * Math.random()), delay: Math.random() * o.ms * 0.1 });
    }
    kiraTimer = setTimeout(() => kiraStop(0), o.ms * 1.12);
  }, o.wait);
}
addEventListener("scroll", () => { if (kiraEl) kiraStop(); }, { capture: true, passive: true }); // 送ったら消す（輪からずれない）。始まる前なら、止まるのを待ち続ける

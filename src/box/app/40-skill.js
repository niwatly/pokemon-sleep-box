// ボックス 40-skill.js：3 枚目のスキルの確率分布（分布の覚え、帯、グラフ、スライダーと 2 枚目の稼働のスライダーの同期。時間帯は 2 枚目に合わせる）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える
// スキルの確率分布の面（3 枚目）。経過時間ごとの「それまでの発動回数」の内訳を積み上げた 1 枚のグラフと、
// 稼働時間のスライダー（おてつだいの面の稼働のスライダーと同じ値。動かすと両方が変わる）。睡眠中を見ているときは睡眠中、ほかは起床中。
// 帯は、スライダーの時点で 5% 以上ある回数ごとに分け、5% 未満は前後の帯にまとめる（0 回はいつも 1 本）
const skillMemo = new Map(), distMemo = new Map();
// 覚えた計算を消す（個体のデータを読み直したとき）
const clearMemos = () => { simMemo.clear(); bandMemo.clear(); skillMemo.clear(); distMemo.clear(); candMemo.clear(); clearRank(); clearAn(); clearCard(); };
const AWAKE_MAX = 1080, SLEEP_MAX = 720; // 起床中・睡眠中のスライダーの上限（分。おてつだいの面の稼働の slider と同じ）。グラフの横軸もここまで
// 確率分布の面は、開いたときのおてつだいの時間帯に合わせる（睡眠中なら睡眠中の分布。起床中と 1 日は起床中）
const skMode = () => (BAND === "sl" ? "sleep" : "awake");
const skMax = () => (skMode() === "sleep" ? SLEEP_MAX : AWAKE_MAX);
const skMin = (id) => (skMode() === "sleep" ? cond(id).sleep : cond(id).awake);
const skDef = () => (skMode() === "sleep" ? U.DEFAULTS.sleep_min : U.DEFAULTS.awake_min);
function distAt(id, min, mode = "awake") {
  const c = cond(id), key = `${id}|${c.lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${SPD}|${mode}|${min}`;
  if (!distMemo.has(key)) distMemo.set(key, min <= 0 ? { 0: 1 } : sim(id, c.lv, mode, min, true).skill_dist);
  return distMemo.get(key);
}
// 経過時間ごとの分布（1 時間ごと）。睡眠中は面を開いたときに作る
function hoursOf(id, mode) {
  if (mode === "awake") return skillData(id).hours;
  const out = []; for (let h = 0; h * 60 <= SLEEP_MAX; h++) out.push([h * 60, distAt(id, h * 60, "sleep")]);
  return out;
}
function skillData(id) {
  const c = cond(id), key = `${id}|${c.lv}|${seedKey(id)}|${CAMP}|${SNEAKY}|${SPD}|${c.sleep}`;
  if (skillMemo.has(key)) return skillMemo.get(key);
  const sl = sim(id, c.lv, "sleep", c.sleep);
  const hours = []; for (let h = 0; h * 60 <= AWAKE_MAX; h++) hours.push([h * 60, distAt(id, h * 60)]);
  const v = { sl, hours };
  skillMemo.set(key, v);
  return v;
}
const pcS = (x) => x >= 0.995 ? ">99%" : x > 0 && x < 0.005 ? "<1%" : `${Math.round(x * 100)}%`;
// 帯を決める：[ラベル, 下の回数, 上の回数（Infinity は以上）]
function bandsOf(D) {
  const ks = Object.keys(D).map(Number).filter((k) => k >= 1 && D[k] >= 0.05).sort((a, b) => a - b);
  if (!ks.length) return [["0回", 0, 0], ["1回以上", 1, Infinity]];
  const lo = ks[0], hi = ks.at(-1), out = [["0回", 0, 0]];
  out.push(lo > 1 ? [`1〜${lo}回`, 1, lo] : ["1回", 1, 1]);
  for (let k = lo + 1; k <= hi; k++) out.push([`${k}回`, k, k]);
  const rest = Object.entries(D).filter(([k]) => +k > hi).reduce((t, [, v]) => t + v, 0);
  if (rest >= 0.0005) out.push([`${hi + 1}回以上`, hi + 1, Infinity]);
  return out;
}
const bandP = (D, [, a, b]) => Object.entries(D).filter(([k]) => +k >= a && +k <= b).reduce((t, [, v]) => t + v, 0);
// 帯の色：0 回は淡い灰、1 回から上へ、回数が増えるほど --act を濃く（順に並ぶ量なので濃淡に意味がある）
// 帯の色は起床中の色（--cat3。おてつだいの時間帯の切り替えと同じ）の濃淡
const bandColor = (i, n, mode = "awake") => i === 0 ? "color-mix(in srgb, var(--ink3) 45%, var(--surface))" : `color-mix(in srgb, var(${mode === "sleep" ? "--cat4" : "--cat3"}) ${Math.round(22 + 78 * (i - 1) / Math.max(1, n - 2))}%, var(--surface))`;
let skillPane = { w: 0, h: 0 }; // 確率分布の面の幅と高さ（distChart が、面が縦に送る入れ物のときに測った値）
function distChart(id) {
  const mode = skMode(), MAX = skMax(), now = skMin(id), hours = hoursOf(id, mode), D = distAt(id, now, mode), bands = bandsOf(D);
  // 高さは面の残りに合わせて広げる
  // 面が縦に送る入れ物のとき（ふつう）だけ面の高さを測る。撮影（html.shoot）で面の高さが中身に任されている間は、前に測った幅と高さを使う
  const gp = $("growth-pane"), paneFixed = getComputedStyle(gp).overflowY !== "visible";
  if (paneFixed && gp.clientHeight) skillPane = { w: gp.clientWidth, h: gp.clientHeight };
  const paneW = Math.max(200, ((paneFixed ? gp.clientWidth : skillPane.w) || 390) - 56), availH = (skillPane.h || window.innerHeight || 720) - 248; // グラフのカードまで 1 画面に収める。引く 203px は、スキルの行・見出し・カードの上の行・スライダー（44px）・余白。一番下の「計算の前提」の行をやめ、面の下の端まで広げた
  // T（上の余白）は、軸の名前「確率」と「100%」が重ならないよう 24 にした
  const W = 334, H = Math.max(170, Math.round(availH * W / paneW)), L = 38, R = 6, B = 34, T = 24; // L は 13px の「100%」が左にはみ出さない幅、B は目盛りと「経過時間」が離れる高さ
  // 帯の札どうしの間は、画面の上で 14px 以上
  const gap = Math.max(14, Math.ceil(14 * W / paneW * 10) / 10);
  const x = (m) => L + (W - L - R) * m / MAX, y = (v) => T + (H - T - B) * (1 - v);
  let svg = `<svg class="dchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${mode === "sleep" ? "睡眠中" : "起床中"}、経過時間ごとの、それまでの発動回数の内訳">`;
  svg += `<text x="0" y="12" class="dn">確率</text>`;
  // 下から多い回数（○回以上、…、2 回、1 回）と積み、0 回（まだ発動していない）だけいちばん上に置く。
  // 帯の上の端の高さが「その回数以上」の確率になり、縦軸の目盛りで読める
  const order = [...bands.keys()].slice(1).reverse().concat(0);
  const cum = hours.map(([m, d]) => { let acc = 0; const st = []; order.forEach((i) => { const lo = acc; acc += bandP(d, bands[i]); st[i] = [lo, acc]; }); return [m, st]; });
  order.forEach((i) => {
    const up = cum.map(([m, st]) => `${x(m)},${y(st[i][1])}`), dn = cum.slice().reverse().map(([m, st]) => `${x(m)},${y(st[i][0])}`);
    svg += `<polygon points="${[...up, ...dn].join(" ")}" style="fill:${bandColor(i, bands.length, mode)}"/>`;
  });
  // 累積のときも帯の境目に線は引かない
  // 帯の名前と確率は、時点の縦線と帯が交わる所に書く（帯の真ん中の高さ。近すぎる文字は上下に離す）
  const xn0 = x(now), right = xn0 < W - 96;
  // 帯の真ん中に、帯の名前と確率。累積：その帯の回数以上発動する確率（「3回以上」。帯の上の端の高さ）。累積でない：ちょうどその回数
  let acc = 0; const marks = order.map((i) => {
    const bd = bands[i], v = bandP(D, bd), lo = acc; acc += v; // 多い回数から積むので、それまでの acc がその帯の回数以上の確率
    const name = !cumul || i === 0 ? bd[0] : `${bd[1]}回以上`;
    // 累積は、読む線（帯の上の端）のすぐ下に書く。ちょうどの回数は帯の真ん中
    return { i, v, yy: cumul && i > 0 ? y(acc) + 13 : (y(lo) + y(acc)) / 2 + 4, text: `${name} ${pcS(cumul && i > 0 ? acc : v)}` };
  }).filter((m) => m.v >= 0.005);
  marks.sort((a, b) => b.yy - a.yy); // 下から
  // いちばん下の札は、横軸の数字に重ならないよう 0% の線より上に置く
  if (marks.length && marks[0].yy > y(0) - 4) marks[0].yy = y(0) - 4;
  for (let k = 1; k < marks.length; k++) if (marks[k - 1].yy - marks[k].yy < gap) marks[k].yy = marks[k - 1].yy - gap;
  const over = T + 16 - Math.min(...marks.map((m) => m.yy)); if (over > 0) marks.forEach((m) => { m.yy += over; });
  const labels = marks.map((m) => `<text x="${right ? xn0 + 6 : xn0 - 6}" y="${m.yy}" text-anchor="${right ? "start" : "end"}" class="dbl">${m.text}</text>`).join("");
  [0, 0.5, 1].forEach((g) => { svg += `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" class="dg"/><text x="${L - 6}" y="${y(g) + 4}" text-anchor="end" class="dx">${g * 100}%</text>`; });
  for (let h = 0; h * 60 <= MAX; h += 3) svg += `<text x="${x(h * 60)}" y="${H - B + 14}" text-anchor="middle" class="dx">${h}</text>`;
  // 下の余白は括弧の下の端まで入るよう 4」が図の外へ 1px はみ出していた）
  svg += `<text x="${W - R}" y="${H - 4}" text-anchor="end" class="dn">経過時間（時間）</text>`;
  svg += labels;
  // 選んでいる時点（日中の稼働）の縦線と、上に時刻。グラフを横に動かすと変わる
  const xn = x(now), anchor = xn > W - 60 ? "end" : xn < L + 40 ? "start" : "middle";
  svg += `<line x1="${xn}" x2="${xn}" y1="${T - 4}" y2="${H - B}" class="dnow"/><text x="${xn}" y="${T - 7}" text-anchor="${anchor}" class="dl">${hm(now)}</text>`;
  svg += `</svg>`;
  const mean = Object.entries(D).reduce((t, [k, v]) => t + k * v, 0);
  return { svg, mean, once: 1 - (D[0] ?? 0) };
}
// 見出しの右：時点、平均の回数、1 回以上発動している確率（まとめの値なので、回数ごとの並びには入れない）
const meanText = (min, ch) => `${skMode() === "sleep" ? "睡眠中 " : ""}${hm(min)}で平均 ${P.pyFixed(ch.mean, 2)}回 / 1回以上 ${pcS(ch.once)}`;
function skillView(p) {
  const row = rows.find((r) => r.p.id === p.id);
  if (row.block) return `<p class="note">計算できません：${esc(row.block.message)}</p>`;
  const now = skMin(p.id), chg = now !== skDef(), sl = skMode() === "sleep", ch = distChart(p.id);
  // スキルの行（名前と Lv）は出さない。見出し「起床中」もやめた。「?」は書くことが無いので出さない。
  // 累積といいキャンプチケットは toggle chip で、スライダーの下に左寄せで並べる。ラベル「累積」は 
  //  いいキャンプチケットの値はアプリ全体で 1 つ
  const sw3 = `<button type="button" class="tchip${CAMP ? " chg" : ""}" data-act="camp3" aria-pressed="${CAMP}">いいキャンプチケット</button>`;
  // 稼働時間はおてつだい・レギュラー選抜と同じ「稼働時間」の行
  return `<section class="dcard"><div class="dh"><span data-dmean>${meanText(now, ch)}</span></div>
      <div data-dchart class="dbox">${ch.svg}</div>
      <label class="ywork slider"><span class="pl${chg ? " chg" : ""}">稼働</span><input class="dsl" type="range" min="60" max="${skMax()}" step="30" value="${now}" aria-label="${sl ? "睡眠中" : "起床中"}の稼働時間（おてつだいの面と同じ）"><output${chg ? ' class="chg"' : ""}>${hm(now)}</output></label>
      <div class="dfoot tchips"><button type="button" class="tchip" data-act="cumul" aria-pressed="${cumul}">累積</button>${sw3}</div>
</section>`;
}
// 3 枚目のグラフの下のスライダーで、時点（起床中の稼働、30 分刻み）が変わる。動かしている間はグラフと値だけを差し替え、
// 指を離したら、おてつだいの面も描き直す。キーボードでは左右の矢印で 30 分ずつ
let raf3 = 0;
function setAwake3(min) {
  const v = Math.max(60, Math.min(skMax(), Math.round(min / 30) * 30)), c = cond(current), k = skMode() === "sleep" ? "sleep" : "awake";
  if (v === c[k]) return;
  c[k] = v;
  cancelAnimationFrame(raf3);
  raf3 = requestAnimationFrame(() => { syncSkill3(); syncAwake2(); });
}
// 3 枚目の確率分布を、いまの稼働（見ている時間帯の方）に合わせて差し替える（2 枚目のスライダーを動かしている間も呼ぶ）
function syncSkill3() {
  const g = $("growth"), box = g.querySelector("[data-dchart]");
  if (third !== "skill" || !box) return;
  const v = skMin(current), ch = distChart(current);
  box.querySelector("svg").outerHTML = ch.svg;
  const sl = g.querySelector("input.dsl"); if (sl && +sl.value !== v) sl.value = v; if (sl) wkOut(sl.nextElementSibling, v, skDef()); // おてつだいの面のスライダーから動かしたときも合わせる
  g.querySelector("[data-dmean]").textContent = meanText(v, ch);
}
// 2 枚目の稼働のスライダーと値を、いまの稼働に合わせる（3 枚目のグラフを動かしている間も呼ぶ）。
// 札の値（おてつだいの計算）は 1 回 20ms ほどかかり、なぞるたびに計算すると指に付いてこない。
// スライダーと時刻はすぐ合わせ、札の値は指が止まってから（120ms 後）合わせる
let vals2 = 0;
function syncAwake2() {
  const sl = skMode() === "sleep", i = $("detail").querySelector(`input[data-k="${sl ? "sl" : "aw"}"]`); if (!i) { clearTimeout(vals2); vals2 = setTimeout(() => patchResult(current), 120); return; } // 1 日を見ているときは数だけ合わせる
  const v = skMin(current); i.value = v; wkOut(i.nextElementSibling, v, skDef());
  clearTimeout(vals2);
  vals2 = setTimeout(() => patchResult(current), 120);
}
// 確率分布の「稼働時間」の行（1〜18 時間）。指を離したら おてつだいの面も描き直す
$("growth").addEventListener("input", (e) => { const i = e.target.closest("input.dsl"); if (!i) return; setAwake3(+i.value); });
$("growth").addEventListener("change", (e) => { if (e.target.closest("input.dsl")) renderDetail(); });

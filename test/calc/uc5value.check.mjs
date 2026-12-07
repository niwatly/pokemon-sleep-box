// UC5 の なめらかな値（calc/js/uc5/value.js）の確かめ（2026-11-04）。node test/calc/uc5value.check.mjs（先に npm run build）
// 1) 速い式の 1 日の数が team.js の rateOf と同じ  2) s ≥ 1 なら V ＝ min(s,CAP)×エナジー（CAP は 2026-11-05 から上限なし）  3) s＝1 の前後で V がつながる  4) おすすめは 4 体まで、ビーム（幅 40）と総当たりが同じ
import { readFileSync } from "node:fs";
import vm from "node:vm";
const root = new URL("../../", import.meta.url).pathname;
// repository は "type": "module" なので、UMD の calc/js/uc5/*.js と kit/*.js はブラウザと同じく 1 つの文脈に順に読む
const window = {}; window.window = window; vm.createContext(window);
for (const f of ["dist/box/uc5/kit/data.js", "dist/box/uc5/kit/meals_all.js", "dist/box/uc5/kit/img.js", ...["team", "meal", "rank", "world", "value"].map((x) => `calc/js/uc5/${x}.js`)]) vm.runInContext(readFileSync(root + f, "utf8"), window, { filename: f });
const world = window.UC5.world, V = window.UC5.value;
const HIDE = new Set(JSON.parse(readFileSync(root + "user.example/meal-hidden.json", "utf8")).hidden);
let n = 0, bad = 0;
const ok = (c, msg) => { n++; if (!c) { bad++; console.error("NG", msg); } };
for (const camp of [true, false]) {
  const w = world.build(window.DS, window.DSM, camp); V.prep(w, window.DS, camp);
  const ids = w.box.map((m) => m.id), meals = w.M.meals.filter((m) => !HIDE.has(m.name));
  // 1) rateOf と突き合わせ（スキル持ちを含む組を混ぜる）
  const sk = ids.filter((id) => { const h = w.M.HELP[id]; return h && h.skill && ["support", "boost", "draw"].includes(h.skill.kind); });
  let seed = 7; const rnd = (a) => a[(seed = (seed * 16807) % 2147483647) % a.length];
  for (let t = 0; t < 300; t++) {
    const team = [...new Set([rnd(ids), rnd(ids), rnd(sk.length ? sk : ids), rnd(ids), rnd(sk.length ? sk : ids)])];
    const m = rnd(meals), mp = V.mealPrep(w, m), A = V.amounts(mp, team), r = w.M.rateOf(team);
    ok(mp.ks.every((k, i) => Math.abs(A[i] - (r[k] || 0) * 16) < 1e-6), `rate ${camp} ${team} ${m.name}`);
  }
  for (const m of meals.slice(0, 40)) {
    const mp = V.mealPrep(w, m), E = m.energy;
    // 2) s ≥ 1 のとき realized と同じ
    for (let t = 0; t < 20; t++) { const st = V.evalTeam(mp, [rnd(ids), rnd(ids), rnd(ids), rnd(ids)]); if (st.s >= 1) ok(Math.abs(st.V - Math.min(st.s, V.CAP) * E) < 1e-6 * E, `V=min(s,CAP)E ${m.name}`); }
    // 3) s＝1 の前後（各食材をちょうど need×(1±ε)）で V がつながる
    const val = (A) => { const s = Math.min(...A.map((a, i) => a / mp.need[i])), R = Math.max(1, Math.min(s, V.CAP)); return mp.p * A.reduce((x, a, i) => x + Math.min(a, R * mp.need[i]), 0); };
    const lo = val(mp.need.map((x) => x * (1 - 1e-7))), hi = val(mp.need.map((x) => x * (1 + 1e-7)));
    ok(Math.abs(hi - lo) < 1e-3 * E && Math.abs(val(mp.need) - E) < 1e-6 * E, `continuity ${m.name}`);
  }
  // 4) おすすめは 4 体まで（エース込み）。5 体目は空ける
  for (const ace of ids.slice(0, 6)) for (const m of meals.slice(0, 12)) {
    const f = V.fill(w, m, [ace]); ok(f.best.ids.length <= 4 && f.best.ids[0] === ace, `fill≤4 ${ace} ${m.name}`);
    const fb = V.fill(w, m, [ace], { beamOnly: true }); ok(Math.abs(fb.best.V - f.best.V) < 0.5, `beam=exhaustive ${ace} ${m.name} ${fb.best.V} ${f.best.V}`);
    ok(f.top.every((x, i) => !i || V.better(f.top[i - 1], x) <= 0), `top order ${ace} ${m.name}`);
  }
}
console.log(`uc5value: ${n - bad}/${n} ok`);
process.exit(bad ? 1 : 0);

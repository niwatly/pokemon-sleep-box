// simulate の「平均だけ」の形（{ dist: false }）が、今の形（スキルの回数の分布まで出す）と同じ値を返すかを確かめる（2026-11-21 backlog 02 の計算の重さ）。
//   npm run test:calc
// 平均だけの形は、発動したスキルの回数を状態（inv、pend、pit、cnt の組）に持たず、確率 × 発動した数を 1 つの合計に足す。
// 状態が cnt で分かれないので、起床中（毎回すぐ回収）の状態の数が h の 2 乗から 1 次に減る。分布（skill_dist）は出さない。
// 入力は計算の基準値と同じ凍結した写し（test/calc/fixture。旧版の data/legacy/data を写したもの）。分布の外の出力は、すべて 1e-9 まで同じであること
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadIndividual, simulate } from "../calc/js/uc1.js";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FIXTURE = join(ROOT, "test", "calc", "fixture");
const load = (f) => JSON.parse(readFileSync(join(FIXTURE, f), "utf-8"));
const data = { db: load("my-pokemon.json"), species: load("species.json"), evolution: load("evolution.json") };
const TOL = 1e-9;
const SKIP = new Set(["skill_dist", "state_peak"]); // 平均だけの形が出さないもの、形によって違うもの

// 個体の作り方（想定 Lv、キャンチケ）× 区間（起床中の長さと回収の間隔、睡眠の長さと開始時のげんき）
const INDS = [{}, { campTicket: true }, { assumedLevel: 70 }];
const RUNS = [
  ["awake", 930, null], // 既定（15.5h、毎回すぐ回収）
  ["awake", 60, null],
  ["awake", 930, 60], // 1 時間ごとに回収（満杯といつのまに育成が起き得る）
  ["sleep", 510, 100], // 既定（8.5h、げんき 100）
  ["sleep", 300, 80],
];

function same(a, b, path) {
  if (typeof a === "number" && typeof b === "number") {
    assert.ok(a === b || Math.abs(a - b) <= TOL, `${path}: ${a} → ${b}`);
  } else if (Array.isArray(a) && Array.isArray(b)) {
    assert.equal(b.length, a.length, `${path}: 長さ`);
    a.forEach((x, i) => same(x, b[i], `${path}[${i}]`));
  } else if (a && b && typeof a === "object" && typeof b === "object") {
    const ks = new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => !SKIP.has(k)));
    for (const k of ks) same(a[k], b[k], `${path}/${k}`);
  } else {
    assert.equal(b, a, path);
  }
}

test("平均だけの形は、分布の外の出力が今の形と同じ", () => {
  let n = 0;
  for (const p of data.db.pokemon) {
    for (const opt of INDS) {
      if (opt.assumedLevel && !(p.level < 70)) continue;
      let ind;
      try { [ind] = loadIndividual(data, p.id, opt); } catch { continue; } // せいかく未登録などで止まる個体は、計算の基準値の側が見る
      for (const [mode, min, x] of RUNS) {
        const run = (o) => (mode === "awake" ? simulate(ind, mode, min * 60, x == null ? null : x * 60, undefined, o) : simulate(ind, mode, min * 60, null, x, o));
        let full, mean;
        try { full = run(); } catch (e) { assert.throws(() => run({ dist: false }), { message: e.message }); continue; } // スキル Lv 未登録などは同じ文で止まる
        mean = run({ dist: false });
        same(full, mean, `${p.id}${JSON.stringify(opt)}/${mode}${min}/${x}`);
        assert.equal(mean.skill_dist, null, "平均だけの形は分布を出さない");
        n++;
      }
    }
  }
  assert.ok(n > 900, `比べた区間が少ない（${n}）`); // 凍結した写しで 985 区間（2026-11-21）
});

test("平均だけの形は、起床中の状態の数が減る", () => {
  const p = data.db.pokemon.find((x) => x.id === "p001"); // パーモット。起床中 15.5h で 60 回ほどおてつだいする
  const [ind] = loadIndividual(data, p.id);
  const full = simulate(ind, "awake", 930 * 60, null), mean = simulate(ind, "awake", 930 * 60, null, undefined, { dist: false });
  // 毎回すぐ回収では、cnt を持つと状態は 持ち物の通り数 ×（1 + h(h+1)/2）、持たないと 持ち物の通り数 ×（h + 1）ほど
  assert.ok(full.state_peak > 1000, `今の形の状態の数（${full.state_peak}）`);
  assert.ok(mean.state_peak * 10 < full.state_peak, `状態の数 ${full.state_peak} → ${mean.state_peak}`);
});

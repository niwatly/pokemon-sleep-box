// planWeeks（睡眠を N 週・おひるね島を M 週足したあとに残るアメ。calc/js/growth.js）を、
// 同じファイルの単独の計算（planCandy、planSleep、planNap）と照らす（2026-11-09 backlog 04）。
//   node test/calc/growth-weeks.check.mjs
// 基準値（test/calc/uc3.json の weeks_*）は、Python（calc/py/growth.py の plan_weeks。凍結）で撮った値と JS が同じかを見る（npm run calc）。
// ここでは、別々に書いた単独の計算と食い違わないことを見る：
//   1. 0 週・0 週なら、残りのアメは planCandy のアメと同じ
//   2. 睡眠だけで planSleep の日数に届く週数なら 0 個、1 週少なければ 1 個以上
//   3. 島だけで planNap の日数（チケットつき）に届く週数なら 0 個、1 週少なければ 1 個以上
//   4. 週を増やしても残りのアメは増えない
// planResult（育成結果。手持ちのアメを使い、週を足した結果。2026-11-09 利用者）も、planCandy、levelByCandy、planWeeks と照らす：
//   5. 手持ちが planCandy のアメちょうどなら届いて残り 0 個、1 個少なければ届かず 1 個不足で、Lv は levelByCandy の Lv
//   6. 週を足したとき、届くのは手持ちが planWeeks のアメ以上のときだけ。届けば残りは 手持ち＋拾うアメ−要るアメ、届かなければ不足は planWeeks のアメ−手持ち
// 入力は凍結した写し（test/calc/fixture/my-pokemon.json）の全個体 × 目標 Lv（50、60、70 のうち今より上）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expBetween, planCandy, planSleep, planNap, planWeeks, planResult, levelByCandy } from "../../calc/js/growth.js";

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const db = JSON.parse(readFileSync(join(ROOT, "test", "calc", "fixture", "my-pokemon.json"), "utf-8")).pokemon;
let n = 0;
const bad = [];
const ok = (c, msg) => { n++; if (!c) bad.push(msg); };
for (const p of db) {
  const lv = p.level, et = p.exp_type, nat = p.nature || "無補正";
  if (!lv || !et) continue;
  const etn = p.exp_to_next ?? expBetween(lv, lv + 1, et);
  for (const t of [50, 60, 70]) {
    if (t <= lv) continue;
    const a = [lv, etn, t, et, nat], id = `${p.id}/${t}`;
    ok(planWeeks(...a).candy === planCandy(...a).candy, `${id} 0週0週`);
    for (const b of [0, 2]) {
      const w = Math.ceil(planSleep(...a, { expBonusCount: b }).days / 7);
      ok(planWeeks(...a, { sleepWeeks: w, expBonusCount: b }).candy === 0, `${id} 睡眠${w}週（ボーナス${b}）で0個でない`);
      ok(planWeeks(...a, { sleepWeeks: w - 1, expBonusCount: b }).candy > 0, `${id} 睡眠${w - 1}週（ボーナス${b}）で0個`);
    }
    for (const tk of [0, 3]) {
      const w = Math.ceil(planNap(...a, { tickets: tk }).days / 7);
      ok(planWeeks(...a, { napWeeks: w, tickets: tk }).candy === 0, `${id} 島${w}週（チケット${tk}）で0個でない`);
      ok(planWeeks(...a, { napWeeks: w - 1, tickets: tk }).candy > 0, `${id} 島${w - 1}週（チケット${tk}）で0個`);
    }
    for (const pickup of [false, true]) {
      for (let s = 0; s <= 12; s += 3) for (let m = 0; m <= 12; m += 3) {
        const c = planWeeks(...a, { sleepWeeks: s, napWeeks: m, pickup }).candy;
        ok(c <= planWeeks(...a, { sleepWeeks: Math.max(0, s - 3), napWeeks: m, pickup }).candy, `${id} 睡眠を増やして増えた（${s}週、島${m}週）`);
        ok(c <= planWeeks(...a, { sleepWeeks: s, napWeeks: Math.max(0, m - 3), pickup }).candy, `${id} 島を増やして増えた（${s}週、島${m}週）`);
      }
    }
  }
}
for (const p of db) {
  const lv = p.level, et = p.exp_type, nat = p.nature || "無補正";
  if (!lv || !et) continue;
  const etn = p.exp_to_next ?? expBetween(lv, lv + 1, et);
  for (const t of [50, 60, 70]) {
    if (t <= lv) continue;
    const a = [lv, etn, t, et, nat], id = `${p.id}/${t}`, need = planCandy(...a).candy;
    const r0 = planResult(...a, { owned: need }), r1 = planResult(...a, { owned: need - 1 });
    ok(r0.reached && r0.level === t && r0.left === 0, `${id} 手持ち ${need} で届かないか残りが 0 でない`);
    ok(!r1.reached && r1.short === 1 && r1.level === levelByCandy(lv, etn, need - 1, et, nat, { cap: t }).level, `${id} 手持ち ${need - 1} の結果が違う`);
    for (const pickup of [false, true]) for (const [s, m] of [[0, 0], [2, 1], [5, 3], [0, 8]]) {
      const w = planWeeks(...a, { sleepWeeks: s, napWeeks: m, pickup });
      for (const owned of [0, w.candy - 1, w.candy, w.candy + 37]) {
        if (owned < 0) continue;
        const r = planResult(...a, { owned, sleepWeeks: s, napWeeks: m, pickup }), k = `${id} 睡眠${s}週 島${m}週 拾う${pickup} 手持ち${owned}`;
        ok(r.reached === (owned >= w.candy), `${k}：届くかが違う`);
        if (r.reached) ok(r.level === t && r.left === Math.floor(owned + w.pickup_candy - w.candy_all + 1e-9), `${k}：残りが違う`);
        else ok(r.level < t && r.level >= w.level && r.short === w.candy - owned, `${k}：Lv か不足が違う`);
      }
    }
  }
}
for (const m of bad.slice(0, 30)) console.log("  " + m);
console.log(`planWeeks と planResult の照らし合わせ：${n - bad.length}/${n}`);
process.exit(bad.length ? 1 : 0);

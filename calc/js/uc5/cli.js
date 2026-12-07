#!/usr/bin/env node
// UC5 チーム計算を node で動かす入口（2026-10-26）。ページ（uc5 R10）と同じ calc/js/uc5 の実装を使う
//  node cli.js --data <kit/data.js> --meals <kit/meals_all.js> --camp 1 --team p081,p046 --meal <料理名か略称> [--src box|dex] [--top 10] [--filter all|カレー・シチュー|サラダ|デザート・ドリンク]
// 出力（JSON。時刻の単位は h、そろわない＝null）:
//  rate（チームの個数/h。スキルの上乗せ込み）、day（16h の数）、arrival（食材ごとの1回分たまる時刻）、tc（そろう時刻）、reached、servings（回分）、surplus（そろう時刻の余り）、
//  bestVec（空いた枠をボックスで最善に埋めたときの到達時刻の列・遅い順）、supports（次の空き枠に入れるサポートの一覧の上位。画面と同じ order 'now'）、chips（料理チップの上位。画面と同じ並び）
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const world = require('./world.js'), meal = require('./meal.js'), rank = require('./rank.js'), chips = require('./chips.js');

function args(argv) {
  const o = {};
  for (let i = 2; i < argv.length; i++) { const a = argv[i]; if (a.startsWith('--')) { const k = a.slice(2); const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true; o[k] = v; } }
  return o;
}
// kit/data.js・kit/meals_all.js は window.DS / window.DSM に入れるスクリプトなので、vm で読む
function loadGlobals(files) {
  const c = {}; c.window = c; vm.createContext(c);
  for (const f of files) vm.runInContext(fs.readFileSync(f, 'utf8'), c, { filename: f });
  return c;
}
const fin = (x) => (typeof x === 'number' && !isFinite(x) ? null : x);
const finObj = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fin(v)]));

function run(o) {
  // 2026-11-29: 前は旧版の根の形（../../work/uc5/page/kit/）を既定に読んでいた。今は両方とも渡す（scripts/lib/uc5team.mjs の runCli）
  if (!o.data || !o.meals) throw new Error('--data と --meals を渡す（kit/data.js と kit/meals_all.js の形）');
  const dataF = path.resolve(o.data);
  const mealsF = path.resolve(o.meals);
  const g = loadGlobals([dataF, mealsF]);
  const camp = !(o.camp === '0' || o.camp === 'false' || o.camp === false);
  const w = world.build(g.DS, g.DSM, camp);
  const ids = String(o.team || '').split(',').map((s) => s.trim()).filter(Boolean);
  const all = w.box.concat(w.dex), byId = new Map(all.map((m) => [m.id, m]));
  const bad = ids.filter((id) => !byId.has(id));
  if (!ids.length || bad.length) throw new Error(`--team の個体が見つからない（camp=${camp}）: ${bad.join(',') || '(なし)'}`);
  if (ids.length > 5) throw new Error('--team は5体まで');
  const m = w.M.meals.find((x) => x.name === o.meal || x.label === o.meal);
  if (!m) throw new Error(`--meal の料理が見つからない（なべの容量以内・食材3種類以上の料理だけ。camp=${camp}）: ${o.meal}`);
  const top = o.top ? +o.top : 10, src = o.src === 'dex' ? 'dex' : 'box';
  const s = meal.st(w, ids, m);
  const who = (id) => { const x = byId.get(id); return { id, name: x.virtual ? x.species : x.individual, species: x.species, level: x.level, pattern: x.pattern, src: x.virtual ? 'dex' : 'box' }; };
  const out = {
    camp, team: ids.map(who),
    meal: { id: m.id, name: m.name, label: m.label, category: m.category, energy: m.energy, need: m.need },
    rate: s.rate, day: s.A,
    arrival: finObj(meal.arrivalTimes(s.rate, m)),
    tc: fin(s.TC), reached: s.reached, servings: s.v, surplus: s.sur,
  };
  if (ids.length < 5) out.bestVec = rank.bestVec({ M: w.M, own: w.own, box: w.box, dex: w.dex, meal: m, team: ids, k: 5 - ids.length, lookPool: 'box' }).map(fin);
  // サポートの一覧: 次の空き枠（5体そろっていれば最後の枠の入れ替え）
  const f = ids.length < 5 ? ids.length : 4;
  const others = ids.filter((x, j) => j !== f), cur = ids.length < 5 ? null : ids[4];
  const P = rank.supportList(w, { meal: m, reach: true, others, cur, src });
  out.supports = { slot: f, src, now: fin(P.bt), rows: P.main.slice(0, top).map((r) => ({ ...who(r.m.id), tc: fin(r.x.t.tc), times: finObj(r.x.t.times), look_tc: fin(r.x.look.tc), look_add: r.x.look.add.map((a) => a.id) })), unchanged: P.same.length };
  // 料理チップ: 選んだ料理は除く（画面と同じ）
  const L = chips.lookMap(w, ids);
  const rows = chips.railRows(w, { ace: true, cur: m, filter: o.filter || 'all', ids, L });
  const x = L.get(m.id);
  out.chips = { selected: { meal: m.name, value: x.pot, tc: fin(x.tc), dense: x.nowOk, ok: x.ok }, rows: rows.slice(0, top).map((r) => ({ meal: r.m.name, label: r.m.label, value: r.e, tc: r.tc == null ? undefined : fin(r.tc), dense: r.cls === '' })) };
  return out;
}

if (require.main === module) {
  try { process.stdout.write(JSON.stringify(run(args(process.argv)), null, 1) + '\n'); }
  catch (e) { process.stderr.write(String(e.message || e) + '\n'); process.exit(1); }
}
module.exports = { run };

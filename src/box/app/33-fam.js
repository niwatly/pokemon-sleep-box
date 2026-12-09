// ボックス 33-fam.js：進化の系統の部品（famOf、famInfo など）。図鑑（34-dex.js）、比較の面（35-cand.js）、進化のたどり（25-premise.js）、個体情報（55-info.js）、保存と復元（05-navstate.js）が使う。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 系統：evolution.json の family（載っていない種族は種族そのもの）を、姿の系統に分けたもの（下の lineOf）。進化前は stage 0 の種族
let SPK = null; // 英語名 → 種族
const spk = () => (SPK ??= Object.fromEntries(data.species.species.map((s) => [s.name, s])));
const keyOf = (p) => p.species_key ?? SP_BY[p.species_ja]?.name;
// 姿の系統：同じ family の中で、進化の行き先（to）が互いにつながらない姿違い（ロコンとアローラのロコン、ガーディとヒスイのガーディ、
//  ウパーとパルデアのウパー）は、別の系統にする。図鑑のタイル、手持ちの数、レギュラー選抜はこの系統で分ける。
//  鍵は、元の姿（evolution.json で先に載る姿）の道が family の番号のまま、ほかの姿の道が「<family>:<道の進化前の英名>」。
//  進化でタイプが変わるだけの系統（ミズゴロウ→ラグラージ）と、行き先が分かれる系統（イーブイ）は道がつながるので 1 つのまま。
//  姿の間でタイプもメインスキルも同じもの（バケッチャの大きさ）も 1 つのまま。アメは元の系統で共通（candyRoot）
let LINE = null; // 英名 → 姿の系統の鍵（元の姿の道でないものだけ）
function lineOf() {
  if (LINE) return LINE;
  LINE = {};
  const ev = data.evolution.species, fams = new Map();
  for (const k of Object.keys(ev)) fams.set(ev[k].family, [...(fams.get(ev[k].family) ?? []), k]);
  for (const [f, ks] of fams) {
    if (!ks.some((k) => ev[k].to)) continue;
    const up = new Map(ks.map((k) => [k, k])), top = (k) => { while (up.get(k) !== k) k = up.get(k); return k; };
    for (const k of ks) for (const t of ev[k].to ?? []) if (up.has(t)) up.set(top(t), top(k));
    const roads = [...new Set(ks.map(top))].map((r) => ks.filter((k) => top(k) === r)); // 載っている順（元の姿の道が先）
    if (roads.length < 2) continue;
    const head = (road) => spk()[road.reduce((a, b) => ((ev[b].stage ?? 0) < (ev[a].stage ?? 0) ? b : a))];
    const h0 = head(roads[0]);
    if (roads.every((road) => { const h = head(road); return h?.type === h0?.type && h?.skill === h0?.skill; })) continue;
    for (const road of roads.slice(1)) { const key = `${f}:${head(road)?.name}`; for (const k of road) LINE[k] = key; }
  }
  return LINE;
}
const famOfKey = (k) => { const e = data.evolution.species[k]; return e ? lineOf()[k] ?? String(e.family) : `s:${k}`; };
const famOf = (p) => famOfKey(keyOf(p));
// アメの名前の種族：姿の系統でなく元の系統（family）の進化前。アローラのロコンも「ロコンのアメ」
function candyRoot(p) {
  const ev = data.evolution.species, k = keyOf(p), e = ev[k];
  if (!e) return spk()[k];
  const ks = Object.keys(ev).filter((x) => ev[x].family === e.family);
  return spk()[ks.find((x) => (ev[x].stage ?? 0) === 0) ?? ks[0]];
}
function famInfo(fam) {
  const ev = data.evolution.species;
  const keys = fam.startsWith("s:") ? [fam.slice(2)] : Object.keys(ev).filter((k) => famOfKey(k) === fam);
  const st = (k) => ev[k]?.stage ?? 0, max = Math.max(...keys.map(st));
  const root = spk()[keys.find((k) => st(k) === 0) ?? keys[0]];
  return { root, keys, finals: keys.filter((k) => st(k) === max).map((k) => spk()[k]).filter(Boolean) };
}

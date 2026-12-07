// ボックス 33-fam.js：進化の系統の部品（famOf、famInfo など）。図鑑（34-dex.js）、比較の面（35-cand.js）、進化のたどり（25-premise.js）、個体情報（55-info.js）、保存と復元（05-navstate.js）が使う。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 系統：evolution.json の family（載っていない種族は種族そのもの）。進化前は stage 0 の種族
let SPK = null; // 英語名 → 種族
const spk = () => (SPK ??= Object.fromEntries(data.species.species.map((s) => [s.name, s])));
const keyOf = (p) => p.species_key ?? SP_BY[p.species_ja]?.name;
const famOfKey = (k) => { const e = data.evolution.species[k]; return e ? String(e.family) : `s:${k}`; };
const famOf = (p) => famOfKey(keyOf(p));
function famInfo(fam) {
  const ev = data.evolution.species;
  const keys = fam.startsWith("s:") ? [fam.slice(2)] : Object.keys(ev).filter((k) => String(ev[k].family) === fam);
  const st = (k) => ev[k]?.stage ?? 0, max = Math.max(...keys.map(st));
  const root = spk()[keys.find((k) => st(k) === 0) ?? keys[0]];
  return { root, keys, finals: keys.filter((k) => st(k) === max).map((k) => spk()[k]).filter(Boolean) };
}

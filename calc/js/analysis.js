// 個体分析の面の計算（src/box/app/24-analysis.js）。JS だけ（calc/py には無い）。
//
// 1. 同じ種族の中：順位（calc/js/rating.js）と同じ母集団と値の表から、ほしいボーナスも持つ個体の割合（withHave）と、%ile の所の値（quantile）を出す
// 2. ほかの種族：同じ Lv、同じスキル Lv、同じ条件の、最後まで進化した種族ごとに、50 %ile と 99.9 %ile の値を出す（kinSpecies、kinBand）。
//    食材配列は、相手の種族で値が一番高くなるもの。数が多いので、見ている値に効かないサブスキルとせいかくの違いは先にまとめる（groups）
// 3. 近い種族を 1 段にまとめる（tiers）
import { SUBSKILL_UNLOCKS, evoReachKeys, skillMaxLevel } from "./resolver.js";
import { skillJa } from "./skill-ja.js";
import * as BX from "./box.js";
import * as EN from "./energy.js";
import * as FX from "./effects.js";
import * as RK from "./rating.js";

// エナジーの大小によらず欲しくなるボーナスのサブスキル（画面に並べる順）
export const BONUS_SUBS = ["おてつだいボーナス", "睡眠EXPボーナス", "げんき回復ボーナス", "ゆめのかけらボーナス", "リサーチEXPボーナス"];
const same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)); // rating.js の topPercent と同じ

/** 値が line 以上（同じ値は半分）で、have のサブスキルを全部持つ個体の割合（%）。pop と vals は順位の母集団（RK.population）とその値。gold：早い枠から金が確定する枠の数 */
export function withHave(pop, vals, line, { level, have = [], gold = 0 }) {
  const k = SUBSKILL_UNLOCKS.filter((l) => l <= level).length, at = new Map();
  // 母集団の組は、効くサブスキルごとにせいかくの数だけ続いて並ぶ。組の名前 → その組の、line 以上の割合
  pop.forEach((m, i) => { const g = m.subs.join("|"), x = at.get(g) ?? { w: 0, up: 0 }; x.w += m.w; x.up += m.w * (same(vals[i], line) ? 0.5 : vals[i] > line ? 1 : 0); at.set(g, x); });
  const rel = new Set(pop.flatMap((m) => m.subs)), all = [...new Set([...rel, ...have])];
  let s = 0;
  for (const g of RK.subskillGroups(k, all, Math.min(gold, k))) {
    if (!have.every((n) => g.names.includes(n))) continue;
    const x = at.get(g.names.filter((n) => rel.has(n)).join("|"));
    if (x?.w) s += g.w * x.up / x.w;
  }
  return 100 * s;
}
/** 下から pct % の所の個体の値 */
export function quantile(vals, ws, pct) {
  const ix = [...vals.keys()].sort((a, b) => vals[a] - vals[b]), top = ix.reduce((a, i) => a + ws[i], 0) * pct / 100;
  let c = 0;
  for (const i of ix) { c += ws[i]; if (c >= top - 1e-12) return vals[i]; }
  return vals[ix.at(-1)];
}

const SLOTS = [["ing1", "c1", 1], ["ing2", "c2", 30], ["ing3", "c3", 60]];
// 食材の枠ごとの選び肢。幻のポケモンは、枠の中身をひらめきのたねで選べる（species.json の mythIng）
function ingChoices(s, i) {
  const [, c, slot] = SLOTS[i], from = s.mythIng ?? SLOTS.slice(0, i + 1).map(([k]) => s[k]).filter(Boolean);
  return from.filter((x) => x.name !== "unknown" && x[c] > 0).map((x) => ({ slot_level: slot, key: x.name, count: x[c] }));
}
/** 種族 s が取りうる食材配列（level で開いている枠だけ） */
export function ingSets(s, level) {
  return SLOTS.map((x, i) => i).filter((i) => SLOTS[i][2] <= level).reduce((out, i) => { const c = ingChoices(s, i); return c.length ? out.flatMap((a) => c.map((x) => [...a, x])) : out; }, [[]]);
}

/** 比べる種族。ind：見ている個体、k：枠（b きのみ、i 食材、s スキル）、by：くくり（"e" 同じ物で稼ぐ種族、"s" 同じきのみ・同じ食材。スキルは同じスキルの種族だけ）、ing：同じ食材の key。
 *  最後まで進化した種族だけを返し、見ている種族は含めない。"e" は、とくいが同じ（オールも）か、スキルでその枠の値を稼ぐ種族 */
export function kinSpecies({ U, data }, ind, k, by = "e", ing = "") {
  const ev = data.evolution.species, me = ind.base, lv = ind.main_skill.level;
  const earns = (s) => { let kind = null; try { kind = U.skillItems(skillJa(s.skill), Math.min(lv, skillMaxLevel(skillJa(s.skill))), { pair: !!ind.pair })[0]; } catch { /* 効果量の無いスキル */ } return k === "i" ? kind === "ing" : kind === "berry" || EN.skillEnergy(s.skill, 1) > 0; };
  const spec = { b: "Berries", i: "Ingredients" }[k];
  return data.species.species.filter((s) => {
    if (s.name === me.name || (ev[s.name] && evoReachKeys(ev, s.name).nexts(s.name).length)) return false;
    if (k === "s") return s.skill === me.skill;
    if (by === "s") return k === "b" ? s.type === me.type : ingSets(s, ind.level).some((q) => q.some((x) => x.key === ing));
    return s.specialty === spec || s.specialty === "All" || earns(s);
  });
}

// 見ている値に効くサブスキルとせいかくの補正だけで、母集団の組を分ける
function groups(U, ind, { k, band, feeds, hb, gold }) {
  const on = ["おてつだいボーナス", "おてつだいスピードM", "おてつだいスピードS"].filter((n) => !(hb >= 1 && n === "おてつだいボーナス"));
  const ing = k !== "s" || band !== "aw", skill = k === "s" || feeds; // 睡眠中は食材の数で満杯になる時刻が変わるので、どの枠にも効く
  if (ing) on.push("食材確率アップM", "食材確率アップS");
  if (skill) on.push("スキル確率アップM", "スキル確率アップS");
  if (k === "b" || band !== "aw") on.push("きのみの数S");
  if (band !== "aw") on.push("最大所持数アップS", "最大所持数アップM", "最大所持数アップL");
  const nat = new Map(), names = Object.keys(U.NATURES).filter((n) => n !== "無補正");
  for (const n of names) { const [t, i, s] = U.NATURES[n], g = [t, ing ? i : 1, skill ? s : 1].join(); if (!nat.has(g)) nat.set(g, { nature: n, w: 0 }); nat.get(g).w += 1 / names.length; }
  const slots = SUBSKILL_UNLOCKS.filter((l) => l <= ind.level).length, out = [];
  for (const s of RK.subskillGroups(slots, on, Math.min(gold, slots))) for (const n of nat.values()) out.push({ w: s.w * n.w, nature: n.nature, subs: s.names, skillLv: ind.main_skill.level, helpBonus: Math.min(U.HELP_BONUS_MAX, Math.max(s.names.includes("おてつだいボーナス") ? 1 : 0, hb)) });
  return out;
}

/** 種族 s の、50 %ile と 99.9 %ile の値（{ a, z, ings }）。ind の Lv、スキル Lv（種族の上限まで）、眠った時間、条件（ind に当たっている分）をそろえ、食材配列は値が一番高くなるもの。
 *  s が ind の種族なら、食材配列も ind のもの。
 *  1 組の値を出すたびに yield する（画面は 12ms ごとに手を離す。一度に回すのは kinBand）。
 *  opts：k（枠）、band（aw、sl、day）、awakeMin、sleepMin、sneaky、fav（ind のきのみが好きなきのみか。同じタイプの種族にだけ当てる）、hb、gold、ingE（食材の key → エナジー）、ing（この食材の個数で測る） */
export function* kinBandSteps(ctx, ind, s, { k, band, awakeMin, sleepMin, sneaky = false, fav = false, hb = 0, gold = 0, ingE, ing = "" }) {
  const { U } = ctx, own = s.name === ind.base.name;
  const name = own ? ind.main_skill.name : skillJa(s.skill), skill = own ? ind.main_skill : { name, level: Math.min(ind.main_skill.level, skillMaxLevel(name)) };
  const x = new U.Individual(s.name, ind.level, "まじめ", [], own ? ind.ingredients : [], skill, ind.sleep_together_minutes, s, ind.camp_ticket, ind.pair);
  x.speed_down = ind.speed_down; x.help_bonus = hb;
  const per = BX.extraHelpsOf(ctx, x), cands = BX.drawCandsOf(ctx, x), vt = own ? U.versatileTarget(ind.main_skill) : null, full = vt ? `オールマイティー（${vt}）` : name;
  let kind = null; try { kind = U.skillItems(full, skill.level, { pair: !!x.pair })[0]; } catch { /* 効果量の無いスキル */ }
  const u = EN.unitEnergy(x, FX.effectiveSkill(s.skill, vt), fav && s.type === ind.base.type), feeds = per > 0 || (k === "i" ? kind === "ing" : kind === "berry" || u.skill > 0);
  const both = band === "day" || !!U.skillGreat(full); // 大成功の上乗せは 1 日に 1 回までなので、片方の時間帯だけでも両方を計算して分ける（calc/js/uc1.js の greatBerry）
  const val = (y) => {
    const a = both || band === "aw" ? RK.awakeMean(U, y, awakeMin * 60, { sneaky }) : BX.SIM0, z = both || band === "sl" ? U.sleepMean(y, sleepMin * 60, U.DEFAULTS.sleep_energy, { sneaky }) : BX.SIM0;
    const h = BX.helpBand(ctx, a, z, cands, per)[band];
    return ing ? h.byKind[ing] ?? 0 : k === "s" ? h.skill : k === "b" ? h.berry * u.berry + h.skill * u.skill : EN.bandEnergy(h, u, ingE).ing;
  };
  if (!own) {
    // きのみとスキルの起床中の値は食材配列によらない
    const sets = ingSets(s, ind.level).filter((q) => !ing || q.some((i) => i.key === ing));
    let best = -1, pick = sets[0];
    if (k === "i" || band !== "aw") for (const q of sets) { x.ingredients = q; const v = val(x); yield; if (v > best + 1e-9) { best = v; pick = q; } }
    x.ingredients = pick ?? [];
  }
  const pop = groups(U, x, { k: k === "i" || ing ? "i" : k, band, feeds, hb, gold }), ws = pop.map((m) => m.w), vals = [];
  for (const m of pop) { vals.push(RK.withMember(x, m, val)); yield; }
  return { a: quantile(vals, ws, 50), z: quantile(vals, ws, 99.9), ings: x.ingredients.filter((i) => i.key && x.level >= i.slot_level).map((i) => i.key) };
}

export function kinBand(...args) { const g = kinBandSteps(...args); let r = g.next(); while (!r.done) r = g.next(); return r.value; }

/** 帯（a〜z）が近い種族を 1 段にまとめる。list：[{ a, z, … }]、max：段の数の上限、near：軸の幅に対する近さ。
 *  どの帯の端も段の中央値から near 以内に収まる一番少ない段の数にし、分け方は、段の中の一番大きな開きが一番小さくなる所で切る。高い段から順に返す（段は list の要素の配列） */
export function tiers(list, { max = 6, near = 0.06, span = null } = {}) {
  const L = [...list].sort((p, q) => q.a + q.z - p.a - p.z), n = L.length;
  if (!n) return [];
  const R = span ?? Math.max(...L.map((v) => v.z)) - Math.min(...L.map((v) => v.a)), med = (v) => { const b = [...v].sort((x, y) => x - y), m = b.length; return (b[(m - 1) >> 1] + b[m >> 1]) / 2; };
  const gap = Array.from({ length: n }, () => new Float64Array(n + 1));
  for (let i = 0; i < n; i++) { let a0 = Infinity, a1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let j = i; j < n; j++) { const v = L[j]; a0 = Math.min(a0, v.a); a1 = Math.max(a1, v.a); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); gap[i][j + 1] = Math.max(a1 - a0, z1 - z0); } }
  const cut = (m) => {
    let d = Array.from({ length: n + 1 }, (_, j) => (j ? [gap[0][j], gap[0][j] ** 2] : [Infinity, 0])); const back = [];
    for (let g = 2; g <= m; g++) {
      const e = Array.from({ length: n + 1 }, () => [Infinity, 0]), b = [];
      for (let j = g; j <= n; j++) for (let i = g - 1; i < j; i++) { const v = Math.max(d[i][0], gap[i][j]), w = d[i][1] + gap[i][j] ** 2; if (v < e[j][0] - 1e-6 || (v <= e[j][0] + 1e-6 && w < e[j][1])) { e[j] = [v, w]; b[j] = i; } }
      d = e; back.push(b);
    }
    const c = [n]; for (let g = m - 2; g >= 0; g--) c.unshift(back[g][c[0]]); c.unshift(0);
    return c.slice(1).map((j, t) => L.slice(c[t], j));
  };
  let out = [L];
  for (let m = 1; m <= Math.min(max, n); m++) {
    out = cut(m);
    if (out.every((t) => { const a = med(t.map((v) => v.a)), z = med(t.map((v) => v.z)); return t.every((v) => Math.max(Math.abs(v.a - a), Math.abs(v.z - z)) <= R * near); })) break;
  }
  return out;
}

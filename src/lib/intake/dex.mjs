// 図鑑 DB（dex.json）を作る。動画の読み取り（ボックスの一括更新）が、読みを照らし合わせる相手。種族を足したら作り直す：node src/lib/intake/dex.mjs
// （2026-11-08 docs/poc/04-video/ から移した。元は版 11 の試しのページに焼き込んでいた）
// 出どころ：data/game/species.json（N1、249 種族）、data/game/evolution.json、calc/js/uc1.js（性格、食材の名前）、手で並べた表（スキルの日本語名、サブスキル）
import fs from "node:fs";
const R = new URL("../../../", import.meta.url); // repository の根（src/lib/intake/ から 3 つ上）
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, R)));
const U = await import(new URL("calc/js/uc1.js", R));
const SP = read("data/game/species.json").species, EV = read("data/game/evolution.json").species;

import { skillJa } from "./skill-ja.mjs";
const SPEC = { Berries: "きのみ", Ingredients: "食材", Skills: "スキル", All: "オール" };
const J = (k) => U.INGREDIENT_JA[k] || k;
const baseName = (n) => n.replace(/\s*[（(].*[)）]\s*$/, "");

// 系統：evolution.json の family。無い種族は、名前（フォルムを除く）が同じ種族と同じ系統にする（イーブイ (ホリデー) など）
const famOf = {}; for (const [k, v] of Object.entries(EV)) famOf[k] = { fam: v.family, stage: v.stage };
const nameFam = {}; for (const s of SP) if (famOf[s.name]) nameFam[baseName(s.name_ja)] = famOf[s.name].fam;
let solo = 1000;
const species = SP.map((s) => {
  const f = famOf[s.name] || (nameFam[baseName(s.name_ja)] != null ? { fam: nameFam[baseName(s.name_ja)], stage: null } : { fam: solo++, stage: 0 });
  const a = s.ing1, b = s.ing2, c = s.ing3;
  return {
    n: s.name_ja, key: s.name, fam: f.fam, stage: f.stage, spec: SPEC[s.specialty] || s.specialty, type: s.type,
    skill: skillJa(s.skill), freq: s.frequency, carry: s.carryLimit + 5 * Math.max(0, s.evolutionCount), evoLeft: s.evolutionLeft,
    slots: [[[J(a.name), a.c1]], [a, b].filter((x) => x && x.c2 != null).map((x) => [J(x.name), x.c2]), [a, b, c].filter((x) => x && x.c3 != null).map((x) => [J(x.name), x.c3])],
  };
});
// アメ：系統の最初の段の名前 → 系統。「〇〇のアメ」の〇〇から系統を引く
const candy = {};
for (const s of species) { const first = species.filter((x) => x.fam === s.fam).sort((x, y) => (x.stage ?? 9) - (y.stage ?? 9))[0]; (candy[baseName(first.n)] ||= new Set()).add(s.fam); (candy[baseName(s.n)] ||= new Set()).add(s.fam); }
const candyFam = Object.fromEntries(Object.entries(candy).map(([k, v]) => [k, [...v]]));

const SUBSKILLS = ["おてつだいスピードS", "おてつだいスピードM", "食材確率アップS", "食材確率アップM", "スキル確率アップS", "スキル確率アップM", "最大所持数アップS", "最大所持数アップM", "最大所持数アップL", "スキルレベルアップS", "スキルレベルアップM", "げんき回復ボーナス", "おてつだいボーナス", "ゆめのかけらボーナス", "リサーチEXPボーナス", "睡眠EXPボーナス", "きのみの数S"];
const dex = {
  version: "2026-11-07", source: "data/game/species.json（N1 2026-10-11）、evolution.json、calc/js/uc1.js",
  species, candyFam,
  natures: U.NATURES, subskills: SUBSKILLS, speed: U.SUBSKILL_SPEED, carryUp: U.SUBSKILL_CARRY,
  ingredients: Object.values(U.INGREDIENT_JA), skills: [...new Set(species.map((s) => s.skill).filter(Boolean))],
};
fs.writeFileSync(new URL("dex.json", import.meta.url), JSON.stringify(dex));
console.log("species", species.length, "skills", dex.skills.length, "candy", Object.keys(candyFam).length, "bytes", JSON.stringify(dex).length);

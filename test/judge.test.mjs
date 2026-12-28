// 一括更新と個別登録の照合（src/lib/intake/engine.js の judge）を、場合ごとに用意したボックスと読み取りで確かめる。
//   npm run test:judge
// 前は撮影の場面（S120〜S127 など）が、11-11 の本物の読み取りの記録とその時のボックスの組で振り分けを確かめていた。
// 正本が変わると試したい場合が消えるので、振り分けはここで、場合ごとの小さな入力で試し、撮影は確認画面の見え方だけを見る。
// 図鑑はゲームのデータ（dex.json。npm run dex で種族から作る）をそのまま使う。個体は作った値で、正本に依存しない
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// engine.js はページにそのまま入る形（module ではない）なので、scripts/health-calc.mjs と同じく関数にして読む
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const E = new Function(src("src/lib/intake/engine.js").replace(/\nif \(typeof module[^\n]*/, "") + "\nreturn ENGINE;")();
const DEX = JSON.parse(src("src/lib/intake/dex.json"));

// ボックスの個体（47-bulk.js の buBox の形）。既定はレントラー Lv60、確かめた値
const SUBS = ["おてつだいスピードM", "スキル確率アップS", "食材確率アップM"];
const INGS = [["あんみんトマト", 2], ["ピュアなオイル", 4], ["めざましコーヒー", 5]];
const B = (o = {}) => ({
  id: "b1", verified: true, nickname: "へもた", species: "レントラー", level: 60, candy: 100, nature: "ゆうかん",
  main_skill: "料理パワーアップS", skill_level: 3, subskills: [...SUBS], ingredients: INGS.map((x) => [...x]),
  exp: null, sleep: 60000, sp: null, caught: null, field: null, ...o,
});
// 読み取った 1 体（toRecords の 1 件の形）。既定は B() と同じ値を上下の画面で読んだもの
const R = (o = {}) => ({
  species: "レントラー", nickname: "へもた", level: 60, candy: 100, nature: "ゆうかん", main_skill: "料理パワーアップS", skill_level: 3,
  subskills: SUBS.map((name) => ({ name })), ingredients: INGS.map((x) => [...x]), ing_src: ["icon", "icon", "icon"], ing_locked: [false, false, false],
  sleep_min: 60000, flags: [], ...o,
});
const judge = (rec, box, opt) => E.judge(DEX, rec, box, opt);

test("系統の個体がボックスにいなければ新規。似た個体も無い", () => {
  const r = judge(R(), [B({ id: "x", species: "ピカチュウ", nickname: "ぴか" })]);
  assert.equal(r.status, "新規");
  assert.equal(r.near, null);
});

test("値がすべて合えば既存で、変わる所だけを出す", () => {
  const r = judge(R({ level: 62, candy: 80 }), [B()]);
  assert.equal(r.status, "既存");
  assert.equal(r.db_id, "b1");
  assert.deepEqual(r.changes, [["Lv", 60, 62], ["アメ", 100, 80]]);
  assert.deepEqual(r.issues, []);
});

test("同じ系統の進化前の個体も、同じ個体として当てる（進化した）", () => {
  const r = judge(R(), [B({ species: "ルクシオ", level: 40 })]);
  assert.equal(r.status, "既存");
  assert.ok(r.changes.some(([k, a, b]) => k === "種族（進化）" && a === "ルクシオ" && b === "レントラー"));
});

test("確かめた値の個体と合わない枠が 1 つなら、既存として確かめる所に出す", () => {
  const r = judge(R({ subskills: [{ name: "おてつだいスピードM" }, { name: "げんき回復ボーナス" }, { name: "食材確率アップM" }] }), [B()]);
  assert.equal(r.status, "既存");
  assert.equal(r.issues.length, 1);
});

test("合わない枠が 2 つ以上なら別の個体（新規）。同じニックネームなら似た個体として並べる", () => {
  const rec = R({ subskills: [{ name: "げんき回復ボーナス" }, { name: "睡眠EXPボーナス" }, { name: "食材確率アップM" }] });
  const r = judge(rec, [B()]);
  assert.equal(r.status, "新規");
  assert.equal(r.near?.id, "b1");
  const r2 = judge(R({ nickname: "べつ", subskills: rec.subskills }), [B()]);
  assert.equal(r2.near, null, "名前も違えば似た個体にしない");
});

test("確かめた値より Lv が低い、進化が前、一緒に眠った時間が短いなら別の個体", () => {
  for (const [rec, why] of [[R({ level: 55 }), "Lv"], [R({ species: "ルクシオ" }), "進化"], [R({ sleep_min: 50000 }), "眠った時間"]]) {
    const r = judge(rec, [B()]);
    assert.equal(r.status, "新規", why);
    assert.equal(r.near, null, why);
  }
});

test("下の画面が無い（性格とサブスキルが読めない）と、同じ系統の個体がいれば要選択", () => {
  const rec = () => R({ nature: null, subskills: [{ name: null }, { name: null }, { name: null }] });
  const r = judge(rec(), [B(), B({ id: "b2", nickname: "べつ" })]);
  assert.equal(r.status, "要選択");
  assert.deepEqual(r.cands.map((c) => c.id), ["b1", "b2"]);
  assert.equal(judge(rec(), [B({ species: "ピカチュウ" })]).status, "新規", "同じ系統がいなければ新規");
});

test("値の合う個体が 2 体いて差が付かなければ要選択", () => {
  const r = judge(R({ nickname: null }), [B(), B({ id: "b2" })]);
  assert.equal(r.status, "要選択");
  assert.equal(r.cands.length, 2);
});

test("値の合う個体が 2 体でも、ニックネームが同じ方に決める", () => {
  const r = judge(R(), [B({ id: "b2", nickname: "べつ" }), B()]);
  assert.equal(r.status, "既存");
  assert.equal(r.db_id, "b1");
});

test("性格が違えばミントで変わったとして出し、サブスキルの S → M は銀種で上がったとして出す", () => {
  const r = judge(R({ nature: "ひかえめ", subskills: [{ name: "おてつだいスピードM" }, { name: "スキル確率アップM" }, { name: "食材確率アップM" }] }), [B()]);
  assert.equal(r.status, "既存");
  assert.ok(r.changes.some(([k]) => k === "性格（ミントで変わった）"));
  assert.ok(r.changes.some(([k, a, b]) => /^サブスキル 2/.test(k) && a === "スキル確率アップS" && b === "スキル確率アップM"));
  assert.deepEqual(r.issues, []);
});

test("ニックネームが違えば、既存のまま名前の変更として出す", () => {
  const r = judge(R({ nickname: "あたらしい" }), [B()]);
  assert.equal(r.status, "既存");
  assert.equal(r.cand, true);
  assert.ok(r.changes.some(([k, a, b]) => k === "ニックネーム" && a === "へもた" && b === "あたらしい"));
});

test("未確認の値の個体は、サブスキルの段と並びを見ずに当て、違いは画面の値で直す", () => {
  const box = [B({ verified: false, subskills: ["食材確率アップS", "おてつだいスピードS", "スキル確率アップS"], level: 70 })];
  const r = judge(R(), box);
  assert.equal(r.status, "既存", "Lv が低くても、未確認の値は比べない");
  assert.ok(r.changes.some(([k]) => /（ボックスは未確認の値）/.test(k)));
});

test("未確認の値の個体と 1 枠でも合わなければ新規で、似た個体として並べる", () => {
  const box = [B({ verified: false, subskills: ["おてつだいスピードM", "げんき回復ボーナス", "食材確率アップM"] })];
  const r = judge(R(), box);
  assert.equal(r.status, "新規");
  assert.equal(r.near?.id, "b1");
});

test("利用者が要選択の候補から選んだら、その個体との違いをすべて変わる所に出す", () => {
  const rec = R({ subskills: [{ name: "おてつだいスピードM" }, { name: "げんき回復ボーナス" }, { name: "食材確率アップM" }] });
  const r = judge(rec, [B(), B({ id: "b2" })], { pick: "b2" });
  assert.equal(r.status, "既存");
  assert.equal(r.db_id, "b2");
  assert.deepEqual(r.issues, []);
  assert.ok(r.changes.some(([k]) => /サブスキル 2/.test(k)));
  assert.equal(judge(R(), [B()], { pick: "new" }).status, "新規", "新規を選んだら新規");
});

test("鍵の枠の食材は、ボックスに値があればボックスの値を残す", () => {
  const rec = R({ level: 62, ingredients: [["あんみんトマト", 2], ["ピュアなオイル", 4], ["あんみんトマト", 7]], ing_src: ["icon", "icon", "name"], ing_locked: [false, false, true] });
  const r = judge(rec, [B()]);
  assert.equal(r.status, "既存");
  assert.deepEqual(rec.ingredients[2], ["めざましコーヒー", 5]);
  assert.ok(!r.changes.some(([k]) => /食材 3/.test(k)));
});

test("確かめた値の個体と食材が違えば、確かめる所に出す（食材は捕まえた後に変わらない）", () => {
  const r = judge(R({ ingredients: [["あんみんトマト", 2], ["あんみんトマト", 5], ["めざましコーヒー", 5]] }), [B()]);
  assert.equal(r.status, "既存");
  assert.ok(r.issues.some((s) => /食材 2 が違う/.test(s)));
});

// 性別は捕まえた後に変わらない：読んだ性別とボックスの性別が違えば別の個体。どちらかが分からなければ比べない
test("性別がボックスと違えば別の個体（新規）。どちらかが不明なら今までどおり当てる", () => {
  const diff = judge(R({ gender: "♀" }), [B({ gender: "♂" })]);
  assert.equal(diff.status, "新規");
  assert.equal(judge(R({ gender: "♂" }), [B({ gender: "♂" })]).status, "既存");
  assert.equal(judge(R({ gender: "♀" }), [B({ gender: null })]).status, "既存");
  assert.equal(judge(R({ gender: null }), [B({ gender: "♂" })]).status, "既存");
});

// 色違い：上の画面の絵の色（tag_counts.pk）を見本の色の代表と比べて rec.shiny を決める。決め方の当たりは npm run cut:shiny（動画）で確かめる
test("色違い：見本の色に近い画素の票で決め、票が少なければ決めない", () => {
  const q = (r, g, b) => ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
  const pal = { n: [[200, 40, 40], [40, 40, 40]], s: [[40, 40, 200], [40, 40, 40]] };
  assert.equal(E.shinyOf(E.shinyScore({ [q(40, 40, 200)]: 90, [q(40, 40, 40)]: 10 }, pal)), true);
  assert.equal(E.shinyOf(E.shinyScore({ [q(200, 40, 40)]: 90, [q(40, 40, 40)]: 10 }, pal)), false);
  assert.equal(E.shinyOf(E.shinyScore({ [q(200, 40, 40)]: 2, [q(40, 40, 40)]: 98 }, pal)), null); // 違う色がほとんど写っていない
  assert.equal(E.shinyOf(E.shinyScore({ [q(200, 40, 40)]: 40, [q(40, 40, 200)]: 60 }, pal)), null); // 割れた
  assert.equal(E.shinyOf(E.shinyScore(null, pal)), null);
});

// 姿違い（issue #21）：別々に進化する姿違いは、姿の系統が違えば候補にしない。アメの系統は同じ（ロコンのアメ）
test("姿違い：アローラのロコンの画面に、ボックスの通常のロコンを候補として並べない", () => {
  const box = (sp) => [B({ species: sp, nickname: "こん", level: 20, main_skill: "おてつだいサポートS" })];
  const rec = () => R({ species: "ロコン (アローラ)", nickname: "こん", level: 20, main_skill: "おてつだいサポートS" });
  const other = judge(rec(), box("ロコン"));
  assert.equal(other.status, "新規");
  assert.equal(other.near, null);
  assert.equal(judge(rec(), box("ロコン (アローラ)")).status, "既存");
  // 同じ姿の系統の進化は今までどおり当てる
  assert.equal(judge(R({ ...rec(), species: "キュウコン (アローラ)", level: 30 }), box("ロコン (アローラ)")).status, "既存");
  // 下の画面が無いときも、別の姿は見分けの候補に出さない
  assert.equal(judge(R({ ...rec(), nature: null, subskills: [] }), box("ロコン")).status, "新規");
});

test("姿違い：大きさだけが違う姿（バケッチャ）は今までどおり 1 つの系統で照らす", () => {
  const sp = (n) => DEX.species.find((s) => s.key === n);
  assert.equal(sp("Pumpkaboo (Small)").line, undefined);
  assert.equal(sp("Gourgeist (Jumbo)").line, undefined);
  assert.equal(sp("Vulpix (Alola)").fam, sp("Vulpix").fam); // アメの系統は同じ
  assert.notEqual(sp("Clodsire").line, undefined);
  assert.equal(sp("Clodsire").line, sp("Wooper (Paldea)").line);
});

// 真っ白ミントを使った個体は、画面のせいかくの名前は元のままで、おてつだい時間だけが補正なしになる
const MINT_NAT = "ゆうかん"; // 名前のとおりなら、おてつだい時間が補正なしより短い
const screensOf = (nature, helpNature) => {
  const sp = DEX.species.find((s) => s.n === "レントラー");
  const { help } = E.predict(DEX, sp, { level: 60, nature: helpNature, subs: [SUBS[0], SUBS[1], SUBS[2]], sleepMin: 60000 });
  return [
    { t: 0, nickname: "へもた", level: 60, sp: 4000, candy_of: "コリンク", candy: 100, help_text: `${Math.floor(help / 60)}分${help % 60}秒ごと`, ingredients: INGS.map(([name, count]) => ({ name, count })) },
    { t: 1, nickname: "へもた", level: 60, sp: 4000, main_skill: sp.skill, skill_level: 3, subskills: SUBS.map((name) => ({ name })), nature, sleep_text: "1000時間0分" },
  ];
};
const speciesFlags = (box, nature, helpNature) => { const [r] = E.toRecords(DEX, screensOf(nature, helpNature), E.hintFrom(box)); return r.flags.filter((f) => f.field === "species"); };

test("真っ白ミントを使った個体は、補正なしのおてつだい時間で確かめ、確認に回さない", () => {
  assert.deepEqual(speciesFlags([B({ mint: true })], MINT_NAT, "まじめ"), []);
});

test("真っ白ミントを使っていない個体のおてつだい時間がせいかくと合わなければ、確認に回す", () => {
  assert.equal(speciesFlags([B()], MINT_NAT, "まじめ").length, 1);
  assert.equal(speciesFlags([B({ mint: true }), B({ id: "b2" })], MINT_NAT, "まじめ").length, 1, "同じ名前にミントを使っていない個体が混ざる");
  assert.deepEqual(speciesFlags([B()], MINT_NAT, MINT_NAT), []);
});

test("真っ白ミントを使った個体と同じ名前の、使っていない個体も、せいかくどおりのおてつだい時間で種族が決まる", () => {
  assert.deepEqual(speciesFlags([B({ mint: true })], MINT_NAT, MINT_NAT), []);
});

test("真っ白ミントを使った個体のせいかくは、違う名前に読んでもボックスの値のまま", () => {
  const rec = R({ nature: "のんき" }), r = judge(rec, [B({ mint: true })]);
  assert.equal(r.status, "既存"); assert.deepEqual(r.changes, []); assert.equal(rec.nature, "ゆうかん");
});

// 姿の系統（issue #21）：別々に進化する姿違い（ロコンとアローラのロコンなど）を、ボックスの図鑑とレギュラー選抜で別の系統にする。
//  ボックスの src/box/app/33-fam.js（famOfKey、famInfo、candyRoot）と、一括更新の図鑑（src/lib/intake/dex.json の line）が同じ分け方かを確かめる。
//   node --test test/form-line.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const text = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const read = (f) => JSON.parse(text(f));
// 33-fam.js はページの 1 つの script に入る形なので、使う値（data、SP_BY）を渡して関数にする
const fam = (dir) => {
  const data = { evolution: read(`${dir}/evolution.json`), species: read(`${dir}/species.json`) };
  const SP_BY = Object.fromEntries(data.species.species.map((s) => [s.name_ja, s]));
  return new Function("data", "SP_BY", `${text("src/box/app/33-fam.js")}\nreturn { famOfKey, famOf, famInfo, candyRoot };`)(data, SP_BY);
};

test("姿違い：別々に進化する姿は別の系統。図鑑のタイルの名前と選抜の見出しはその姿の進化前", () => {
  const F = fam("data/game");
  for (const [a, b] of [["Vulpix", "Vulpix (Alola)"], ["Growlithe", "Growlithe (Hisui)"], ["Wooper", "Wooper (Paldea)"]]) assert.notEqual(F.famOfKey(a), F.famOfKey(b), `${a} と ${b}`);
  assert.equal(F.famOfKey("Vulpix"), "37"); // 元の姿の道は今までの鍵のまま（保存した比較の面を開き直せる）
  assert.equal(F.famOfKey("Ninetales (Alola)"), F.famOfKey("Vulpix (Alola)"));
  assert.equal(F.famOfKey("Clodsire"), F.famOfKey("Wooper (Paldea)"));
  assert.equal(F.famInfo(F.famOfKey("Vulpix (Alola)")).root.name_ja, "ロコン (アローラ)");
  assert.deepEqual(F.famInfo(F.famOfKey("Vulpix (Alola)")).keys, ["Vulpix (Alola)", "Ninetales (Alola)"]);
  assert.deepEqual(F.famInfo("37").keys, ["Vulpix", "Ninetales"]);
  assert.deepEqual(F.famInfo(F.famOfKey("Wooper (Paldea)")).finals.map((s) => s.name), ["Clodsire"]);
});

test("姿違い：進化でタイプが変わるだけの系統、行き先が分かれる系統、大きさ違いは 1 つのまま", () => {
  const F = fam("data/game");
  assert.equal(F.famOfKey("Mudkip"), F.famOfKey("Swampert"));
  for (const k of ["Vaporeon", "Jolteon", "Flareon"]) assert.equal(F.famOfKey(k), F.famOfKey("Eevee"));
  for (const k of ["Pumpkaboo (Medium)", "Pumpkaboo (Large)", "Gourgeist (Jumbo)"]) assert.equal(F.famOfKey(k), F.famOfKey("Pumpkaboo (Small)"));
});

test("姿違い：アメは元の系統で共通（アローラのロコンも「ロコンのアメ」）", () => {
  const F = fam("data/game");
  assert.equal(F.candyRoot({ species_ja: "キュウコン (アローラ)" }).name_ja, "ロコン");
  assert.equal(F.candyRoot({ species_ja: "ドオー" }).name_ja, "ウパー");
  assert.equal(F.candyRoot({ species_ja: "ウインディ (ヒスイ)" }).name_ja, "ガーディ");
});

for (const dir of ["data/game", "test/fixtures/db"]) {
  test(`姿違い：${dir} で、ボックスの姿の系統と一括更新の図鑑の line が同じ分け方`, () => {
    const F = fam(dir), dex = read("src/lib/intake/dex.json").species, ev = read(`${dir}/evolution.json`).species;
    for (const s of dex) {
      if (!ev[s.key]) continue;
      assert.equal(F.famOfKey(s.key), s.line ?? String(s.fam), s.key);
    }
  });
}

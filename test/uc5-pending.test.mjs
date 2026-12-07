// 反映待ちを重ねたときの、食材活用の候補の並びとスキル（2026-11-29 backlog 33 の不具合 2）。
//  ページ（src/box/app/50-uc5.js の uc5Kit5）は、DB の束を重ねた個体（src/lib/writeback.js の overlay）から calc/js/uc5data.js の boxOrder と skillKit で作り直す。
//  重ねた後の中身を正本に入れて build と同じく作ったもの（＝翌朝の正本）と一致するか、新しい個体が最後に回らないか、直したスキル Lv が出るかを試す
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as D from "../calc/js/uc5data.js";
import * as WB from "../src/lib/writeback.js";

const root = new URL("../", import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const db = read("test/fixtures/db/my-pokemon.json"), species = read("test/fixtures/db/species.json");
const skIdx = read("public/img/index.json").skill || {}, v = "t";
const FILE = "user/my-pokemon.json"; // ページの束の file（src/box/app/70-actions.js の WB_FILE）

// 束：SP がいちばん多い新しい個体を足し、ある個体のメインスキルの Lv を 1 上げる
const spOf = (p) => p.screen?.sp ?? null;
const top = Math.max(...db.pokemon.map((p) => spOf(p) ?? 0));
const tmpl = db.pokemon.find((p) => p.main_skill?.name && spOf(p) != null);
const fresh = { ...structuredClone(tmpl), id: "p-test-new", nickname: "テスト", screen: { ...structuredClone(tmpl.screen), sp: top + 100 } };
const target = db.pokemon.find((p) => p.id !== tmpl.id && p.main_skill?.name && p.main_skill.level != null);
const lv0 = target.main_skill.level;
const bundles = [
  { id: "20261129T000000-aaaa", created_at: "2026-11-29T00:00:00Z", file: FILE, ops: [{ op: "add", at: ["pokemon"], value: fresh }] },
  { id: "20261129T000001-bbbb", created_at: "2026-11-29T00:00:01Z", file: FILE, ops: [{ op: "set", at: ["pokemon", { id: target.id }, "main_skill", "level"], from: lv0, to: lv0 + 1 }] },
];

test("反映待ちを重ねた個体の並びとスキルが、重ねた中身を正本にしたときと同じ", () => {
  const r = WB.overlay({ [FILE]: structuredClone(db) }, bundles);
  assert.equal(r.pending.length, 2, JSON.stringify(r.failed));
  const over = r.data[FILE];
  // 翌朝の正本：束を strict に当てた個体
  let canon = structuredClone(db);
  for (const b of bundles) { const a = WB.applyOps(canon, b.ops); assert.deepEqual(a.errors, []); canon = a.doc; }
  assert.deepEqual(D.boxOrder(over), D.boxOrder(canon));
  assert.deepEqual(D.skillKit({ db: over, species, skIdx, v }), D.skillKit({ db: canon, species, skIdx, v }));
});

test("新しく足した個体は SP の順の所に入り、最後に回らない", () => {
  const over = WB.overlay({ [FILE]: structuredClone(db) }, bundles).data[FILE];
  const order = D.boxOrder(over);
  assert.equal(order[0], "p-test-new");
  assert.equal(order.length, db.pokemon.length + 1);
  // build のときの並び（正本のまま）には無い
  assert.ok(!D.boxOrder(db).includes("p-test-new"));
});

test("直したスキルの Lv が出る", () => {
  const over = WB.overlay({ [FILE]: structuredClone(db) }, bundles).data[FILE];
  const sk = D.skillKit({ db: over, species, skIdx, v });
  assert.equal(sk.box[target.id].lv, lv0 + 1);
  assert.equal(D.skillKit({ db, species, skIdx, v }).box[target.id].lv, lv0);
  assert.ok(sk.box["p-test-new"], "新しい個体のスキルがある");
  assert.equal(sk.box["p-test-new"].n, sk.box[tmpl.id].n);
});

test("並びは SP の多い順、SP の無い個体は後ろに Lv の高い順", () => {
  const ps = new Map(db.pokemon.map((p) => [p.id, p]));
  const order = D.boxOrder(db).map((id) => ps.get(id));
  for (let i = 1; i < order.length; i++) {
    const a = order[i - 1], b = order[i], sa = spOf(a), sb = spOf(b);
    if (sa == null) { assert.equal(sb, null); assert.ok(a.level >= b.level); }
    else if (sb != null) assert.ok(sa > sb || (sa === sb && a.level >= b.level));
  }
});

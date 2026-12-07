// チームの条件（pair：ラティオスとラティアスを一緒に編成する）を引数で渡す形と、チャットの食材活用の料理の一覧を試す（2026-11-29 backlog 33 の不具合 3、5）。
//   node --test test/team-pair.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as U from "../calc/js/uc1.js";
import * as D from "../calc/js/uc5data.js";
import { dsmFromMeals, MEALS_DB } from "../scripts/lib/uc5team.mjs";
import { mealsJs } from "../calc/js/meals.js";

const root = new URL("../", import.meta.url);
const json = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const METEOR = "りゅうせいぐん（きのみバースト）";

test("skillItems は既定で pair なし、条件を渡すと pair の量", () => {
  assert.deepEqual(U.skillItems(METEOR, 6), ["berry", 48]);
  assert.deepEqual(U.skillItems(METEOR, 6, { pair: true }), ["berry", 60]);
  assert.equal(U.TEAM_BOX.pair, true);
  assert.equal(Object.isFrozen(U.TEAM_BOX), true);
  assert.equal("TEAM" in U, false, "書き換えられる global は無い");
});

test("withTeam は条件を既定にし、呼ぶ側の条件が勝つ", () => {
  const W = U.withTeam(U.TEAM_BOX);
  assert.deepEqual(W.skillItems(METEOR, 6), ["berry", 60]);
  assert.deepEqual(W.skillItems(METEOR, 6, { pair: false }), ["berry", 48]);
  assert.deepEqual(U.skillItems(METEOR, 6), ["berry", 48], "元の関数は変わらない");
  const D2 = D.withTeam(U.TEAM_BOX);
  assert.equal(D2.healPulse(6), 7);
  assert.equal(D.healPulse(6), 4);
});

test("buildDS の pair は、いやしのはどうの helps だけを変える", () => {
  const data = { db: json("test/fixtures/db/my-pokemon.json"), species: json("test/fixtures/db/species.json"), evolution: json("test/fixtures/db/evolution.json"), dex: json("calc/js/uc5-dex.json") };
  const off = D.buildDS(data), on = D.buildDS({ ...data, pair: true }), bound = D.withTeam(D.TEAM_BOX).buildDS(data);
  assert.deepEqual(bound, on, "ページ（withTeam）と build（pair: TEAM_BOX.pair）で同じ写し");
  assert.deepEqual(on.members, off.members);
  assert.deepEqual(on.rates, off.rates);
  const changed = on.helps.filter((h, i) => JSON.stringify(h) !== JSON.stringify(off.helps[i]));
  for (const h of changed) assert.equal(h.skill?.kind, "support");
});

test("チャットの料理の一覧は data/game/meals.json から作り、ページの meals_all.js（build が同じ関数で作る）と同じ", () => {
  const j = JSON.parse(readFileSync(MEALS_DB, "utf8"));
  const dsm = dsmFromMeals(j);
  assert.equal(dsm.length, j.meals.length);
  const s = mealsJs(j);
  assert.deepEqual(dsm, JSON.parse(s.slice(s.indexOf("=") + 1).trim().replace(/;$/, "")));
  // 前に手で写していた src/uc5/kit/meals_all.js（2026-11-29 に消した）と同じ形：short が無い料理は null、エナジーは Lv1 の値
  assert.ok(dsm.every((m) => "short" in m && typeof m.energy === "number" && Object.keys(m).join() === "id,category,name,short,total,energy,need"));
});

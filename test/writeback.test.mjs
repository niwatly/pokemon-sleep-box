// 書き戻しの部品（src/lib/writeback.js、scripts/apply-changes.mjs）と差し込み部分（writeback.json）の試し：node --test test/writeback.test.mjs（npm run test:writeback）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { applyOps, overlay, checkBundle, queue, pending, newId, outcome, bundleError, bundleRetry, queued, fold, order } from "../src/lib/writeback.js";

const base = () => ({ items: [{ id: "p1", name: "あか", level: 10, subskills: [{ name: "A" }] }, { id: "p2", name: "あお", level: 20 }] });

test("set は from を確かめて当て、もう to なら何もしない", () => {
  const ops = [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 10, to: 12 }];
  const r = applyOps(base(), ops);
  assert.equal(r.applied, 1); assert.equal(r.doc.items[0].level, 12);
  const again = applyOps(r.doc, ops);
  assert.equal(again.applied, 0); assert.equal(again.noop, 1); assert.deepEqual(again.errors, []);
});

test("食い違い（今の値が from でも to でもない）の op だけ落とし、残りは当てる。落とした op を番号と理由つきで返す", () => {
  const ops = [{ op: "set", at: ["items", { id: "p2" }, "level"], from: 20, to: 21 }, { op: "set", at: ["items", { id: "p1" }, "level"], from: 9, to: 12 }];
  const r = applyOps(base(), ops);
  assert.equal(r.applied, 1); assert.equal(r.errors.length, 1); assert.match(r.errors[0], /食い違い/);
  assert.equal(r.doc.items[1].level, 21); assert.equal(r.doc.items[0].level, 10);
  assert.equal(r.dropped.length, 1); assert.equal(r.dropped[0].i, 1); assert.deepEqual(r.dropped[0].op, ops[1]); assert.match(r.dropped[0].error, /食い違い/);
  assert.equal(outcome(r), "partial");
  // strict: true は前の形（1 つでも落ちれば何も変えない）
  const s = applyOps(base(), ops, { strict: true });
  assert.equal(s.applied, 0); assert.equal(s.doc.items[1].level, 20); assert.equal(s.dropped.length, 1);
});

test("一括登録の大きい束：百を超える op のうち 1 項目が食い違っても、ほかはすべて当たる", () => {
  const doc = { items: Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, level: 10, recorded_at: "2026-11-01" })) };
  const ops = doc.items.flatMap((p) => [{ op: "set", at: ["items", { id: p.id }, "level"], from: 10, to: 11 }, { op: "set", at: ["items", { id: p.id }, "recorded_at"], from: "2026-11-01", to: "2026-11-29" }]);
  ops.push({ op: "add", at: ["items"], value: { id: "n1", level: 3 } });
  doc.items[7].recorded_at = "2026-11-20"; // チャットなどで先に書き換わっていた
  const r = applyOps(doc, ops);
  assert.equal(ops.length, 121); assert.equal(r.applied, 120); assert.equal(r.dropped.length, 1);
  assert.deepEqual(r.dropped[0].op.at, ["items", { id: "p7" }, "recorded_at"]);
  assert.equal(r.doc.items[7].level, 11); assert.equal(r.doc.items[7].recorded_at, "2026-11-20"); assert.equal(r.doc.items.length, 61);
  // 前に落とした op は、当て直しても落ちたまま。ほかは noop
  const again = applyOps(r.doc, ops);
  assert.equal(again.applied, 0); assert.equal(again.noop, 120); assert.equal(outcome(again), "partial");
  // どれも当てられなければ failed、何も変わらなければ noop
  assert.equal(outcome(applyOps(base(), [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 1, to: 2 }])), "failed");
  assert.equal(outcome(applyOps(base(), [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 9, to: 10 }])), "noop");
});

test("add は同じ id があれば足さない。入れ子の場所と、無い項目の set", () => {
  const ops = [{ op: "add", at: ["items"], value: { id: "n-1", name: "あたらしい" } }, { op: "set", at: ["items", { id: "n-1" }, "level"], from: null, to: 5 },
    { op: "set", at: ["items", { id: "p1" }, "subskills", { name: "A" }, "name"], from: "A", to: "B" }];
  const r = applyOps(base(), ops);
  assert.deepEqual(r.errors, []); assert.equal(r.doc.items.length, 3); assert.equal(r.doc.items[2].level, 5); assert.equal(r.doc.items[0].subskills[0].name, "B");
  const again = applyOps(r.doc, ops.slice(0, 2));
  assert.equal(again.doc.items.length, 3); assert.equal(again.applied, 0);
});

test("オブジェクトのキーの順が違っても同じ値とみる（DB に保存するとキーの順が入れ替わる）", () => {
  const ops = [{ op: "set", at: ["items", { id: "p1" }, "subskills"], from: [{ name: "A" }].map((x) => ({ name: x.name })), to: [{ name: "B", unlock_level: 10 }] }];
  const d = base(); d.items[0].subskills = [{ unlock_level: 10, name: "A" }];
  ops[0].from = [{ name: "A", unlock_level: 10 }];
  const r = applyOps(d, ops);
  assert.deepEqual(r.errors, []); assert.equal(r.applied, 1);
  assert.equal(applyOps(r.doc, [{ ...ops[0], to: [{ unlock_level: 10, name: "B" }] }]).noop, 1);
});

test("元の文書は変えない", () => {
  const d = base(); applyOps(d, [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 10, to: 99 }]);
  assert.equal(d.items[0].level, 10);
});

test("形の誤り", () => {
  assert.match(checkBundle({ id: "x", file: "../etc/passwd", ops: [{}] }), /file/);
  assert.match(checkBundle({ id: "x", file: "user/a.json", ops: [] }), /ops/);
  assert.equal(checkBundle({ id: "x", file: "user/a.json", ops: [{ op: "set", at: ["a"], to: 1 }] }), null);
  assert.match(applyOps(base(), [{ op: "drop", at: ["items"] }]).errors[0], /op/);
});

test("overlay は古い順に重ね、当てられない op だけ落とす。落とした束は failed にも理由つきで出す。error のある束と控えにある束は重ねない", () => {
  const f = "user/items.json";
  const b1 = { id: "b1", created_at: "2026-11-07T01:00:00Z", file: f, ops: [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 10, to: 11 }], error: null };
  const b2 = { id: "b2", created_at: "2026-11-07T02:00:00Z", file: f, ops: [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 11, to: 13 }, { op: "set", at: ["items", { id: "zz" }, "level"], from: 1, to: 2 }], error: null };
  const b3 = { id: "b3", created_at: "2026-11-07T03:00:00Z", file: f, ops: [{ op: "set", at: ["items", { id: "p2" }, "level"], from: 20, to: 30 }], error: "食い違い" };
  const b4 = { id: "b4", created_at: "2026-11-07T04:00:00Z", file: f, ops: [{ op: "set", at: ["items", { id: "p2" }, "level"], from: 1, to: 2 }], error: null };
  const r = overlay({ [f]: base() }, [b4, b3, b2, b1]);
  // b2 は当てられる op（p1 の Lv）だけ重ね、当てられない op（無い項目）は落として failed に理由を出す（予定のタスクと同じ）
  assert.equal(r.data[f].items[0].level, 13); assert.equal(r.data[f].items[1].level, 20);
  assert.deepEqual(r.pending.map((b) => b.id), ["b1", "b2"]); assert.deepEqual(r.failed.map((b) => b.id), ["b2", "b3", "b4"]);
  assert.match(r.failed[0].error, /場所が無い/); assert.equal(r.failed[0].dropped.length, 1); assert.equal(r.failed[0].dropped[0].i, 1);
  // b4 はどの op も当てられないので重ねない
  assert.match(r.failed[2].error, /食い違い/);
  // 控え（applied）にある束は重ねない
  const r2 = overlay({ [f]: base() }, [b1], ["b1"]);
  assert.equal(r2.data[f].items[0].level, 10); assert.equal(r2.pending.length, 0);
});

test("newId は時刻の順に並ぶ", () => {
  const a = newId(new Date("2026-11-07T01:02:03Z")), b = newId(new Date("2026-11-07T01:02:04Z"));
  assert.match(a, /^20261107T010203-[0-9a-z]{1,4}$/); assert.ok(a < b);
});

test("queue と pending（DB の形を真似たもの）", async () => {
  const store = new Map();
  const db = { collection: (c) => ({ doc: (id) => ({ set: async (d) => store.set(`${c}/${id}`, d) }), get: async () => ({ docs: [...store.entries()].filter(([k]) => k.startsWith(c + "/")).map(([, v]) => ({ data: () => v })) }) }) };
  const ops = Array.from({ length: 1500 }, (_, i) => ({ op: "set", at: ["items", { id: `p${i}` }, "memo"], from: null, to: "あ".repeat(100) }));
  const out = await queue(db, "user/items.json", ops, new Date("2026-11-07T01:00:00Z"), "base");
  assert.ok(out.length >= 2, "256KiB（バイト）を超える束は分ける");
  for (const b of out) assert.ok(new TextEncoder().encode(JSON.stringify(b)).length < 256 * 1024);
  assert.deepEqual(out.map((b) => b.id).slice(0, 2), ["base-01", "base-02"]);
  // 押し直しても同じ id に書く（重複しない）
  await queue(db, "user/items.json", ops, new Date("2026-11-07T01:00:00Z"), "base");
  assert.equal(store.size, out.length);
  assert.equal(out.reduce((n, b) => n + b.ops.length, 0), 1500);
  assert.equal((await pending(db)).length, out.length);
});

test("queue の meta：一括登録の束に印（kind、数）と、分けた束を 1 つと分かる batch を添える。当てるときには見ない", async () => {
  const store = new Map();
  const db = { collection: (c) => ({ doc: (id) => ({ set: async (d) => store.set(`${c}/${id}`, d) }) }) };
  const ops = Array.from({ length: 1500 }, (_, i) => ({ op: "set", at: ["items", { id: `p${i}` }, "memo"], from: null, to: "あ".repeat(100) }));
  const out = await queue(db, "user/items.json", ops, new Date("2026-11-07T01:00:00Z"), "base", { kind: "bulk", counts: { add: 1, upd: 2 } });
  assert.ok(out.length >= 2);
  for (const b of out) { assert.equal(b.kind, "bulk"); assert.equal(b.batch, "base"); assert.deepEqual(b.counts, { add: 1, upd: 2 }); assert.equal(checkBundle(b), null); }
  const one = await queue(db, "user/items.json", ops.slice(0, 1), new Date("2026-11-07T01:00:00Z"), "solo");
  assert.ok(!("kind" in one[0]) && !("batch" in one[0]), "meta が無ければ何も足さない");
  const r = overlay({ "user/items.json": { items: [{ id: "p0" }] } }, [{ ...one[0], kind: "bulk", batch: "solo" }]);
  assert.equal(r.pending.length, 1); assert.equal(r.data["user/items.json"].items[0].memo, "あ".repeat(100));
});

test("apply-changes.mjs：当てる、2 回目は noop、食い違いは失敗で終了コード 1、字下げを保つ", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb-"));
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(path.join(repo, "user"), { recursive: true }); fs.mkdirSync(path.join(repo, "scripts")); fs.mkdirSync(path.join(repo, "src/lib"), { recursive: true });
  fs.copyFileSync(new URL("../scripts/apply-changes.mjs", import.meta.url), path.join(repo, "scripts/apply-changes.mjs"));
  fs.copyFileSync(new URL("../src/lib/writeback.js", import.meta.url), path.join(repo, "src/lib/writeback.js"));
  fs.writeFileSync(path.join(repo, "package.json"), '{"type":"module"}');
  const db = path.join(repo, "user/items.json");
  fs.writeFileSync(db, JSON.stringify(base(), null, 1) + "\n");
  const b = (id, ops, at) => { const f = path.join(tmp, `${id}.json`); fs.writeFileSync(f, JSON.stringify({ id, created_at: at, file: "user/items.json", ops, error: null })); return f; };
  const ok = b("ok", [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 10, to: 11 }], "2026-11-07T01:00:00Z");
  const bad = b("bad", [{ op: "set", at: ["items", { id: "p2" }, "level"], from: 1, to: 2 }], "2026-11-07T02:00:00Z");
  const run = (...a) => { try { return { code: 0, out: execFileSync("node", ["scripts/apply-changes.mjs", ...a], { cwd: repo, encoding: "utf8" }) }; } catch (e) { return { code: e.status, out: e.stdout }; } };
  const r1 = run(bad, ok);
  assert.equal(r1.code, 1);
  const lines = r1.out.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => [l.id, l.result]), [["ok", "applied"], ["bad", "failed"]]);
  const text = fs.readFileSync(db, "utf8");
  assert.ok(text.startsWith('{\n "items"') && text.endsWith("\n")); assert.equal(JSON.parse(text).items[0].level, 11);
  const r2 = run(ok);
  assert.equal(r2.code, 0); assert.equal(JSON.parse(r2.out).result, "noop");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(repo, "user/applied-changes.json"), "utf8")).ids, ["ok"]);
  // 控えにある束は、正本が後で変わっていても当て直さない（予定のタスクが消す前に止まった場合）
  const later = b("later", [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 11, to: 15 }], "2026-11-07T03:00:00Z");
  assert.equal(JSON.parse(run(later).out).result, "applied");
  const again = run(ok, later).out.trim().split("\n").map((l) => JSON.parse(l).result);
  assert.deepEqual(again, ["noop", "noop"]);
  // --check は書かずに、写しの上で順に当てる（後の束は前の束を前提にしてよい）
  const c1 = b("c1", [{ op: "set", at: ["items", { id: "p2" }, "level"], from: 20, to: 25 }], "2026-11-07T04:00:00Z");
  const c2 = b("c2", [{ op: "set", at: ["items", { id: "p2" }, "level"], from: 25, to: 26 }], "2026-11-07T05:00:00Z");
  const r3 = run("--check", c2, c1).out.trim().split("\n").map((l) => JSON.parse(l).result);
  assert.deepEqual(r3, ["applied", "applied"]); assert.equal(JSON.parse(fs.readFileSync(db, "utf8")).items[1].level, 20);
});

test("remove は配列から要素を除き、もう無ければ何もしない。from は照らし合わせない", () => {
  const ops = [{ op: "remove", at: ["items", { id: "p1" }], from: { id: "p1", name: "あか", level: 9 } }];
  const r = applyOps(base(), ops);
  assert.deepEqual(r.errors, []); assert.equal(r.applied, 1); assert.deepEqual(r.doc.items.map((p) => p.id), ["p2"]);
  const again = applyOps(r.doc, ops);
  assert.equal(again.applied, 0); assert.equal(again.noop, 1); assert.deepEqual(again.errors, []);
  // 1 つの束に複数の remove（op としては受ける。ページは 1 体ずつ書く）
  const both = applyOps(base(), [{ op: "remove", at: ["items", { id: "p1" }] }, { op: "remove", at: ["items", { id: "p2" }] }]);
  assert.equal(both.applied, 2); assert.equal(both.doc.items.length, 0);
  // 足した束の後に消す束（反映待ちの新規を消す）
  const f = "user/items.json";
  const add = { id: "a", created_at: "2026-11-09T01:00:00Z", file: f, ops: [{ op: "add", at: ["items"], value: { id: "n1", name: "あ" } }], error: null };
  const rm = { id: "b", created_at: "2026-11-09T02:00:00Z", file: f, ops: [{ op: "remove", at: ["items", { id: "n1" }], from: { id: "n1", name: "あ" } }], error: null };
  const o = overlay({ [f]: base() }, [rm, add]);
  assert.deepEqual(o.pending.map((b) => b.id), ["a", "b"]); assert.equal(o.data[f].items.length, 2);
  // 形の誤り：at の最後が要素の選び方でない、場所が配列でない
  assert.match(applyOps(base(), [{ op: "remove", at: ["items"] }]).errors[0], /形の誤り/);
  assert.match(applyOps(base(), [{ op: "remove", at: ["nothing", { id: "p1" }] }]).errors[0], /配列でない/);
});

test("apply-changes.mjs：食い違った op だけ落として残りを当て（partial）、落とした op を出力と dropped-changes.json に残す", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb-"));
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(path.join(repo, "user"), { recursive: true }); fs.mkdirSync(path.join(repo, "scripts")); fs.mkdirSync(path.join(repo, "src/lib"), { recursive: true });
  fs.copyFileSync(new URL("../scripts/apply-changes.mjs", import.meta.url), path.join(repo, "scripts/apply-changes.mjs"));
  fs.copyFileSync(new URL("../src/lib/writeback.js", import.meta.url), path.join(repo, "src/lib/writeback.js"));
  fs.writeFileSync(path.join(repo, "package.json"), '{"type":"module"}');
  const db = path.join(repo, "user/items.json"), drops = path.join(repo, "user/dropped-changes.json");
  fs.writeFileSync(db, JSON.stringify(base(), null, 1) + "\n");
  const b = (id, ops, at, extra = {}) => { const f = path.join(tmp, `${id}.json`); fs.writeFileSync(f, JSON.stringify({ id, created_at: at, file: "user/items.json", ops, error: null, ...extra })); return f; };
  const run = (...a) => { try { return { code: 0, out: execFileSync("node", ["scripts/apply-changes.mjs", ...a], { cwd: repo, encoding: "utf8" }) }; } catch (e) { return { code: e.status, out: e.stdout }; } };
  const lines = (r) => r.out.trim().split("\n").map((l) => JSON.parse(l));
  const bulk = b("bulk", [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 10, to: 11 }, { op: "set", at: ["items", { id: "p2" }, "level"], from: 19, to: 21 },
    { op: "add", at: ["items"], value: { id: "n1", name: "あたらしい" } }], "2026-11-07T01:00:00Z", { kind: "bulk" });
  const none = b("none", [{ op: "set", at: ["items", { id: "p2" }, "name"], from: "x", to: "y" }], "2026-11-07T02:00:00Z");
  const broken = path.join(tmp, "broken.json"); fs.writeFileSync(broken, JSON.stringify({ id: "broken", file: "../x.json", ops: [] }));
  // --check は書かない（dropped-changes.json も作らない）
  const c = run("--check", bulk);
  assert.equal(c.code, 1); assert.equal(lines(c)[0].result, "partial"); assert.ok(!fs.existsSync(drops)); assert.equal(JSON.parse(fs.readFileSync(db, "utf8")).items[0].level, 10);
  const r = run(none, bulk, broken);
  assert.equal(r.code, 1);
  const out = Object.fromEntries(lines(r).map((l) => [l.id, l]));
  assert.equal(out.bulk.result, "partial"); assert.equal(out.bulk.applied, 2); assert.equal(out.bulk.dropped.length, 1);
  assert.equal(out.bulk.dropped[0].i, 1); assert.deepEqual(out.bulk.dropped[0].op.at, ["items", { id: "p2" }, "level"]); assert.match(out.bulk.error, /食い違い/);
  assert.equal(out.none.result, "failed"); assert.equal(out.none.dropped.length, 1);
  assert.equal(out.broken.result, "failed"); assert.match(out.broken.error, /形の誤り/);
  const now = JSON.parse(fs.readFileSync(db, "utf8"));
  assert.equal(now.items[0].level, 11); assert.equal(now.items[1].level, 20); assert.equal(now.items.length, 3);
  // 控え：partial は入る（2 回目は noop）、failed は入らない
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(repo, "user/applied-changes.json"), "utf8")).ids, ["bulk"]);
  // 落とした op の記録：partial は落とした op、failed は落とした op か束の写し
  const log = JSON.parse(fs.readFileSync(drops, "utf8"));
  assert.deepEqual(log.bundles.map((x) => [x.id, x.result]).sort(), [["broken", "failed"], ["bulk", "partial"], ["none", "failed"]]);
  assert.equal(log.bundles.find((x) => x.id === "bulk").dropped.length, 1); assert.ok(log.bundles[0].dropped_at);
  assert.deepEqual(log.bundles.find((x) => x.id === "broken").bundle.ops, []);
  // 2 回目：bulk は控えで noop、none は同じ id を 2 度記録しない
  const r2 = run(bulk, none);
  assert.deepEqual(lines(r2).map((l) => l.result), ["noop", "failed"]);
  assert.equal(JSON.parse(fs.readFileSync(drops, "utf8")).bundles.length, 3);
});

test("apply-changes.mjs：remove の束を正本に当てる", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb-"));
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(path.join(repo, "user"), { recursive: true }); fs.mkdirSync(path.join(repo, "scripts")); fs.mkdirSync(path.join(repo, "src/lib"), { recursive: true });
  fs.copyFileSync(new URL("../scripts/apply-changes.mjs", import.meta.url), path.join(repo, "scripts/apply-changes.mjs"));
  fs.copyFileSync(new URL("../src/lib/writeback.js", import.meta.url), path.join(repo, "src/lib/writeback.js"));
  fs.writeFileSync(path.join(repo, "package.json"), '{"type":"module"}');
  const db = path.join(repo, "user/items.json");
  fs.writeFileSync(db, JSON.stringify(base(), null, 1) + "\n");
  const f = path.join(tmp, "rm.json");
  fs.writeFileSync(f, JSON.stringify({ id: "rm", created_at: "2026-11-09T01:00:00Z", file: "user/items.json", ops: [{ op: "remove", at: ["items", { id: "p2" }], from: base().items[1] }], error: null }));
  const out = JSON.parse(execFileSync("node", ["scripts/apply-changes.mjs", f], { cwd: repo, encoding: "utf8" }));
  assert.equal(out.result, "applied");
  assert.deepEqual(JSON.parse(fs.readFileSync(db, "utf8")).items.map((p) => p.id), ["p1"]);
});

test("writeback.json（手順書の差し込み部分）が、apps.json と package.json と食い違わない", () => {
  const read = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
  const cfg = read("writeback.json"), apps = read("apps.json"), pkg = read("package.json");
  assert.ok(cfg.db in apps, "db は apps.json のアプリ（公開した後は、その url の DB を読む）");
  assert.ok(cfg.apps.length && cfg.apps.every((a) => a in apps), "apps は apps.json のキー");
  for (const k of ["prepare", "verify", "commit"]) assert.ok(Array.isArray(cfg[k]), `${k} は配列`);
  assert.ok(cfg.commit.every((p) => !p.startsWith("/") && !p.includes("..")), "commit は repository の中のパス");
  for (const c of [...cfg.prepare, ...cfg.verify]) for (const m of c.matchAll(/npm run ([\w:-]+)/g)) assert.ok(m[1] in pkg.scripts, `npm run ${m[1]} が package.json に無い`);
});

// 確かめか push で止まった束は retry（重ねて、次の朝に当て直す）。error は本当に当てられない束だけ（重ねず、当てない）
test("retry の束は重ねて反映待ちにし、error の束は重ねない。前の版が error に書いた「確かめの失敗」「push の失敗」は retry とみる", () => {
  const f = "user/items.json";
  const mk = (id, at, ops, extra) => ({ id, created_at: at, file: f, ops, error: null, ...extra });
  const a = mk("a", "2026-11-07T01:00:00Z", [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 10, to: 20 }], { retry: "確かめの失敗：npm run health：x" });
  const old = mk("old", "2026-11-07T02:00:00Z", [{ op: "add", at: ["items"], value: { id: "n1" } }], { error: "push の失敗" });
  const hard = mk("hard", "2026-11-07T03:00:00Z", [{ op: "set", at: ["items", { id: "p2" }, "level"], from: 20, to: 30 }], { error: "形の誤り：x" });
  // 重ねた level 20 を元に直した束（retry の束を隠すと level 10 が出て from=10 の束ができ、翌朝 retry の束が当たって食い違いで落ちる）
  const b = mk("b", "2026-11-07T04:00:00Z", [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 20, to: 25 }], {});
  const r = overlay({ [f]: base() }, [b, hard, old, a]);
  assert.equal(r.data[f].items[0].level, 25); assert.equal(r.data[f].items[1].level, 20); assert.ok(r.data[f].items.some((p) => p.id === "n1"));
  assert.deepEqual(r.pending.map((x) => x.id), ["a", "old", "b"]); assert.deepEqual(r.failed.map((x) => x.id), ["hard"]);
  assert.equal(bundleError(a), null); assert.equal(bundleError(old), null); assert.equal(bundleError(hard), "形の誤り：x");
  assert.match(bundleRetry(a), /確かめの失敗/); assert.equal(bundleRetry(old), "push の失敗"); assert.equal(bundleRetry(hard), null); assert.equal(bundleRetry(b), null);
});

test("apply-changes.mjs：retry の束は当て直し、error の束は当てずに failed にして落とした記録に残す（ページと同じ決まり）", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb-"));
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(path.join(repo, "user"), { recursive: true }); fs.mkdirSync(path.join(repo, "scripts")); fs.mkdirSync(path.join(repo, "src/lib"), { recursive: true });
  fs.copyFileSync(new URL("../scripts/apply-changes.mjs", import.meta.url), path.join(repo, "scripts/apply-changes.mjs"));
  fs.copyFileSync(new URL("../src/lib/writeback.js", import.meta.url), path.join(repo, "src/lib/writeback.js"));
  fs.writeFileSync(path.join(repo, "package.json"), '{"type":"module"}');
  const db = path.join(repo, "user/items.json");
  fs.writeFileSync(db, JSON.stringify(base(), null, 1) + "\n");
  const b = (id, ops, at, extra) => { const f = path.join(tmp, `${id}.json`); fs.writeFileSync(f, JSON.stringify({ id, created_at: at, file: "user/items.json", ops, error: null, ...extra })); return f; };
  const retry = b("retry", [{ op: "set", at: ["items", { id: "p1" }, "level"], from: 10, to: 20 }], "2026-11-07T01:00:00Z", { retry: "push の失敗" });
  const legacy = b("legacy", [{ op: "add", at: ["items"], value: { id: "n1" } }], "2026-11-07T02:00:00Z", { error: "確かめの失敗：npm run health：x" });
  const hard = b("hard", [{ op: "set", at: ["items", { id: "p2" }, "level"], from: 20, to: 30 }], "2026-11-07T03:00:00Z", { error: "形の誤り：x" });
  let out; try { out = execFileSync("node", ["scripts/apply-changes.mjs", hard, legacy, retry], { cwd: repo, encoding: "utf8" }); } catch (e) { assert.equal(e.status, 1); out = e.stdout; }
  const res = Object.fromEntries(out.trim().split("\n").map((l) => JSON.parse(l)).map((l) => [l.id, l]));
  assert.equal(res.retry.result, "applied"); assert.equal(res.legacy.result, "applied"); assert.equal(res.hard.result, "failed"); assert.equal(res.hard.error, "形の誤り：x");
  const now = JSON.parse(fs.readFileSync(db, "utf8"));
  assert.equal(now.items[0].level, 20); assert.equal(now.items[1].level, 20); assert.equal(now.items.length, 3);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(repo, "user/dropped-changes.json"), "utf8")).bundles.map((x) => x.id), ["hard"]);
});

// 分けて書いた束の押し直しで、分け方が変わっても古い分け目を残さない。書きかけで止まったら、書いた分け目を消す
test("queue：途中で失敗したら書いた分け目を消し、押し直しで今回書かなかった同じ base の分け目を消す", async () => {
  const store = new Map();
  let fail = false;
  const db = { collection: () => ({ doc: (id) => ({ set: async (d) => { if (fail && id.endsWith("-02")) throw new Error("書けない"); store.set(id, d); }, delete: async () => { store.delete(id); }, get: async () => ({ exists: store.has(id) }) }),
    get: async () => ({ docs: [...store.entries()].map(([id, v]) => ({ id, data: () => v })) }) }) };
  const f = "user/items.json";
  const ops = Array.from({ length: 1500 }, (_, i) => ({ op: "set", at: ["items", { id: `p${i}` }, "memo"], from: null, to: "あ".repeat(100) }));
  store.set("OTHER", { id: "OTHER" }); store.set("BASEX-01", { id: "BASEX-01" });
  fail = true;
  await assert.rejects(queue(db, f, ops, new Date("2026-11-07T01:00:00Z"), "BASE"));
  assert.deepEqual([...store.keys()].sort(), ["BASEX-01", "OTHER"], "書きかけの BASE-01 を残さない");
  fail = false;
  const big = await queue(db, f, ops, new Date("2026-11-07T01:00:00Z"), "BASE");
  assert.ok(big.length >= 2 && store.has("BASE-01") && store.has("BASE-02"));
  // 何体かを外して押し直すと 1 つに収まる：id は BASE になり、BASE-01、BASE-02 は消える
  const one = await queue(db, f, ops.slice(0, 10), new Date("2026-11-07T01:00:00Z"), "BASE");
  assert.deepEqual(one.map((b) => b.id), ["BASE"]);
  assert.deepEqual([...store.keys()].sort(), ["BASE", "BASEX-01", "OTHER"]);
  // 逆に、1 つから分ける形に戻っても BASE は消える
  await queue(db, f, ops, new Date("2026-11-07T01:00:00Z"), "BASE");
  assert.ok(!store.has("BASE") && store.has("BASE-01") && store.has("OTHER") && store.has("BASEX-01"));
  // 取り消しの前に、束がまだ DB にあるかを見る
  assert.equal(await queued(db, "BASE-01"), true); assert.equal(await queued(db, "BASE"), false);
  assert.equal(await queued({ collection: () => ({ doc: () => ({ get: async () => { throw new Error("x"); } }) }) }, "a"), null);
});

// 架空の 300 体と、たまった束 m 件（お試しモードでは、リポジトリに移すまで束が DB に残る）
const many = (n = 300, m = 3000) => {
  const doc = { pokemon: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nickname: `n${i}`, level: 10, subskills: [{ name: "A", level: 10 }], memo: "x".repeat(400) })) };
  const lv = new Map(), gone = new Set(), bundles = [];
  for (let k = 0; k < m; k++) {
    const t = new Date(Date.UTC(2026, 9, 1) + k * 60000).toISOString(), id = `b${String(k).padStart(5, "0")}`;
    if (k % 50 === 7) { bundles.push({ id, created_at: t, file: "user/my-pokemon.json", ops: [{ op: "add", at: ["pokemon"], value: { id: `q${k}`, nickname: `新${k}`, level: 1 } }], error: null }); continue; }
    if (k % 97 === 3 && !gone.has(`p${k % n}`)) { gone.add(`p${k % n}`); bundles.push({ id, created_at: t, file: "user/my-pokemon.json", ops: [{ op: "remove", at: ["pokemon", { id: `p${k % n}` }], from: {} }], error: null }); continue; }
    let j = (k * 7) % n;
    while (gone.has(`p${j}`)) j = (j + 1) % n;
    const p = `p${j}`, from = lv.get(p) ?? 10;
    lv.set(p, from + 1);
    bundles.push({ id, created_at: t, file: "user/my-pokemon.json", ops: [{ op: "set", at: ["pokemon", { id: p }, "level"], from, to: from + 1 }], error: null });
  }
  return { doc, bundles };
};

test("overlay は束が 3,000 件たまっても速く、渡した正本を書き換えない。束を 1 つずつ当てた結果と同じになる", () => {
  const { doc, bundles } = many();
  const before = JSON.stringify(doc), t0 = performance.now();
  const r = overlay({ "user/my-pokemon.json": doc }, bundles);
  const ms = performance.now() - t0;
  assert.ok(ms < 500, `重ねるのに ${Math.round(ms)}ms かかった`);
  assert.equal(JSON.stringify(doc), before, "渡した正本は変えない");
  let seq = doc;
  for (const b of order(bundles)) seq = applyOps(seq, b.ops).doc;
  assert.deepEqual(r.data["user/my-pokemon.json"], seq);
  assert.equal(r.failed.length, 0);
});

test("pending：DB が全部を読めなかった答え（fromCache）は、欠けた束で描かないよう投げる", async () => {
  const db = (fromCache) => ({ collection: () => ({ get: async () => ({ metadata: { fromCache }, docs: [{ data: () => ({ id: "a" }) }] }) }) });
  assert.equal((await pending(db(false))).length, 1);
  await assert.rejects(pending(db(true)));
});

test("fold：古い束を順を変えずに詰め直し、重ねた結果は同じ。新しい束、誤りの束は残す。256KiB を超えない。消し切れなかった元の束は重ねない", () => {
  const { doc, bundles } = many(300, 3000);
  const cut = bundles[2500].created_at;
  bundles.push({ id: "bad", created_at: bundles[10].created_at, file: "user/my-pokemon.json", ops: [{ op: "set", at: ["pokemon", { id: "p1" }, "memo"], from: "x", to: "y" }], error: "形の誤り：試し" });
  const { folds, gone } = fold(bundles, cut);
  assert.ok(folds.length > 0 && folds.length < 50, `畳んだ束 ${folds.length}`);
  for (const f of folds) assert.ok(new TextEncoder().encode(JSON.stringify(f)).length <= 256 * 1024 - 4096);
  assert.equal(gone.length, 2500, "誤りの束と、cutoff より後の束は残す");
  assert.ok(!gone.includes("bad") && !gone.includes(bundles[2500].id));
  const left = bundles.filter((b) => !gone.includes(b.id));
  const want = overlay({ "user/my-pokemon.json": doc }, bundles).data["user/my-pokemon.json"];
  assert.deepEqual(overlay({ "user/my-pokemon.json": doc }, [...folds, ...left]).data["user/my-pokemon.json"], want);
  // 畳んだ束を書いた後、元の束を消す前に止まった：元の束が残っていても 2 回は重ねず、失敗も出ない
  const both = overlay({ "user/my-pokemon.json": doc }, [...folds, ...bundles]);
  assert.deepEqual(both.data["user/my-pokemon.json"], want);
  assert.equal(both.failed.length, 1, "誤りの束だけ");
  // 畳んだ束をもう一度畳んでも同じ
  const again = fold([...folds, ...left], new Date(Date.UTC(2030, 0, 1)).toISOString());
  const left2 = [...folds, ...left].filter((b) => !again.gone.includes(b.id));
  assert.deepEqual(overlay({ "user/my-pokemon.json": doc }, [...again.folds, ...left2]).data["user/my-pokemon.json"], want);
  // 元の束を消し切れずに開き直した：消し残しをもう一度畳まず（畳むと同じ変更が 2 つの束に入る）、消すだけにする
  const rest = bundles.filter((b) => gone.includes(b.id)).slice(300);
  const re = fold([...folds, ...rest, ...left], new Date(Date.UTC(2030, 0, 1)).toISOString());
  const nops = (xs) => xs.reduce((n, b) => n + (b.error ? 0 : b.ops.length), 0);
  assert.equal(nops(re.folds), nops([...folds, ...left].filter((b) => re.gone.includes(b.id))), "消し残しの変更を畳んだ束に 2 回入れない");
  const left3 = [...folds, ...rest, ...left].filter((b) => !re.gone.includes(b.id));
  const r3 = overlay({ "user/my-pokemon.json": doc }, [...re.folds, ...left3]);
  assert.deepEqual(r3.data["user/my-pokemon.json"], want);
  assert.equal(r3.failed.length, 1, "誤りの束だけ");
  assert.deepEqual(fold(bundles.slice(0, 1), cut).folds, [], "1 つでは畳まない");
  // 残す束（一括登録）の前後は 1 つに詰めない：前の束が後ろへ回ると、同じ個体の値の順が入れ替わる
  const d = { pokemon: [{ id: "a", level: 1 }] }, at = (m) => new Date(Date.UTC(2026, 9, 1, 0, m)).toISOString();
  const seq = [
    { id: "x1", created_at: at(1), file: "user/my-pokemon.json", ops: [{ op: "set", at: ["pokemon", { id: "a" }, "level"], from: 1, to: 2 }], error: null },
    { id: "x2", created_at: at(2), file: "user/my-pokemon.json", ops: [{ op: "set", at: ["pokemon", { id: "a" }, "level"], from: 2, to: 3 }], error: null },
    { id: "k", created_at: at(3), file: "user/my-pokemon.json", kind: "bulk", ops: [{ op: "set", at: ["pokemon", { id: "a" }, "level"], from: 3, to: 9 }], error: null },
    { id: "x3", created_at: at(4), file: "user/my-pokemon.json", ops: [{ op: "set", at: ["pokemon", { id: "a" }, "level"], from: 9, to: 10 }], error: null },
    { id: "x4", created_at: at(5), file: "user/my-pokemon.json", ops: [{ op: "set", at: ["pokemon", { id: "a" }, "level"], from: 10, to: 11 }], error: null },
  ];
  const fk = fold(seq, at(9), { keep: (b) => b.kind === "bulk" });
  assert.deepEqual(fk.folds.map((f) => f.folded), [["x1", "x2"], ["x3", "x4"]]);
  const r2 = overlay({ "user/my-pokemon.json": d }, [...fk.folds, ...seq.filter((b) => !fk.gone.includes(b.id))]);
  assert.equal(r2.data["user/my-pokemon.json"].pokemon[0].level, 11); assert.equal(r2.failed.length, 0);
});

test("apply-changes.mjs：畳んだ束を当てると元の束の id も控えに入り、残っていた元の束は当てない", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb-"));
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(path.join(repo, "user"), { recursive: true }); fs.mkdirSync(path.join(repo, "scripts")); fs.mkdirSync(path.join(repo, "src/lib"), { recursive: true });
  fs.copyFileSync(new URL("../scripts/apply-changes.mjs", import.meta.url), path.join(repo, "scripts/apply-changes.mjs"));
  fs.copyFileSync(new URL("../src/lib/writeback.js", import.meta.url), path.join(repo, "src/lib/writeback.js"));
  fs.writeFileSync(path.join(repo, "package.json"), '{"type":"module"}');
  const { doc, bundles } = many(30, 200);
  fs.writeFileSync(path.join(repo, "user/my-pokemon.json"), JSON.stringify(doc, null, 1) + "\n");
  const { folds, gone } = fold(bundles, bundles[150].created_at);
  const files = [...folds, ...bundles].map((b) => { const f = path.join(tmp, `${b.id}.json`); fs.writeFileSync(f, JSON.stringify(b)); return f; });
  const out = execFileSync("node", ["scripts/apply-changes.mjs", ...files], { cwd: repo, encoding: "utf8" }).trim().split("\n").map((l) => JSON.parse(l));
  assert.ok(out.every((l) => l.result !== "failed" && l.result !== "partial"));
  const want = overlay({ "user/my-pokemon.json": doc }, bundles).data["user/my-pokemon.json"];
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(repo, "user/my-pokemon.json"), "utf8")), want);
  const ids = JSON.parse(fs.readFileSync(path.join(repo, "user/applied-changes.json"), "utf8")).ids;
  for (const id of gone) assert.ok(ids.includes(id));
});

// 一括更新の読み取りの判断（src/lib/intake/batch.js）の試し：node --test test/intake-batch.test.mjs（npm run test:intake）
//  断られたときの待ち方、接続が切れた組の戻し方、記録を DB の 1 文書（256KiB）に収める分け方と戻し方（2026-11-21 backlog 07 の 9）
import test from "node:test";
import assert from "node:assert/strict";
import { afterBatch, rlWait, RL_MAX, splitLog, partDoc, joinParts, LOG_MAX } from "../src/lib/intake/batch.js";

const DOC_MAX = 256 * 1024;
const bytes = (x) => new TextEncoder().encode(JSON.stringify(x)).length;

test("読めた組：並べて送るのに戻し、断られた回数を 0 にする", () => {
  assert.deepEqual(afterBatch({ rl: 2, solo: true }, { state: "done" }), { rl: 0, solo: false, act: null, wait: 0 });
});

test("断られた組：30、60、120、240 秒と待ちを延ばして列の頭に戻し、5 回続けて断られたら止める", () => {
  let st = { rl: 0, solo: false };
  const waits = [];
  for (let i = 0; i < RL_MAX; i++) {
    const r = afterBatch(st, { state: "fail", code: "rate_limited", tries: i + 1 });
    assert.equal(r.act, "head"); assert.equal(r.solo, true);
    waits.push(r.wait); st = r;
  }
  assert.deepEqual(waits, [30, 60, 120, 240]);
  assert.equal(rlWait(1), 30);
  const last = afterBatch(st, { state: "fail", code: "rate_limited", tries: 5 });
  assert.equal(last.act, "stop"); assert.equal(last.rl, RL_MAX + 1);
});

test("断られた後に 1 組読めたら、次に断られたときの待ちは 30 秒から", () => {
  let st = afterBatch({ rl: 0 }, { state: "fail", code: "rate_limited" });
  st = afterBatch(st, { state: "fail", code: "rate_limited" });
  assert.equal(st.wait, 60);
  st = afterBatch(st, { state: "done" });
  assert.equal(afterBatch(st, { state: "fail", code: "rate_limited" }).wait, 30);
});

test("接続が切れた組は 1 回だけ列の後ろに戻し、2 回目は読めないままにする。失敗の後は 1 組ずつ送る", () => {
  assert.deepEqual(afterBatch({ rl: 0, solo: false }, { state: "fail", code: "upstream_error", tries: 1 }), { rl: 0, solo: true, act: "tail", wait: 0 });
  assert.deepEqual(afterBatch({ rl: 0, solo: true }, { state: "fail", code: "upstream_error", tries: 2 }), { rl: 0, solo: true, act: null, wait: 0 });
});

test("呼べない（stopAll）は、断られた数によらず止める。ほかの失敗は止めずに読めないまま", () => {
  assert.equal(afterBatch({ rl: 0 }, { state: "fail", code: "not_granted", stopAll: true }).act, "stop");
  assert.equal(afterBatch({ rl: 0 }, { state: "fail", code: "error", tries: 1 }).act, null);
});

// 読み取りの記録の形（47-bulk.js の buLog と同じ欄）。画面 n 個、1 画面はおよそ 1KB
const screen = (i) => ({ t: i * 0.5, nickname: `なまえ${i}`, level: 10 + (i % 50), candy: i % 3 ? 120 : null, sp: 1000 + i, subskills: i % 2 ? ["おてつだいスピードM", "食材確率アップS", "スキル確率アップM"] : null, ingredients: [["あじわいキノコ", 2], ["とくせんエッグ", 5], ["ほっこりポテト", 7]], carry_text: "15個", help_text: "34分28秒ごと", note: "x".repeat(700) });
const log = (n) => ({ at: "2026-11-21T00:00:00.000Z", ua: "test", src: "video", frames: Array.from({ length: n * 3 }, (_, i) => i / 10), groups: Array.from({ length: n }, (_, i) => ({ a: i, b: i + 1 })), trace: Array.from({ length: 200 }, (_, i) => ({ t: i, m: "読み取りの組を送った" })), reads: Array.from({ length: n / 8 }, (_, i) => ({ i, sent: i, end: i + 30 })), screens: Array.from({ length: n }, (_, i) => screen(i)) });

test("小さい記録は、そのまま 1 文書", () => {
  const d = log(40), { doc, parts } = splitLog(d);
  assert.deepEqual(parts, []); assert.deepEqual(doc, d);
});

test("少し大きい記録は、調べるための欄（組、時刻の記録、絵の時刻）から外し、画面の中身は残す", () => {
  const d = log(200); d.frames = Array.from({ length: 30000 }, (_, i) => i / 10);
  assert.ok(bytes(d) > LOG_MAX);
  const { doc, parts } = splitLog(d);
  assert.deepEqual(parts, []);
  assert.equal(doc.screens.length, 200); assert.deepEqual(doc.screens[5], d.screens[5]);
  assert.ok(!("frames" in doc)); assert.ok(bytes(doc) <= LOG_MAX);
});

test("長い動画の記録は、画面の中身を分けた文書に移し、どの文書も 256KiB に収まる。戻すと元の画面の並びになる", () => {
  const d = log(1200), { doc, parts } = splitLog(d);
  assert.ok(parts.length >= 2, `分けた数 ${parts.length}`);
  assert.equal(doc.parts, parts.length);
  assert.ok(bytes(doc) <= DOC_MAX, `記録 ${bytes(doc)}`);
  const ps = parts.map((_, k) => partDoc(doc, parts, k));
  for (const p of ps) assert.ok(bytes(p) <= DOC_MAX, `分けた文書 ${bytes(p)}`);
  assert.deepEqual(ps.map((p) => [p.part, p.of]), parts.map((_, k) => [k + 1, parts.length]));
  // 要約の画面は、時刻、名前、Lv、上と下のどちらの画面か
  assert.deepEqual(doc.screens[1], { t: 0.5, nickname: "なまえ1", level: 11, top: true, bottom: true });
  assert.deepEqual(joinParts(doc, ps).screens, d.screens);
});

test("分けた文書が 1 つでも欠けるか、別の回のものなら戻さない", () => {
  const { doc, parts } = splitLog(log(1200)), ps = parts.map((_, k) => partDoc(doc, parts, k));
  assert.equal(joinParts(doc, [...ps.slice(0, -1), null]), doc);
  assert.equal(joinParts(doc, ps.map((p, k) => (k ? p : { ...p, at: "2026-11-20T00:00:00.000Z" }))), doc);
  assert.equal(joinParts(doc, ps.slice(1)), doc);
  assert.equal(joinParts({ at: "x", screens: [] }, []).screens.length, 0);
});

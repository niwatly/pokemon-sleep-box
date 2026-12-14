// 一括更新の進みに出す基盤の状態（src/lib/intake/status.js）の試し：node --test test/intake-status.test.mjs（npm run test:intake）
//  基盤（Claude、ほかの基盤の差し込み）の状態を共通の形で受け取り、人の手が要るものを先に、決まった文で出す
import test from "node:test";
import assert from "node:assert/strict";
import { lineOf, linesOf, fromClaudeCode, EVENT } from "../src/lib/intake/status.js";

test("知らせの出来事の名前は 1 つに決まっている", () => { assert.equal(EVENT, "box-infra"); });

test("人の手が要る状態：チャットに送る文と、コピーする文を出す", () => {
  const l = lineOf({ what: "read", who: "Muse", kind: "ask", copy: "ボックスの読み取りを読んで", n: 3 });
  assert.equal(l.tone, "act"); assert.equal(l.copy, "ボックスの読み取りを読んで");
  assert.equal(l.text, "Muse のチャットに「ボックスの読み取りを読んで」と送ってください（待ち 3 組）");
});

test("やり直し：何が通らなかったか、何回目か、基盤の言葉を出す", () => {
  assert.equal(lineOf({ what: "save", who: "Muse", kind: "retry", n: 2, max: 4, reason: "結果を確かめられませんでした" }).text,
    "Muse で途中の保存が通らなかったので、やり直しています（2 / 4 回目）。結果を確かめられませんでした");
});

test("断られた：残りの秒を出し、期限が過ぎたら出さない", () => {
  const s = { what: "read", who: "Claude", kind: "refused", until: 30_000 };
  assert.match(lineOf(s, 0).text, /30 秒待ってから続けます/);
  assert.deepEqual(linesOf([s], 30_000), []);
});

test("途中の保存の失敗：閉じると最初からになることを添える", () => {
  assert.match(lineOf({ what: "save", who: "Muse", kind: "failed" }).text, /閉じると最初からになります$/);
  assert.doesNotMatch(lineOf({ what: "read", who: "Claude", kind: "failed" }).text, /閉じると/);
});

test("並べる順：人の手が要るものを先に、待っているだけのものを後に", () => {
  const m = new Map([["a", { kind: "wait", what: "read" }], ["b", { kind: "failed", what: "save" }], ["c", { kind: "ask", what: "read", copy: "x" }]]);
  assert.deepEqual(linesOf(m).map((l) => l.tone), ["act", "warn", "neutral"]);
});

test("知らない種類は出さない", () => { assert.equal(lineOf({ kind: "huh" }), null); assert.deepEqual(linesOf(null), []); });

test("Claude の失敗の code を共通の状態にする", () => {
  assert.equal(fromClaudeCode("rate_limited", { until: 5 }).kind, "refused");
  assert.equal(fromClaudeCode("upstream_error", { n: 2, max: 2 }).kind, "retry");
  assert.equal(fromClaudeCode("not_granted").kind, "failed");
  assert.equal(fromClaudeCode("other"), null);
});

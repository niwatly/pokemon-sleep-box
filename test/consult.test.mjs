// 会話へ相談を渡す部品（src/lib/consult.js）の試し：node --test test/consult.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { consultId, consultHead, consultText, fallbackUrl, consultPrune, canConsult, consultPrep, consultSend, COLLECTION, TEXT_MAX, Q_MAX } from "../src/lib/consult.js";

test("id は端末の時刻（秒まで）と端末の印", () => {
  assert.equal(consultId(new Date(2026, 11, 10, 2, 31, 8), "ios"), "20261210-023108-ios");
});

test("1 行目は名前、版、文書のパス", () => {
  assert.equal(consultHead("アプリの相談", 1, "20261210-023108-ios"), `[アプリの相談 v1 ${COLLECTION}/20261210-023108-ios]`);
});

test("知らせの文は上限を超えると要約の行を後ろから落とし、1 行目は残す", () => {
  const head = "[相談 v1 consult/x]";
  const long = "あ".repeat(1000); // 3,000 バイト
  const t = consultText(head, ["面：一覧", long, long]);
  assert.ok(new TextEncoder().encode(t).length <= TEXT_MAX);
  assert.deepEqual(t.split("\n"), [head, "面：一覧", long]);
  assert.equal(consultText(head, ["い".repeat(5000)]), head);
});

test("送れないときの URL は文を Q_MAX 文字で切る", () => {
  const u = fallbackUrl("あ".repeat(Q_MAX + 10));
  assert.ok(u.startsWith("https://claude.ai/new?q="));
  assert.equal(decodeURIComponent(u.split("?q=")[1]).length, Q_MAX);
});

test("掃除は 7 日より古いものと、新しい方から 10 を超えるものを返す", () => {
  const now = new Date("2026-12-10T00:00:00Z");
  const docs = Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, at: new Date(now - i * 3600000).toISOString() }));
  docs.push({ id: "old", at: "2026-12-01T00:00:00Z" }, { id: "bad", at: "" });
  assert.deepEqual(consultPrune(docs, now).sort(), ["bad", "d10", "d11", "old"].sort());
});

test("送れるかは canSendToClaude が available のときだけ", async () => {
  assert.equal(await canConsult(null), false);
  assert.equal(await canConsult({ canSendToClaude: async () => "available" }), true);
  assert.equal(await canConsult({ canSendToClaude: async () => "no_session" }), false);
  assert.equal(await canConsult({ canSendToClaude: async () => { throw new Error("x"); } }), false);
});

// 偽の db と comments
function fakeDb(init = {}) {
  const store = new Map(Object.entries(init));
  const doc = (p) => ({ set: async (d) => { store.set(p, d); }, delete: async () => { store.delete(p); } });
  const collection = (c) => ({ get: async () => ({ docs: [...store.keys()].filter((k) => k.startsWith(c + "/")).map((k) => ({ id: k.slice(c.length + 1), data: () => store.get(k) })) }) });
  return { store, doc, collection };
}

test("押し下げで文書を書き、古いものを消し、位置を用意する。押したら待たずに送る", async () => {
  const now = new Date("2026-12-10T00:00:00Z");
  const init = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`${COLLECTION}/d${i}`, { at: new Date(now - (i + 1) * 60000).toISOString() }]));
  init[`${COLLECTION}/old`] = { at: "2026-11-01T00:00:00Z" };
  const db = fakeDb(init);
  const sent = [];
  const comments = { anchorFor: async () => ({ file: "index.html", path: "#a" }), sendToClaude: (x) => { sent.push(x); return Promise.resolve({ threadId: "t" }); } };
  const doc = { id: "20261210-000000-ios", at: now.toISOString() };
  const prep = consultPrep({ db, comments, el: {}, doc, now });
  await Promise.all([prep.write, prep.prune, prep.ready]);
  assert.ok(db.store.has(`${COLLECTION}/${doc.id}`));
  assert.ok(!db.store.has(`${COLLECTION}/old`));
  assert.ok(!db.store.has(`${COLLECTION}/d9`)); // 新しい 1 件と合わせて 10 件に収める
  assert.equal([...db.store.keys()].length, 10);
  await consultSend(comments, prep, "本文");
  assert.deepEqual(sent, [{ anchor: { file: "index.html", path: "#a" }, text: "本文" }]);
});

test("位置が間に合わなければ位置なしで送り、comments が無ければ断る", async () => {
  const sent = [];
  await consultSend({ sendToClaude: (x) => { sent.push(x); return Promise.resolve(); } }, { anchor: null }, "t");
  assert.deepEqual(sent, [{ text: "t" }]);
  await assert.rejects(consultSend(null, null, "t"), { code: "unavailable" });
});

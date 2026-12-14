// ボックス更新の途中から戻す保存の決まり（src/lib/intake/run.js）を、画面なしで試す
import { test } from "node:test";
import assert from "node:assert/strict";
import { RUN_VER, newHead, startView, groupDoc, itemKey, verdictOf, selOf, matchSel, leftGroups } from "../src/lib/intake/run.js";

const head = (o = {}) => ({ ...newHead({ id: "r1", batch: "b1", stamp: "s1", src: "video", seconds: 10, groups: 2, imgs: true, now: new Date(0) }), placed: true, ...o });
const g = (i, state, run = "r1") => ({ run, i, state, tiles: [], screens: [] });

test("保存が無ければ動画を選ぶ画面で、消すものも無い", () => {
  assert.deepEqual(startView(null), { view: "pick", clean: false });
});
test("画像を置き終える前に閉じた回は、選び直しで、置きかけを消す", () => {
  assert.deepEqual(startView(head({ placed: false }), [g(0, "wait"), g(1, "wait")]), { view: "pick", clean: true });
});
test("ボックスに書いた後に閉じた回は、消す続きだけをする", () => {
  assert.deepEqual(startView(head({ written: true }), [g(0, "done"), g(1, "done")]), { view: "pick", clean: true });
});
test("読んでいない組があれば、読み取りの画面から続ける", () => {
  assert.deepEqual(startView(head(), [g(0, "done"), g(1, "wait")]), { view: "read", clean: false });
  assert.deepEqual(startView(head(), [g(0, "run"), g(1, "done")]), { view: "read", clean: false });
});
test("全部読めた、または読めなかった組だけが残った回は、確かめる画面", () => {
  assert.deepEqual(startView(head(), [g(0, "done"), g(1, "done")]), { view: "check", clean: false });
  assert.deepEqual(startView(head(), [g(0, "done"), g(1, "fail")]), { view: "check", clean: false });
});
test("画像を置けなかった回は、読み残しがあれば選び直し、読み終えていれば確かめる画面", () => {
  assert.deepEqual(startView(head({ imgs: false }), [g(0, "done"), g(1, "wait")]), { view: "pick", clean: true });
  assert.deepEqual(startView(head({ imgs: false }), [g(0, "done"), g(1, "done")]), { view: "check", clean: false });
});
test("組の文書が欠けた、ほかの回の文書が混じった、形の版が違う：選び直し", () => {
  assert.deepEqual(startView(head(), [g(0, "done")]), { view: "pick", clean: true });
  assert.deepEqual(startView(head(), [g(0, "done"), null]), { view: "pick", clean: true });
  assert.deepEqual(startView(head(), [g(0, "done"), g(1, "done", "r0")]), { view: "pick", clean: true });
  assert.deepEqual(startView(head({ v: RUN_VER + 1 }), [g(0, "done"), g(1, "done")]), { view: "pick", clean: true });
});
test("組の文書は画面の時刻と札の読みと組の番号だけを持ち、絵を持たない", () => {
  const d = groupDoc("r1", 0, [[{ t: 1.5, pick: { counts: [1] }, blob: {}, pair: 0 }]], [{ id: "a1" }]);
  assert.deepEqual(d, { run: "r1", i: 0, tiles: [{ fr: [{ t: 1.5, pick: { counts: [1] }, pair: 0 }], ref: { id: "a1" } }], state: "wait", screens: [] });
});
test("個体の鍵は名前と上下の画面の時刻、判定は照合の結果", () => {
  assert.equal(itemKey({ nickname: "あ", top_t: 1, bot_t: 30 }), "あ|1|30");
  assert.equal(verdictOf({ isNew: true }), "new");
  assert.equal(verdictOf({ isNew: true, near: { id: "p1" } }), "near:p1");
  assert.equal(verdictOf({ isNew: false, match: { id: "p2" } }), "upd:p2");
  assert.equal(verdictOf({ cands: [{ id: "p3" }, { id: "p1" }] }), "ask:p1,p3");
});
test("勧めのままの行は残さず、変えた所だけを残す", () => {
  const it = { key: "k", verdict: "new" };
  assert.equal(selOf(it, {}), null);
  assert.equal(selOf(it, { chosen: "new" }), null);
  assert.deepEqual(selOf(it, { off: true, kind: "regular", chosen: "p1", skip: new Set(["nature", "level"]) }), { key: "k", verdict: "new", off: true, kind: "regular", chosen: "p1", skip: ["level", "nature"] });
});
test("開き直して判定が変わった行の選択は捨て、同じ行にだけ当てる", () => {
  const items = [{ i: 0, key: "a", verdict: "new" }, { i: 1, key: "b", verdict: "upd:p1" }, { i: 2, key: "c", verdict: "new" }];
  const sels = [{ key: "a", verdict: "new", off: true }, { key: "b", verdict: "upd:p9", off: true }, { key: "z", verdict: "new", off: true }];
  const r = matchSel(items, sels);
  assert.deepEqual(r.apply, [{ i: 0, sel: sels[0] }]);
  assert.equal(r.dropped, 2);
});
test("読み終えていない組の番号", () => {
  assert.deepEqual(leftGroups([g(0, "done"), g(1, "wait"), g(2, "fail"), g(3, "run")]), [1, 3]);
});

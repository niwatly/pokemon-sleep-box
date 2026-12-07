// 計算中の印 html[data-busy] の付け外し（src/lib/busy.js の busyOn、busyOnIfFree、busyOff、busyTake）を試す。
//   node --test test/busy.test.mjs（npm test に入る）
// 決まり（CLAUDE.md「守ること」）：計算が続く間は html[data-busy] を付け、終えたら外す。途中の面を描き直す関数が、後から始めた計算の印を消さない
import { test } from "node:test";
import assert from "node:assert/strict";
import { busyOn, busyOnIfFree, busyOff, busyTake } from "../src/lib/busy.js";

const html = () => ({ dataset: {} }); // dataset だけを持つ偽の html

test("自分が付けた印は、自分が外す", () => {
  const h = html();
  busyOn("save", h); assert.equal(h.dataset.busy, "save");
  assert.equal(busyOff("save", h), true); assert.equal("busy" in h.dataset, false);
});

test("後から別の計算が付けた印は消さない（途中の面を描き直す関数が、後から始めた計算の印を消さない）", () => {
  const h = html();
  busyOn("read", h); busyOn("calc", h); // 読み込みの間に計算が始まった
  assert.equal(busyOff("read", h), true); assert.equal(h.dataset.busy, "calc");
  assert.equal(busyOff("calc", h), true); assert.equal("busy" in h.dataset, false);
  // 先に始めた方が残っている間は、後の方が終えても印は消えない（属性の値 1 つだけを持つ形では、ここで消えていた）
  busyOn("read", h); busyOn("calc", h);
  assert.equal(busyOff("calc", h), true); assert.equal(h.dataset.busy, "read");
  assert.equal(busyOff("read", h), true); assert.equal("busy" in h.dataset, false);
});

test("印が無いときに外しても何も起きない", () => {
  const h = html();
  assert.equal(busyOff("shot", h), false); assert.equal("busy" in h.dataset, false);
});

test("無いときだけ付ける", () => {
  const h = html();
  assert.equal(busyOnIfFree("load", h), true); assert.equal(h.dataset.busy, "load");
  const g = html(); busyOn("1", g);
  assert.equal(busyOnIfFree("load", g), false); assert.equal(g.dataset.busy, "1");
  assert.equal(busyOff("load", g), false); assert.equal(g.dataset.busy, "1");
});

test("読み込みの間に、押すたびの計算（busyTake）が付けて外しても、読み込みの印は残る", () => {
  const h = html();
  busyOn("load", h);
  const t = busyTake("tap", h); assert.ok(h.dataset.busy);
  assert.equal(busyOff(t, h), true); assert.equal(h.dataset.busy, "load");
  assert.equal(busyOff("load", h), true); assert.equal("busy" in h.dataset, false);
});

test("押すたびの計算の中で別の計算を始めたら、押した方が終えても印は残る", () => {
  const h = html();
  const t = busyTake("tap", h); busyOn("calc", h);
  assert.equal(busyOff(t, h), true); assert.equal(h.dataset.busy, "calc");
  busyOff("calc", h); assert.equal("busy" in h.dataset, false);
});

test("busyTake を続けて 2 回：取り消した 1 回目が終えても、2 回目の印は消えない", () => {
  const h = html();
  const a = busyTake("tap", h), b = busyTake("tap", h);
  assert.notEqual(a, b);
  assert.equal(busyOff(a, h), true); assert.ok(h.dataset.busy, "2 回目の計算はまだ");
  assert.equal(busyOff(b, h), true); assert.equal("busy" in h.dataset, false);
});

test("同じ印を付け直しても 1 つ", () => {
  const h = html();
  busyOn("calc", h); busyOn("calc", h);
  assert.equal(busyOff("calc", h), true); assert.equal("busy" in h.dataset, false);
});

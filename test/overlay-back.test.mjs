// 重なりと端末の「戻る」（src/lib/overlay-back.js）を、素のページで確かめる。
//  ページは自分の popstate の受け手を持ち（面を横に並べるアプリが面を戻すのと同じ）、重なりの印の項目に関わる popstate がそこへ届かないことを見る
//  1. 「戻る」で一番上の重なりだけが閉じ、ページの受け手は呼ばれない。2 つ重ねたら 2 回の「戻る」で上から順に閉じる
//  2. ほかの閉じ方（overlayClosed）では、積んだ印を静かに外す（ページの受け手は呼ばれず、履歴の長さが戻る）
//  3. 閉じた直後にページが積む（pushState）・戻す（go）・別の重なりを開くと、印を外し終えてから順に行う（積んだ項目が消えない）
//  4. 重なりが開いていない「戻る」は、ページの受け手に届く
//  5. 印の項目が残ったまま読み込み直すと、静かに外す
//  6. iOS（UA が iPhone）では印を積まず、「戻る」は開いている重なりを全部閉じてページの受け手にも届く
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const JS = readFileSync(new URL("../src/lib/overlay-back.js", import.meta.url), "utf8");
const PAGE = `<!doctype html><html><body><script type="module">
  import { overlayOpen, overlayClosed, overlayDepth } from "/ov.js";
  window.ov = { overlayOpen, overlayClosed, overlayDepth };
  window.pops = []; window.shut = [];
  addEventListener("popstate", (e) => pops.push(e.state));
  window.open1 = (name) => { window["h_" + name] = overlayOpen(() => shut.push(name)); };
  window.ready = true;
</script></body></html>`;

const launch = async () => {
  const { chromium } = await import("@playwright/test");
  const cloud = "/opt/pw-browsers/chromium";
  return chromium.launch(existsSync(cloud) ? { executablePath: cloud } : {});
};
const settle = (p) => p.waitForTimeout(150);

async function openPage(browser, opts = {}) {
  const p = await (await browser.newContext(opts)).newPage();
  await p.route("http://t.test/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/ov.js") return r.fulfill({ contentType: "text/javascript", body: JS });
    return r.fulfill({ contentType: "text/html", body: PAGE });
  });
  return p;
}

test("iOS：印を積まず、「戻る」は重なりを全部閉じてページに届く", async () => {
  const browser = await launch();
  try {
    const p = await openPage(browser, { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
    await p.goto("http://t.test/");
    await p.waitForFunction(() => window.ready);
    await p.evaluate(() => history.pushState({ pane: 1 }, ""));
    const len = await p.evaluate(() => history.length);
    await p.evaluate(() => { open1("a"); open1("b"); });
    assert.deepEqual(await p.evaluate(() => [history.length, history.state]), [len, { pane: 1 }], "印を積まない");
    await p.goBack(); await settle(p);
    assert.deepEqual(await p.evaluate(() => [shut, pops, ov.overlayDepth()]), [["b", "a"], [null], 0], "重なりを全部閉じ、戻るはページに届く");
    await p.evaluate(() => { open1("c"); ov.overlayClosed(h_c); history.pushState({ pane: 2 }, ""); });
    await settle(p);
    assert.deepEqual(await p.evaluate(() => [history.state, ov.overlayDepth()]), [{ pane: 2 }, 0], "ほかの閉じ方では履歴を触らない");
  } finally { await browser.close(); }
});

test("重なりと「戻る」：戻るは重なりだけを閉じ、ページの履歴を崩さない", async () => {
  const browser = await launch();
  try {
    const p = await openPage(browser);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto("http://t.test/");
    await p.waitForFunction(() => window.ready);
    await p.evaluate(() => history.pushState({ pane: 1 }, ""));

    // 1. 戻るで一番上だけ閉じる
    await p.evaluate(() => { open1("a"); open1("b"); });
    assert.equal(await p.evaluate(() => ov.overlayDepth()), 2);
    assert.deepEqual(await p.evaluate(() => history.state), { pane: 1, __ov: 1 }, "印の state は今の state の写しに印を足したもの");
    await p.goBack(); await settle(p);
    assert.deepEqual(await p.evaluate(() => shut), ["b"]);
    await p.goBack(); await settle(p);
    assert.deepEqual(await p.evaluate(() => shut), ["b", "a"]);
    assert.deepEqual(await p.evaluate(() => pops), [], "ページの受け手は呼ばれない");
    assert.deepEqual(await p.evaluate(() => history.state), { pane: 1 });

    // 2. ほかの閉じ方では印を静かに外す
    await p.evaluate(() => open1("c"));
    await p.evaluate(() => ov.overlayClosed(h_c)); await settle(p);
    assert.deepEqual(await p.evaluate(() => [pops.length, history.state, ov.overlayDepth()]), [0, { pane: 1 }, 0]);
    assert.deepEqual(await p.evaluate(() => shut), ["b", "a"], "overlayClosed は閉じる処理を呼ばない");
    // 戻るで閉じた後に overlayClosed を呼んでも何もしない
    await p.evaluate(() => open1("d")); await p.goBack(); await settle(p);
    await p.evaluate(() => ov.overlayClosed(h_d)); await settle(p);
    assert.deepEqual(await p.evaluate(() => [pops.length, history.state]), [0, { pane: 1 }]);

    // 3. 閉じた直後に積む・戻すのは、印を外し終えてから
    await p.evaluate(() => { open1("e"); ov.overlayClosed(h_e); history.pushState({ pane: 2 }, ""); });
    await settle(p);
    assert.deepEqual(await p.evaluate(() => history.state), { pane: 2 }, "閉じた直後に積んだ項目が残る");
    await p.evaluate(() => { open1("f"); ov.overlayClosed(h_f); history.go(-1); });
    await settle(p);
    assert.deepEqual(await p.evaluate(() => [history.state, pops]), [{ pane: 1 }, [{ pane: 1 }]], "go は印を外した後に 1 回だけ届く");

    // 閉じてすぐ別の重なりを開く（メニューの開き直し）と、新しい印は残り、戻るでそれが閉じる
    await p.evaluate(() => { open1("x"); ov.overlayClosed(h_x); open1("y"); });
    await settle(p);
    assert.deepEqual(await p.evaluate(() => history.state), { pane: 1, __ov: 1 });
    await p.goBack(); await settle(p);
    assert.deepEqual(await p.evaluate(() => [shut.at(-1), history.state, pops.length, ov.overlayDepth()]), ["y", { pane: 1 }, 1, 0]);
    // 4. 重なりが無いときの戻るはページに届く
    await p.goBack(); await settle(p);
    assert.equal(await p.evaluate(() => pops.length), 2);

    // 5. 印が残ったまま読み込み直すと外す
    await p.evaluate(() => history.pushState({ pane: 3 }, ""));
    await p.evaluate(() => open1("g"));
    await p.reload(); await p.waitForFunction(() => window.ready);
    await p.evaluate(() => { ov.overlayOpen(() => {}); }); await p.goBack(); await settle(p);
    assert.deepEqual(await p.evaluate(() => [history.state, pops]), [{ pane: 3 }, []]);
    assert.deepEqual(errs, []);
  } finally { await browser.close(); }
});

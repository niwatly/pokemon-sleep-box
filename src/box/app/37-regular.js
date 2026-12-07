// ボックス 37-regular.js：「レギュラーにする」⇔「育成候補にする」（status を変える束を DB に書く。36-menu.js の項目から）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 「レギュラーにする」：status を消す（null にする）変更の束を DB に書き、ボックスに重ねる。通知の「取り消す」で束を消して戻す
// 「レギュラーにする」⇔「育成候補にする」（2026-11-14 利用者のスレッド 9f2fe8c6「レギュラーと候補をトグルする操作」）：status を変える束を DB に書き、ボックスに重ねる。
//  レギュラーにするは status を消す（null にする）。通知の「取り消す」で束を消して戻す
async function candRegular(id) {
  const p = data.db.pokemon.find((x) => x.id === id);
  if (!p || !canRemove()) return;
  const from = p.status ?? null, to = isCand(p) ? null : "candidate", word = to ? "育成候補" : "レギュラー";
  const ops = [{ op: "set", at: ["pokemon", { id }, "status"], from, to }];
  try {
    const [b] = await WB.wb.queue(WB.db, WB_FILE, ops, new Date());
    const was = PENDING.has(id);
    data.db = WB.wb.applyOps(data.db, ops, { strict: false }).doc; PENDING.add(id);
    await rmRefresh(true);
    candToast(`${p.nickname || p.species_ja}を${word}にしました`, async () => {
      await WB.db.collection(WB.wb.COLLECTION).doc(b.id).delete();
      data.db = WB.wb.applyOps(data.db, [{ op: "set", at: ["pokemon", { id }, "status"], from: to, to: from }], { strict: false }).doc;
      if (!was) PENDING.delete(id);
      await rmRefresh(true);
    });
  } catch (e) { candToast(`${word}にできませんでした：${String(e?.message || e?.code || e)}`); }
}
// 通知は 00-base.js の toast（デザインシステムの部品「通知」）
const candToast = (text, undo = null) => toast(text, { undo });

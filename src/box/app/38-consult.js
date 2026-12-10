// ボックス 38-consult.js：歯車のメニューの「チャットで相談」。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  見えている一番右の面（おてつだい、レギュラー選抜、個体情報、確率分布、食材活用）の中身を DB の consult/<id> に置き、
//  知らせ（comments の sendToClaude）を相談の会話へ送り、同じ押す動作で相談の会話を開く。仕組みはテンプレートの部品（src/lib/consult.js）。
//  相談の会話の URL は持ち主の設定（owner.json の chat）を build が入れる。無ければ送るだけにする（答えは相談の会話に届く）。
//  送れないとき（comments が無い、canSendToClaude が available でない）は、要約を入れた新しい会話（claude.ai/new?q=）を開く。
//  受け取る側の手順は docs/consult-runbook.md。文書の形（v）を変えたら、手順書も一緒に直す。
import { consultId, consultHead, consultText, fallbackUrl, canConsult, consultPrep, consultSend } from "./lib/consult.js";
const CS_CHAT = "__OWNER_CHAT__";
const CS_LABEL = "ボックスの相談";
const CS_V = 1;
let csComments = null, csOk = false, csPrep = null, csDoc = null;
// 起動の後に 1 回だけ、送れるかを確かめる（use と canSendToClaude は待つので、押す動作の中では呼べない）
async function consultInit() {
  csComments = await within(Promise.resolve().then(() => window.claude.use("comments")), 5000).catch(() => null);
  csOk = await canConsult(csComments);
}
// メニューに出すか：個体か系統を開いている（一覧の面だけのときは出さない）
const consultShown = () => { const pane = document.documentElement.dataset.pane || "list"; return pane !== "list" && (current != null || candFam != null); };
const csPaneEl = () => {
  const h = document.documentElement.dataset;
  return h.pane === "growth" ? $("growth") : h.pane === "cand" ? $("cand") : $("detail");
};
// 個体の写し。名前はこの文書のために決めたもの（ボックスの中の名前を直しても、受け取る側の手順書を直さずに済むように）
const csInd = (p) => p && {
  id: p.id, nickname: p.nickname ?? null, species: p.species_ja, level: p.level, specialty: p.specialty ?? null,
  nature: p.nature ?? null, mintUsed: !!p.mint_used,
  ingredients: (p.ingredients || []).map((x) => ({ key: x.key, count: x.count, unlock: x.slot_level })),
  subskills: (p.subskills || []).map((x) => ({ name: x.name, unlock: x.unlock_level })),
  mainSkill: p.main_skill ? { name: p.main_skill.name, level: p.main_skill.level ?? null } : null,
  sex: p.sex ?? null, shiny: p.shiny === true, status: p.status ?? null,
};
const csSubject = () => {
  const h = document.documentElement.dataset;
  if (h.pane === "cand") return { kind: "family", family: candFam, from: candTo };
  if (h.pane === "growth" && third === "uc5") return { kind: "team", from: csInd(rows.find((r) => r.p.id === current)?.p) };
  return { kind: "individual", ...csInd(rows.find((r) => r.p.id === current)?.p) };
};
const csConditions = () => {
  if (document.documentElement.dataset.pane === "cand") {
    const c = candCond;
    return { calcLevel: c.lv, evolve: c.evo, silverSeed: c.silver, goldSeed: c.gold, slept: c.sleep, helpBonus: c.hb, camp: CAMP, sneaky: SNEAKY, speedDown: SPD, work: { awakeMin: c.aw, sleepMin: c.sl }, band: c.band };
  }
  if (current == null) return null;
  const c = cond(current);
  return { calcLevel: c.lv, evolve: c.evo, silverSeed: c.silver, goldSeed: c.gold, evoBoost: c.fevo, mint: c.mint, slept: c.slept, helpBonus: c.hb ?? null, camp: CAMP, sneaky: SNEAKY, speedDown: SPD, work: { awakeMin: c.awake, sleepMin: c.sleep }, band: BAND, cumulative: cumul };
};
// 画面の値：見えている一番右の面の文字（計算し直さず、画面に出ている数をそのまま渡す）
const csShown = () => String(csPaneEl()?.innerText ?? "").replace(/\n{2,}/g, "\n").trim().slice(0, 20000);
const csCrumbs = () => [...$("crumbs").querySelectorAll("button, b")].map((x) => x.getAttribute("aria-label") || x.textContent.trim());
// 文書と知らせの文を組む
function consultBuild() {
  const h = document.documentElement.dataset, id = consultId(new Date(), buDev());
  const subject = csSubject(), conditions = csConditions(), shown = csShown(), crumbs = csCrumbs();
  const s = subject.kind === "family" ? `系統：${crumbs.at(-1) || subject.family}` : subject.nickname || subject.species ? `個体：${subject.nickname || subject.species}（${subject.species}）Lv${subject.level}${subject.nature ? `、${subject.nature}` : ""}` : "";
  const lines = [`面：${crumbs.join(" › ")}`, s, "画面の値：", ...shown.split("\n").slice(0, 60)].filter(Boolean);
  const text = consultText(consultHead(CS_LABEL, CS_V, id), lines);
  const doc = { v: CS_V, id, at: new Date().toISOString(), dev: buDev(), app: { version: "__VERSION__" }, view: { flow: h.flow || "ind", pane: h.pane || "list", third, crumbs }, subject, conditions, shown: { kind: h.pane === "growth" ? third : h.pane, text: shown }, text: text.split("\n").slice(1).join("\n") };
  return { doc, text };
}
// メニューの項目。送れるなら相談の会話へのリンク（無ければ送るだけのボタン）、送れないなら要約を入れた新しい会話へのリンク
function consultItem() {
  if (!consultShown()) return "";
  if (!csOk) { csDoc = consultBuild(); return `<a role="menuitem" data-act="consult" href="${esc(fallbackUrl(csDoc.text))}" target="_blank" rel="noopener">チャットで相談</a>`; }
  csDoc = null;
  return CS_CHAT ? `<a role="menuitem" data-act="consult" href="${esc(CS_CHAT)}" target="_blank" rel="noopener">チャットで相談</a>` : `<button type="button" role="menuitem" data-act="consult">チャットで相談</button>`;
}
// 押し下げ：文書を組んで DB に書き、コメントの位置を用意する
document.addEventListener("pointerdown", (e) => {
  if (!csOk || !e.target.closest?.("#cmenu [data-act='consult']")) return;
  csDoc = consultBuild();
  csPrep = consultPrep({ db: WB?.db, comments: csComments, el: csPaneEl(), doc: csDoc.doc });
}, true);
// 押した：待たずに送る。リンクの項目は、同じ押す動作で相談の会話を開く（メニューは 36-menu.js が後で閉じる）
document.addEventListener("click", (e) => {
  if (!e.target.closest?.("#cmenu [data-act='consult']") || !csOk) return;
  if (!csPrep) { csDoc = consultBuild(); csPrep = consultPrep({ db: WB?.db, comments: csComments, el: csPaneEl(), doc: csDoc.doc }); } // キーボードで押したとき
  const p = csPrep; csPrep = null;
  consultSend(csComments, p, csDoc.text).then(() => { if (!CS_CHAT) toast("チャットへ送りました"); }, () => toast("チャットへ送れませんでした"));
});

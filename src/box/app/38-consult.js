// ボックス 38-consult.js：歯車のメニューの「チャットで相談」。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  見えている一番右の面（おてつだい、レギュラー選抜、個体情報、確率分布、食材活用）の中身を DB の consult/<id> に置き、
//  知らせ（comments の sendToClaude）を相談の会話へ送り、同じ押す動作で相談の会話を開く。仕組みはテンプレートの部品（src/lib/consult.js）。
//  相談の会話の URL は持ち主の設定（owner.json の chat）を build が入れる。無ければ送るだけにする（答えは相談の会話に届く）。
//  送れないとき（comments が無い、canSendToClaude が available でない）は、要約を入れた新しい会話（claude.ai/new?q=）を開く。
//  初めて送るときは許可の確認が出るので、その端末で 1 度送れるまでは送るだけのボタンにし、送れたら通知のリンクで会話を開く
//  （同じ押す動作で会話を開くと、確認がボックスの画面の裏に隠れたまま会話へ移る。2026-12-10 iPhone のホームのアプリ）。
//  ページから会話へ知らせる道の無い基盤（Muse）では、窓口が window.claude.hints.ask.consult に「チャットに送る文」を出す。
//   そのときは文書を書いたうえで、通知でその文を送るよう頼む（askToast、00-base.js）。チャットの側は docs/muse-runbook.md の「相談に答える」。
//  受け取る側の手順は docs/consult-runbook.md。文書の形（v）を変えたら、手順書も一緒に直す。
import { consultId, consultHead, consultText, fallbackUrl, canConsult, consultPrep, consultSend } from "./lib/consult.js";
const CS_CHAT = "__OWNER_CHAT__";
const CS_LABEL = "ボックスの相談";
const CS_V = 1;
const CS_GRANTED = "consult-granted"; // localStorage：この端末で 1 度送れた（許可の確認が済んだ）印
let csComments = null, csOk = false, csPrep = null, csDoc = null, csLast = 0;
const csAsk = () => window.claude?.hints?.ask?.consult || null; // 人がチャットに送る文（知らせる道の無い基盤だけ）
const csGranted = () => { try { return localStorage.getItem(CS_GRANTED) === "1"; } catch { return false; } };
// 起動の後に 1 回だけ、送れるかを確かめる（use と canSendToClaude は待つので、押す動作の中では呼べない）
async function consultInit() {
  if (csAsk()) { csOk = true; return; } // 知らせずに、文書を書いて人に頼む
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
  return { calcLevel: c.lv, evolve: c.evo, silverSeed: c.silver, goldSeed: c.gold, evoBoost: c.fevo, mint: c.mint, slept: c.slept, helpBonus: c.hb ?? null, camp: CAMP, sneaky: SNEAKY, favBerry: FAV, speedDown: SPD, work: { awakeMin: c.awake, sleepMin: c.sleep }, band: BAND, cumulative: cumul };
};
// 画面の値：見えている一番右の面の文字（計算し直さず、画面に出ている数をそのまま渡す）。
//  innerText のままだと項目名と値が 1 行ずつに割れて読めない（2026-12-10 iPhone で送った知らせ）ので、
//  3 語までの要素と、中の要素がどれも 1 語までの要素（値の並びの 1 つ、chip、名前の行）を 1 行にまとめ、「おてつだい時間 32分45秒」の形にする。
//  条件の組（.cgrid）は、中立と違う条件（仮定の印 .chg）だけを「条件：」の 1 行にする。絵は alt を語にする
const CS_SKIP = "select, option, .yrk, .qb, .creset, .lvtg, .chev, [aria-hidden='true']";
const csVis = (el) => { const s = getComputedStyle(el); return s.display !== "none" && s.visibility !== "hidden" && !el.closest("[inert]"); };
const csKids = (el) => [...el.children].filter((c) => !c.matches(CS_SKIP) && csVis(c));
function csTok(el, out = []) {
  for (const n of el.childNodes) {
    if (n.nodeType === 3) { const t = n.textContent.trim(); if (t) out.push(t); continue; }
    if (n.nodeType !== 1 || n.matches(CS_SKIP) || !csVis(n)) continue;
    if (n.tagName === "IMG") { if (n.alt) out.push(n.alt); continue; }
    csTok(n, out);
  }
  return out;
}
const csOn = (el) => el.getAttribute("aria-pressed") === "true" || el.getAttribute("aria-checked") === "true";
function csConds(g) {
  const on = [];
  for (const c of g.querySelectorAll(".tchip.chg, .cchip.chg")) {
    on.push(c.matches(".sel") ? `${csTok(c)[0]} ${c.querySelector("select")?.selectedOptions[0]?.text ?? ""}`.trim() : csTok(c).join(" "));
  }
  for (const w of g.querySelectorAll(".ywork")) if (w.querySelector(".chg") || w.previousElementSibling?.classList.contains("chg")) on.push(`稼働 ${csTok(w).join(" ")}`);
  return `条件：${on.length ? `${on.join("、")}（ほかは中立）` : "中立"}`;
}
function csLines(el, out = []) {
  if (el.matches(CS_SKIP) || !csVis(el)) return out;
  if (el.matches(".cgrid")) { out.push(csConds(el)); return out; }
  if (el.matches(".cvr")) { // 比較の表の 1 行：「1位 名前 Lv… ：エナジー 1,234（視点）、きのみ …」
    const rk = el.querySelector(".rk"), b = el.querySelector(".cvp, .cvo");
    const head = [rk ? csTok(rk).join("") : "", b ? csTok(b).join(" ") : "", /（レギュラー）/.test(b?.getAttribute("aria-label") ?? "") ? "レギュラー" : ""].filter(Boolean).join(" ");
    const cells = [...el.querySelectorAll(".cvv")].map((c) => `${c.dataset.label} ${csTok(c).join(" ")}${c.classList.contains("on") ? "（視点）" : ""}`);
    out.push(cells.length ? `${head}：${cells.join("、")}` : head);
    return out;
  }
  if (el.matches(".ybands")) { // 時間帯の切り替え：選んでいる時間帯（選ばなければ 1 日）と、それぞれの回数
    const bs = [...el.querySelectorAll(".chc")], on = bs.find(csOn), n = bs.map((c) => csTok(c).join(" ")).filter((t) => /\d/.test(t));
    out.push(`時間帯：${on ? csTok(on)[0] : "1 日"}${n.length ? `（${n.join("、")}）` : ""}`);
    return out;
  }
  if (el.matches("[role='radiogroup']")) { const c = el.querySelector("[aria-checked='true']"); if (c) out.push(`${el.getAttribute("aria-label") || ""}：${csTok(c).join(" ")}`); return out; }
  const toks = csTok(el);
  if (!toks.length) return out;
  const kids = csKids(el);
  if (el.dataset.label || (!el.querySelector("[data-label]") && (toks.length <= 3 || kids.every((c) => csTok(c).length <= 1)))) { // 名前を持つ値（data-label）は、それぞれの行にする
    const rk = el.querySelector(".yrk"), rt = rk && csVis(rk) ? csTok(rk).join(" ") : ""; // 産量の枠の同じ種族の中の順位（22-rating.js）は値の後ろに括弧で添える
    out.push(`${el.dataset.label ? `${el.dataset.label} ` : ""}${toks.join(" ")}${rt ? `（同じ種族の中で ${rt}）` : ""}${csOn(el) ? "（選択中）" : ""}`);
    return out;
  }
  for (const n of el.childNodes) {
    if (n.nodeType === 3) { const t = n.textContent.trim(); if (t) out.push(t); } else if (n.nodeType === 1) csLines(n, out);
  }
  return out;
}
const csShown = () => { const el = csPaneEl(); return el ? csLines(el).join("\n").slice(0, 20000) : ""; };
const csCrumbs = () => [...$("crumbs").querySelectorAll("button, b")].map((x) => x.getAttribute("aria-label") || x.textContent.trim());
// 文書と知らせの文を組む
function consultBuild() {
  const h = document.documentElement.dataset, id = consultId(new Date(), buDev());
  const subject = csSubject(), conditions = csConditions(), shown = csShown(), crumbs = csCrumbs();
  const s = subject.kind === "family" ? `系統：${crumbs.at(-1) || subject.family}` : subject.nickname || subject.species ? `個体：${subject.nickname || subject.species}（${subject.species}）Lv${subject.level}${subject.nature ? `、${subject.nature}` : ""}` : "";
  const lines = [`面：${crumbs.join(" › ")}`, s, "画面の値：", ...shown.split("\n")].filter(Boolean);
  const text = consultText(consultHead(CS_LABEL, CS_V, id), lines);
  const doc = { v: CS_V, id, at: new Date().toISOString(), dev: buDev(), app: { version: "__VERSION__" }, view: { flow: h.flow || "ind", pane: h.pane || "list", third, crumbs }, subject, conditions, shown: { kind: h.pane === "growth" ? third : h.pane, text: shown }, text: text.split("\n").slice(1).join("\n") };
  return { doc, text };
}
// メニューの項目。送れるなら相談の会話へのリンク（無ければ送るだけのボタン）、送れないなら要約を入れた新しい会話へのリンク
function consultItem() {
  if (!consultShown()) return "";
  if (csAsk()) { csDoc = null; return `<button type="button" role="menuitem" data-act="consult">${MI_CONSULT}チャットで相談</button>`; }
  if (!csOk) { csDoc = consultBuild(); return `<a role="menuitem" data-act="consult" href="${esc(fallbackUrl(csDoc.text))}" target="_blank" rel="noopener">${MI_CONSULT}チャットで相談</a>`; }
  csDoc = null;
  return CS_CHAT && csGranted() ? `<a role="menuitem" data-act="consult" href="${esc(CS_CHAT)}" target="_blank" rel="noopener">${MI_CONSULT}チャットで相談</a>` : `<button type="button" role="menuitem" data-act="consult">${MI_CONSULT}チャットで相談</button>`;
}
// 押し下げ：文書を組んで DB に書き、コメントの位置を用意する
document.addEventListener("pointerdown", (e) => {
  if (!csOk || csPrep || !e.target.closest?.("#cmenu [data-act='consult']")) return; // 用意した文書がまだ送られていなければ、作り直さない
  csDoc = consultBuild();
  csPrep = consultPrep({ db: WB?.db, comments: csComments, el: csPaneEl(), doc: csDoc.doc });
}, true);
// 押した：待たずに送る。リンクの項目は、同じ押す動作で相談の会話を開く（メニューは 36-menu.js が後で閉じる）。
//  ボタンの項目（初めて、または会話の URL が無い）は、送れてから通知で知らせ、会話の URL があれば通知のリンクで開く
document.addEventListener("click", (e) => {
  const it = e.target.closest?.("#cmenu [data-act='consult']");
  if (!it || !csOk) return;
  if (Date.now() - csLast < 1500) return; // 続けて届いた押す動作（2 度目）は送らない
  csLast = Date.now();
  if (!csPrep) { csDoc = consultBuild(); csPrep = consultPrep({ db: WB?.db, comments: csComments, el: csPaneEl(), doc: csDoc.doc }); } // キーボードで押したとき
  const p = csPrep, link = it.tagName === "A"; csPrep = null;
  const ask = csAsk();
  if (ask) { // 書けてから頼む（書けていなければ、チャットは読む文書が無い）
    p.write.then((r) => (!WB?.db || r instanceof Error ? toast("相談の写しを置けませんでした") : askToast(ask)));
    return;
  }
  consultSend(csComments, p, csDoc.text).then(() => {
    try { localStorage.setItem(CS_GRANTED, "1"); } catch { /* 印を残せなければ、次もボタンで送る */ }
    if (!link) toast("チャットへ送りました", CS_CHAT ? { link: { href: CS_CHAT, label: "チャットを開く" } } : {});
  }, () => {
    try { localStorage.removeItem(CS_GRANTED); } catch { /* 無い */ } // 許可を取り消した、断られた：次はボタンで送り、確認を隠さない
    toast("チャットへ送れませんでした");
  });
});

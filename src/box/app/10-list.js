// ボックス 10-list.js：1 枚目の一覧（名前を 1 行に収める測り方、一覧の描画）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える
// 名前は 1 行に収める。名前の幅（文字の大きさ 1px あたり）を canvas で測って --w に置き、CSS がタイルの幅（100cqi）から
// 文字の大きさを決める（12px から 8px まで。それでも入らなければ末尾を「…」）。ページの配置を測らないので、描く時機や
// 面が見えているかに左右されない。iPhone では、配置を測って縮める形が効かなかった
const fitCtx = document.createElement("canvas").getContext("2d");
function nameWidth(s) {
  fitCtx.font = `500 100px ${getComputedStyle(document.body).fontFamily}`;
  return fitCtx.measureText(s).width / 100;
}
function fitNames() {
  for (const el of document.querySelectorAll(".tile .nm")) el.style.setProperty("--w", nameWidth(el.textContent).toFixed(3));
}
// 書体が後から届いたら測り直す（届く前は代わりの書体で測っている）
document.fonts?.ready.then(fitNames);
document.fonts?.addEventListener?.("loadingdone", fitNames);

const CLOCK = `<svg viewBox="0 0 16 16" width="10" height="10" stroke-width="2" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor"/><path d="M8 4.6V8l2.4 1.6" fill="none" stroke="currentColor" stroke-linecap="round"/></svg>`;
// 削除待ちの個体（48-remove.js）：一覧の後ろに薄く並べ、ゴミ箱の印を付ける。押すと詳細の面で取り消せる
const TRASH = `<svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.8 4.2h10.4M6.3 4.2V2.6h3.4v1.6M4.2 4.2l.7 9.2h6.2l.7-9.2M6.8 6.8v4.2M9.2 6.8v4.2"/></svg>`;
// お試しモードでは毎朝の反映が無く束が残り続けるので、反映待ちの印は出さず、削除待ちと一括登録の取り消しは 7 日（束を畳む日数。70-actions.js の FOLD_DAYS）より前のものを出さない
const trialOld = (at) => TRIAL && !!at && Date.now() - Date.parse(at) >= FOLD_DAYS * 864e5;
const removedTiles = (cand) => [...REMOVED.values()].filter(({ p, bundle }) => cand === isCand(p) && !trialOld(bundle?.created_at)).map(({ p }) => `<button class="tile rmv" type="button" data-id="${esc(p.id)}" aria-current="${current === p.id}" aria-label="${esc(p.nickname || p.species_ja)}（削除待ち）">
      <span class="pkw ok now"><img class="pk ok now" src="${pkImg(p)}" alt=""></span><span class="mks"><span class="tag ic" role="img" aria-label="削除待ち">${TRASH}</span></span><span class="lvb">Lv${esc(p.level)}</span><span class="nm"><span>${esc(p.nickname || p.species_ja)}</span></span></button>`).join("");
// 反映待ちの一括登録があるときだけ、頭の段の下に 1 行と「取り消す」。中立の注意書き。
const bulkUndoRow = () => [...BULKS.entries()].filter(([, x]) => !trialOld(x.at)).map(([k, x]) => `<div class="note neutral undo"><p>一括登録${x.counts ? `（新規 ${esc(+x.counts.add || 0)} / 更新 ${esc(+x.counts.upd || 0)}）` : ""}${TRIAL ? "を" : "は、9 時の反映まで"}取り消せます</p><button type="button" class="btnt" data-bulkundo="${esc(k)}">取り消す</button></div>`).join("");
function renderList() {
  renderGear();
  stateMark(); // 手持ちの指紋を DB に書く（70-actions.js）
  // ボックスが 0 件のときは、動画で一括更新をはじめの入口にする。頭の段は置かない
  //  最後の 1 体を外したときも、削除待ちのタイルは空の画面の下に残す
  const rmAll = !rows.length ? removedTiles(false) + removedTiles(true) : "";
  if (!rows.length) { $("list").innerHTML = `${bulkUndoRow()}<div class="empty"><b>データなし</b><p>ゲームのポケモンの詳細の画面を画面収録すると、手持ちをまとめて登録できます。</p><button type="button" class="btn1" data-act="bulk">ボックス更新</button></div>${rmAll ? `<div class="gh">削除待ち</div><div class="grid">${rmAll}</div>` : ""}`; listImgs(); return; }
  // 一覧は 1 本：上にレギュラーのタイル（SP の多い順）、その下に図鑑（ゲームの全種族を系統ごとのタイルで、タイプ別に。34-dex.js の dexView）。
  //  前の頭の区切り「レギュラー｜図鑑」はやめた。削除待ちの個体は、それぞれの段の後ろに薄く。
  //  図鑑の後ろの凡例（系統のタイルの説明）はやめた。レギュラーの段の凡例（印の意味）は残す
  //  レギュラーの見出しの左にレギュラーの印（個体の見出しの絵の右上と同じ。2026-12-11 利用者）
  const regs = rows.filter(({ p }) => !isCand(p)), rmR = removedTiles(false), rmC = removedTiles(true);
  $("list").innerHTML = `${bulkUndoRow()}<h2 class="sh">${regIcon()}レギュラー<small>${regs.length} 体 / SP 順</small></h2><div class="grid">${regs.map(({ p, block }) => {
    const t = typeOf(p);
    const mark = block ? `<span class="tag warn ic" role="img" aria-label="${esc(block.short)}">!</span>` : "";
    // 反映待ち（DB の束で変わり、まだバックアップに入っていない）の印：「!」と同じ 16px の丸に時計の絵。ほかの印の左に並べる
    const pend = !TRIAL && PENDING.has(p.id) ? `<span class="tag ic" role="img" aria-label="反映待ち">${CLOCK}</span>` : "";
    return `<button class="tile ${p.verified ? "" : "unv"}" type="button" data-id="${esc(p.id)}" aria-current="${current === p.id}">
      ${t ? `<img class="ty" src="${imgUrl(`type/${t}.webp`)}" alt="${esc(TYPE_JA[t] || t)}">` : ""}<span class="pkw"><img class="pk" src="${pkImg(p)}" alt=""></span>
      ${pend || mark || p.shiny === true ? `<span class="mks">${p.shiny === true ? sxIcon("s") : ""}${pend}${mark}</span>` : ""}<span class="lvb">Lv${esc(p.level)}</span><span class="nm"><span>${esc(p.nickname || p.species_ja)}</span></span></button>`;
  }).join("")}${rmR}</div>
  <h2 class="sh">図鑑</h2>${dexView()}${rmC ? `<div class="gh">削除待ち</div><div class="grid">${rmC}</div>` : ""}`;
  // 絵が届いたら、灰色の丸を消しながら絵を薄く現す。
  //  届いていた絵（2 回目からなど）は動かさない。onload の属性は、読み込みを待つ側が onload を上書きするので使わない
  listImgs();
}
function listImgs() {
  const ok = (i) => { i.classList.add("ok"); i.parentElement.classList.add("ok"); };
  $("list").querySelectorAll("img.pk").forEach((i) => { if (i.complete && i.naturalWidth) { i.classList.add("now"); i.parentElement.classList.add("now"); ok(i); } else i.addEventListener("load", () => ok(i), { once: true }); });
  fitNames();
}

// ボックス 55-info.js：3 枚目の個体情報の面（backlog 14）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える（2026-11-05 面ごとに分けた。docs/design.md「ボックスの面の区画」）
//
// 2026-11-21 作り直し（利用者「方針は、ゲームの個体画面で見える情報をトレースする」「直しは一旦なし」、見本 docs/mock/14-info2/ の A2）：
//  ゲームの個体の画面の形と並びを写し、縦だけ詰める。色はデザインシステム。直す機能（「直す」と下の帯）と注記（記録の出どころ、「画像で更新」への案内）は外した
//  - 頭：絵（左上にタイプ）、SP、Lv とニックネーム、種族ととくいの札。その下にアメとあと EXP を 2 つ並べる
//  - おてつだい能力：きのみ、食材（3 枠。開いていない枠は薄く、上に「🔒Lv.30」）、おてつだい時間、最大所持数（今の値。おてつだいの面と同じ計算）
//  - メインスキルの札とサブスキル（2 列の等級の札。開いていない枠は薄く、左上に「🔒 Lv.25」のタブ。幻のポケモンも 5 つとも出す）
//  - 詳細ステータス：せいかく（▲▼ は短い名前で 1 行）、出会った日、出会ったフィールド、一緒に眠った時間
//  行は 44px で固定（中身で高さを変えない）。余白は 3 段：節の間 24px、見出しと中身 8px、行どうし 0
// 開き方：3 枚目の種類 third = "info"（60-render.js の renderGrowth が #growth に描く）。
//  入口はおてつだいの面の頭（60-render.js の detailHead の「個体情報 ›」）と、育成候補の比較の面の行の絵と「⋮」の「個体情報を見る」（openInfoFromCand）
const INFO_NAT = { "おてつだいスピード": "スピード", "げんき回復量": "げんき", "食材おてつだい確率": "食材", "メインスキル発生確率": "スキル", "EXP獲得量": "EXP" };
// サブスキルの等級（金 1・銀 2・白 3）は 47-bulk.js の BU_TIER を使う。開放レベルは各枠の unlock_level
function infoNat(n) {
  const [t, i, s] = U.NATURES[n] ?? [1, 1, 1], up = [], dn = [];
  (t < 1 ? up : t > 1 ? dn : []).push("おてつだいスピード");
  (i > 1 ? up : i < 1 ? dn : []).push("食材おてつだい確率");
  (s > 1 ? up : s < 1 ? dn : []).push("メインスキル発生確率");
  if (G.ENERGY_UP?.has(n)) up.push("げんき回復量"); if (G.ENERGY_DOWN?.has(n)) dn.push("げんき回復量");
  if (G.EXP_UP?.has(n)) up.push("EXP獲得量"); if (G.EXP_DOWN?.has(n)) dn.push("EXP獲得量");
  if (!up.length && !dn.length) return `<span class="iud">とくになし</span>`;
  return `<span class="iud">${up.map((x) => `<span class="iu"><span aria-hidden="true">▲</span><span class="vh">上がる </span>${INFO_NAT[x] ?? x}</span>`).join("")}${dn.map((x) => `<span class="id_"><span aria-hidden="true">▼</span><span class="vh">下がる </span>${INFO_NAT[x] ?? x}</span>`).join("")}</span>`;
}
const infoNil = (t = "未登録") => `<span class="inil">${esc(t)}</span>`;
// 今の値（おてつだい時間、最大所持数、きのみの数）。おてつだいの面と同じ計算（いいキャンプチケットなし）。止まるときは null
function infoNow(p) { try { const [ind] = U.loadIndividual(data, p.id); return ind.derived(); } catch { return null; } }
// 個体情報の部品（一括更新の新規の行の中身 infoBrief も使う。2026-11-30 利用者「パーツパーツは揃えたい」）
// 食材・きのみの玉：絵 28px、右下に「x2」、開いていない枠は薄く上に「🔒Lv.30」。src が無ければ読めていない「?」
const infoBall = (src, n, alt, lockLv) => `<span class="iball${lockLv ? " ilock" : ""}">${lockLv ? `<span class="ilk">🔒Lv.${lockLv}</span>` : ""}${src ? `<img src="${src}" alt="${esc(alt ?? "")}">` : `<span class="iq" role="img" aria-label="読めていない">?</span>`}${n == null ? "" : `<span class="ix">x${n}</span>`}</span>`;
// 行：左に項目名の札、右に値
const infoRow = (label, inner) => `<div class="irw"><span class="ipill">${label}</span><div class="ival">${inner}</div></div>`;
// 食材の 3 枠（{ key, count, slot_level }）。lv で開いていない枠は鍵
const infoIngs = (ings, lv) => (ings || []).map((g) => infoBall(g?.key ? imgUrl(`ing/${g.key}.webp`) : null, g?.count ?? null, g?.key ? U.INGREDIENT_JA[g.key] || g.key : null, lv < (g?.slot_level ?? 1) ? g.slot_level : 0)).join("");
// メインスキルの札
const infoSkill = (skill, level) => `<div class="iskc"><span class="iib">${skill ? skillImg(skill, 26) : ""}</span><span class="istx"><span class="${(skillLabel(skill ?? "") || "").length > 14 ? "ilong" : ""}">${skill ? esc(skillLabel(skill)) : "未登録"}</span><span>${level == null ? `<span class="inil0">Lv.—</span>` : `Lv.${level}`}</span></span></div>`;
// サブスキルの 5 枠（{ name, unlock_level }）。等級は 47-bulk.js の BU_TIER。lv で開いていない枠は鍵のタブ
const infoSubs = (subs, lv) => (subs || []).map((s) => { const lock = lv < (s?.unlock_level ?? 0); return `<div class="isbt g${s?.name ? BU_TIER[s.name] || 3 : 0}${lock ? " ilock" : ""}">${lock ? `<span class="ilk">🔒 Lv.${s.unlock_level}</span>` : ""}${s?.name ? esc(s.name) : lock ? "？" : "読めていない"}</div>`; }).join("");
// せいかく（名前と上がる・下がる）
const infoNature = (p) => p.nature ? `<span class="inat"><b>${esc(p.nature)}</b>${p.mint_used ? `<span class="nmint">真っ白ミント使用済み / 補正なし</span>` : infoNat(p.nature)}</span>` : infoNil();
// 一緒に眠った時間（ゲームと同じく時間で。1 時間に満たなければ分）
const infoSleep = (min) => min == null ? infoNil() : esc(min < 60 ? `${min}分` : `${Math.floor(min / 60).toLocaleString("ja-JP")}時間`);
// 個体情報の部品を余白だけ詰めた形（一括更新の新規の行の中身。47-bulk.js の buNewRow。CSS は info.css の .info.itight）：
//  食材、メインスキルとサブスキル、せいかく、一緒に眠った時間。きのみ・おてつだい時間・最大所持数（計算が要る）と出会った日・フィールド（読み取らない）は出さない
const infoBrief = (p) => {
  const lv = p.level ?? 0;
  return `<div class="info itight"><div class="irows">${infoRow("食材", `<span class="iings">${infoIngs(p.ingredients, lv) || infoNil()}</span>`)}</div>
    <section class="isec" aria-label="スキル">${infoSkill(p.main_skill?.name, p.main_skill?.level)}<div class="isubs">${infoSubs(p.subskills, lv)}</div></section>
    <div class="irows">${infoRow("せいかく", infoNature(p))}${infoRow("一緒に眠った時間", infoSleep(p.sleep_together_minutes))}</div></div>`;
};
function infoView(p) {
  const t = typeOf(p), lv = p.level, d = infoNow(p), num = (v) => (v == null ? "—" : Number(v).toLocaleString("ja-JP"));
  const candyOf = famInfo(famOf(p)).root?.name_ja ?? p.species_ja;
  const row = infoRow, ings = infoIngs(p.ingredients, lv), subs = infoSubs(p.subskills, lv);
  const berry = t ? infoBall(imgUrl(`berry/${t}.webp`), d?.berry_count ?? null, "きのみ", 0) : infoNil();
  const caught = p.caught_at ? String(p.caught_at).slice(0, 10).split("-") : null;
  return `<div class="info" data-info="${esc(p.id)}">
    <div class="ihd">
      ${identHead(p, { side: indKebab(p) })}
      <div class="slim vals ims" role="group" aria-label="アメと EXP"><span class="val"><small>${esc(candyOf)}のアメ</small><b>${num(p.candy)}</b></span><span class="val"><small>あと EXP</small><b>${num(p.exp_to_next)}</b></span></div>
    </div>
    <section class="isec" aria-label="おてつだい能力"><h3 class="sh">おてつだい能力</h3><div class="irows">
      ${row("きのみ", berry)}
      ${row("食材", `<span class="iings">${ings || infoNil()}</span>`)}
      ${row("おてつだい時間", d ? `<span>${esc(U._ms(Math.floor(d.help_sec)))}<small>ごと</small></span>` : infoNil("計算できない"))}
      ${row("最大所持数", d ? `<span>${d.carry}<small>個</small></span>` : infoNil("計算できない"))}
    </div></section>
    <section class="isec" aria-label="スキル">
      ${infoSkill(p.main_skill?.name, p.main_skill?.level)}
      <div class="isubs">${subs || infoNil()}</div>
    </section>
    <section class="isec" aria-label="詳細ステータス"><h3 class="sh">詳細ステータス</h3><div class="irows">
      ${row("せいかく", infoNature(p))}
      ${row("出会った日", caught ? `${caught[0]}年${+caught[1]}月${+caught[2]}日` : infoNil())}
      ${row("出会ったフィールド", p.caught_field ? esc(p.caught_field) : infoNil())}
      ${row("一緒に眠った時間", infoSleep(p.sleep_together_minutes))}
    </div></section>
  </div>`;
}
// 開く：おてつだいの面の頭（70-actions.js の data-act="info"）と、レギュラー選抜の行の絵の長押し・「⋮」の「個体情報を見る」（35-cand.js の openDetailFromCand。おてつだいを通った 4 段）。
//  流れ candi（選抜 → 個体情報を直に）は 2026-11-29 にやめた。保存された状態の復元だけ 05-navstate.js が受ける

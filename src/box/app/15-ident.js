// ボックス 15-ident.js：個体の識別のコンポーネント（設計書「個体の識別」。2026-11-22 利用者「個体の識別 ok ！」、見本 docs/mock/ident/。backlog 24）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  置く所の形ごとに 1 つ。中の要素（絵、Lv、とくいなど）は各コンポーネントの中で固定にし、出す・出さないの切り替えは持たせない
//  （利用者「得意やレベルなど、内包されるパーツはこのコンポーネントの内部要素とし、一つ一つをコンポーネント管理するのをやめたい」）。
//   個体のタイル（ボックス・レギュラー）と系統のタイル（ボックス・図鑑）は 10-list.js と 34-dex.js の dexView が描く（外枠の CSS は .tile）
//   個体の行（identPic と identText）：レギュラー選抜、ボックス更新の読み取った個体。右端の「⋮」や順位は、置く所が行の外に足す
//   個体の見出し（identHead）：おてつだい、育成計画、確率分布、個体情報のペインの頭
//   個体の行の見出し（identRowHead）：一括更新の新規・更新の行の頭（個体の見出しと同じ形で、名前は文字、区分なし）
//  CSS は src/box/ident.css（.idr、.idh）
// とくいなもの（きのみ／食材／スキル／オール）を、決まった色の地に白い文字の札で（デザインシステムの「とくいの札」。2026-11-06 利用者のコメント
// 「タイプ名のテキストはいらないかな 逆に得意種別いれたほうがよくない？」「ゲーム内だとアイコンはなくて、規定の色の tips」）。タイプは絵だけにした
const SPEC_KEY = { "きのみ": "Berries", "食材": "Ingredients", "スキル": "Skills", "オール": "All" };
const specTag = (p) => { const k = SPEC_KEY[p.specialty]; return k ? `<span class="sptag sptag-${k}"><span class="vh">とくい </span>${esc(p.specialty)}</span>` : ""; };
// 金のサブスキル 5 種：金の丸に漢字 1 文字を入れた 1 つの絵（18px）。文字の縦の位置は、ふつうの基線（y=11.6）で決める。dominant-baseline="central" は
//  ブラウザごとに真ん中の取り方が違い、文字が丸の下に寄った（2026-11-26 利用者「背景とテキストなんかズレてない？」）。文字として並べない（利用者「漢字一文字を内部に持つアイコン画像ってイメージ」）
const ID_GOLD = { "おてつだいボーナス": "手", "げんき回復ボーナス": "元", "睡眠EXPボーナス": "眠", "ゆめのかけらボーナス": "夢", "リサーチEXPボーナス": "研" };
const identName = (p) => p.nickname || p.species_ja;
// 性別と色違いのアイコン（16px。ゲームの図鑑の画面の丸を写した形。2026-12-04 backlog 21。見本 docs/notes/shiny-gender.md）。描き方は 64 の升目
const SX_GLYPH = {
  m: `<g class="gl"><circle cx="27" cy="37" r="9.5"/><path d="M34 30 L44 20 M35 20 H44 V29"/></g>`,
  f: `<g class="gl"><circle cx="32" cy="25" r="9"/><path d="M32 34 V48 M25 42 H39"/></g>`,
  s: `<g class="gs"><path d="M25 22 Q27 35 38 37 Q27 39 25 52 Q23 39 12 37 Q23 35 25 22Z"/><path d="M42 13 Q43 21 50 22 Q43 23 42 31 Q41 23 34 22 Q41 21 42 13Z"/></g>`,
};
const SX_NAME = { m: "オス", f: "メス", s: "色違い" };
const sxIcon = (k) => `<svg class="sx sx-${k}" viewBox="0 0 64 64" role="img" aria-label="${SX_NAME[k]}"><circle class="bg" cx="32" cy="32" r="29"/>${SX_GLYPH[k]}</svg>`;
// 個体の見出しの名前の行に添える、性別と色違い（分からない・性別の無い個体は出さない）
const identSx = (p) => { const g = p.gender === "♂" ? sxIcon("m") : p.gender === "♀" ? sxIcon("f") : "", s = p.shiny === true ? sxIcon("s") : ""; return g || s ? `<span class="sxs">${g}${s}</span>` : ""; };
// 食材の並び：絵だけ（数なし）。L で開いていない枠は薄く。読めていない枠は「?」
const identIngs = (p, L = p.level) => `<span class="idig">${(p.ingredients || []).map((g) => (g?.key
  ? `<img class="${L < (g.slot_level ?? 1) ? "lock" : ""}" src="${imgUrl(`ing/${g.key}.webp`)}" alt="${esc(U.INGREDIENT_JA[g.key] || g.key)}">`
  : `<span class="nil" role="img" aria-label="未登録">?</span>`)).join("")}</span>`;
// 金のサブスキル：L で開いている枠のものだけ
const identGolds = (p, L = p.level) => {
  const g = (p.subskills || []).filter((s) => s?.name && ID_GOLD[s.name] && L >= (s.unlock_level ?? 0));
  return g.length ? `<span class="idgo">${g.map((s) => `<span class="idgi" role="img" aria-label="${esc(s.name)}"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8"/><text x="8" y="11.6" text-anchor="middle">${ID_GOLD[s.name]}</text></svg></span>`).join("")}</span>` : "";
};
// 個体の行の絵：32px。レギュラーは右下に ★。attrs を渡すと押せるボタン（レギュラー選抜：押すとおてつだい）。mark は絵に重ねる印（食材活用のチームにいる ✓。stacked list item の ✓）
const identPic = (p, attrs = "", mark = "") => {
  const inner = `<img class="idpk${p.verified ? "" : " unv"}" src="${pkImg(p)}" alt="">${isCand(p) ? "" : `<span class="idreg" aria-hidden="true">★</span>`}${mark}`;
  return attrs ? `<button type="button" class="idpb" ${attrs}>${inner}</button>` : `<span class="idpb">${inner}</span>`;
};
// 個体の行の文字：1 行目は文字（Lv、名前（育成候補は捕まえた日）、せいかく）、2 行目は絵（食材の並び、金のサブスキル）。
//  利用者「テキストは一行目、アイコン群は2行目で」。L は食材と金のサブスキルを開いているとみなす Lv（レギュラー選抜は比較の Lv）。
//  extra は 2 行目の絵の後ろに足す文字（食材活用の図鑑の組を開いたときのメインスキル。1 行目は名前が長いと切れるので）
const identText = (p, L = p.level, extra = "") => {
  const nm = isCand(p) && p.caught_at ? `<span class="dt">${esc(String(p.caught_at).slice(0, 10).replaceAll("-", "/"))}</span>` : `<b>${esc(identName(p))}</b>`;
  return `<span class="idt"><span class="l1"><span class="lv">Lv${esc(p.level)}</span>${nm}${p.nature ? `<span class="na">${esc(p.nature)}</span>` : ""}</span><span class="l2">${identIngs(p, L)}${identGolds(p, L)}${extra}</span></span>`;
};
// 食材活用のメンバー（UC5MOUNT の B.ident。src/uc5/app/40-list.js）：ボックスの個体はその個体のまま。図鑑の想定の個体（m.virtual）は
//  種族・Lv・食材の型（m.slots の日本語の名前）から作る。ボックスの個体ではないのでレギュラーの印は付けない（isCand が真になる形にする）
function identUc5(m, extra = "", mark = "") {
  const p = (!m.virtual && data.db.pokemon.find((x) => x.id === m.id)) || (() => {
    const KEY = Object.fromEntries(Object.entries(U.INGREDIENT_JA).map(([k, v]) => [v, k]));
    const ks = (m.slots ? m.slots.split("・") : []).map((x) => KEY[x.replace(/\d+$/, "")] ?? null);
    return { id: m.id, species_ja: m.species, level: m.level, nickname: null, verified: true, status: "candidate", ingredients: ks.map((key, i) => ({ key, slot_level: [1, 30, 60][i] })), subskills: [] };
  })();
  return identPic(p, "", mark) + identText(p, p.level, extra);
}
// 個体の見出し（個体情報の上部の形。利用者「レイアウトとか情報同士の位置関係」）：淡い面の上のポケモンの絵（左上にタイプ）。
//  右に 1 行目 SP（と今の区分）、2 行目 Lv とニックネームと種族（ニックネームの右）、3 行目 とくい（先頭）、せいかく、食材の並び（数なし）、金のサブスキル（2026-11-27 利用者「選抜と同じく金スキルのアイコンテキストだしたいかも」）。アメとあと EXP は出さない。
//  side：右上に置く、ペインの操作（おてつだいの「個体情報 ›」と計算の前提の「?」）。L は食材の枠を開いているとみなす Lv。cls は絵の見た目（削除待ちの " rmv"）
//  名前は .idn（ペインの頭では h2、行の頭では文字。CSS は .idhx .nm .idn の 1 つ）
const identHeadHtml = (p, { L, side, cls, tag, st }) => {
  const t = typeOf(p), sp = p.screen?.sp;
  return `<div class="idh"><span class="idhw"><img class="idhp${cls}" src="${pkImg(p)}" alt="">${t ? `<img class="idht" src="${iconSrc(`type/${t}.webp`)}" alt="${esc(TYPE_JA[t] || t)}">` : ""}</span>
    <div class="idhx"><span class="sp">SP <b>${sp == null ? "—" : Number(sp).toLocaleString("ja-JP")}</b>${st ? `<span class="idst">${st}</span>` : ""}</span>
      <div class="nm"><span class="lv">Lv.${esc(p.level ?? "—")}</span><${tag} class="idn">${esc(identName(p))}</${tag}>${p.nickname ? `<span class="spn">${esc(p.species_ja)}</span>` : ""}${identSx(p)}</div>
      <span class="sub">${specTag(p)}${p.nature ? `<span>${esc(p.nature)}</span>` : ""}${identIngs(p, L)}${identGolds(p, L)}</span></div>${side ? `<span class="idhs">${side}</span>` : ""}</div>`;
};
function identHead(p, { L = p.level, side = "", cls = "" } = {}) {
  return identHeadHtml(p, { L, side, cls, tag: "h2", st: isCand(p) ? "育成候補" : "レギュラー" });
}
// 個体の行の見出し（一括更新の新規・更新の行の頭。2026-11-30 利用者「ここの情報量、おてつだいとかの上部と揃えられる？」。docs/notes/ds-bulk-row.md）：
//  個体の見出しと同じ形・同じ情報で、違いは 2 つだけ。名前は見出し（h2）でなく文字（新規の行の頭はボタンで、中に見出しを置けない）。
//  今の区分は出さない（行の区切りのボタン「育成候補｜レギュラー｜除外」が同じことを言う。利用者の引き算の方針）。右上の操作も持たない
function identRowHead(p, { L = p.level } = {}) {
  return identHeadHtml(p, { L, side: "", cls: "", tag: "span", st: "" });
}

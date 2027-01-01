// ボックス 56-card.js：歯車のメニューの「画像で保存」（おてつだいを開いているとき）。個体とおてつだいを縦 1 列の 1 枚の PNG にして、端末に保存する。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  中身は画面の部品（identHead、statsStrip、resultCells、infoRow など）をそのまま使い、計算の条件と時間帯もおてつだいの面の今のもの。
//   条件が中立と違うときは、違う条件を 1 行で添える（数だけが独り歩きしないように）。画像はいつもダークで、名前は種族名（ニックネームは載せない）
//   産量の枠を開いていれば、画像でも開いた形（内訳の円グラフ）で載せる
//  作り方：部品の HTML と、ページの <style>、絵（束の base64）、使う字だけの書体を 1 つの SVG（foreignObject）に入れ、canvas に描く。
//   SVG の中からは外のファイルを読めないので、絵と書体は data: で埋める
//  保存は能力 downloads。使えない基盤（null）では、メニューに項目を出さない。作るのに待ちが入るので、ダイアログで画像を見せてから「保存」を押してもらう
//   （押した処理の中で save を呼ぶ）
//  待ちを短くする：書体は、手持ちの個体に出る字をまとめて 1 回だけ、起動の後の手すきに取っておく。SVG は歯車を押した時点で組み始め、
//   ダイアログには SVG をそのまま先に見せて、その間に PNG を作る（WebKit では PNG ができてから見せる）
let cardDl = null; // 能力 downloads（使えなければ null）
let cardDlg = null; // 開いているダイアログ { svg（cardSvg の返り値）, view（見せている画像の URL）, blob（PNG）, url, err, saving, back, ov }
const CARD_W = 400, CARD_SCALE = 3; // 画像の幅（CSS の px）と、1px を何画素で描くか。幅は src/box/card.css の .shcard と同じ
// 起動の後に 1 回だけ、保存できるかを確かめる（返事まで長いことがあるので待たない）
async function cardInit() {
  try { cardDl = await window.claude.use("downloads"); } catch { cardDl = null; }
  if (cardDl) (window.requestIdleCallback ?? ((f) => setTimeout(f, 2000)))(() => cardFont(""));
}
// 出せるか：保存できて、計算できる個体
const cardShown = (id) => !!cardDl && rows.some((r) => r.p.id === id && !r.block);
// 歯車のメニューの項目（70-actions.js）。おてつだいを開いているときだけ出し（レギュラー選抜の面では、前に開いた個体のおてつだいが隠れて残っている）、出した時点で SVG を組み始める
function cardItem() {
  if (current == null || document.documentElement.dataset.pane === "list" || !$("detail").getClientRects().length || !$("detail").querySelector(".yvals") || !cardShown(current)) return "";
  cardPrep(current).catch(() => {}); // 失敗は、項目を押したときに知らせる
  return `<button type="button" role="menuitem" data-act="img">${MI_IMG}画像で保存</button>`;
}

// ── 中身 ──
// 中立と違う条件（稼働時間は時間帯の行に出す）
function cardConds(p) {
  const c = cond(p.id), sp = calcP(p).species_ja, [ind] = loadInd(p.id), room = (k) => seedOn(p.id, k) && seedRoom(p.id, k);
  return [
    sp !== p.species_ja ? `${p.species_ja}から進化` : "", room("silver") ? "銀種" : "", room("gold") ? "金種" : "",
    c.mint && !p.mint_used ? "真っ白ミント" : "", c.slept !== "now" ? `眠った時間 ${pmSleepL(c.slept)}` : "",
    CAMP ? "いいキャンプチケット" : "", SNEAKY ? "常時いつのまに育成" : "", FAV ? "好きなきのみ" : "", SPD !== 1 ? `おてつだいスピードダウン ${spdL(SPD)}` : "",
    ind.help_bonus !== ownHelpBonus(ind) ? `おてつだいボーナス ${ind.help_bonus}人` : "",
  ].filter(Boolean);
}
// 時間帯の行：2 つとも並べ（昼夜のアイコン、回数、稼働時間と睡眠時間）、産量の時間帯でない方を薄くする。1 日なら 2 つとも濃い
function cardBand(id) {
  const c = cond(id), one = (b) => {
    const min = b === "aw" ? c.awake : c.sleep, n = sim(id, c.lv, b === "aw" ? "awake" : "sleep", min).helps;
    return `<span${BAND === b || BAND === "day" ? ' class="on"' : ""}>${b === "aw" ? SUN : MOON}<b>${b === "aw" ? "起床中" : "睡眠中"}</b> ${n}回 / ${hm(min)}</span>`;
  };
  return `<p class="shband">${["aw", "sl"].map(one).join("")}</p>`;
}
function cardEl(p) {
  const id = p.id, q = { ...calcP(p), nickname: null }, lv = q.level, conds = cardConds(p), t = typeOf(q), [ind] = loadInd(id), pre = { ...PRE };
  const el = document.createElement("div");
  el.className = "shcard";
  el.innerHTML = `${identHead(q, { L: lv })}${statsStrip(id)}${resultCells(id)}${cardBand(id)}${conds.length ? `<p class="shcond">${conds.map((x) => `<span>${esc(x)}</span>`).join(" / ")}</p>` : ""}
    <div class="info"><div class="irows">${infoRow("きのみ", infoBall(t ? imgUrl(`berry/${t}.webp`) : null, ind.derived().berry_count, "きのみ", 0))}${infoRow("食材", `<span class="iings">${infoIngs(p.ingredients, lv)}</span>`)}</div>
    <section class="isec">${infoSkill(ind.main_skill?.name, ind.main_skill?.level)}<div class="isubs">${infoSubs(ind.subskills, lv)}</div></section>
    <div class="irows">${infoRow("せいかく", infoNature(p))}${infoRow("一緒に眠った時間", infoSleep(p.sleep_together_minutes))}</div></div>`; // 並びは個体情報の画面と同じ。スキルとサブスキルは、産量と同じ仮定（進化、たね）を当てた後のもの
  Object.assign(PRE, pre); // resultCells は画面の「?」の中身も替えるので戻す
  // SP は今の Lv と姿の値なので、仮定の Lv か進化のときは出さない。Lv は「今 → 仮定」で書く
  if (lv !== p.level || q.species_ja !== p.species_ja) {
    const sx = el.querySelector(".sxs")?.outerHTML ?? "";
    el.querySelector(".idhx .sp").innerHTML = `<span class="lv">Lv.${esc(p.level)}${lv !== p.level ? ` → <b>Lv.${esc(lv)}</b>` : ""}</span>${lv !== p.level ? "<span>で計算</span>" : ""}${sx}`;
  }
  // 画像では使わない部品：押す所（入口、「?」）、閉じた枠の中の円グラフ、下に同じ中身が並ぶ見出しの食材とせいかく、レギュラーの印、上がった印
  el.querySelectorAll('.yv[aria-expanded="false"] :is(.ypw, .yrt), .yrq, .yside:not(:has(.dnote)), .idig, .idhx .na, .idhr, .slim .up').forEach((x) => x.remove());
  return el;
}

// ── 描く ──
const cardImgSrc = new Map(); // img/ のパス → data: の URL
const blobData = (b) => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ng(r.error); r.readAsDataURL(b); });
// 絵の URL（束から作った blob:、束の無い build ではファイル）を data: にする。読めない絵は空にし、画像は止めない（覚えずに、次に作るときに読み直す）
async function cardSrc(u) {
  if (!u || u.startsWith("data:")) return u || "";
  if (!cardImgSrc.has(u)) {
    const rel = [...PACK_URL].find(([, v]) => v === u)?.[0];
    try { cardImgSrc.set(u, rel ? `data:image/webp;base64,${PACK[rel]}` : await blobData(await (await fetch(u)).blob())); } catch { return ""; }
  }
  return cardImgSrc.get(u);
}
// 使う字だけの書体（Google Fonts の text=）。@font-face の CSS（書体は data:）を返す。取れなければ端末の書体で描く
//  初めの 1 回に、手持ちの個体の画像に出る字をまとめて取り、足りない字があるときだけ取り直す。
//  ページにも同じ書体を CARD_FONT の名前で足し、行の幅と高さを画像と同じ書体で測る
const CARD_FONT = "Box Card";
const CARD_WORDS = `${String.fromCharCode(...Array.from({ length: 94 }, (_, i) => 33 + i))}→×個回人体時分秒下位で計算平均エナジー起床中睡眠中からに進化いつのまに育成にならないおてつだい時間最大所持数食材確率スキル確率きのみせいかく銀種金種真っ白ミント一緒に眠った時間常時いいキャンプチケットスピードダウンボーナスなし今その他の`; // 画像に決まって出る字
const cardChars = new Set(); // 取った（取ろうとしている）字
let cardFontJob = null;
function cardFont(text) {
  if (!cardChars.size) {
    const own = rows.map(({ p }) => { try { return cardElText(p); } catch { return ""; } });
    for (const x of [CARD_WORDS, Object.values(FX_SHORT).join(""), Object.values(U.INGREDIENT_JA).join(""), Object.values(ID_GOLD).join(""), ...own]) for (const c of x) if (c.trim()) cardChars.add(c);
  }
  const more = [...text].filter((c) => c.trim() && !cardChars.has(c));
  if (more.length) { more.forEach((c) => cardChars.add(c)); cardFontJob = null; }
  return cardFontJob ??= cardFontGet([...cardChars].sort().join("")).catch(() => { cardFontJob = null; return ""; }); // 取れなければ、次に作るときに試し直す
}
const cardElText = (p) => [p.species_ja, p.main_skill?.name, infoNature(p), infoSubs(p.subskills, p.level)].join("").replace(/<[^>]*>/g, "");
async function cardFontGet(chars) {
  const res = await within(fetch(`https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400..700&text=${encodeURIComponent(chars)}`), 8000);
  if (!res.ok) throw new Error(res.status);
  const urls = [...new Set([...(await res.text()).matchAll(/url\(["']?(https:[^)"']+)["']?\)/g)].map((m) => m[1]))];
  if (urls.length !== 1) throw new Error("字を絞らない書体の一覧が返った"); // 全部を埋めると重い
  const buf = await within(fetch(urls[0]).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); }), 8000);
  const face = new window.FontFace(CARD_FONT, await buf.arrayBuffer(), { weight: "400 700" });
  document.fonts.add(await face.load());
  return `@font-face { font-family: "${CARD_FONT}"; font-weight: 400 700; src: url(${await blobData(buf)}); }`;
}
const cardCss = () => [...document.styleSheets].filter((s) => s.ownerNode?.tagName === "STYLE").map((s) => [...s.cssRules].map((r) => r.cssText).join("\n")).join("\n");
// 高さは、ページの中の見えない所に置いて測る（面の CSS が #detail の中だけに効くので、同じ所に置く）。測り終えるまで手を離さない
function cardHeight(el) {
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden";
  box.append(el); $("detail").append(box);
  const h = Math.ceil(el.getBoundingClientRect().height);
  box.remove();
  return h;
}
// 画像の SVG（data: の URL）と大きさ。同じ個体、条件、時間帯、開いた枠なら、組んだものを使い回す
//  待つ間に個体か条件が変わったら捨てる（古い鍵に新しい条件の画像を残さない。画面の順位の計算も取り消さない）。書体か絵が欠けたものも、使い回さない
let cardJob = null; // { key, job }
const clearCard = () => { cardJob = null; }; // 個体のデータを読み直したとき（clearMemos）
const cardKey = (id) => `${rankKey(id)}|${BAND}|${DET}`;
function cardPrep(id) {
  const key = cardKey(id);
  if (cardJob?.key !== key) {
    const me = cardJob = { key, job: cardSvg(id, key) }, drop = () => { if (cardJob === me) cardJob = null; };
    me.job.then((r) => { if (r.lack) drop(); }, drop);
  }
  return cardJob.job;
}
async function cardSvg(id, key) {
  const same = () => { if (current !== id || cardKey(id) !== key) throw new Error("待つ間に個体か条件が変わった"); };
  // 順位は裏で計算している。今の条件の順位が出るのを待つ
  while (!rankMemo.has(rankKey(id))) { await rankRun(id); if (!rankMemo.has(rankKey(id))) await new Promise((r) => setTimeout(r, 50)); same(); }
  const p = rows.find((r) => r.p.id === id).p, el = cardEl(p), q = calcP(p), font = await cardFont(el.textContent);
  let lack = !font;
  const h = cardHeight(el);
  await Promise.all([["img", "src"], ["image", "href"]].flatMap(([t, a]) => [...el.querySelectorAll(t)].map(async (i) => { const u = i.getAttribute(a), d = await cardSrc(u); if (u && !d) lack = true; i.setAttribute(a, d); })));
  const wrap = document.createElement("div"); wrap.id = "detail"; wrap.style.cssText = `zoom:${CARD_SCALE};height:${h}px;background:var(--bg)`; wrap.append(el); // 高さの端数の行が透けないよう、地は包みにも塗る
  // 拡大は、SVG の座標（viewBox、transform）でなく中の HTML の zoom で掛ける。WebKit（iPhone）は、foreignObject の中の position や opacity を持つ部品に SVG の座標の拡大を掛けず、
  //  その部品だけが小さく左上に寄って描ける
  const w = CARD_W * CARD_SCALE, H = h * CARD_SCALE;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" data-theme="dark" width="${w}" height="${H}"><style><![CDATA[${font}\n${cardCss()}]]></style><foreignObject x="0" y="0" width="${w}" height="${H}">${new window.XMLSerializer().serializeToString(wrap)}</foreignObject></svg>`;
  return { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, w, h: H, lack, name: `${q.species_ja.replace(/[\\/:*?"<>|]/g, "")}_Lv${q.level}.png` };
}
// WebKit は、SVG を読み終えたと知らせた後に中の絵と書体を読むことがあり、初めの 1 回は欠けて描ける。
//  小さく描いて比べ、続けて 2 回同じ絵になるまで読み直す。Blink と Gecko は読み終えてから知らせるので 1 回で済む
const CARD_RETRY = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium/.test(navigator.userAgent);
async function cardPng({ src, w, h }) {
  const load = async () => { const im = new Image(); im.src = src; await im.decode(); return im; };
  let im = await load();
  if (CARD_RETRY) {
    const sw = Math.round(w / 4), sh = Math.round(h / 4), sx = Object.assign(document.createElement("canvas"), { width: sw, height: sh }).getContext("2d", { willReadFrequently: true });
    const peek = () => { sx.clearRect(0, 0, sw, sh); sx.drawImage(im, 0, 0, sw, sh); return sx.getImageData(0, 0, sw, sh).data; };
    let prev = peek();
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 80));
      im = await load();
      const now = peek();
      if (now.every((v, j) => v === prev[j])) break;
      prev = now;
    }
  }
  const cv = Object.assign(document.createElement("canvas"), { width: w, height: h });
  cv.getContext("2d").drawImage(im, 0, 0, w, h);
  const blob = await new Promise((ok) => cv.toBlob(ok, "image/png"));
  if (!blob) throw new Error("画像を書き出せない");
  return blob;
}

// ── ダイアログ（確かめのダイアログの形） ──
const CARD_ERR = { host_unavailable: "このアプリでは保存できません。ブラウザでボックスを開くと保存できます。", rate_limited: "続けて保存しようとしました。少し待ってから、もう一度押してください。" };
function cardOpen(id) {
  if (cardDlg || !cardShown(id)) return;
  const me = cardDlg = { back: $("gear"), svg: null, blob: null, err: null, saving: false };
  me.ov = overlayOpen(() => cardClose(true));
  cardDraw();
  $("carddlg").querySelector('[data-card="no"]').focus({ preventScroll: true });
  const tag = busyTake("card"), on = () => cardDlg === me;
  (async () => {
    try {
      me.svg = await cardPrep(id); if (!on()) return;
      if (!CARD_RETRY) { // 先に画像を見せる。WebKit では、縮めて見せた SVG の中の部品がずれ、絵も欠けうるので、PNG ができてから見せる
        me.view = me.svg.src;
        cardDraw();
        await $("carddlg").querySelector("img").decode().catch(() => null);
        await new Promise((r) => setTimeout(r, 0));
      }
      me.blob = await cardPng(me.svg); if (!on()) return;
      if (CARD_RETRY) me.view = me.url = URL.createObjectURL(me.blob);
      cardDraw();
      $("carddlg").querySelector('[data-card="ok"]').focus({ preventScroll: true });
    } catch (e) { console.warn("画像を作れなかった", e); me.err = "画像を作れませんでした。"; if (on()) cardDraw(); }
  })().finally(() => busyOff(tag));
}
function cardDraw() {
  let el = $("carddlg");
  if (!el) { el = document.createElement("div"); el.id = "carddlg"; appRoot().append(el); }
  const d = cardDlg;
  morph(el, `<div class="cdlg shdlg" role="dialog" aria-modal="true" aria-labelledby="card-h"><div><h2 id="card-h">画像で保存</h2>
    ${d.view ? `<img src="${d.view}" width="${d.svg.w}" height="${d.svg.h}" alt="保存する画像">` : d.err ? "" : `<p role="status">画像を作っています…</p>`}
    ${d.err ? `<p class="warn" role="alert">${esc(d.err)}</p>` : ""}
    <div class="row"><button type="button" class="btn2" data-card="no">閉じる</button><button type="button" class="btn1" data-card="ok"${d.blob && !d.saving ? "" : " disabled"}>保存</button></div></div></div>`); // 描いてある画像は読み直さない（60-render.js）
}
function cardClose(byBack = false) {
  const d = cardDlg; if (!d) return;
  cardDlg = null; $("carddlg")?.remove();
  if (!byBack) overlayClosed(d.ov);
  if (d.url) setTimeout(() => URL.revokeObjectURL(d.url), 1000);
  if (d.back?.isConnected) d.back.focus({ preventScroll: true });
}
function cardSave() {
  const d = cardDlg; if (!d?.blob || d.saving) return;
  const job = cardDl.save({ filename: d.svg.name, data: d.blob }); // 押した処理の中で呼ぶ
  d.saving = true; d.err = null; cardDraw();
  job.then(() => { if (cardDlg === d) cardClose(); toast("画像を保存しました"); }, (e) => {
    if (cardDlg !== d) return;
    d.saving = false;
    if (e?.code !== "declined") d.err = CARD_ERR[e?.code] ?? "画像を保存できませんでした。"; // 利用者がやめたときは、何も言わずに元の形へ
    cardDraw();
  });
}
document.addEventListener("click", (e) => { const b = e.target.closest?.("#carddlg [data-card]"); if (b) { if (b.dataset.card === "ok") cardSave(); else cardClose(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && cardDlg) cardClose(); });
document.addEventListener("click", (e) => { if (e.target.closest?.('#cmenu [data-act="img"]')) cardOpen(current); });

// ボックス 50-uc5.js：3 枚目の食材活用のつなぎ（読み込み、入れ物、エースの行、キャンチケと稼働時間の受け渡し、取っておく仕組み）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 同じ module の top-level の名前として、ファイルをまたいで見える（2026-11-05 面ごとに分けた。docs/design.md「ボックスの面の区画」）
// 食材の活用（UC5）：3 枚目の面の中の入れ物（<section class="uc5">）に食材活用の画面を作り、この個体をエースにする。
// 2026-11-06（利用者「Iframe って今も必要なの？」→「やろうか」）: 前は旧版のページ（uc5/index.html）を中のページとして開き、エース・キャンチケ・稼働時間を
//  URL と知らせ（postMessage）で渡していた。いまは食材活用を初めて開くときに、その CSS と JS（uc5/style.css、uc5/kit/*.js、uc5/uc5/*.js、uc5/app.js）を読み、
//  window.UC5MOUNT(B) を呼んで画面を作る。キャンチケと稼働時間は戻り値の setCamp と setAwake で渡し、食材活用の中で稼働時間を変えたら B.awakeChanged が呼ばれる（値は cond(id).awake の 1 つ）
let UC5 = null;
// 育成候補（status=candidate）は食材活用の個体の写しから外れているが、エースとしては開ける（2026-11-05 利用者「導線封鎖まだいる？計算レベル変えれるし」）。
//  ボックスがエースの行を作れれば開ける（ほかのエースのメンバーの候補には入らない）
const uc5Ok = (id) => !!UC5 && (UC5.ok.has(id) || (/^育成検討中/.test(UC5.why.get(id) ?? "") && uc5AceRows(id) != null));
const uc5Drill = (id) => uc5Ok(id) ? `<button class="drill sm" type="button" data-act="uc5">食材活用</button>` : `<span class="drill sm off" aria-disabled="true">食材活用</span>`;
// おてつだいの面の計算レベル（育成後）を、食材活用のエースに当てる（2026-11-04 利用者「食材計画、お手伝い側の計算レベルが反映されてない？」）。
// 育成後の個体（loadInd：最終進化、銀種を全部使う）から、食材活用の個体の写し（calc/js/uc5data.js の compute と同じ形）の行を作り、
// 食材活用を開くときに、個体の写しのエースの行をこれで差し替える（uc5Open。前は window.UC5ACE に置き、中のページの boot.js が差し替えていた）。
// ほかのメンバーは今の Lv のまま。作れなければ null（今の Lv で開く）
let D5 = null;
let DS5 = null; // 食材活用の個体の写し（uc5/kit/data.js。一覧を描き終えた後に読む。70-actions.js の uc5DataLoad。2026-11-22）。開くたびに写して使う（エースの行を差し替えるので）
// 食材活用の部品と写しを置く口（70-actions.js の start、uc5DataLoad、uc5Pending。2026-11-30 状態の持ち主）。渡した鍵だけを書く
function setUc5(o) { if ("UC5" in o) UC5 = o.UC5; if ("D5" in o) D5 = o.D5; if ("DS5" in o) DS5 = o.DS5; }
// 今の Lv で、エースの行を変える条件（真っ白ミント、今の Lv のたねと進化ブースト、眠った時間）が既定と違うか。違えば今の Lv でも行を作る（2026-11-29 backlog 33 段 10 の指摘 12。
//  前は今の Lv ではいつも写しの行のままで、これらが食材活用のエースに入らなかった）
const uc5NowCustom = (id) => { const c = cond(id); return !!(c.mint || c.silver || c.gold || c.fevo || c.slept !== "now"); };
// エースの行を作る条件の鍵（入れ物の data-ck。uc5Frame が比べ、変わったら開き直す）。loadInd が見る条件だけ。D5 が無ければ行を作らないので空
const uc5CondKey = (id) => {
  if (!D5) return `${SPD}`; const c = cond(id);
  return `${SPD}|` + (c.lv == null ? `n|${c.mint ? "M" : ""}${c.silver ? "S" : ""}${c.gold ? "G" : ""}${c.fevo ? "F" : ""}|${c.fevo ? c.evo ?? "" : ""}|${c.slept}`
    : `t|${c.mint ? "M" : ""}${c.silver ? "s" : ""}${c.gold ? "g" : ""}${c.fevo ? "F" : ""}|${c.fevo ? c.evo ?? "" : ""}|${c.slept}`);
};
function uc5AceRows(id) {
  const lv = cond(id).lv, cand = !UC5?.ok.has(id); if ((lv == null && !cand && !uc5NowCustom(id)) || !D5) return null; // 育成候補は今の Lv でも作る（写しに行が無いので）
  try {
    const [ind, r] = loadInd(id, lv), rec = r.record, JA = U.INGREDIENT_JA;
    const ctx = { species: data.species, evolution: data.evolution, spByName: Object.fromEntries(data.species.species.map((x) => [x.name, x])) };
    const members = [], rates = [], helps = [];
    for (const camp of [false, true]) {
      const a = D5.analyze(ind, camp, null, ctx);
      const h = { id, camp, hph: a.hph, type: a.type, species: a.species }; if (a.skill) h.skill = a.skill; helps.push(h);
      const main = []; for (const i of ind.ingredients) if (i.key && i.slot_level > 1 && ind.level >= i.slot_level && !main.includes(JA[i.key])) main.push(JA[i.key]);
      let pat = ""; try { pat = D5.pattern(rec, ctx.spByName); } catch (e) { /* 型が決まらなければ空 */ }
      members.push({ id, individual: null, species: rec.species_ja, level: ind.level, camp, slots: D5.opened(ind).map(([k, c]) => `${JA[k]}${c}`).join("・"), main: main.join("・"), verified: rec.verified, pattern: pat, specialty: rec.specialty });
      for (const [k, v] of Object.entries(a.rate)) rates.push({ id, camp, ingredient: JA[k], per_hour: v });
    }
    return { id, lv, members, rates, helps, name: data.db.pokemon.find((x) => x.id === id)?.nickname || rec.species_ja };
  } catch (e) { return null; }
}
// 食材活用の候補の並び（個体 id の列）とメインスキルの名前・Lv・絵を、反映待ちを重ねた個体（data.db）から作る（2026-11-29 backlog 33 の不具合 2）。
//  前は個体の写し（DS5）だけを作り直し、並び（kit/img.js の UC5ORDER）とスキル（kit/sk.js の UC5SK）は build のときのままで、
//  新しく足した個体が一覧の最後に回り、直したスキルの Lv が古いまま出た。build と同じ関数（calc/js/uc5data.js の boxOrder、skillKit）で作るので、
//  反映待ちが無ければ build のものと同じ中身になる。作れなければ null（食材活用は build のものを使う）
function uc5Kit5() {
  try {
    if (!D5?.boxOrder || !D5?.skillKit) return { order: null, sk: null };
    const sk = D5.skillKit({ db: data.db, species: data.species, skIdx: IMG?.skill || {}, v: IV });
    for (const g of [sk.box, sk.dex]) for (const x of Object.values(g)) if (x.img) x.img = iconSrc(x.img); // メインスキルの絵は SVG（00-base.js の iconSrc）
    return { order: D5.boxOrder(data.db), sk };
  } catch (e) { return { order: null, sk: null }; }
}
// 写しに行の無いエース（育成候補）の表示名。写しのほかの個体と重なれば「名前（id）」（calc/js/uc5data.js の buildDS と同じ決め方）
const uc5AceName = (ace, members) => members.some((m) => m.id !== ace.id && m.individual === ace.name) ? `${ace.name}（${ace.id}）` : ace.name;
// 食材活用に使えないときの文（#growth に出す）
const uc5No = (p) => `<p class="note">食材活用に使えない：${esc(UC5?.why.get(p.id) ?? "読み込めなかった")}</p>`;
// 食材活用の CSS と JS（build が dist/box/uc5/ に置く）。初めて開くときに 1 回だけ読む（ボックスを開く速さを落とさないよう、起動のときには読まない）。
//  JS は順に動く（計算の部品は前のものを使う。app.js は window.UC5MOUNT を置くだけ）。CSS はボックスの <style> より後ろに置く（同じ強さの規則で食材活用の方が勝つ）
import { stackedItem, stackedItemHtml, stackedItemCheck } from "./lib/stacked-item.js"; // stacked list item（テンプレートの部品）。食材活用は module でないので B.sli で渡す（同じ食材の型の組。2026-11-30）
const UC5FILES = ["uc5/kit/meals_all.js", "uc5/kit/img.js", "uc5/kit/sk.js", "uc5/uc5/team.js", "uc5/uc5/meal.js", "uc5/uc5/rank.js", "uc5/uc5/chips.js", "uc5/uc5/world.js", "uc5/uc5/value.js", "uc5/app.js"];
let uc5Kit = null;
const uc5Load = () => uc5Kit ??= new Promise((ok, ng) => {
  const got = (el) => new Promise((y, n) => { el.onload = y; el.onerror = () => n(new Error(`${el.getAttribute("src") || el.getAttribute("href")} を読み込めなかった`)); });
  const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "uc5/style.css";
  const all = [got(css)];
  document.body.append(css);
  for (const f of UC5FILES) { const s = document.createElement("script"); s.src = f; s.async = false; all.push(got(s)); document.body.append(s); }
  Promise.all(all).then(ok, (e) => { uc5Kit = null; ng(e); }); // 読めなかったら、次に開くときに読み直す
});
// 食材活用の画面の骨組み（前の uc5/index.html の body。中身は UC5MOUNT が描く）。一覧の id は #uc5list（ボックスの #list とぶつからないように）
const UC5DOM = `<div id="app">
  <section id="top"><button id="camp" class="btn" aria-pressed="true"><span class="sw"></span><span>キャンチケ</span></button></section>
  <section id="mealbar" aria-label="料理"></section>
  <section id="slots" aria-label="チーム"></section>
  <section id="fig" aria-label="食材の届き具合"></section>
  <div id="uc5list"></div>
</div>`;
// 食材活用を開く（#uc5box に入れ物を置く。使えるときだけ呼ぶ）。前に開いていた食材活用は捨てる（入れ物に 1 つだけ）。
//  読み込みと描画が済む（B.ready）までは入れ物を隠し、「読み込み中」を出す（読み込み中に白い面が出ないように。2026-11-04 利用者）
function uc5Open(p) {
  const ace = uc5AceRows(p.id);
  uc5Box.querySelector(".uc5")?.uc5?.destroy();
  uc5Box.innerHTML = `<div class="uc5w">${loading("読み込み中…")}<section class="uc5" lang="ja" data-ace="${esc(p.id)}" data-lv="${ace?.lv ?? ""}" data-ck="${esc(uc5CondKey(p.id))}" aria-label="${esc(p.nickname || p.species_ja)}の食材活用">${UC5DOM}</section></div>`;
  const el = uc5Box.querySelector(".uc5");
  uc5Load().then(() => {
    if (!el.isConnected) return; // 読み込む間に別の個体か計算レベルで開き直した
    // 個体の写しのエースの行を、おてつだいの面の計算レベル（育成後）のものに差し替える。育成候補は写しに行が無いので、名前はボックスのもの
    const ds = structuredClone(DS5);
    // おてつだいスピードダウン（アプリ全体で 1 つ。キャンチケと同じく全員に効く。2026-12-04 backlog 34 周 9）：写しの全員の回数を 1/SPD にする。
    //  エースの行（loadInd が SPD を当てて作る）は、この後に差し替えるので重ねて割らない
    if (SPD !== 1) {
      for (const h of ds.helps) { h.hph /= SPD; if (h.skill?.acts != null) h.skill = { ...h.skill, acts: h.skill.acts / SPD }; }
      for (const k of ["rates", "vrates"]) for (const r of ds[k] || []) r.per_hour /= SPD;
    }
    if (ace) {
      // 写しに無い育成候補の名前は、写しの個体の表示名と重なれば buildDS と同じく「名前（id）」にする（2026-11-29 backlog 33 段 10 の指摘 11）
      const nm = (ds.members.find((m) => m.id === ace.id) || {}).individual || uc5AceName(ace, ds.members);
      for (const k of ["members", "rates", "helps"]) ds[k] = ds[k].filter((x) => x.id !== ace.id).concat(ace[k].map((x) => (k === "members" ? { ...x, individual: nm } : x)));
    }
    const c = cond(p.id), kit = uc5Kit5();
    el.uc5 = window.UC5MOUNT({
      ident: identUc5,
      // 色違いの個体の絵（食材活用のメンバーは個体 id を持つ。ボックスの個体が色違いなら、写しの種族（育成後の種族を含む）の色違いの絵）
      pkShiny: (m) => { const q = data.db.pokemon.find((x) => x.id === m.id); const f = q?.shiny === true && IMG.shiny?.[m.species]; return f ? imgUrl(f) : null; },
      img: imgUrl, // 絵のシートから切り分けた絵の URL（00-base.js の imgUrl。UC5IMG のパスを替える）
      sli: { html: stackedItemHtml, attach: stackedItem, check: stackedItemCheck }, // check：オンの ✓（チームにいる個体、当てているおまかせ）
      order: kit.order, sk: kit.sk, // 反映待ちを重ねた個体の並びとスキル（無ければ食材活用は build のもの）
      // 食材活用の中でいいキャンプチケットを切り替えたら、全体の値にそろえ、おてつだいの面を描き直す（値はアプリ全体で 1 つ。2026-11-23 backlog 25）
      campChanged: (v) => { if (CAMP !== !!v) { setCampAll(!!v, { uc5: false }); if (current != null) renderDetail(); } }, // メンバーの行の頭（個体の行のコンポーネント。15-ident.js。設計書「個体の識別」）
      root: el, DS: ds, ace: p.id, camp: CAMP, awake: c.awake, aceLv: ace?.lv ?? null,
      ready: () => { el.dataset.ready = "1"; },
      closePop, pre: (f) => { PRE.uc5 = f; },
      // 食材活用の図を横になぞって起床中の稼働時間を変えたら、おてつだいの面のスライダーと値、確率分布をそろえる（2026-11-05。値は cond(id).awake の 1 つ）
      awakeChanged: (m) => { const v = Math.max(60, Math.min(AWAKE_MAX, Math.round(m / 30) * 30)); if (v !== cond(p.id).awake) { cond(p.id).awake = v; if (current === p.id) { syncAwake2(); syncSkill3(); } } },
    });
  }).catch((e) => {
    if (!el.isConnected) return;
    el.closest(".uc5w").outerHTML = `<p class="note">食材活用を開けません：${esc(e?.message || e)}</p>`;
  });
}
// 食材活用の置き場（2026-11-06 利用者「食材活用、他と作り違うの？前に開いていた 3 ページがちらつく」）。
//  前は #growth の中に置き、3 枚目を育成計画や確率分布に替えると innerHTML の差し替えで捨てていた。食材活用に戻るたびに一から作り直し、
//  計算もやり直し、組んだチームも消えていた。いまは #growth の隣の #uc5box に置き、ほかの面にしている間は隠しておく（DOM から外さない）。
//  同じ個体・同じ計算レベル（uc5Frame）の食材活用に戻るときは、そのまま見せる。作り直すのは、別の個体か別の計算レベルで開くときだけ（入れ物に 1 つだけ）
const uc5Box = $("uc5box");
// 3 枚目に食材活用の入れ物を見せるか、#growth（育成計画、確率分布、使えないときの文）を見せるか
const uc5Show = (on) => { uc5Box.hidden = !on; $("growth").hidden = on; };
// いま開いている、この個体の食材活用の画面の操作（setCamp、setAwake）。開いていないか、まだ読み込み中なら null
const uc5Api = () => uc5Frame()?.uc5 ?? null;
// 隠していた食材活用を見せるときに、キャンチケと稼働時間をいまの値にそろえる（隠している間にも渡しているが、念のため。どちらも同じ値なら中は何もしない）
const uc5Sync = () => { const a = uc5Api(); if (a && current != null) { a.setCamp(CAMP); a.setAwake(cond(current).awake); } };
// 指で横に滑らせて面を替えたときも、いま見ている面（html[data-pane]）をそろえる。前はボタンで移ったときだけ書いていたので、
// 横に滑らせて食材活用を開くと「おてつだい」のままで、食材活用の中から右へ滑らせても戻れなかった（2026-11-04 利用者）
let paneT = 0;
panes.addEventListener("scroll", () => {
  if (slide || document.documentElement.classList.contains("shoot")) return; // ボタンで滑らせている間は、行き先の面を showPane が書いている
  clearTimeout(paneT);
  paneT = setTimeout(() => {
    if (document.documentElement.classList.contains("shoot")) return; // 撮るときは面を 1 本に並べ直すので、位置から面を決めない
    const x = panes.scrollLeft, two = matchMedia("(min-width: 720px) and (max-width: 1079px), (horizontal-viewport-segments: 2)").matches;
    if (matchMedia("(min-width: 1080px)").matches && !two) return; // 3 枚が並ぶ幅では滑らない
    // いまの流れ（html[data-flow]）の面だけを見る。使わない面は置いていない（offsetLeft が 0 になる）ので、並びから外す（2026-11-07）
    const seq = flowSeq(), els = seq.map((k) => $(`${k}-pane`));
    const at = els.reduce((b, el, i) => (Math.abs(el.offsetLeft - x) < Math.abs(els[b].offsetLeft - x) ? i : b), 0);
    const name = two ? seq[Math.min(seq.length - 1, at + 1)] : seq[at];
    // 2 枚ずつの幅で一覧＋おてつだいを見ているときは、さっきまで一覧だけを見ていた場合も「おてつだい」に寄せない（一覧の印はそのまま）
    if (two && name === "detail" && document.documentElement.dataset.pane === "list") return;
    document.documentElement.dataset.pane = name;
  }, 120);
}, { passive: true });
// 同じ個体・同じ計算レベル・同じ条件（ミント、たね、進化、眠った時間。uc5CondKey）で開いている食材活用の入れ物（無ければ null。どれかを変えたら開き直す。
//  2026-11-29 backlog 33 段 10 の指摘 12：前は計算レベルだけを比べ、おてつだいの面で条件を変えてもエースが開いたときのままだった）
const uc5Frame = () => { const lv = current != null && cond(current).lv != null && D5 ? String(cond(current).lv) : "", ck = current != null ? uc5CondKey(current) : ""; return uc5Box.querySelector(`.uc5[data-ace="${CSS.escape(current ?? "")}"][data-lv="${lv}"][data-ck="${CSS.escape(ck)}"]`); };

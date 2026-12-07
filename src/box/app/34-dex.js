// ボックス 34-dex.js：一覧の下の段の図鑑（dexView。10-list.js の renderList から）と、系統のタイルを押して比較の面（35-cand.js の openCand）を開く操作。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  一覧の下の段の「図鑑」（2026-11-22 から、レギュラーの段の下に続ける 1 本の一覧。backlog 17。前は頭の「レギュラー｜図鑑」の切り替え）。図鑑はゲームの全種族を進化の系統にまとめ、進化前の種族のタイプで分けて 5 列に並べる
//  （絵と名前は進化前、右上の札はレギュラーと育成候補を合わせた体数（2026-11-21。前は育成候補だけ）。手持ちの無い系統は点線の枠で薄く、押せない。2026-11-19 backlog 12 で決めた形）。
// 一覧：図鑑（10-list.js の renderList から）。タイプの並びは TYPE_JA の順、タイプの中は進化前の図鑑番号の順
//  系統のタイルは進化前の名前と絵で、進化前のタイプの段に置く。系統の中に別のタイプの姿がいれば、そのタイプの段にも同じ系統のタイルを出す
//  （名前と絵は、系統の中でそのタイプを持ついちばん手前の姿。2026-11-21 利用者「一覧の氷にいない」「進化でタイプが変わる個体もいないことにちょっと違和感」。
//  最終進化ごとのタイルにする案は「進化前で運用するやり方が完全否定されちゃう」ので採らない）。どのタイルから開いても、比べる姿はそのタイプで決める（data-fto）
function dexView() {
  const own = new Map(); // 系統 → { reg, cand }
  for (const { p } of rows) { const f = famOf(p), o = own.get(f) ?? { reg: 0, cand: 0 }; o[isCand(p) ? "cand" : "reg"]++; own.set(f, o); }
  const ev = data.evolution.species, st = (s) => ev[s.name]?.stage ?? 0;
  const fams = new Map(); // 系統 → 種族の並び
  for (const s of data.species.species) { const f = famOfKey(s.name); fams.set(f, [...(fams.get(f) ?? []), s]); }
  const tiles = []; // { t, f, rep（名前と絵の種族）, to（比べる姿。元のタイルは null）, id（並べる番号） }
  for (const [f, ms] of fams) {
    const root = famInfo(f).root ?? ms[0];
    // 比べる姿は、選んだタイプの段と系統（タイプを含む）だけで決める：系統の中でそのタイプを持つ、いちばん先の段の姿（2026-11-21 利用者「変数はどのタイプから選んだか、と進化系統（タイプを含む）だけで」）。
    //  ミズゴロウの系統なら、水の段からはミズゴロウ（進化させない）、地面の段からはラグラージ。同じ段に同じタイプの姿が 2 つ以上（バケッチャの大きさなど）なら決めず、比較の面の既定に任せる
    const toOf = (t) => { const of = ms.filter((s) => s.type === t), top = Math.max(...of.map(st)), last = of.filter((s) => st(s) === top); return last.length === 1 ? last[0].name_ja : null; };
    tiles.push({ t: root.type, f, rep: root, to: toOf(root.type), id: root.id });
    for (const t of new Set(ms.map((s) => s.type))) {
      if (t === root.type) continue;
      const of = ms.filter((s) => s.type === t).sort((a, b) => st(a) - st(b) || a.id - b.id);
      tiles.push({ t, f, rep: of[0], to: toOf(t), id: root.id, extra: true });
    }
  }
  const on = (document.documentElement.dataset.flow ?? "").startsWith("cand");
  return Object.keys(TYPE_JA).map((t) => {
    const ts = tiles.filter((x) => x.t === t).sort((a, b) => a.id - b.id || a.rep.id - b.rep.id);
    if (!ts.length) return "";
    const n = ts.filter((x) => own.has(x.f)).length;
    // 数の札は、その系統のレギュラーと育成候補を合わせた数（2026-11-21 利用者「図鑑一覧に出す数、レギュラーと育成候補をあわせた合計として」。前は育成候補だけ）。
    //  系統の元のタイル（進化前のタイプの段）にだけ出す（2026-11-21 利用者「a でおけ」。前は足したタイルにも同じ数が並んだ）
    const html = ts.map(({ f, rep: r, to, extra }) => {
      const img = IMG.pokemon[r.name_ja] ? imgUrl(IMG.pokemon[r.name_ja]) : "", o = own.get(f);
      const inner = `<span class="pkw"><img class="pk" src="${img}" alt=""></span><span class="nm"><span>${esc(r.name_ja)}</span></span>`;
      return o ? `<button class="tile ftile" type="button" data-fam="${esc(f)}"${to ? ` data-fto="${esc(to)}"` : ""} aria-current="${on && candFam === f && (candTo ?? "") === (to ?? "")}" aria-label="${esc(r.name_ja)}の系統、手持ち ${o.reg + o.cand} 体">${inner}${!extra ? `<span class="mks"><span class="tag">${o.reg + o.cand}体</span></span>` : ""}</button>`
        : `<div class="tile off" role="img" aria-label="${esc(r.name_ja)}の系統、手持ちなし">${inner}</div>`;
    }).join("");
    return `<div class="gh"><img src="${iconSrc(`type/${t}.webp`)}" alt="">${esc(TYPE_JA[t])}<small>${n}／${ts.length}</small></div><div class="grid c5">${html}</div>`;
  }).join("");
}

$("list").addEventListener("click", (e) => {
  const f = e.target.closest(".ftile"); if (f) openCand(f.dataset.fam, f.dataset.fto ?? null);
});

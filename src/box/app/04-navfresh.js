// ボックス 04-navfresh.js：続きから開くかの決まり。DOM に触らない（test/navfresh.test.mjs が node --test で、このファイルだけを読んで試す）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 要件（2026-11-22 利用者）：「直前まで使っていたなら、その続きから開く。しばらく空いたら一覧から」。公開し直しの読み込み直し（backlog 09）と、
//  閉じて開き直したとき（08）を 1 つの決まりで扱う（利用者「6a 6b は同じ概念、同じ要件としてみなすことはできる？テストも一つ、なイメージ」）。
//  見分けるのは、保存した状態の時刻（05-navstate.js の navSnap の at。操作と、裏に回るときに書く）から何分たったかだけ。
//  前は時間で区切らず、いつも戻していた（2026-11-09）。開き直しのたびに、前に見ていた重い面の計算が一覧の表示を 0.7 秒遅らせていた（diag/boot-android、2026-11-22）
const NAV_FRESH_MIN = 10; // 区切りの分。根拠は無く、まず 10 分で入れた（2026-11-22）。使って合わなければ変える
// 続きから開くか。at は ISO の時刻の文字列。時刻が無い・読めない状態は「しばらく空いた」と見なす。端末の時計のずれで少し先の時刻（1 分まで）は許す
function navFresh(at, now = Date.now()) {
  const t = Date.parse(at ?? "");
  return Number.isFinite(t) && now - t >= -60e3 && now - t <= NAV_FRESH_MIN * 60e3;
}

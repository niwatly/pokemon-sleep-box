// ── ライセンス（作業の画面）──
//  歯車のメニューの「ライセンス」から開く。非公式であること、コードとゲームのデータの扱い、データの出典を書く（LICENSE の要約）。
//  ページは許した宛先の外へのリンクを持てないので、出典の場所は文字で書き、写して使えるようにする。nitoyon は名前とツールの名前だけにし、git の URL は書かない（2026-12-09 利用者「git url は消そうか」。URL は LICENSE にある）
const LICENSE_HTML = `<div class="lic stack">
  <section class="wsec"><h2 class="sh">このアプリについて</h2><div class="panel"><p>非公式のファンツールで、ゲームの権利者（株式会社ポケモンなど）とは関係がありません。開発者は収益を得ていません。</p></div></section>
  <section class="wsec"><h2 class="sh">ライセンス</h2><div class="panel"><p>アプリのコードは MIT License です。</p><p>ゲームのデータと絵は MIT の対象外で、権利は権利者にあります。使うのは非商用に限り、ボックスを人と共有しないでください。</p></div></section>
  <section class="wsec"><h2 class="sh">データの出典</h2><div class="panel"><p>ゲームのデータの数値は、次の 2 つから取りました。</p><div class="kv"><span class="k">nitoyon</span><span class="v">Calc Tools for Pokémon Sleep（MIT License）</span><span class="k">RaenonX</span><span class="v">ポケスリ攻略ツール<br><span class="selectable">pks.raenonx.cc</span></span></div><p class="muted">詳しくは、このアプリのリポジトリ（<span class="selectable">github.com/niwatly/pokemon-sleep-box</span>）の LICENSE にあります。</p></div></section>
</div>`;
// 作業の画面を開いたときに呼ばれる（openWork）
function openLicense() { $("license").innerHTML = LICENSE_HTML; }
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-act='license']")) openWork("license");
});

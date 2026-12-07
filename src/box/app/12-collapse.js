// collapsing tile。
//  Android の AppBarLayout ＋ CollapsingToolbarLayout（scroll｜exitUntilCollapsed｜snap、選べば enterAlways）の動きを、ブラウザの 1 本のスクロールの上に作る。
//  - 頭の行（.ct-head。上に貼り付いて残る）と本体（.ct-body）。どちらも面のスクロールの流れの中に、印（.ct-mark）の後に並べる
//  - 開き具合 o（0 で開いた形、Hc＝本体の高さで閉じた形）を、面のスクロール量 s と別の状態として持つ。リストのスクロール量は s − o として扱う
//
//  - 2 つの形：
//    ・くっついている（o ＝ min(s − 印の位置, Hc)。ふつうに送って閉じていく間。ほとんどの時間）：本体は流れのまま、頭の行は sticky。JS は何も動かさず、
//      ブラウザのスクロールと同じフレームで動く
//    ・離れている（o ＜ そのとき。表の途中で頭の行を押して開いた後）：本体を頭の行の下に貼り付け（sticky）、o の分だけ JS で頭の行の下へくぐらせる。
//      閉じきるか、表の上端に戻ると、くっついている形に戻る
//  - 下へ送る：先に o が増え（閉じる）、閉じきってからリストが流れる。上へ戻す：enterAlways なら先に o が減る（すぐ開く）、無ければリストが上端に着いてから開く
//  - 頭の行を押す：リストの途中でも開く・閉じる（o と s を同じ量だけ動かすので、見えていた行は本体の下端にくっついたまま）
//  - 指を離して途中なら、中点で開くか閉じるへ寄せる（snap。(距離 ÷ 高さ ＋ 1) × 150ms、600ms まで、減速の曲線）。指が触れている間は寄せず、触れたら止める
//  - iOS のバウンス（上端より上・下端より下）と、中身の高さが変わったときのスクロールは、開き具合の差分に入れない（MDC Web の top-app-bar、headroom.js と同じ）
//  - 測り値は描き直し（attach）と大きさの変化（ResizeObserver）のときだけ測り、書き込みは 1 フレームに 1 回（スクロールのたびに測ると配置の計算をやり直させる）
//  使い方：
//    const ct = collapsingTile(面, { enterAlways, snap, gap, onState, onOffset })
//      面：縦に送る要素（scrollTop を持つ）。動き方は Android の layout_scrollFlags と同じ考え：いつも scroll｜exitUntilCollapsed（頭の行は残る）、
//      enterAlways（上へ戻すとすぐ開く。既定は切）、snap（指を離して途中なら寄せる。既定は入）。gap は本体の下の隙間（px。既定 8）
//      onState(shut)：閉じきった・開いたが替わったとき。onOffset({ offset, range, fraction, follow })：開き具合が変わるたび（Android の OnOffsetChangedListener、
//      Compose の collapsedFraction）。offset は頭の行の下へくぐった量（px）、range は閉じきるまでの量（本体の高さ）、fraction は offset ÷ range（0 で開いた形、1 で閉じた形）、
//      follow は部品の下に貼り付かせたい要素の top（px。表の途中で開いた後だけ数、ほかは null）
//    ct.attach(入れ物)：描き直すたびに。入れ物は頭の行（.ct-head）と本体（.ct-body）を含み、その後ろに表などの中身を置く。HTML は collapsingTileHtml で作る
//    ct.toggle()、ct.expand()、ct.collapse()、ct.reset()、ct.shut
//    部品の下に貼り付かせたい要素（表の列の頭など）は、入れ物の中に置き、CSS で top: var(--ct-follow, 頭の行の高さ＋隙間) とする（部品は入れ物に --ct-follow を書くだけで、要素を名指ししない）
//  見た目の CSS は src/ds.css の「collapsing tile」（デザインシステムの部品の土台）。中身はテンプレートの src/lib/collapse.js
// 中身にあった経緯（移す前の注釈）：
//  quiet：開閉の動きの後、利用者がまだ送っていない（指・ホイール・キーが触れていない）
//  開いた直後に閉じていた
//  動かし始めに測り直す
//  ）：スクロールを一瞬止めて戻す
//  rAF の t はそのコマの始まりの時刻で、t0（押したときの performance.now()）より前になりうる。マイナスの k で逆向きに動き、閉じた形と見なされて貼り付きが外れていた
//  開閉の後、利用者がまだ送っていない間に届いたスクロール（ブラウザの位置合わせ、止めきれなかった慣性）は数えない。前は 400ms だけ数えず、それより遅く届くと閉じた */ }
//  利用者が送り始めた：ここからのスクロールは数える
import { collapsingTile, collapsingTileHtml } from "./lib/collapse.js";

---
paths:
  - "src/**"
---

# アプリ共通のデザインシステム

Claude の Artifact で作るアプリの見た目を、アプリをまたいで揃えるための定義。どのアプリでも同じ意味で現れるものはここで決め、ドメインのデータの形に依存するものは各アプリの設計書が決める。

## 原則

原則はどのドメインのアプリでも守り、「部品」の表に無い部品を作るときは、原則から決める。

表：原則

| # | 原則 |
|---|---|
| 1 | 押せるものは形で区別できる |
| 2 | 選択状態は可視化する |
| 3 | 今どこを操作しているかが分かる |
| 4 | 空と未入力は、中身のある状態と区別できる |
| 5 | 優先度は強弱で示し、主な操作は 1 画面に 1 つにする |
| 6 | 色は意味を持つときだけ使う |
| 7 | 画面は静かに保つ |
| 8 | 同じ情報を繰り返さない |
| 9 | 切り替えでレイアウトが動かない |
| 10 | 動きは前後の対応を見せるためだけに使う |
| 11 | 誰でも押せて読める |
| 12 | 端末で崩れない |

原則 7 と 8 は、直すときにも当てる。分かりにくさを説明の文や部品を足して補う前に、減らせる要素（同じことを言う文、別の物差しの数字、飾り）を探す。

## デザインの枠組み

アプリの見た目は、世界観、デザインシステム、画面の 3 層で決める。上の層が下の層の選び方を決め、下の層は上の層の言葉で説明できるようにする。

表：デザインの 3 層

| 層 | 決めること | 置き場 | 確かめ方 |
|---|---|---|---|
| 世界観 | 使う人、開く場面、扱う物の意味、キャラクター、美意識（目指す雰囲気、嫌なもの、良かった瞬間）。テイスト（絵の描き方、紙や素材の質感）もここ | 設計書の「世界観」（`.claude/rules/design-template.md`） | 方向の違うモックアップを 2〜3 枚並べ、利用者に選んでもらう |
| デザインシステム | どのアプリでも同じ意味で現れる部品、トークン、原則（この文書） | この文書と `src/ds.css`、`src/tokens.css`。アプリの足しは `design-system-app.md`、`src/ds-app.css`、`src/tokens-app.css` | 部品のカタログ（`src/catalog.html`）と回帰 |
| 画面 | 世界観とデザインシステムから、そのアプリの画面を組む | 設計書の「詳細設計」の「画面」 | 回帰、健全性、通し（設計書の雛形の「検証」） |

世界観は、デザインシステムの決まりのうち次の 3 つだけを、アプリの側で替えてよい。どれも設計書の「世界観」に理由を書き、`design-system-app.md` に替えた値を書く。

- **世界観の素材の色**：キャラクターの絵、紙や布の質感など、世界観の素材は「色は意味を持つときだけ使う」（原則 6）と「飾りの色は持たない」（「この定義が決めること」の 6）の外に置く。素材の色を部品の状態の色（`--act`、`--warn`、`--err`、`--ok`）に使わず、部品の色を素材の色にしない。素材は押せるものの形（枠、塗り）を持たない
- **世界観の素材の影**：素材に付ける影（貼った紙の影など）は、重なる面の影（`--shadow`）と分け、アプリのトークン（`src/tokens-app.css`。例：`--<素材>-shadow`）に置く。重なる面の影の決まり（「この定義が決めること」の 7）はそのまま守る
- **中立のトークンの値**：面と文字の色（`--bg`、`--surface`、`--tint`、`--line`、`--ink`〜`--ink3`）は、世界観の素材とテイストを合わせるために、アプリの `src/tokens-app.css` で値を替えてよい。替えるときは、意味（面の重なりの順、文字の強弱の順）を変えず、文字と背景のコントラストをライトとダークの両方で 4.5:1 以上に保つ。状態の色と `--act` は替えない

世界観の素材の色を「色の判定」（色の意味の表、コントラスト）で測らない。素材と部品が並んで浮くときは、色ではなくテイスト（線の太さ、塗りの質感、紙の地）の違いを疑い、中立のトークンの側を素材に寄せる。

## この定義が決めること、アプリに委ねること

どのアプリでも同じ意味で現れる具体はこの定義が決め、ドメインのデータに依存する選択は各アプリの設計書に委ねる。

表：この定義が決めることと、アプリの設計書に委ねること

| # | この定義が決める具体 | アプリの設計書に委ねること |
|---|---|---|
| 1 | 部品を種類に分け、押せるかを形で見せる。押せないものはアイコンと tag で、枠を持たない。押せるものは押すと何が残るかで分ける：chip（toggle chip＝独立したオン／オフ、choice chip＝離れた並びから 1 つまで、segmented chip＝つながった組から必ず 1 つ、dropdown chip＝選んだ値、increment chip＝数）、button（操作だけ。状態を持たない）、list item（その行の中身へ進む）。枠があれば押せる | ドメイン固有の操作を作るなら、どの種類に当たるかを決める |
| 2 | 状態の印は意味ごとに 1 つ：✓＝独立したオン（toggle chip と、オンを持つ list item）、`--act-soft` の面と `--act` の枠＝1 つだけ選ばれている（choice chip、segmented chip、list item のいま見ている 1 つ）。つながった組か離れた並びかで、外せるかを見せる。タブは太字と下線。オンとオフはいつも toggle chip（スイッチは持たない）。`--act` は押せるものの状態と主のボタンだけに使い、アイコン、tag、値には使わない（値は `--ink` の太字と大きさで強める。図の塗りとその凡例は図の色として例外。条件に仮定を置いた印は押せるものの状態なので `--act`。付ける部品と付ける文字は [condition-group.md](design-system/condition-group.md)） | 独自の部品の選択の見せ方。1 部品に 1 つ |
| 3 | フォーカスは `--act` の 2px の枠。キーボード操作でも出す | なし |
| 4 | 押せない、まだ確かめていない、使えない、無いものは、`--dim` の 1 つの薄さで弱める（段を分けない）。例外：枠や塗りを持たない文字だけの押せないもの（文字だけのボタン、区切りのボタンの 1 つ、押せない奥へ進む印、選ぶ画面の選べない行）は、薄めずに文字を `--ink3` にする（薄めた `--act` や枠の無い文字は、かえって押せそうに見える）。空の枠は点線。空の画面は「データなし」「サインインしていない」「読み込み失敗」「この画面では使えない」の 4 種 | 空の画面の文言 |
| 5 | 文字の濃さ 3 段（`--ink`、`--ink2`、`--ink3`）、太さ 3 段、大きさ 3 段。主な操作は塗りのボタン 1 つ | 何を強くするか |
| 6 | 色の意味は下の「色の意味」の表のとおり。飾りの色は持たない | 分類色を何に割り当てるか |
| 7 | 罫線は 1px。影は重なる面（説明の吹き出し、ダイアログ、メニュー、dropdown chip の選ぶ画面、表の上に重ねる札）と下から出る面にだけ使い、値は `--shadow` の 1 つ。角と余白は段階の値だけを使う | 要素の数 |
| 8 | 一覧の見出しに単位を置く場所を持つ。行の値は数字だけにする | 数値の書き方と単位 |
| 9 | タブ、ボタン、行の大きさを固定する | 切り替えで変わる中身 |
| 10 | 動きの時間は `--duration`（例外は「動き」の full-screen dialog のフェードスルー）。動きを減らす設定の端末では止める | どこを動かすか |
| 11 | 押せる大きさは `--touch` 以上、文字は 13px 以上（例外は `--text-xs`（12px）の札と値の並びの名前、11px まで小さくしてよい数に添える単位、アイコンに添える数）。文字と背景のコントラストはライトとダークの両方で 4.5:1 以上 | なし |
| 12 | スマホを先に作る。検証の寸法は 390×720 と 375×553、ライトとダーク | 1 画面に何を収めるか |

次の領域では、この定義は書き方の型だけを渡し、中身は設計書が決める。

- **データの見せ方**：図の種類、軸、並べ方。設計書が決める。良い方向を見た目の 1 つの向き（位置、長さ、面積）にそろえる
- **密度**：標準の密度は 1 つだけ持つ。詰めたいアプリは、トークンの段階の範囲内で詰める
- **ドメインの部品**：予約の枠、タイマーなど、そのアプリのデータにしか無い部品。トークンと原則で組む
- **文言**：散文で説明せず、配置と見出しで示す、という書き方だけを渡す

## 用語

画面に出るものの型の名前は、SPA と Material Design の用語にそろえ、英語のまま使う。

型（どのアプリでも同じ意味で現れるもの）と、具体（アプリの中の 1 つ 1 つ。例：あるアプリの「詳細」は pane）を混ぜない。型の名前はここで決め、具体の名前は各アプリの設計書が決める。

表：型の層と名前

| 層 | 型の名前 | カタカナ | 定義 |
|---|---|---|---|
| 0 | host | ホスト | Artifact を表示する外側（Claude の閲覧画面）。閉じる、共有、コメントを持ち、アプリからは変えられない |
| 1 | app | アプリ | Artifact 1 つ分の SPA。SPA では「ページ」はルートごとの画面を指すことが多いので、全体を「ページ」と呼ばない |
| 2 | top app bar | トップアプリバー | app の上端の 1 本。中身は breadcrumbs と右端の menu、または dialog header |
| 2 | breadcrumbs | パンくず | route の中で見えている一番右の pane までの道筋。押すとその pane へ |
| 2 | dialog header | ダイアログヘッダー | full-screen dialog を開いている間の top app bar。作業の名前と「終了」だけ |
| 3 | adaptive layout | アダプティブレイアウト | window size class に合わせて pane を横に並べる入れ物（Material 3 の list-detail など） |
| 3 | pane | ペイン | adaptive layout に並ぶ 1 枚。並びの中の位置（1〜3 番目）を持つ |
| 3 | full-screen dialog | フルスクリーンダイアログ | adaptive layout を丸ごと置き換える 1 枚。top app bar は dialog header に替わる |
| 4 | section | セクション | pane と full-screen dialog の中の区切り。見出し（ヘッダー）と中身を持つ |
| 5 | component | コンポーネント | section の中の部品。下の「部品」の表の型 |
| 6 | overlay | オーバーレイ | app の上に一時的に重なるもの：menu、popover、dialog、snackbar。bottom app bar（下に貼り付く操作の帯）は重ならず、pane の最後の子に置く |

型どうしの関係：

- 含む：app ⊃ top app bar、adaptive layout、full-screen dialog。adaptive layout ⊃ pane ⊃ section ⊃ component
- 入れ替わる：adaptive layout ⇄ full-screen dialog。同時に breadcrumbs ⇄ dialog header
- window size class（ウィンドウサイズクラス）で決まる：見える pane の数。compact（720px 未満）は 1 枚、medium（720〜1079px）は 2 枚、expanded（1080px 以上）は 3 枚
- route（ルート）で決まる：adaptive layout に並ぶ pane の組と順。何から開いたかで決まる

表：component と overlay の名前（英語の型の名前。「部品」の表の日本語の部品の名前と並べて使う）

| 名前 | カタカナ |
|---|---|
| button | ボタン |
| icon button | アイコンボタン |
| segmented chip | セグメントチップ |
| tabs | タブ |
| text field | テキストフィールド |
| slider | スライダー |
| disclosure | ディスクロージャー |
| disclosure indicator | ディスクロージャーインジケーター |
| list | リスト |
| list item | リストアイテム |
| stacked list item | スタックトリストアイテム |
| card | カード |
| divider | ディバイダー |
| table | テーブル |
| chip | チップ |
| toggle chip | トグルチップ |
| choice chip | チョイスチップ |
| dropdown chip | ドロップダウンチップ |
| increment chip | インクリメントチップ |
| tag | タグ |
| icon | アイコン |
| legend | レジェンド |
| empty state | エンプティステート |
| banner | バナー |
| menu | メニュー |
| popover | ポップオーバー |
| dialog | ダイアログ |
| snackbar | スナックバー |
| bottom app bar | ボトムアプリバー |
| bottom sheet | ボトムシート |

snackbar、dialog、empty state などの型は、アプリの pane がそのまま使う。アプリはこれらを包んだドメインのコンポーネントを作らない。

## レイアウト

ページは Claude の host の中に置かれる。iPhone の Claude アプリでは、host そのものが下から出る面で、閉じる、共有、コメントの帯を持っている。ページが自分で上端の帯や重なる面を持つと、host と入れ子になり、どれを引けば戻るのかが分からなくなる。

表：レイアウトの決まり

| # | 決まり |
|---|---|
| 1 | ページは操作を持つ上端の帯と、重なる面（シート、モーダル）を持たない。閉じる、共有、戻るは host に任せる。例外は次のとおり。full-screen dialog の頭（下の「full-screen dialog」。作業の名前と「終了」だけ）と、場所を示す top app bar （下の「top app bar」。右端のメニューの入口の歯車を含む）と、「部品」の「説明の吹き出し」（押した所のそばに出る小さな面で、閉じるための帯やボタンを持たない）と、「部品」の「メニュー」と、「部品」の「確かめのダイアログ」（操作の後だけに出し、中のボタンでだけ閉じる） |
| 2 | 一覧と詳細は、画面を切り替えずに、横に並ぶ 2 枚の pane として置く。pane ごとに縦にスクロールする |
| 3 | 狭い画面（720px 未満）では 1 枚ずつ見え、行を押すと詳細の pane へ横に滑る。右へ滑らせれば一覧に戻る。戻るためのボタンや帯は置かない |
| 4 | 広い画面（720px 以上）では 2 枚を並べる（一覧 4 割、詳細 6 割）。詳細に出している 1 本は、一覧の行のいま見ている 1 つの印（1px の `--act` の枠と `--act-soft` の面）で示す |
| 5 | 一覧は自分のスクロールを持ち続けるので、戻っても離れたときの位置のまま。位置を戻す仕組みは要らない |
| 6 | 一覧と詳細の 2 段より深い階層は作らない。3 段目が要るときは、詳細の pane の中で開閉する。例外として、3 段目が詳細から一方向に進むだけ（詳細の 1 つの項目を掘り下げる）なら、3 枚目の pane を横に足してよい。そのときは下の「3 枚目の pane とパンくず」に従う。もう 1 つの例外として、2 枚目から別の 2 枚目の種類へ進む道筋が 1 通りだけなら、4 段を許す（例：一覧 › 候補 › 詳細 › 掘り下げ。見えるのは右端の 1〜3 枚） |
| 7 | 詳細の pane の先頭には、狭い画面のときだけ「右へ滑らせると一覧に戻ります」を `--text-s`、`--ink3` で 1 行置く |
| 8 | ページ全体に効く作業（一括登録、設定、バックアップなど。1 つの項目に閉じない操作）は、横に並ぶ pane に混ぜず、横に並ぶ pane を丸ごと置き換える「full-screen dialog」で開く（下の「full-screen dialog」） |

作り方は、2 枚の pane を `display: flex` の横に並べ、外側に `overflow-x: auto` と `scroll-snap-type: x mandatory`、各 pane に `flex: 0 0 100%`、`height: 100dvh`、`overflow-y: auto`、`scroll-snap-align: start` を付ける。広い画面では外側の横スクロールを止めて、pane の幅を割り振る。基準画像は、撮るときだけ見ている pane を 1 本の長いページに並べ直して撮り、2 枚が並ぶ形は広い画面の場面で別に撮る。撮るときは `test/app.spec.mjs` が `html` に `shoot` を付けるので、その下で pane の高さとスクロールを外し、見ていない pane を隠して 1 本に並べる。2 枚が並ぶ広い画面の場面は `raw` にして、画面のまま撮る。

```css
.panes { display: flex; height: 100dvh; overflow-x: auto; overflow-y: hidden; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; }
.panes::-webkit-scrollbar { display: none; }
.pane { flex: 0 0 100%; height: 100%; overflow-y: auto; scroll-snap-align: start; scroll-snap-stop: always; box-sizing: border-box; overscroll-behavior-y: contain; }
@media (min-width: 720px) {
  .panes { overflow-x: hidden; }
  .pane.list-pane { flex-basis: 40%; border-right: var(--hairline) solid var(--line); }
  .pane.detail-pane { flex-basis: 60%; }
}
html.shoot .panes { display: block; height: auto; overflow: visible; }
html.shoot .pane { height: auto; overflow: visible; }
html.shoot[data-pane="list"] .detail-pane, html.shoot[data-pane="detail"] .list-pane { display: none; }
```

```js
// 見る面を切り替える。狭い画面では横に滑らせ、広い画面では並んでいるので動かない
const showPane = (name) => {
  document.documentElement.dataset.pane = name;
  slideTo((name === "detail" ? detailPane : listPane).offsetLeft);
};
// 滑りは --duration、ease-out。外側のスクロールを行き先へ一度に移し、面を前に見えていた位置から transform で動かす（FLIP）。
// 動かす間は吸い付き（scroll-snap）を止める。動きを減らす設定では一度に移す
const slideTo = (to) => {
  const from = panes.scrollLeft;
  panes.scrollLeft = to;
  const dx = panes.scrollLeft - from;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || Math.abs(dx) < 1) return;
  panes.style.scrollSnapType = "none";
  const anims = [...panes.children].map((el) => el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 200, easing: "ease-out" }));
  anims[0].finished.then(() => { panes.style.scrollSnapType = ""; }, () => {});
};
```

ボタンで面を移す滑りは、CSS の `scroll-behavior: smooth` に任せない（ブラウザが長さを決め、300ms を超える。止めて撮ることもできない）。scrollLeft を毎コマ書き換える形も使わない（吸い付いた pane をスクロールが追い、途中の絵が崩れた）。滑った pane の中身は薄く出し直さない（滑りが場所の移りを見せているので二重になる）。

pane の左右の余白は `env(safe-area-inset-left/right)` を含めて各 pane に付ける（`body` ではなく）。

### 外枠と送れる箱

ページの外枠と、指で送れる箱を決まった所だけに絞る。host がページを置く形（Claude の Artifact、Muse のスペース）が違っても、同じ 1 つの決まりで指の送りが届くようにするため。2026-12-14、Muse のスペースで送りが効かない所が出た。原因は、host が置いた画面いっぱいの箱（`div[data-generated-space-root]`、`position: fixed`、`overflow: auto`）が、その外に描いた中身の絵の無い所に重なって指を取っていたことだった。中身をその箱の中に移すと、Android の実機で 18 回中 18 回送れた（移す前は 13 回送れなかった）。全部の要素に `overscroll-behavior` を付けたときは、文字を「…」で切る `overflow: hidden` の箱が送れる箱として指を止めた。

表：外枠と送れる箱の決まり

| # | 決まり |
|---|---|
| 1 | 画面いっぱいの外枠は 1 つだけで、それがアプリの根（以下、根）。中身は全部その中に描く。重なる面（メニュー、説明の吹き出し、確かめのダイアログ、dropdown chip の選ぶ画面、通知）も `document.body` でなく根に足す（`appRoot()`） |
| 2 | 根は、host が置くならそれを使い、置かなければページが作る。違いは起動の 1 か所（`src/lib/app-surface.js`）だけにし、CSS とこの文書は host で書き分けない |
| 3 | 縦に送れる箱は pane と、重なる面の中身だけ。ページの一番外側（`html`、`body`、根）と帯は送らない。横に送れる箱は、pane の並びと、横に送る並び（`overflow-x: auto`。縦は書かない）だけ |
| 4 | 文字を「…」で切る箱、角を丸く切る箱、はみ出しを隠す箱は `overflow: clip` にし、`hidden` を使わない。`hidden` の箱はブラウザから見ると送れる箱で、指の送りを受けたり、フォーカスや `scrollIntoView` で中が動いたりする |
| 5 | 決まりは体感の決まり（`test/lib/feel.mjs`）が測る。根の外に描いた絵、ページの一番外側が送れること、決めた部品の外の送れる箱を、回帰と通しで失敗にする |

作り方は次のとおり。

- ページは中身を `<div class="app-root" id="app-root">` で包む。根の高さは `--app-h`（画面の高さから上下の安全な範囲を引いたもの）で、`src/ds.css` の `.app-root` が決める。撮るとき（`html.shoot`）は高さを外して 1 本に並べる
- host が根を置くときは、`src/lib/app-surface.js` がページの根の中身を host の根に移し、host の根に `app-root` の class と id を移す。今の host のうち根を置くのは Muse のスペース（`div[data-generated-space-root]`）だけ
- 決めた送れる箱は、`src/ds.css` の pane の並び（`.panes`）、pane（`.pane`）、重なる面（`.cmenu`、`.pop`、`.cdlg` とその中の面、`.ddm`）と、アプリが `data-scroller` を付けた箱。アプリの箱に `data-scroller` を付けるのは、上の 3 に当たるもの（full-screen dialog の中の pane、重なる面）だけにし、`design-system-app.md` に書く
- `hidden` を `clip` に替えるときは、flex と grid の子なら `min-width: 0`（縦に畳むなら `min-height: 0`）を添える。`hidden` の箱は送れる箱なので最小の大きさが 0 になっていたが、`clip` の箱は中身の大きさより縮まない
- 慣性の送りを止めるため一瞬だけ `overflow-y: hidden` を書く形（`src/lib/collapse.js`）は、送れる箱そのもの（pane）に書くので、4 の例外にする

### 3 枚目の pane とパンくず

3 枚目の pane は、2 枚目からの入口と、上端の 1 本のパンくずでたどらせる。

- 2 枚目に、3 枚目への入口を「部品」の「奥へ進む印」で置く。塗りのボタンにはしない
- パンくずは pane ごとに置かず、画面の上端の「top app bar」1 本に置く（下）
- pane の幅は、720px 未満で 1 枚ずつ、720〜1079px で 2 枚ずつ（一覧＋詳細、詳細＋3 枚目）、1080px 以上で 3 枚（3 割、3.5 割、3.5 割）。4 段のときは、見る pane とその手前を並べて右へ詰める（3 枚の幅では、2 枚目を見るなら一覧から、3 枚目より先は 2 枚目から。2 枚目を 3 割にする）
- 撮るときに見ていない pane の文が混ざらないよう、ページは最初に `html[data-pane]` を一覧にする。3 枚目の場面は、撮影の操作の `pane` で見る pane を決める

### top app bar

ページは画面の上端に top app bar を 1 本置く（pane を横に並べるページも、pane が 1 枚だけのページも。pane の頭の見出しは帯が兼ね、pane の中に見出しの行を置かない）。

- 高さ `--touch`（44px）で、画面の上端に固定する。pane だけが縦にスクロールする。pane の高さは画面の高さから帯の分を引く（pane が 1 枚だけで、ページごと縦に送るページは、帯を上に貼り付ける。雛形は src/app.html）
- 中身は、見えている一番右の pane までの道筋（例：「一覧 › 項目の名前 › 掘り下げ」）。手前の pane の名前は `--act` の文字のボタンで、押すとその pane へ。いまの pane は `--ink` の太字。1 枚目の pane だけのときも、その名前を太字で出す（1 枚目の pane の見出しは帯が兼ねる）
- 720px 未満で 4 つ以上になるときは、最初と最後の 2 つを残し、途中を「…」の文字のボタンにたたむ（押すと、たたんだ pane の一番右へ。読み上げの名前は、たたんだ pane の名前）
- 端末の幅によらずいつも出す。pane が並ぶ幅では、並んでいる pane の上の端が帯の下でそろう
- 操作（閉じる、共有、戻る）は置かない。面と同じ地の色（`--bg`）で、下に 1px の `--line` の区切り線だけ。塗りの帯や影は付けない（host の帯と見分けるため）
- 例外として、右端にページ全体の設定や管理の入口を 1 つだけ置ける：歯車のアイコンのボタン（`--ink2`、押せる大きさは `--touch`。開いている間は `--act`）。押すと「部品」の「メニュー」を歯車のそばに出し、行き先（バックアップなど）はメニューの項目から進む（歯車から直に pane へ移らない）。どの面でも同じ位置に出す（pane ごとに出し入れすると帯の右端が動き、2 枚が並ぶ幅ではどの pane の操作か読めない）。中の項目に知らせ（保存できなかった変更など）があるときは、歯車の右上と項目の右に 8px の `--warn` の点（注意。ページの中の知らせは「色の意味」のとおり注意の 1 色）を付け、読み上げの名前にも添える。pane の中の操作（一覧の絞り込み、次の pane への入口）は帯に上げない
- 帯は「戻る」の形（「‹」）にしない。戻るのは端末の戻る操作に任せる。ページは深めるときだけ履歴を積み、端末の戻る操作で来た道を 1 段ずつ戻る

### full-screen dialog

ページ全体に効く作業を、一覧と詳細の横の並びとは別の軸で開く 1 枚。横の並びに混ぜると、詳細の途中から開いた作業から元の pane に戻れず、戻る操作とパンくずの道筋も混ざった。

- 横に並ぶ pane を丸ごと置き換える。重なる面（シート）ではない。広い幅でも全幅。開いている間、横に並ぶ pane は隠して押せなくする（中身と縦の位置は捨てない。`display: none` にすると縦の位置が消えるので、`visibility` で隠す）
- 頭：top app bar の位置に、作業の名前（`--text-m` の太字）と、右に文字のボタン「終了」（`--act` の太字、押せる大きさは `--touch`）だけを出す。パンくずと歯車は出さない。地は `--surface`（帯の `--bg` と見分ける）
- 中の見出しの段は横に並ぶ pane と同じ：section の見出し（card の外）、組の見出し。頭の作業の名前と同じ大きさの見出しを、そのすぐ下の card の中に置かない
- 入口は top app bar の歯車のメニューだけ。作業から作業へは行かない（full-screen dialog に歯車を出さない）
- 閉じ方は「終了」と端末の「戻る」の 2 つ。開くと履歴の項目を 1 つだけ積み（作業の中の段は積まない）、「戻る」はその項目を外して閉じる
- 長い作業の途中（読み取り中、結果を確かめる段など、閉じると手間を失うように見える所）では、閉じる前に「確かめのダイアログ」（「〜を中断しますか」、続ける／中断する）を出す。始める前、書き終えた後、読むだけの作業は確かめない。中断しても作業の中身は捨てず、入口のメニューの項目に状態（「読み取り中」など、`--text-s`、`--ink3`）を添え、開き直すと続きから
- 閉じると、開く前の pane、項目、pane ごとの縦の位置に戻る。読み込み直し（公開し直し）でも、full-screen dialog と開く前の pane の控えを戻す
- 切り替わりは下の「動き」のフェードスルー

### 重なりと戻る

pane の上に重なるもの（「部品」の「メニュー」「説明の吹き出し」「dropdown chip」の選ぶ画面、「確かめのダイアログ」）が開いている間の端末の「戻る」は、pane を動かさずに一番上の重なりだけを閉じる（よくあるアプリと同じ。重なりを残したまま後ろの pane が戻ると、どこにいるのかが分からなくなる）。

- 閉じ方は、その重なりの Esc と同じ（メニュー、吹き出し、選ぶ画面は何も選ばずに閉じる。ダイアログは安全な側のボタン）
- 作り：開くと履歴に印の項目を 1 つ積み、「戻る」で外れたら閉じる（`src/lib/overlay-back.js`。仕組みと API は [overlay.md](design-system/overlay.md) の「端末の「戻る」で閉じる仕組み」）
- iOS（iPhone、iPad）は除く：端からのスワイプは画面を 1 つ戻す操作で、重なりはそのとき一緒に閉じる（iOS のアプリと同じ）。印は積まない。iOS のスワイプは WebKit が前の履歴の項目の写しを引き出す動きなので、印の項目では「重なりが無いだけの同じ画面」が入れ替わって見えた
- 利用者が押して開いた重なりだけに使う。押さずに出る重なり（読み取りが済んだ後のダイアログ、「戻る」に答えて出す中断の確かめ）には積まない。利用者の操作なしに積んだ項目を Chrome の「戻る」が飛ばし（`artifact-runtime.md` の「履歴と戻る操作」）、pane と履歴がずれるため。通知（snackbar）は重なりに数えない

### ブラウザのメニューと文字の選択

ページはアプリの画面として扱い、ブラウザが既定で出すものを出さない：文字の選択のハイライト、iOS の長押しの吹き出し、Android の絵の長押しのメニュー（画像を開く、保存）、PC の右クリックのメニュー、絵のドラッグ。長押しで画像のプレビューへ移ると、host の中で戻り方が分からなくなる。

- 文字の選択と iOS の吹き出しは `src/ds.css` が `html` に `user-select: none` と `-webkit-touch-callout: none` を付けて止め、絵は `-webkit-user-drag: none` にする
- 右クリックと Android の長押しのメニュー、絵のドラッグは、`src/lib/app-surface.js` が `contextmenu` と `dragstart` をページ全体で止める。ページは最初に 1 回 import する
- 例外：入力欄（`input`、`textarea`、`contenteditable`）と、写して使う文字（`.selectable`。URL など）は、選べてメニューも出る。写して使う文字を足すときは `.selectable` を付ける
- 長押しに操作を持たせる所も、メニューを止めるのはこの決まりに任せ、置き場で別に止めない

## 動き

動きは前後の対応を見せるためだけに使い、長さは 1 つの値にそろえる。

- 長さは `--duration`（200ms）を基本にし、動きを減らす設定の端末では止める（「この定義が決めること」の 10）
- 横に並ぶ pane の移りは横に滑らせる（上の「レイアウト」の作り方）
- full-screen dialog の開閉はフェードスルー：出ていく側を 90ms（ease-in）で消してから、入る側を 210ms（ease-out）で浮かび上がらせる（full-screen dialog は 8px 下から上へ。閉じて戻る横の pane は動かさずに現す）。開くときも閉じるときも同じ形。頭（top app bar ↔ 作業の名前と「終了」）も同じ形で入れ替える。2 つを重ねて溶かすと文字が重なって読めないので重ねない。横にも下からも滑らせない（横は pane の並びの続きに、下からはシートに見えるため）。合わせて 300ms で、`--duration` の例外
- 絵の差し替わり、畳む動き、吹き出しやダイアログの出入りは、各部品と「作り方の注意」のとおり

## 作り方の注意

次の作り方は、実機や撮影で部品が崩れたことがあるので、部品を作るときに確かめる。

- **アイコンと文字の縦の中心**：tag、chip、button、list item、見出しのどれでも、アイコンと文字を並べるときは行の高さ（`line-height`）を部品の中の行の高さに固定し、中を `display: flex; align-items: center` にして、アイコンは `display: block` の 16px にする。`baseline` でそろえない（大きさの違う文字やアイコンの中心がずれる）。アイコンの有る札と無い札で高さを変えない
- **文字を 1 行に収めて縮める**：iPhone の Claude アプリでは、描いた後に幅を測って縮める形（`scrollWidth`、`getBoundingClientRect`）が効かない（`artifact-runtime.md` の「端末」）。canvas の `measureText` で文字の大きさ 1px あたりの幅を測って CSS の変数（`--w`）に置き、箱に `container-type: inline-size` を付けて、`font-size: clamp(8px, calc(100cqi / var(--w) * .96), 12px)` で CSS に決めさせる。書体が後から届いたら（`document.fonts` の `loadingdone`）測り直す
- **薄くした絵が札を覆う**：`opacity` を付けた要素は重なりの順で上に描かれ、`position: absolute` の兄弟（隅のアイコンや札）を覆う。札に `z-index: 1` を付ける
- **畳む動き**：要素を描き直すと動きが出ない。要素を残したまま中身と印だけ差し替え、`grid-template-rows: 1fr` → `0fr` と `opacity` を `--duration` で動かす。余白は内側の要素に置く（外側に置くと 0 まで縮まない）。畳んだ要素には `inert` を付ける
- **畳んだ要素と撮影**：畳んだ（見えない）要素の中に同じボタンがあると、撮影の操作（`locator(...).first()`）が見えない方を掴み、30 秒待って止まる。場面の操作は、見えている範囲に絞った選び方（`.on [data-act=...]` など）で書く
- **差し替えた画像**：画像を同じパスで差し替えるときは、URL に `?v=__ASSET_V__`（build が `public/` の中身から作る）を付ける
- **横に送る並びと面の幅**：grid の面の中に横に送る並び（`overflow-x: auto`）を置くと、面が中身の幅に広がり、ページが画面より広くなる。面に `grid-template-columns: minmax(0, 1fr)` と `min-width: 0` を付ける
- **横に滑らせる面の中でなぞる操作**：グラフなどを横になぞって値を選ぶときは、その要素に `touch-action: pan-y` を付け（縦のスクロールは残り、横の動きは面の切り替えに渡らない）、pointer の capture で追う。キーボードでも動かせるよう `role="slider"`、`aria-valuenow` と左右の矢印を付ける
- **グラフの上の文字**：面の色が濃淡で変わるグラフの上に文字を重ねるときは、`paint-order: stroke` と面の色（`--surface`）の 3px の縁取りで読めるようにする。近い文字は上下に 14px 以上離す
- **JS で動かす動き**：「動きを減らす」の設定で止まるのは CSS の transition と animation だけで、Web Animations API（`element.animate`）は止まらない。JS で動かすときは `matchMedia("(prefers-reduced-motion: reduce)")` を確かめる
- **面の中に別の画面を置く**：iframe にせず、ページの中の入れ物（例：`<section class="sub">`）に描く。iframe の中は指の横の動きが外の面に渡らず、吹き出しの暗い面、値の同期、描き終えた知らせ、絵の現れ方を中と外で 2 重に持つことになった。入れ物の中の CSS は、選び方の頭に入れ物のクラスを付けて閉じ込め、class の名前に入れ物ごとの頭（例：`sub-`）を付けて外と分ける。外の CSS が中に漏れないようにするのは、名前が分かれていても要素の選び方（`h2`、`button` など）だけで中まで届く規則だけで、それを `@scope (:root) to (.入れ物 *)` で包む（下の「CSS の系統を 1 ページに入れる」）。入れ物の中は、外から受け継ぐ文字の大きさと行の高さを決め直す。中の一覧の `overscroll-behavior` は縦だけにする（両方止めると、横の滑りが外の面に渡らない）。幅の上限（`max-width` で真ん中に寄せる形）を持たせない。幅は外の面が決め、中は「画面の左右は 16px」だけにする
- **CSS を面ごとのファイルに分ける**：ページの CSS が大きくなったら、`<style>` に書かず、JS の面と同じ区切りで `src/<app>/*.css` に分け、`apps.json` のそのアプリの `css` にファイルの名前を並べる（build がその順につないで `<!-- @<app>-css -->` の位置に入れる。並べなければ名前の順）。順はカスケードに効く（同じ強さの規則は後が勝つ）ので、分けるときは前の `<style>` の順のまま面ごとにまとめ、入れ替わった規則の組のうち、同じ要素に同じ強さで同じ性質を競うものが無いことを確かめる。規則を別のファイルへ移すときも同じ。デザインシステムの部品の規則は面のファイルに写さず、`src/ds.css`（アプリだけの部品は `src/ds-app.css`）に置き、面のファイルには置く所で違う所（幅、寄せ方）だけを残す
- **CSS の系統を 1 ページに入れる**：別に作った画面（入れ物の中に描く画面、full-screen dialog など）の CSS を 1 ページに入れるときは、系統ごとに class の名前の頭を分け（例：`sub-`）、同じ名前の class を別の物に使わない。重ねてよいのは、部品の土台の部品をそのまま使い、置き場だけを足す名前と、入れ物そのものだけ。系統ごとの CSS が持つ class の名前（選び方の中の `.名前`）と、JS が付ける class の名前を数えて重なりが無いことを、node の試験で確かめる（アプリの試験。系統の分け方はアプリが決める）。`@scope` は、名前が分かれていても要素の選び方だけで入れ物の中まで届く規則（`h1, h2`、押したときの見え方、`html[...] *` など）にだけ使い、`@scope (:root) to (.入れ物 *) { … }` で包む。`@scope` の中の規則は同じ強さなら外の規則に勝つ（近さ）ので、包んだ規則と、後から読む CSS の同じ強さで同じ要素の同じ性質を競う組が無いことを確かめる（Chrome 118、Safari 17.4 以降）。外の規則ごとに `:where(:not(.入れ物 *))` を足す柵は使わない（1 ページに数百か所になる）。系統が 1 つのページでは `@scope` も柵も要らない
- **時間の長さの書き方**：時間の長さは単位を 1 つに固定し、桁をそろえる（例：「15.5h」。時間を小数 1 桁、日をまたぐ長さは「1.2d」）。「15時間30分」「15:30」は使わない（時刻と紛れ、桁も多い）。ちょうどの値の桁（「16h」か「16.0h」か）と、ドメインの画面の表記に合わせる例外は、アプリの設計書が決める
- **数に添える単位**：大きい数のすぐ下に添える単位（「点」「kcal」など）は、13px の決まりの例外として 11px まで小さくしてよい。色は数と同じにして、数と一組に見せる
- **1 行に並べる区切り**：画面の 1 行に要素を並べるとき（閉じた条件の要約、見出しの補足の件数と内訳、値の頭の要約、キャプション、名前の並び）は、区切りを「 / 」（前後に空白）の 1 つにする。同格のものを並べるときも、変化（「前 → 後」）を並べるときも同じ。「・」と「、」を区切りに混ぜない。文の中の語の並列（「A・B が違う」）、固有の名前の中の「・」、読み上げの名前は対象外
- **マウスを乗せたときだけ出る説明**：`title` の属性で説明を出さない。指で触る端末では出ない（長押しでも出ない）ので、伝えたいことは画面の文か読み上げの名前（`aria-label`、絵の `alt`）で渡す。アイコンだけの印や札は読み上げの名前を持ち、それで足りる（原則 11、12）
- **差し替わる絵**：同じ所の絵が別の絵に替わるとき（選んだ項目の絵、一覧の絵など）は、新しい絵を `--duration` で薄く現す。届いている同じ絵の描き直しは動かさない。まだ届いていない絵（初めて開いたとき）は、届いてから薄く現す。読み込み中の灰色の丸から絵に替わるときは、丸を消しながら絵を現す。ページ全体で 1 か所（描き直しを見張る MutationObserver）で行い、部品ごとに作り込まない
- **なぞって動かす操作の置き場所**：スライダーや図をなぞる操作のように指を置いたまま動かすものは、それで変わる値の下に置く。上に置くと、動かす指で値が隠れる
- **部品の隙間**：入れ子でない 2 つの部品（地が親と違う、罫線か影がある、または押せるもの）を、縦にも横にも隙間 0 で接しさせない。間には余白のトークンを置く。例外は、上に留まる帯や見出しとその下を流れる中身、1 つの枠に入った並び（罫線で区切る一覧やメニュー）、つながった組（segmented chip、タブ、`[role=radiogroup]`、アプリが `data-joined` を付けた組）。回帰の各場面と通しの各コマで `test/lib/feel.mjs` が測り、押す所が `--touch` に足りないもの、縦に送る面が横にも送れるものと一緒に落とす
- **同じ値を 2 か所で操作する**：状態は 1 つにし、どちらを動かしている間も、もう片方を差し替える（指を離したときだけ合わせると、2 枚が並ぶ広い画面でずれて見える）

## 色の意味

色はすべて意味を持つ。意味の無い色を足さない。

表：色の意味と使う場所

| 色 | 意味 | 使う場所 |
|---|---|---|
| `--act` | 操作できる、選ばれている | 主のボタンの塗り、選択の印、フォーカスの枠 |
| `--warn` | 注意。続けられるが確かめてほしい | 不足、期限、上限に近い。ページの中の知らせ（注意書き、知らせの点）は、処理の失敗を知らせるときもこの色 |
| `--err` | 失敗。そのままでは続けられない | 空の画面の読み込み失敗、危険な操作のボタン、入力の誤り。ページの中の知らせには使わない（赤と橙の見分けを減らす） |
| `--ok` | 達成、完了 | 目標に届いた、保存が済んだ |
| `--cat1`〜`--cat4` | アプリが決める分類 | 一覧の行の印、凡例。必ず文字の名前を添える |
| `--ink`、`--ink2`、`--ink3` | 文字の強弱 | 本文、補足、目立たせない値 |
| `--bg`、`--surface`、`--tint`、`--line` | 面と区切り | 背景、面、淡い面、罫線 |

状態の色（警告、エラー、成功）は、色だけで伝えずに文言を添える。分類が 5 つ以上あるときは、色ではなく文字で区別する。分類色は、操作の色（`--act`）と状態の色（橙、赤、緑）に近い色相を避けて選んである。

## トークン

値の正本はこの節で、`src/tokens.css` はこの節を CSS に写したもの。`npm run build` が各アプリのページ（`src/<app>.html`。アプリは `apps.json` に並べる）の `<!-- @tokens -->` の位置に差し込む。アプリだけの色（ドメインの等級など）は、アプリの側の追記（`.claude/rules/design-system-app.md`）と `src/tokens-app.css` に置き、この節には足さない。値を変えるときは、この節と `src/tokens.css` を同時に直す。

表：色のトークンの値

| 種類 | トークン | ライト | ダーク |
|---|---|---|---|
| 面 | `--bg` / `--surface` / `--tint` / `--line` | `#F4F3F0` / `#FFFFFF` / `#ECEDF0` / `#CFD2D6` | `#121316` / `#1C1E22` / `#2E3239` / `#41454D` |
| 文字 | `--ink` / `--ink2` / `--ink3` | `#1B1C1F` / `#4A4D54` / `#6B6E75` | `#EEEFF1` / `#C2C5CB` / `#9A9DA7` |
| 操作 | `--act` / `--on-act` / `--act-soft` | `#3A4FB5` / `#FFFFFF` / `#E8EBF8` | `#8FA0F0` / `#121630` / `#232A45` |
| 警告 | `--warn` / `--warn-soft` | `#9A4A06` / `#FBEBDD` | `#FFA45C` / `#3A2A1C` |
| エラー | `--err` / `--err-soft` | `#B3261E` / `#FBE4E1` | `#FF8A80` / `#3B2221` |
| 成功 | `--ok` / `--ok-soft` | `#24693F` / `#E1F2E7` | `#6FD39A` / `#1E3328` |
| 分類 | `--cat1` / `--cat2` / `--cat3` / `--cat4` | `#0E7F94` / `#B0367B` / `#8C6F07` / `#7A45C8` | `#3CC3D6` / `#F07AB8` / `#C9A93A` / `#B48CF5` |

表：文字と大きさのトークンの値

| 種類 | トークン | 値 |
|---|---|---|
| 書体 | `--font` | Noto Sans JP（Google Fonts）、次にヒラギノ、端末の文字 |
| 文字の大きさ | `--text-l` / `--text-m` / `--text-s` / `--text-xs` | 18px（項目の見出しの名前。面の頭の見出しはパンくずが兼ねる）/ 15px（本文、ボタン）/ 13px（補足、見出しの単位）/ 12px（tag と分類の札、値の並びの名前（値の上に添える名前を並べた細い帯。狭い幅で名前どうしの間を空ける）。本文や値には使わない） |
| 文字の太さ | `--weight-regular` / `--weight-medium` / `--weight-bold` | 400 / 500（一覧の名前）/ 700（見出し、選択中、主のボタン） |
| 余白 | `--space-1`〜`--space-6` | 4 / 8 / 12 / 16 / 24 / 32px。画面の左右は 16px と端末の切り欠きの大きい方。面（カード、一覧の頭の段）の内側の左右は `--space-3`（12px）で、押せる大きさを広げる見えない部分もこの内側に収める |
| 角 | `--radius-part` / `--radius-surface` / `--radius-round` | 10px（入力欄、タブ、注意書き、stacked list item）/ 12px（一覧、空の画面、重なる面、通知）/ 999px（chip、ボタンの stadium） |
| 線 | `--hairline` | 1px |
| 影 | `--shadow` | `0 6px 18px` の黒 18%（使う所は「この定義が決めること」の 7。ライトとダークで同じ） |
| 動き | `--duration` | 200ms |
| 薄さ | `--dim` | .45（使う所は「この定義が決めること」の 4。計算を待つ間に後ろを薄める所は「loading」の決まり） |
| 大きさ | `--touch` / `--control` / `--row` | 44px（押せる最小）/ 48px（ボタン、入力欄）/ 64px（絵を持つ 2 段の一覧の行の目安） |

Noto Sans JP は Google Fonts から読み込む。Artifact が外から読み込めるフォントは Google Fonts だけなので（`artifact-runtime.md` の「ページの制約」）、ほかの書体は使わない。

## 部品

部品は、どのアプリにも出うるものに限る。各部品は原則の番号を満たす形で作る。

部品ごとの決まり（いつ使うか、形、状態、操作と動き、読み上げ、実装）は `.claude/rules/design-system/` の部品ごとの文書にあり、その部品の CSS や JS を触ると載る。部品ごとの文書の無い部品の決まりは、下の表の行に書く。

部品の型と、テンプレートの実装（部品を描く class と CSS のファイル）は表の行で決まる。部品の土台の CSS は `src/ds.css`（build がページの `<!-- @ds-css -->` の位置に入れる）、動きを持つ部品の JS は `src/lib/`（ページが import する）に置く。アプリで実装を足す、替える部品は、アプリの側の追記（`.claude/rules/design-system-app.md`）に、最初の列が「部品」で最後の列が「実装」の表を置き、同じ部品の名前の行で実装を書く（表に無い名前の行は、アプリだけの部品として足す）。アプリだけの部品の CSS は `src/ds-app.css`（`src/ds.css` の後に入る）に置く。表にあって実装の無い部品は「未実装」と書く。

部品のカタログのページ（`src/catalog.html`。`apps.json` で `"catalog": true` のアプリ）は、表の部品を実装と同じ class と CSS で、ライトとダーク、状態（押せる、選ばれた、押せない、フォーカス）ごとに並べる。項目は表の「部品」の列の名前を `data-ds` に持ち、表の行と 1 対 1 か（未実装の行は「未実装」の札、実装の列のファイルを項目の実装も名指すか）を `test/catalog.test.mjs`（`npm test`）が確かめる。部品を足す、変える、消すときは、この表（またはアプリの追記）とカタログを一緒に直す。

表：部品の決まりと実装

| 部品 | 決まり | 関わる原則 | 実装（class — CSS のファイル） |
|---|---|---|---|
| 画面の見出し | pane と項目の頭。pane の頭は top app bar のパンくずが兼ねる。決まりは [headings.md](design-system/headings.md) | 5 | 未実装（面の頭は top app bar のパンくず。項目の頭はページが置く。雛形は src/app.html の帯） |
| top app bar と breadcrumbs | app の上端の 1 本。決まりは「レイアウト」の「top app bar」 | 3、7 | `.topbar`、`.crumbs`、`.topbar .gear`、知らせの点 `.gear .dot` — src/ds.css |
| dialog header | full-screen dialog を開いている間の top app bar。決まりは「レイアウト」の「full-screen dialog」 | 3、5 | `.whead`、`.endb`（`html[data-work]` のときだけ出る）— src/ds.css |
| section の見出し | pane と full-screen dialog の中の区切りの頭。決まりは [headings.md](design-system/headings.md) | 5、7、9 | `.sh`（`.sh > small`、`.sh > .end`）— src/ds.css |
| 組の見出し | section の中の組の頭。決まりは [headings.md](design-system/headings.md) | 5、7、9 | `.gh`、注意の形 `.gh.warn` — src/ds.css |
| アイコン | 形で意味を伝える 16px の押せない印。決まりは [icon.md](design-system/icon.md) | 6、11 | 未実装（使う側が置く） |
| ボタン（主） | 画面の主な操作 1 つ。決まりは [button.md](design-system/button.md) | 1、5 | `.btn1` — src/ds.css |
| ボタン（副） | 主に並ぶ、ほかの操作。決まりは [button.md](design-system/button.md) | 1 | `.btn2` — src/ds.css |
| ボタン（文字だけ） | 目立たせない操作。決まりは [button.md](design-system/button.md) | 1 | `.btnt` — src/ds.css |
| ボタン（危険） | 消すなど戻せない操作。決まりは [button.md](design-system/button.md) | 1、6 | `.cdlg .btn2.danger`、menu の項目は `.cmenu button.danger` — src/ds.css |
| icon button | 文字と並ばない記号の入口（「?」「⋮」、歯車）。決まりは [button.md](design-system/button.md) | 1、11 | `.qb`、`.kebab`、`.topbar .gear` — src/ds.css |
| 入力欄 | 選び肢から選べない値を書かせる欄（text field）。決まりは [text-field.md](design-system/text-field.md) | 3、4、6 | `label.fld`、`.field`（`input`、`textarea`。誤りは `aria-invalid="true"`）、下に添える文 `.fld-help`、`.fld-err` — src/ds.css |
| タブ | つながった区切り。選択中は太字と `--act` の下線。高さ `--touch` | 2、9 | 未実装 |
| segmented chip | つながった組から必ず 1 つを選ぶ chip。決まりは [chip.md](design-system/chip.md) | 1、2、9 | `.seg2`（`button.on`）— src/ds.css |
| slider | 指を置いたまま値を動かす条件の 1 行。決まりは [slider.md](design-system/slider.md) | 9、11 | 未実装（`input[type=range]` と `output` は置き場が組む。行の名前は条件の組の `.cl.row`、仮定を置いた名前は `.cl.chg`） |
| 一覧 | 行やカードの並び。決まりは [list.md](design-system/list.md) | 7、8 | 端の行の角は `.rowset`（面に付ける。最初と最後の子が面の角を受け継ぐ）— src/ds.css。面の地と行はページが置く（雛形は src/app.html の `.list`） |
| 一覧の行 | 一覧の 1 行かカード。決まりは [list.md](design-system/list.md) | 1、2、8 | 未実装（ページが置く。雛形は src/app.html の `.row`） |
| 値の並び | 名前の下に値を置いた組を横に等分する押せない並び。決まりは [values.md](design-system/values.md) | 7、9 | `.vals`、`.val`（名前 `small`、値 `b`、結果の値 `b.res`、状態の色 `b.res.warn`、`b.res.ok`）— src/ds.css |
| 名前と値の並び | 名前と値の組を縦に 2 列で並べる押せない並び。決まりは [values.md](design-system/values.md) | 7、9 | `.kv`（名前 `.k`、値 `.v`、状態の色 `.v.warn`、`.v.ok`。行を `div` で包んでもよい）— src/ds.css |
| 番号つきの手順 | 順に行う操作の押せない並び。決まりは [steps.md](design-system/steps.md) | 4、7、9 | `.steps`、`.stepno`、`.stx` — src/ds.css |
| stacked list item | 同じまとまりの候補を重ねて 1 行に入れ、開いて 1 つを選ぶ一覧の行。決まりは [stacked-list-item.md](design-system/stacked-list-item.md) | 1、2、9、10 | `.sli`（`.sli.on`、`.sli.open`）、`.sli-row`、`.sli-main`、`.sli-more`（`.sli-ic`）、`.sli-opts`、`.sli-opt`、✓ は `.sli-ck` — src/ds.css。動きと HTML は src/lib/stacked-item.js（`stackedItem`、`stackedItemHtml`、`stackedItemCheck`）。切り離しは test/stacked-item.test.mjs が素のページで確かめる |
| card | 独立した 1 まとまりを囲む押せない面。決まりは [card.md](design-system/card.md) | 7 | `.ccard` — src/ds.css |
| divider | 1px の区切りの線。決まりは [card.md](design-system/card.md) | 7 | 未実装（置き場の CSS が border で引く） |
| collapsing tile | 長い表の上に置き、送ると頭の行だけを残して閉じる条件の card。決まりは [collapsing-tile.md](design-system/collapsing-tile.md) | 3、9、10 | `.ct-head`、`.ct-hb`、`.ct-body`（閉じた `.shut`、一部が隠れた `.ct-part`、表の途中で開いた `.ct-det`）— src/ds.css。動きと HTML は src/lib/collapse.js（`collapsingTile`、`collapsingTileHtml`）。切り離しは test/collapse.test.mjs が素のページで確かめる |
| 開閉の印 | その場で開閉する所の山の印。決まりは [disclosure.md](design-system/disclosure.md) | 1、10 | `.disc`（中に 16×16 の svg）— src/ds.css。collapsing tile の頭の行は `.ct-hb .disc` |
| 奥へ進む印 | 次の pane へ進む入口の「›」。決まりは [disclosure.md](design-system/disclosure.md) | 1、5 | `.drill`、押せない `.drill.off`、小さい形 `.drill.sm` — src/ds.css |
| 凡例 | 分類色の丸と名前 | 6 | 未実装 |
| tag | 値、分類、状態、数を示す押せない札。決まりは [tag.md](design-system/tag.md) | 1、4、6、11 | `.tag`（`.str`、`.none`、`.warn`、`.ic`、`.pin`）— src/ds.css |
| toggle chip | 独立したオンとオフの chip。決まりは [chip.md](design-system/chip.md) | 1、2、11 | `button.tchip[aria-pressed]`（並びは `.tchips`）、仮定を置いた `.chg` — src/ds.css |
| choice chip | 離れた並びから 1 つまで選ぶ chip。決まりは [chip.md](design-system/chip.md) | 1、2、9 | `button.chc[aria-pressed]`（並びは `.tchips`）— src/ds.css |
| dropdown chip | 多い選び肢から 1 つを選び、chip のそばに選ぶ画面を出す chip。決まりは [dropdown-chip.md](design-system/dropdown-chip.md) | 1、3、11、12 | `label.tchip.sel` の中の `select` と `.sv`、開いている間は `.open`、仮定を置いた `.chg`、押せない `.tchip.sel[aria-disabled=true]`、選ぶ画面は `.ddm`（`.ddm-opt`、後ろは `.ddm-bg`）— src/ds.css。動きと置き方は src/lib/dropdown.js（`dropdownChip`）。切り離しと崩れ（位置、選び肢の数、文字の長さ、画面の大きさ）は test/dropdown.test.mjs が素のページで確かめる |
| chip のアイコン | chip の名前の左に置く 16px のアイコン。決まりは [chip.md](design-system/chip.md) | 6、11 | 未実装（choice chip の `.chc` だけが、中の `img`、`svg` を 16px の塊として並べる） |
| increment chip | 数を 1 ずつ増減する chip。決まりは [chip.md](design-system/chip.md) | 1、9、11 | `.cchip`（`.cchip .ci`、`.cchip .nm`）、仮定を置いた `.cchip.chg` — src/ds.css |
| chip の中の部品 | chip の中のアイコンの場所、余白、幅。決まりは [chip.md](design-system/chip.md) | 7、9 | `button.tchip::after`（✓ の箱）、`.tchip.sel::after`（▾）、`.cchip .ci`（−、＋）、幅を変えない値の入れ物 `.stk` — src/ds.css |
| chip の押した見え方とフォーカス | 押している間の面とフォーカスの枠。決まりは [chip.md](design-system/chip.md) | 3、10 | `-webkit-tap-highlight-color: transparent` と `@media (hover: none)` の `:active`、`:focus-visible` — src/ds.css |
| 条件の組 | 計算の前提にする条件（仮定）をまとめる card。決まりは [condition-group.md](design-system/condition-group.md) | 5、7、9 | card は `.ccard`、組の並びは `.cgrid`（左の列の名前 `.cl`、右の chip の並び `.tchips`）、戻す `.creset` — src/ds.css |
| 注意書き | 面の一部に置く知らせ（banner）。決まりは [feedback.md](design-system/feedback.md) | 6、7 | `.note`（注意）、`.note.neutral`（中立）。中は `b`（見出し）、`p`（説明）、`button`（右端のボタン）。文だけのときは `<p class="note">` に直に書く — src/ds.css |
| 空の画面 | 面全体の代わりに出す空の知らせ（empty state）。決まりは [feedback.md](design-system/feedback.md) | 4 | `.empty`、読み込み失敗は `.empty.err` — src/ds.css |
| loading | 計算や読み込みを待つ間の印。決まりは [feedback.md](design-system/feedback.md) | 4、10 | `.loading`、`.fin`、`.pbar`、表の上に重ねる札 `.ccov` — src/ds.css |
| 通知 | 操作の後に一時に出す知らせ（snackbar）。決まりは [feedback.md](design-system/feedback.md) | 10 | `.toast`、取り消しつきは `.toast.ctoast` — src/ds.css |
| 確認 | 消すなどの前の確認。確かめのダイアログと同じ形。決まりは [overlay.md](design-system/overlay.md) | 1 | 「確かめのダイアログ」と同じ `.cdlg` — src/ds.css |
| 計算の前提 | 計算を見せる面の前提を、説明の吹き出しで出す。決まりは [overlay.md](design-system/overlay.md) | 4、7、8 | 「?」は `.qb`、吹き出しは「説明の吹き出し」の `.pop` — src/ds.css |
| 説明の吹き出し | 「?」を押すとそばに出る説明の面（popover）。決まりは [overlay.md](design-system/overlay.md) | 1、7、10 | 「?」は `.qb`、吹き出しは `.pop`、後ろは `.popbg`（閉じるときは `.out`）— src/ds.css |
| メニュー | 目立たせなくてよい操作をまとめる小さな面。決まりは [overlay.md](design-system/overlay.md) | 1、5、7 | 入口は `.kebab`、歯車は `.topbar .gear`、面は `.cmenu`（`button.danger`、知らせの点 `.dot`、状態の文 `small`）— src/ds.css |
| 確かめのダイアログ | 操作の直後に結果と次の一手を選ばせる面。決まりは [overlay.md](design-system/overlay.md) | 1、5、7 | `.cdlg`（`.cdlg .row`、失敗を添える文 `.cdlg p.warn`）— src/ds.css |
| 下に貼り付く操作の帯 | 主のボタンが画面の外に出たときだけ面の下に出す帯。決まりは [sticky-action-bar.md](design-system/sticky-action-bar.md) | 5、7、9、10、11、12 | `.dock`（出ている間は `.show`）— src/ds.css |
| 下から出る面 | 角は上だけ `--radius-surface`、重なる面の影（`--shadow`）。出入りは `--duration`。Claude の host の中では使わない（「レイアウト」の 1） | 7、10 | 未実装 |

アプリ固有の部品を作るときは、設計書の詳細設計に「どの原則をどう満たすか」を書く。

## 未決

色の決まりの当て方を最も揺らすのは、ライトの状態の色と分類色のコントラストを測っていないことである。どちらも、トークンの色を次に変えるときに確かめる手段を足す。

- `--warn`、`--err`、`--ok` と `--cat1`〜`--cat4` のライトの値は、白の面の上で文字のコントラスト 4.5:1 を満たすよう暗くしたものだが、実際の比は測っていない（「この定義が決めること」の 11 の 4.5:1 を満たすかは未確認）
- 「トークン」の節の値と `src/tokens.css` を突き合わせる試験は無く、2 つがずれても試験は通る

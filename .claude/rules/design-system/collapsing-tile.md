---
paths:
  - "src/lib/collapse.js"
  - "src/ds.css"
  - "test/collapse.test.mjs"
---

# collapsing tile

collapsing tile は、長い表の上に置く条件の card で、表を送ると頭の行だけを残して閉じる。条件をスクロールより先に見せたいが、表のスクロールの領域を狭めたくないときに使う。

## いつ使うか

表の前提になる条件を、表を読んでいる間も 1 行の要約で見せ続けたいときに使う。

- 使う：[条件の組](condition-group.md)を持つ比較の表やランキングの上
- 使わない：中身が短く、閉じなくても表が画面に収まるとき。ふつうの card にする
- 使わない：条件でない中身（説明、結果）。閉じた形の要約が作れないため
- やってはいけない：1 つの入れ物に 2 つ置く。面（縦に送る要素）1 つに部品は 1 つ
- やってはいけない：頭の行を押しても開閉しない形にする。閉じた後に条件を変える道が無くなる

## 形

形は頭の行と本体の 2 つで、頭の行の大きさは開いても閉じても変えない。見本は部品のカタログ（`src/catalog.html` の `data-ds="collapsing tile"`）にある。

- 頭の行：高さは `--ct-head-h`（既定 48px）。開いた形では名前（`--text-m` の太字）と、右端の[開閉の印](disclosure.md)を出す。地は `--surface`
- 閉じた形の頭の行：名前の代わりに要約を出す。要約は、本体の条件のうち仮定を置いたものを「 / 」で並べ、`--text-s` で 2 行まで（3 行目からは「…」）にする。1 行なら縦の真ん中に置く。角の丸い帯にし、下に 8px の `--bg` の隙間を置く
- 本体：条件の組。部品は本体に地も角も余白も付けないので、card の面は呼ぶ側が本体の中身（`body`）か本体に足す class（`cls`）で与える

## 状態

状態は「どれだけ閉じたか」と「表の途中で開いたか」の 2 つで決まる。

表：collapsing tile の状態

| 状態 | 見た目 |
|---|---|
| 開いた | 頭の行は名前。開閉の印は上向き |
| 一部が隠れた | 本体の上の方が頭の行の下にくぐっている。頭の行は要約。開閉の印は下向き |
| 閉じた | 本体がすべてくぐり、頭の行は要約の帯 |
| 表の途中で開いた | 表を送った位置のまま、頭の行の下に本体が開いている。本体の下に 8px の `--bg` の隙間を置き、くぐった表の行と分ける |

頭の行は、本体が一部でもくぐり始めたら要約に替える。名前のままだと、閉じかけた間に何の条件で表を見ているかが分からない。

## 操作と動き

送ると先に本体が閉じ、頭の行を押すと表のどこにいても開閉する。動きは Android の AppBarLayout と CollapsingToolbarLayout（scroll、exitUntilCollapsed、snap、選べば enterAlways）に合わせる。

- 下へ送る：先に本体が頭の行の下へくぐって閉じ、閉じきってから表が流れる
- 上へ戻す：enterAlways なら先に開く。無ければ、表が上端に着いてから開く
- 頭の行を押す：一部でも隠れていれば開き、開ききっていれば閉じる。見えていた表の行は、本体の下端にくっついたまま動く
- 指を離して途中なら、中点で開くか閉じるへ寄せる（snap）。指が触れている間は寄せない
- 開閉と寄せの長さは (動く距離 ÷ 頭の行と本体の高さ ＋ 1) × 150ms で、600ms までにする。動いている途中に指かホイールが触れたら止める
- 動きを減らす設定の端末では、開閉と寄せを一度に移す
- 表が短くても、いつも閉じきれる

## 読み上げとキー操作

頭の行は 1 つのボタンで、開いているかを読み上げに渡す。

- 頭の行のボタンは `aria-expanded`（閉じきるまで `true`、閉じきると `false`）と読み上げの名前（`label`。既定は開いた形の名前。開閉で変えない）を持つ
- 本体は `section` で、開いた形の名前を読み上げの名前に持つ
- キーボードでは Tab で頭の行に来て、Enter か Space で開閉する。フォーカスの枠は頭の行の内側に 2px の `--act`

## 実装

CSS は `src/ds.css`、動きと HTML は `src/lib/collapse.js` にあり、`test/collapse.test.mjs` が素のページで確かめる。部品は置く所の中身と画面の名前を持たない。

### 前提

次のどれかが欠けると、部品は閉じないか、閉じた形で止まる。

- 面（`pane`）は CSS で `overflow-y: auto` か `scroll` を持つ。部品は動かし始めに面の `overflow-y` を一瞬書き換えて戻すので、面の `style` 属性に `overflow-y` を書かない
- 面と入れ物の間の要素に `overflow` を付けない。頭の行の `position: sticky` が効かなくなる
- 入れ物の中身は `collapsingTileHtml` の出力で始める。部品は頭の行の直前の要素（`.ct-mark`）の位置を測るので、印、頭の行、本体の間に要素を挟まない
- `--ct-head-h` を変えるときは、頭の行と本体の共通の祖先（入れ物）に書く。本体も表の途中で開いたときにこの値で貼り付く

### 組み立て方

部品は面ごとに 1 回だけ作り、描き直すたびに `attach` を呼ぶ。

```js
import { collapsingTile, collapsingTileHtml } from "./lib/collapse.js";
const ct = collapsingTile(pane, { snap: true, onOffset: ({ fraction }) => {} }); // 面ごとに 1 回
function render() {
  box.innerHTML = collapsingTileHtml({ open: "比べる条件", shut: summary, body: condHtml, cls: "ccard" }) + tableHtml;
  ct.attach(box); // 描き直すたびに
}
box.addEventListener("click", (e) => { if (e.target.closest("[data-ct-toggle]")) ct.toggle(); });
```

部品の下に貼り付かせたい要素（表の列の頭など）は入れ物の中に置き、置く所の CSS で `position: sticky; top: var(--ct-follow, <頭の行の高さ＋8px>)` にし、`z-index` は 4 より小さくする（本体の下をくぐらせるため）。部品は入れ物に `--ct-follow` を書くだけで、要素を名指ししない。

### API

表：`src/lib/collapse.js` の API

| API | 中身 |
|---|---|
| `collapsingTileHtml({ open, shut, label, body, cls })` | 印、頭の行、本体の HTML を返す。open は開いた形の名前、shut は要約、label は読み上げの名前（既定は open）、body は本体の HTML（呼ぶ側が escape する）、cls は本体に足す class |
| `collapsingTile(pane, { enterAlways, snap, gap, onState, onOffset })` | 部品を作る。pane は縦に送る要素。enterAlways は既定で切、snap は既定で入、gap は `--ct-follow` と `onOffset` の follow に足す隙間（既定 8。CSS の隙間は 8px で固定なので、変えるなら CSS も合わせる） |
| `onState(shut)` | 閉じきったかどうかが替わったときに呼ぶ（閉じきった状態から少しでも開くと `false`） |
| `onOffset({ offset, range, fraction, follow })` | 開き具合が変わるたびに呼ぶ。offset は頭の行の下へくぐった量（px）、range は閉じきるまでの量（本体の高さ）、fraction は offset ÷ range（0 で開いた形、1 で閉じた形）、follow は部品の下に貼り付かせる要素の top（px。離れている形（`.ct-det`）の間だけ数、ほかは null） |
| `ct.attach(入れ物)` | 描き直すたびに呼ぶ。測り直し、描き直す前の形を引き継ぐ |
| `ct.toggle()` | 一部でも隠れていれば開き、開ききっていれば閉じる |
| `ct.expand()`、`ct.collapse()` | 開く、閉じる（動きつき） |
| `ct.reset()` | 動きを止め、表の途中で開いた形をやめて、くっついている形に戻す。scrollTop は変えないので、開き具合はそのときのスクロールの位置で決まる |
| `ct.shut` | 閉じきっているか |

### class

表：部品が付ける class と CSS の規則

| class | 付く要素 | 付く時 | CSS |
|---|---|---|---|
| `.ct-head`、`.ct-hb`、`.ct-t`、`.ct-open`、`.ct-shut` | 頭の行とその中 | いつも | ds.css |
| `.ct-body` | 本体 | いつも | ds.css |
| `.ct-part` | 頭の行 | 一部でも隠れている（閉じた形でも残る） | ds.css（開閉の印の向き） |
| `.shut` | 頭の行と本体 | 閉じきった | ds.css（頭の行の帯と隙間） |
| `.ct-det` | 本体 | 離れている形（開閉の動きの間、表の途中で開いた後、enterAlways で上へ戻し始めた後。下の「仕組み」） | ds.css（本体の貼り付きと隙間） |
| `.ct-mark` | 頭の行の直前 | いつも | なし（JS が位置を測るだけ） |
| `.ct-room` | 入れ物の最後 | 表が短く閉じきれないとき | なし（JS が高さを書く） |

### 仕組み

開き具合はスクロールの量と別の状態として持ち、ほとんどの時間はブラウザの sticky に任せる。JS で毎コマ動かすと、ブラウザのスクロールより 1 コマ遅れうるため。

- くっついている形：ふつうに送って閉じていく間。本体は流れのまま、頭の行は sticky で、JS は何も動かさない。開き具合は「スクロールの量 − 印の位置」（本体の高さまで）
- 離れている形（`.ct-det`）：開閉の動きの間、表の途中で開いた後、enterAlways で上へ戻し始めた後。本体を頭の行の下に貼り付け、JS が書く `--ct-o` の分だけくぐらせる。開き具合がスクロールで決まる値に追いつく（閉じきるか、表の上端に戻る）と、くっついている形に戻る
- 閉じきれる余地：面を送れる量が「印の位置＋本体の高さ」に足りないときは、入れ物の最後に `.ct-room` を足す。面が縦に送れないとき（撮影で 1 本に並べた形）は足さない

### 端末の注意

次の 3 つは[Artifact の挙動の台帳](../artifact-runtime.md)の「スクロールと動き」にあり、部品はそれぞれに手当てをしている。

- `requestAnimationFrame` の時刻が押したときの `performance.now()` より前になる：動きの進みを 0〜1 に収める
- Chrome の scroll anchoring：面に `overflow-anchor: none` を付ける。開閉の後、利用者がまだ送っていない間に届いた scroll は数えない
- iOS の慣性スクロールの途中の `scrollTop` の書き換えが効かない：動かし始めに `overflow-y: hidden` を一瞬付けて慣性を止める

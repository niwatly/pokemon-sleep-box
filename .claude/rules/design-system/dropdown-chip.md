---
paths:
  - "src/lib/dropdown.js"
  - "src/ds.css"
  - "test/dropdown.test.mjs"
---

# dropdown chip

dropdown chip は、多い選び肢から 1 つを選ぶ [chip](chip.md) で、押すと chip のそばに選ぶ画面を出し、選んだ値を chip に残す。選び肢が多く、離れた並び（choice chip）では幅に収まらないときに使う。多くは[条件の組](condition-group.md)の中で、仮定を置く chip の 1 つになる。

## いつ使うか

選び肢が 4 つ以上あるか、値の名前が長い選びに使う。

- 使う：進化の段、時間の長さなど、多い選び肢から 1 つを選ぶ条件
- 使わない：選び肢が 2〜3 つで幅に収まるとき。segmented chip か choice chip にする
- 使わない：オンとオフだけの条件。toggle chip にする
- やってはいけない：端末の選ぶ画面（select の OS のピッカー）を出す。見た目をページから変えられず、端末ごとに形が違う

## 形

chip は toggle chip と同じ形で、名前の右に今の値、右端に ▾ を置く。選ぶ画面はメニューと同じ面にする。見本は部品のカタログ（`src/catalog.html` の `data-ds="dropdown chip"`）にある。

- chip：名前、今の値（`--ink` の太字。名前のすぐ右に並ぶので太字で分ける）、右端の ▾（16px、`--ink2`）。chip のどこを押しても開く
- 選ぶ画面：`--surface` の面、`--line` の枠、角 `--radius-surface`、重なる面の影（`--shadow`）。後ろは暗くしない
- 選ぶ画面の行：高さ `--touch` 以上、`--text-m`。長い値は折り返す。行は面の内側 4px に収め、角を面と同じ中心の丸（`--radius-surface` − 4px）にする（今の値の枠が面の角で切れないように）
- 置き方：下に入れば chip の下、入らなければ上、どちらにも入らなければ広い方に置いて中を縦に送る。横は chip の左にそろえ、画面の左右 16px の内側に収める。幅は chip の幅以上で、320px と画面の幅から 32px 引いた小さい方まで
- 中立の選び肢の名前は「なし」（何も仮定せず、今のままで計算する）

## 状態

chip の状態は「仮定を置いたか」「開いているか」「押せるか」、行の状態は「今の値か」「選べるか」で決まる。

表：dropdown chip の状態

| 状態 | 見た目 |
|---|---|
| 中立の値 | 名前は `--ink2`、値は `--ink` |
| 仮定を置いた（中立と違う値。「条件の組」の仮定の印） | 名前と値の文字を `--act` |
| 開いている | chip の枠を `--act` |
| 押せない | chip を `--dim` で薄め、▾ を消す |
| 今の値の行 | `--act-soft` の面と 1px の `--act` の枠、太字（1 つだけ選ばれている） |
| 選べない行 | 文字を `--ink3`。押しても何も起きない |

## 操作と動き

chip を押すと選ぶ画面が開き、行を選ぶと値を替えて閉じる。

- 開くと、今の値の行が見える所まで中を送る
- 閉じ方：行を選ぶ、外を押す（その押す操作は後ろに渡さない）、Esc、Tab、端末の「戻る」（[overlay.md](overlay.md)。pane は動かさずに選ぶ画面だけを閉じる）、選ぶ画面の外のどこかが送られる、画面の大きさが変わる
- 出るときは `--duration` で薄く現れる。動きを減らす設定の端末では止める

## 読み上げとキー操作

閉じている間のフォーカスは chip の中の `select` に置き、読み上げは `select` の名前と値を読む。開いている間は選ぶ画面の行にフォーカスを移す。

- 選ぶ画面は `role="listbox"`、行は `role="option"` と `aria-selected` を持つ。開いている間、`select` は `aria-expanded="true"` を持つ
- `select` にフォーカスがあるとき、Enter、Space、上下の矢印、Alt+下、F4 で開く
- 開くと、フォーカスを今の値の行に移す
- 開いた中は上下の矢印、Home、End で動き（選べない行は飛ばす）、Enter か Space で選ぶ。選べない行は `aria-disabled="true"` を持ち、押しても何も起きない
- キーボードで開いたときと Tab で閉じたときは、閉じた後にフォーカスを `select` に戻す。指で開いたときは戻さない
- 選んだ後に面が描き直されたら、描き直した後の同じ `select` にフォーカスを戻す

## 実装

CSS は `src/ds.css`、選ぶ画面の動きと置き方は `src/lib/dropdown.js` にあり、`test/dropdown.test.mjs` が素のページで、置き方と崩れ（位置、選び肢の数、文字の長さ、画面の大きさ）を確かめる。部品は置く所の中身と画面の名前を持たない。

### 組み立て方

chip は `select` を持つ `label` で書き、部品をページ全体か入れ物に 1 回だけ付ける。値の変化は `select` の `change` で受ける。

```html
<label class="tchip sel">進化<span class="sv">なし</span>
  <select name="evo" aria-label="進化"><option value="">なし</option><option value="1">1 回</option><option value="2" disabled>2 回</option></select>
</label>
```

```js
import { dropdownChip } from "./lib/dropdown.js";
const dd = dropdownChip(document.body); // 1 回。描き直してもそのまま効く
document.body.addEventListener("change", (e) => { if (e.target.matches(".tchip.sel select")) {} });
```

- 選び肢は `option` で、`disabled` の `option` は選べない行になる
- 部品を付けると `html` に `data-dd` が付き、`select` は押す操作を受けなくなる（chip を押すと部品が開く）
- 選ぶと `select.value` を替え、`input` と `change` を出す（泡立つ）。chip の `.sv` は部品が書き換えないので、呼ぶ側が `change` を受けて描き直す
- `select` には読み上げの名前（`aria-label`）を付ける。部品は描き直しの後に同じ chip を探すときにも使う
- 開いている間に置き場が描き直されたら（裏の計算が終わったなど）、`select` の読み上げの名前（`aria-label`）と `data-*` が同じ chip に付け替えて開いたままにし、見つからなければ閉じる
- 端末の「戻る」で閉じる仕組みは `src/lib/overlay-back.js` を使う（開くと履歴に印の項目を 1 つ積む）

### API

表：`src/lib/dropdown.js` の API

| API | 中身 |
|---|---|
| `dropdownChip(root)` | 入れ物 root の中の `.tchip.sel` を受け持つ |
| `dd.close()` | 開いている選ぶ画面を閉じる（何も選ばない。フォーカスは戻さない） |
| `dd.destroy()` | 受け持ちをやめる |

### class

表：dropdown chip の class

| class | 付く要素 | 付く時 |
|---|---|---|
| `label.tchip.sel` | chip | いつも |
| `.sv` | 今の値 | いつも（呼ぶ側が書く） |
| `.open` | chip | 開いている |
| `.chg` | chip | 仮定を置いた（呼ぶ側が付ける） |
| `[aria-disabled="true"]` | chip | 押せない（呼ぶ側が付ける） |
| `.ddm`、`.ddm-opt`、`.ddm-bg` | 選ぶ画面、行、後ろの押す所を受ける面 | 開いている |

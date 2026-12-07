---
paths:
  - "src/ds.css"
  - "src/catalog.html"
---

# slider

slider は、指を置いたまま連続した値を動かす条件の 1 行で、[条件の組](condition-group.md)の中に置く。

## いつ使うか

- 使う：連続した値や幅の広い値（時間、割合など）を、動かしながら結果を見て決めるとき
- 使わない：刻みの少ない数（[increment chip](chip.md)）、飛び飛びの値や名前のある値（[dropdown chip](dropdown-chip.md)）
- 置き場所：それで変わる値の下に置く（[デザインシステム](../design-system.md)の「作り方の注意」の「なぞって動かす操作の置き場所」）

## 形

条件の組の 1 行として、左の列に名前、右の列に `input[type=range]` と今の値を横に並べる。

- 行の高さは `--touch`
- 名前は条件の組の左の列と同じ形（`.cl.row`。`--text-s` の太字、`--ink2`、行の縦の真ん中）
- 今の値は右端に `--text-s` の 500、`--ink`。chip の中の値（名前のすぐ右で太字）と違い、名前から離れた右端にあるので太字にしない
- 今の値は `font-variant-numeric: tabular-nums` にし、取りうる一番長い値の幅を取る（動かしている間に `input` の幅が変わらない）
- つまみと塗った側は `accent-color: var(--act)`、ほかの見た目はブラウザの既定

## 状態

| 状態 | 見た目 |
|---|---|
| 中立 | 上の「形」のとおり |
| 仮定を置いた（中立と違う値） | 名前と今の値の文字を `--act`（名前は `.cl.chg`、値は `output.chg`）。仮定の印の決まりは[条件の組](condition-group.md) |
| 押せない | `input` を `disabled` にし、行を `--dim` に薄める |
| フォーカス | ブラウザの既定のフォーカスの枠に任せる |

## 操作と動き

- 値は動かしている間（`input` の出来事）に結果へ映す。離したときまで待たない
- pane を横に滑らせる画面の中では、`input` に `touch-action: pan-y` を付け、横の動きを pane の切り替えに渡さない

## 読み上げとキー操作

- 名前は `<label for>` か `aria-labelledby` で `input` に結び、今の値の `output` は `for` で同じ `input` を指す
- 単位のある値は、`aria-valuetext` に単位つきの読み方（例：「15.5 時間」）を入れる
- キー操作はブラウザの既定（左右と上下の矢印、Home、End）のまま

## 実装

テンプレートに slider だけの CSS は無く、置き場が `.cgrid` の中に組む。名前の `.cl.row`、`.cl.chg` は条件の組の CSS（`src/ds.css`）を使う。

```html
<div class="cgrid">
  <span class="cl row" id="wk-l">稼働</span>
  <div class="wk"><input type="range" id="wk" aria-labelledby="wk-l" aria-valuetext="15.5 時間"><output for="wk">15.5h</output></div>
</div>
```

右の列（例の `.wk`）の並べ方（`display: flex; align-items: center; min-height: var(--touch)`、`input` を `flex: 1`）は置き場の CSS に書く。

---
paths:
  - "src/ds.css"
  - "src/catalog.html"
---

# card と divider

card は独立した 1 まとまりを囲む押せない面で、中は組の見出しと divider で区切る。面を重ねて区切らない。

## card

card は情報のまとまりを囲むときだけ使い、背景のためだけには使わない。

- `--surface`、角 `--radius-surface`、枠なし。内側は上 `--space-1`、左右と下 `--space-3`、中の要素の間 `--space-2`（上が狭いのは、最初の行が組の見出しや chip の行で、行の中に余白を持つため）
- card の中に面（地の色を落とした区画、もう 1 枚の card）を重ねない
- 押して選ぶものの並びは card に入れない（[list](list.md)）
- 条件をまとめるときの card は、[条件の組](condition-group.md)の決まりに従う

## divider

divider は 1px のまっすぐな線で、置く面で色を替える。

- `--surface` の面の中の区切り（行の間、組の間、表の頭、左右に並べた比べの間）は `--tint`
- 地の上の帯の縁（top app bar、pane の間、下に貼り付く帯）と、押せる面の枠は `--line`
- 線は角を持たない。角の丸い区画の辺を線にしない

## 読み上げとキー操作

card と divider は押せないので、キー操作を持たない。card のまとまりに名前があるときは、中の最初に見出しを置く（読み上げは見出しでまとまりを知る）。

## 実装

- card：`.ccard` — `src/ds.css`
- divider：部品の CSS は無く、置き場の CSS が `border` で引く

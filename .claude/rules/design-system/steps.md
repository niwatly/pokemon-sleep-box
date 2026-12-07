---
paths:
  - "src/ds.css"
  - "src/catalog.html"
---

# 番号つきの手順

番号つきの手順は、順に行う操作（設定の手順、撮り方など）を縦に並べる押せない並びで、番号の丸は 1 つの形にする。

## いつ使うか

- 使う：利用者が上から順に行う操作の説明
- 使わない：済んだ段やいまの段を示す進み（状態を持つ stepper）。この部品は状態を持たない。処理の進みは[名前と値の並び](values.md)で見せる

## 形

手順ごとに番号の丸、見出し、説明を置く。見出しは要り、説明は無くてよい。

- 番号の丸：22px の丸、地は `--ink2`、数は `--surface` の `--text-s` の太字。押せない印なので `--act` を使わない（[デザインシステム](../design-system.md)の「色の意味」）
- 見出し：`--text-m` の太字、`--ink`
- 説明：見出しの下に `--text-s`、`--ink2`
- 手順の中に入力や[ボタン](button.md)を置くときは、`.stx` の中の説明の下に置き、本文の列にそろえる

## 読み上げとキー操作

- 並びは `ol` にする（読み上げが何番目かを伝える）
- 番号は CSS が描くので、`.stepno` は空にする（中に数を書くと二重に出る）

## 実装

`.steps`（`li` ごとに数える）、番号の丸 `.stepno`（丸は `.stepno::before` が描く）、見出しと説明 `.stx`（直下の `b`、`span`）— `src/ds.css`

```html
<ol class="steps"><li><span class="stepno"></span><div class="stx"><b>設定の画面を開く</b><span>右上の歯車から開きます。</span></div></li></ol>
```

### 置き場の CSS

`src/ds.css` が持つのは、番号の数え方と、丸、見出し、説明の見た目だけ。丸と本文の並べ方と手順の間の隙間は置き場の CSS が書く。

- 丸を見出しの左の列に置く：`li` を `display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: var(--space-2); align-items: start`、手順の間は `.steps` の `gap: var(--space-4)`
- 丸を手順の絵の左上に重ねる：絵の入れ物を `position: relative` にし、`.stepno` を `position: absolute` で左上に置く

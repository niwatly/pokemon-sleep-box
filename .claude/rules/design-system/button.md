---
paths:
  - "src/ds.css"
  - "src/catalog.html"
---

# button と icon button

button は押すと操作が 1 回起きるだけの部品で、状態を持たない。押した後に何かが残る（オン、選んだ値、数）ものは [chip](chip.md) にする。

## いつ使うか

- 使う：保存する、読み取る、取り消すなど、押すとその場で 1 回起きる操作
- 使わない：オンとオフ、選んだ値、数を残すもの（chip）、次の pane へ進む入口（[奥へ進む印](disclosure.md)）
- やってはいけない：主のボタンを 1 画面に 2 つ置く（原則 5）

## 種類

button は強さの順に 4 種と、アイコンだけの icon button がある。

表：button の種類

| 種類 | いつ使うか | 形 |
|---|---|---|
| 主 | 画面の主の操作 1 つ | `--act` の塗り、`--on-act` の太字、高さ `--control` |
| 副 | 主に並ぶ、ほかの操作 | `--surface` の面、1px の `--line` の枠、`--ink` の 500、高さ `--control` |
| 文字だけ | 目立たせない操作（取り消す、戻るなど） | 枠と面なし、`--ink2` の文字に下線、高さ `--touch` |
| 危険 | 消すなど戻せない操作 | 確かめのダイアログの中は、副のボタンの文字を `--err` の太字にする。menu の項目は文字を `--err` にするだけ。この 2 か所にだけ置く |
| icon button | 文字と並ばない記号の入口（「?」「⋮」、歯車） | アイコンだけ。`--ink2`（「?」は `--ink3`） |

## 形

主、副、文字だけの角は両端が半円（stadium、`--radius-round`）で、chip と同じ形にする。幅いっぱいに伸ばしても同じ角にする。chip との違いは高さ（button は 48px、chip は 32px）で見分ける。左右の内側は、主が `--space-5`、副が `--space-4`、文字だけが `--space-2`。

icon button は記号だけを見せ、押せる大きさは `--touch` 以上にする。

- 「?」：説明の吹き出しを開く 16px の丸（見た目は 16px、押せる所を周りに 14px ずつ広げる）
- 「⋮」：menu の入口
- 歯車：top app bar の右端の menu の入口

## 状態

| 状態 | 見た目 |
|---|---|
| 押せない | 主と副は `--dim` に薄める。文字だけは薄めずに文字と下線を `--ink3` にする（[デザインシステム](../design-system.md)の「この定義が決めること」の 4） |
| フォーカス | 2px の `--act` の枠（主と副は外に 2px 離し、文字だけと icon button は内側に描く） |
| 開いている（icon button） | menu や吹き出しが出ている間は記号を `--act` にする |

button は押しても状態を残さない。危険のボタンは、押した後にページの中で確認を出す（[確かめのダイアログ](overlay.md)）。

## 読み上げとキー操作

- `button` 要素で作り、Enter と Space で押せる
- icon button は必ず読み上げの名前（`aria-label`）を付ける。menu の入口は `aria-haspopup="menu"` と `aria-expanded`、「?」は `aria-expanded` を持つ

## 実装

表：button の実装

| 種類 | class — CSS |
|---|---|
| 主 | `.btn1` — `src/ds.css` |
| 副 | `.btn2` — `src/ds.css` |
| 文字だけ | `.btnt` — `src/ds.css` |
| 危険 | 確かめのダイアログの中は `.cdlg .btn2.danger`、menu の項目は `.cmenu button.danger` — `src/ds.css` |
| icon button | 「?」は `.qb`、「⋮」は `.kebab`、歯車は `.topbar .gear` — `src/ds.css` |

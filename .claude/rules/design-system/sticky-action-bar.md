---
paths:
  - "src/ds.css"
  - "src/catalog.html"
---

# 下に貼り付く操作の帯

下に貼り付く操作の帯（bottom app bar）は、pane の主のボタンが画面の外に出たときだけ、同じ操作を pane の下に出す帯。長い一覧の上に主の操作を置く pane で、一覧の途中からでも押せるようにする。重なり（overlay）ではなく、pane の中に置く。

## いつ使うか

- 使う：主のボタンが長い一覧の上にあり、一覧を送ると見えなくなる pane
- 使わない：主のボタンがいつも見えている pane、主のボタンが無い pane。画面に固定した帯（host の帯と入れ子になる。[デザインシステム](../design-system.md)の「レイアウト」の 1）

## 形

帯の中は幅いっぱいの主のボタン（[button.md](button.md) の `.btn1`）1 つで、地は `--bg`、上の縁は 1px の `--line` だけにする。

- ぼかしを付けない（ダークで光って見える）。重なる面でないので影も付けない
- 内側は上 `--space-2`、下 `--space-2` に端末の下の切り欠き（`src/ds.css` の `--sa-b`）を足す。pane の下の余白には足さない
- 左右の内側は pane の左右の余白と同じ（`max(var(--space-4), var(--sa-l))` など）にし、同じ幅の負の外側の余白で、地と上の縁を pane の端まで伸ばす
- 指で触る端末（`(hover: none) and (pointer: coarse)`）では、下の内側を最低 `--space-2` ＋ 20px にする。iPhone の Claude アプリの host では切り欠きの値が 0 で渡り、ボタンがホームのバーと重なる（[Artifact の挙動の台帳](../artifact-runtime.md)の「端末」）

### 確認を挟む操作

主の操作が戻せない（書き込むなど）ときは、帯のボタンを 1 回押すと確認の段に入り、もう 1 回押すと行う。

- 確認の段の間だけ、ボタンの上に確認の文（`--text-s`、`--ink`、2 行まで）と、その右に文字だけの「戻る」（[button.md](button.md) の `.btnt`）を足す。ボタンの位置と幅は変えない
- 元のボタンの側も同じ段に入る（状態は 1 つ）
- 結果を見て次の一手を選ばせる確認は、帯でなく[確かめのダイアログ](overlay.md)にする。帯の確認は、押す前に 1 段止めるだけのもの

## 状態

| 状態 | 見た目 |
|---|---|
| 隠れている | 元のボタンが見えている。`inert` と `visibility: hidden` |
| 出ている | 元のボタンが top app bar の下で見えていない |
| 確認の段 | 上の「確認を挟む操作」 |
| 押せない、処理中 | 元のボタンと同じ状態をそのまま映す（隠さない） |

ダイアログ、menu、説明の吹き出し、dropdown chip の選ぶ画面が出ている間は出さない（[overlay.md](overlay.md)）。

## 操作と動き

- 元のボタンが見えているかを IntersectionObserver で見る。`root` は縦に送る pane（top app bar の下から始まるので、余白の調整は要らない）
- 出入りは `transform`（下から）と `opacity` を `--duration` で動かす。隠れるときは動きが終わってから `visibility: hidden` にする（`visibility 0s linear var(--duration)`）
- 隠れている間も帯の高さ分は pane の最後に残る（sticky の要素なので）。pane の下の余白はその分を見込んで取る

## 読み上げとキー操作

- 元のボタンと帯のボタンは状態を 1 つで持ち、押した後のフォーカスは押した側（元か帯）に戻す
- 帯が出ている間は、元のボタンの側に `aria-hidden` を付ける（読み上げに 1 つだけ出す）。Tab で元のボタンに来ると、ブラウザが pane をそこまで送るので帯は隠れる
- 帯は `role="region"` と、主の操作の名前の `aria-label` を持つ

## 実装

`.dock`（出ている間は `.show`）— `src/ds.css`。出し入れ（IntersectionObserver、`.show`、`inert`、元のボタンの `aria-hidden`）は置き場の JS が書く。

pane（縦に送る要素）の最後の子に置き、画面には固定しない（`position: sticky; bottom: 0`）。2 枚の pane が並ぶ幅で、隣の pane の上に伸びないようにするため。重なりの順は pane の中の collapsing tile の頭の行（`z-index: 5`）より上（6）。

```html
<div class="dock" inert role="region" aria-label="登録"><button type="button" class="btn1">登録する</button></div>
```

```js
const io = new IntersectionObserver(([en]) => {
  const show = !en.isIntersecting && !document.querySelector(".cdlg");
  dock.classList.toggle("show", show); dock.inert = !show;
  top.setAttribute("aria-hidden", String(show)); // top は元のボタンの入れ物
}, { root: pane });
io.observe(top);
```

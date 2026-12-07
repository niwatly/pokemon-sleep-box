---
paths:
  - "src/ds.css"
  - "src/catalog.html"
---

# chip

chip は押すと何かが残る小さな部品で、何が残るかで 5 種に分ける。押しても何も残らない操作は [button](button.md) にする。

## 種類

表：chip の種類と残るもの

| 種類 | 残るもの | いつ使うか |
|---|---|---|
| toggle chip | 独立したオンとオフ | いくつでもオンにできる条件。オンとオフはいつも toggle chip にする（スイッチは持たない） |
| choice chip | 離れた並びから 1 つまで | 選ばない形（全体）も許す並び |
| segmented chip | つながった組から必ず 1 つ | 選ばない形が無い並び |
| dropdown chip | 多い選び肢から選んだ値 | 選び肢が多いか長いとき（[dropdown-chip.md](dropdown-chip.md)） |
| increment chip | 1 ずつ増減した数 | 1 つずつ足して効き目を見る数。数でない選び肢や飛び飛びの値（500h、1000h など）は dropdown chip にする |

✓ は「独立したオン」の印なので、同時に選べない並びには使わない。同時に選べない並びは、離れていれば choice chip、つながっていれば segmented chip にする。複数を同時に選ぶものに choice chip と segmented chip を使わない。

## 共通の形

chip はどれも高さ 32px、角 `--radius-round` で、押せる大きさは `--touch`（上下に見えない範囲を足す）にする。

- 枠は 1px の `--line`、面は `--surface`、文字は `--text-s` の 500、`--ink2`（segmented chip は面を持たない）
- 左端と右端にアイコンの場所（16px）を 1 つずつ持つ。名前と値は真ん中
- 左右の内側とアイコンと文字の間は種類ごとに決める：toggle chip と dropdown chip は左 10px・右 12px・間 4px、choice chip は左右 12px・間 6px、segmented chip は 1 つの区切りの左右 10px、increment chip は左右 2px（− と ＋ のボタンが 28px の丸を持つ）
- アイコンはどれも 16px の線の形（✓ の箱、▾、−、＋、名前に添える絵）で、地（丸い面など）を付けない。線は 2px（✓ の箱の枠だけ 1.6px）
- 名前の左にアイコン（16px）を置いて、色と形で何の選びかを補ってよい（例：時間帯ごとの昼と夜の絵）。アイコンだけで伝えず、必ず名前を添える
- 文字の行の高さは 20px に固定し、アイコンと文字の縦の中心を chip の真ん中にそろえる（文字だけの chip も同じ）
- 値を替えても chip の幅を変えない（並んだ chip が折り返し直して位置が動かないように。原則 9）。dropdown chip は chip に出る値の一番長いものの幅、increment chip は上限の桁の幅を取る。上限がほかの条件で変わる数は、取りうる一番大きい上限の幅を取る。値の入れ物に `.stk` を付け、今の値とほかの値（`aria-hidden`）を同じ升に重ねる。数は `tabular-nums`

## 種類ごとの形と状態

### toggle chip

左にチェックの箱（16px）を持ち、オンの印は ✓ だけにする。

- オフは `--ink3` の 1.6px の線の空の箱（角 4px）、オンは `--act` で塗った箱に `--on-act` の ✓。chip の枠と面はオンでもオフでも替えず、オンは文字を `--ink` にする
- ✓ は縮んだ所から 160ms で現れ、100ms で消える（stacked list item の ✓ と同じ）
- 押せないときは `--dim` に薄める。オンのまま押せないものも同じ形にし、足しの文言を置かない
- 条件に仮定を置いたとき（中立と違う値。中立はふつうオフ）は、名前の文字を `--act` にする（[条件の組](condition-group.md)の仮定の印）。押せない chip には付けない

### choice chip

toggle chip と同じ形で、チェックの箱を持たない。

- 選んでいる 1 つは `--act-soft` の面と `--act` の枠、太字、文字は `--ink`。✓ を付けない。面、枠、文字の色は `--duration` で替わる
- 名前の左にアイコンを置けるのは、今は choice chip だけ（中の `img`、`svg` を 16px の塊として並べる）
- 押すとほかが外れる。選んでいる所をもう一度押すと外れ、選ばない形（全体）に戻る
- chip どうしは離して並べる

### segmented chip

つながった丸い枠の中に文言を並べ、間を 1px の縦線で区切る。

- 1 つの区切りは押せる高さ `--touch`、見た目の枠は上下に 6px ずつ内側（32px）、最小の幅は `--touch`
- 選んでいる所は `--act-soft` の面と `--act` の枠、太字、文字は `--ink`
- 選んでいる所をもう一度押しても外れない
- 押せない区切りは、薄めずに文字を `--ink3` にする（[デザインシステム](../design-system.md)の「この定義が決めること」の 4）

### increment chip

左端に −、右端に ＋、真ん中に名前（`--ink2`）と値（`--ink` の太字）を置く。オンも選んでいる 1 つも持たない。

- − と ＋ は chip の中のアイコン（16px、線 2px、`--ink2`）
- 押す所は chip 全体を左右に分け、左半分で −、右半分で ＋
- 下限で −、上限で ＋ を `--dim` に薄めて押せなくする
- 押している間は、押した側のアイコンに 28px の丸い `--act-soft` の面を付ける（ホバーの有る端末でも同じ。下の `--tint` の決まりの例外）
- 条件に仮定を置いたときは、名前と値の文字を `--act` にする。ほかは `--act` を使わない（枠にも記号にも、中立のままの文字にも）

## 押した見え方とフォーカス

端末の押したときの灰色の四角を消し、押している間は chip の形のまま面を替える。

- `-webkit-tap-highlight-color: transparent` で消す（押せる所を広げた見えない所まで四角く出るため）
- ホバーの無い端末（`@media (hover: none)`）では、toggle chip と choice chip を押している間だけ面を `--tint` にする。選んでいる choice chip は `--act-soft` のまま少し暗くする
- フォーカスの枠は、キーボードで来たときだけ出す（`:focus-visible`。中に select を持つ chip は `:has(select:focus-visible)`）。`:focus-within` は使わない（押しただけで枠が残る）

## 読み上げとキー操作

- toggle chip と choice chip は `button` で、`aria-pressed` を持つ。並びは `role="group"` と並びの名前（`aria-label`）
- segmented chip は `role="radiogroup"` と名前、1 つずつの区切りは `role="radio"` と `aria-checked`
- increment chip は全体を `role="group"` と名前（例「人数」）にし、− と ＋ に「〜を減らす」「〜を増やす」の読み上げの名前を付ける。下限・上限の側は `disabled`
- どれも Tab で来て Enter か Space で押せる


## 実装

表：chip の実装

| 種類 | class — CSS |
|---|---|
| toggle chip | `button.tchip[aria-pressed]`（並びは `.tchips`）、仮定を置いた `.chg` — `src/ds.css` |
| choice chip | `button.chc[aria-pressed]`（並びは `.tchips`）— `src/ds.css` |
| segmented chip | `.seg2`（選んでいる所は `button.on`）— `src/ds.css` |
| increment chip | `.cchip`（`.cchip .ci`、`.cchip .nm`）、仮定を置いた `.cchip.chg` — `src/ds.css` |
| 中の部品 | `button.tchip::after`（✓ の箱）、`.tchip.sel::after`（▾）、`.cchip .ci`（−、＋）、幅を変えない値の入れ物 `.stk` — `src/ds.css` |

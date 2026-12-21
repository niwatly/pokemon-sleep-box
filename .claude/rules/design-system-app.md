# デザインシステム（このアプリの追記）

テンプレートの `.claude/rules/design-system.md` に、このアプリで足すトークン、部品の使い方と例外、アプリだけの部品を書く。テンプレートの文書は取り込み直しで上書きされるので、このアプリの決まりはこのファイルに置く。

## トークン

アプリだけのトークンは `src/tokens-app.css` に書き、値の正本は下の表とする。build が `src/tokens.css` の後に入れる。

表：アプリだけのトークンの値

| 名前 | トークン | ライト | ダーク |
|---|---|---|---|
| 等級 | `--grade1` / `--grade2` / `--grade3` | `#F1E2B0` / `#DCE0E5` / `#FFFFFF` | `#4A3F1F` / `#4E545E` / `#262A30` |
| 鍵の付いた絵の薄さ | `--lock-opacity` | `.45`（`--dim` と同じ） | `.6`（暗い地で濃い食材の絵がつぶれないための、`--dim` の例外） |
| 食材活用のチームの 3〜5 番 | `--team3` / `--team4` / `--team5` | `#5C7A0E` / `#7B5536` / `#5E6168` | `#A9C94F` / `#CFA27E` / `#A4A7AF` |
| せいかくの上がる・下がる | `--nat-up` / `--nat-down` | `#C4330B` / `#066BBE` | `#F86030` / `#2098F8` |
| とくいの札の地 | `--spec-tag-Berries` / `--spec-tag-Ingredients` / `--spec-tag-Skills` / `--spec-tag-All` | `#358443` / `#A6651F` / `#3775CA` / `#8A5CC8` | ライトと同じ（白い文字との比をテーマで変えない） |

表：アプリだけのトークンの意味と使う所

| トークン | 意味 | 使う所 |
|---|---|---|
| `--grade1`〜`--grade3` | 等級（金・銀・白） | 「等級の札」の地だけ。文字は `--ink` |
| `--nat-up`、`--nat-down` | せいかくで上がる・下がる能力 | 個体情報のせいかくの ▲▼ と名前の文字だけ（下の「ゲームの色を写す例外」） |
| `--team3`〜`--team5` | 食材活用のチームの 3〜5 番（1・2 番は `--cat1`、`--cat2`） | 図の棒とチームの色の三角だけ。時間帯の色（`--cat3` 起床中、`--cat4` 睡眠中）と重ならない色にする（広い画面ではおてつだいと食材活用が並ぶ） |

## 部品

テンプレートの部品の表に、このアプリの使い方、例外、実装を足す。

- `test/catalog.test.mjs` は、下の表の最初の列の名前がテンプレートの表と同じ行の「実装」をこの表の値に替え、テンプレートに無い名前の行をアプリだけの部品として足す
- 部品の CSS の土台はテンプレートの `src/ds.css`、このアプリだけの部品（`.panel`、`.muted`、時間帯の切り替え `.ybands`、とくいの札 `.sptag`、歯車を隠す規則）は `src/ds-app.css` にある
- collapsing tile の動きと HTML はテンプレートの `src/lib/collapse.js`（`src/box/app/12-collapse.js` が import する）、計算中の印はテンプレートの `src/lib/busy.js`（`src/box/app/01-busy.js` が import する）
- テンプレートの「分類の札」は、このアプリのとくいの札

表：このアプリの部品の使い方と実装

| 部品 | このアプリでの使い方と例外 | 実装（class — CSS のファイル） |
|---|---|---|
| 画面の見出し | pane の頭の見出しは breadcrumbs が兼ねる（いまの pane の名前は `.crumbs b`）。項目の頭は個体の見出し（おてつだいと個体情報の頭、一括更新の 1 体の行の頭）で、ニックネーム（無ければ種族名。ニックネームがあれば種族名は添えない）を `--text-l` の太字にする。絵の左上にタイプ、右上にレギュラーの印、1 行目は Lv / SP と性別・色違い、2 行目は名前とせいかく、3 行目はとくいの札・食材の並び・金のサブスキル（色違いと金のサブスキルの黄色い丸を離す）。おてつだいの頭は見出し全体が個体情報への入口で、右端に › だけを置く（`.idnav`）。おてつだいの産量の数も `--text-l` にそろえ、名前より大きくしない | `.idhx .nm .idn`（個体の見出しの名前）— src/box/ident.css。産量の数は `.yv > b` — src/box/detail.css |
| top app bar と breadcrumbs | テンプレートの決まりのとおり。歯車の知らせの点（保存できなかった変更）は `--warn` | `.topbar`、`.crumbs`（`.crumbs .more` が「…」）、`.topbar .gear`、知らせの点 `.gear .dot` — src/box/backup.css、src/ds.css。中身は src/box/app/70-actions.js |
| dialog header | テンプレートの決まりのとおり。中の section の見出しは card の外の `.sh`（「設定のしかた」「撮り方」「読み取っています」、一括更新の新規、更新、スキップ、ライセンスの画面の 3 つ） | `.whead`、`.endb`（`html[data-work]` のときだけ出る）— src/ds.css |
| section の見出し | 使う所はおてつだい、個体情報、レギュラー選抜、作業の画面（バックアップ、一括更新、ライセンス）。入れ物（`.wsec`、`.cnd`、`.isec`、`.bu-grp`）で包んだ section も、2 つ目からの見出しの上は 24px（入れ物を並べる `.stack`、`.info`、`.bu` が `--gap` に書き、見出しがその分を引く）。例外：一括更新の新規、更新、スキップは貼り付く（sticky）見出しで、右端に「7 体（育成候補 5 / レギュラー 2）」の形の件数と内訳を置く。貼り付いたときに上の端まで地を塗る内側の余白（16px）は、外の余白で打ち消す。比較の条件の collapsing tile の頭の行は section の見出しでない | `.sh`（`.sh > small`、`.sh > .end`）— src/ds.css。`.sech`（`sech()`、src/box/app/20-detail.js）— src/box/detail.css。作業の画面は `.wsec`（見出しと `.panel` を包む）— src/ds-app.css。一括更新の貼り付きは `.bu section.bu-grp > h2` — src/box/bulk.css |
| 組の見出し | 使う所は図鑑のタイプ、比較の組、産量の内訳の頭（「きのみの内訳」「食材の内訳」「スキルの内訳」）。注意の形（`.gh.warn`）は一括更新の「ボックスに似ている個体がいます」（新規の登録が間違いかもしれない、の意味）だけ | `.gh`、注意の形 `.gh.warn` — src/ds.css、src/box/detail.css、src/box/list.css、src/box/bulk.css |
| アイコン | このアプリのアイコン：レギュラーの印（`--ink2` のしおりに `--surface` の ★。絵の右上か右下に重ね、ボックスの「レギュラー」の見出しの左にも置く。一括更新と食材活用では出さない）、金のサブスキルの一文字（金色の丸は絵柄）、タイプの絵（タイルの左上）、食材の並びの絵、鍵、組の見出しの絵、食材活用のスキル・型・料理の行の食材の絵、比較の表の升目の絵、性別と色違いのアイコン（ゲームの絵。個体の見出しの名前の行の右と、色違いだけタイルの右上。性別の無い種族は性別不明の印）、食材活用のチームの枠の外す印 ×（線 2px の `--ink2`、地なしで下の地の色の 3px の縁取り）。ポケモン、料理、産量の大きな絵はアイコンでない | `.idreg`（レギュラーの印。`regIcon`）、`.idgi`（金のサブスキル）、`.idig img`（食材の並び）、— src/box/ident.css。性別と色違いは `.sx`（`sxIcon`）— src/ds-app.css。タイプは `.tile .ty` — src/box/list.css |
| ボタン（主） | テンプレートの決まりのとおり | `.btn1` — src/ds.css |
| ボタン（副） | テンプレートの決まりのとおり | `.btn2` — src/ds.css |
| ボタン（文字だけ） | テンプレートの決まりのとおり | `.btnt` — src/ds.css |
| ボタン（危険） | 使う所は確かめのダイアログと menu の項目の 2 つだけ | `.cdlg .btn2.danger` — src/ds.css。menu の項目は `.cmenu button.danger` — src/box/backup.css、src/box/bulk.css、src/ds.css。この 2 か所だけ（単独の危険なボタンは無い） |
| icon button | このアプリでは「?」、「⋮」、歯車 | `.qb` — src/ds.css。`.kebab`、`.topbar .gear` — src/box/detail.css、src/ds.css、src/box/growth.css |
| 入力欄 | 文字を入れる所が無いので作らない | 未実装 |
| タブ | 使う所が無いので作らない | 未実装 |
| segmented chip | 使う所は計算レベル、食材活用の料理の区分・ボックス｜図鑑・とくい（食材｜きのみ｜スキル｜オール。初めは食材）、一括更新の区分と、新規・更新の行の扱い。例外：食材活用の頭の段だけ、375px の幅で 1 行に収めるため左右の内側を 8px にする | `.seg2`（`button.on`）— src/ds.css。置き場の上書きは src/box/base.css、src/box/detail.css、src/box/bulk.css（`.bu-seg`）と src/uc5/style.css |
| slider | 使う所は稼働時間（おてつだい、レギュラー選抜、確率分布）。今の値が計算の既定の稼働時間（中立）と違うとき、行の名前と値の文字を `--act` にする（仮定の印） | `.ywork.slider` の中の `input[type=range]` と `output`、仮定の印 `output.chg` と名前の `.cl.chg`、`.pl.chg`（`wkOut` が付ける）— src/box/detail.css、src/ds.css |
| 一覧 | ボックスの一覧は 4 列のタイル。食材活用の料理の一覧とメンバーの一覧は card に入れず地の上に並べる。一括更新の新規・更新の組は、説明の文を面の外に出し、面には行だけを並べる。レギュラー選抜の比較の表は、端の行が面の角を受け継ぐ（撮影の試験が、選んでいる枠が面の角で切れていると失敗にする） | `.grid`（ボックスの一覧。4 列のタイル）— src/box/base.css、src/box/list.css、src/box/uc5.css。端の行の角は `.rowset`（比較の表 `.cvt`）— src/ds.css。食材活用は `.uc5 .uc5-row` の並び — src/uc5/style.css |
| 一覧の行 | 選んでいる枠の角は、タイル 12px、食材活用の行 10px、比較の表の行は角なし（最初と最後の行は面の角 12px を受け継ぐ）、dropdown chip の選ぶ画面の行 8px。比較の表の行は、絵と個体の情報（名前、Lv、せいかく、食材の並び）の範囲が 1 つのボタンで、押すとおてつだいへ進む（順位、数の升目、「⋮」は別）。右端の印は「ほかの種族」の行の「〜で比べる ›」だけ。食材活用の料理のカード、メンバーの行、チームの枠、料理の枠は地の上なので枠なし。例外：チームの枠と料理の枠の選んでいる枠は 1px の `--act` の枠線だけ（面を替えない）。食材活用のメンバーの一覧は ✓ を出さず、チームにいる個体は左上の角を図の棒と同じ色の三角で切り、選んでいる枠の個体は 1px の `--act` の枠線で示す | `.tile`（いま見ている 1 つは `aria-current="true"`）— src/box/base.css、src/box/list.css、src/box/uc5.css。比較の行は `.cvr[aria-current]`、押すとおてつだいへ進む範囲は `.cvp` — src/box/cand.css。食材活用の料理の行とカードは `.uc5 .uc5-row.cur`、`.vcard.cur`。メンバーの一覧のチームにいる個体の三角は `.uc5 .crow.inteam::before`、`.uc5 .card.inteam::before`、選んでいる枠の個体は `.crow.cur`、`.card.cur` — src/uc5/style.css |
| 値の並び | 参考の値（ステータスの帯、個体情報のアメと あと EXP、レベリングの「Lv○ まで」の並び）は 13px の 500 `--ink2`、結果の値（到達レベル、アメの不足・アメの残り、使うゆめのかけら、一括更新の集計の数）は `--text-m` の太字 `--ink`。アメの不足は `--warn`、届くときは `--ok` の文字 | `.vals`、`.val`、`b.res`（アメの不足 `b.res.warn`、届くとき `b.res.ok`）— src/ds.css。置き場はステータスの帯 `.slim`（src/box/detail.css）、個体情報 `.ims`（src/box/app/55-info.js）、レベリング `.lvbody .vrow`（src/box/app/30-growth.js）、一括更新の集計（src/box/app/47-bulk.js） |
| 名前と値の並び | 使う所はバックアップの状態の下の行（反映待ち、保存できなかった、前回、予定のタスク）、一括更新の読み取りの段（済んだ段の値は `--ok`、まだの段は名前も値も `--ink3`）、ライセンスの画面のデータの出典。個体情報の行（`.irw`）はゲームの形を写すので、この部品にしない | `.kv`（`.k`、`.v`、`.v.warn`、`.v.ok`）— src/ds.css。置き場はバックアップ `.bk .kv`（src/box/backup.css）、一括更新の読み取りの段 `.bu .prog .kv`（src/box/bulk.css） |
| 番号つきの手順 | 使う所はバックアップの設定のしかた（丸は見出しの左の列）と、一括更新の撮り方（丸は手順の絵の左上に重ねる） | `.steps`、`.stepno`、`.stx` — src/ds.css。置き場はバックアップ `.bk .steps`（src/box/backup.css）、一括更新の撮り方 `.bu .how`（src/box/bulk.css） |
| stacked list item | 使う所は 4 つ。食材活用のメンバーの一覧（図鑑）の、食材の個数まで同じ型の組。おまかせの案（代表は当てている案で、ほかの行と一緒に流れる）。食材活用の料理の一覧の、料理のエナジーが 0 の料理（2 品以上のとき、一覧の終わりに 1 行。代表は選んでいる料理か組の先頭で、代表を押しても開いた中で選んでもその料理を選ぶ。料理は外さない。オンの印は ✓ の代わりに料理のカードの選んでいる形）。一括更新の新規の行の更新の選択肢（似た個体がボックスにいる個体。代表は同じニックネームの候補。選んでいない候補を選ぶと更新のダイアログを挟み、やめれば前の形に戻す）。食材活用では、代表を押すと選んでいる枠に入れ（チームにいれば外す）、開いた中で選ぶとその型を選んでいる枠に入れて閉じる（代表がチームにいる組では、代表のいる枠をその型に入れ替える）。組にチームにいる型があれば、それを代表にする。オンの印は ✓ の代わりに「一覧の行」の三角と枠線 | `.sli`（`.sli.on`、`.sli.open`）、`.sli-row`、`.sli-main`、`.sli-more`（`.sli-ic`）、`.sli-opts`、`.sli-opt`、✓ は `.sli-ck` — src/ds.css。動きと HTML は src/lib/stacked-item.js（`stackedItem`、`stackedItemHtml`、`stackedItemCheck`）。食材活用の置き場は `.uc5 .crow.sli`、料理の一覧は `.uc5 .sli.mzero` — src/uc5/style.css |
| card | 作業の画面の面 `.panel` の内側は 12px。一括更新の確かめる段のカードは、動画の個体と候補の行だけを持ち、中に面を重ねない | `.ccard` — src/box/cand.css、src/ds.css。作業の画面の面は `.panel` — src/ds-app.css。一括更新の 1 体は `.bu .bu-card` — src/box/bulk.css |
| collapsing tile | 使う所はレギュラー選抜の比較の条件 | `.ct-head`、`.ct-hb`、`.ct-body`（閉じた頭 `.shut`、一部が隠れた `.ct-part`、表の途中で開いた `.ct-det`）— src/ds.css。動きと HTML は src/lib/collapse.js（`collapsingTile`、`collapsingTileHtml`）。切り離しは test/collapse.test.mjs が素のページで確かめる |
| 開閉の印 | 使う所は collapsing tile の頭の行と、一括更新の新規の 1 体ずつの行。例外：おてつだいの産量の枠の下の山（枠を押すと内訳が開く）は `--act` の山にする。stacked list item の入口（上下の山と +N）は別の印 | `.disc` — src/ds.css。一括更新は src/box/app/47-bulk.js の `BU_CHEV`。例外のおてつだいは `button.yv .chev` — src/box/detail.css |
| 奥へ進む印 | 小さい形（`--text-s` の太字）は、値の詳細の頭の「確率分布 ›」「食材活用 ›」と、比較の表の「ほかの種族」の行の「〜で比べる ›」 | `.drill`、押せない `.drill.off`、小さい形 `.drill.sm` — src/box/base.css、src/box/detail.css、src/ds.css |
| 凡例 | 使う所が無いので作らない | 未実装（`.legend` の規則は無い） |
| tag | このアプリの tag：ボックスの一覧のタイルの隅の印（反映待ち、削除待ち、計算できない、図鑑の体数）、とくいの札（決まった色の地 `--spec-tag-*` に白い太字）、個体情報の項目名の札、食材活用の食材の札（「埋める」食材は `--ink` の太字）・料理の回分・順位、一括更新の文の中の反映待ちの印 | `.tag`（`.str`、`.none`、`.warn`、`.ic`、`.pin`）— src/ds.css。タイルの隅は `.tile .mks .tag` — src/box/list.css。とくいの札は `.sptag .sptag-<種類>`（地は `--spec-tag-*`）— src/ds-app.css、src/box/ident.css。個体情報の項目名は `.info .ipill` — src/box/info.css。食材活用は `.uc5 .vit`、`.uc5 .vsv`、`.uc5 .uc5-rk` — src/uc5/style.css。一括更新は `.bu .bu-mk` — src/box/bulk.css |
| toggle chip | 押せないときは `--dim`（真っ白ミントを使った個体は、オンのまま押せない）。仮定の印（中立のオフと違うとき名前の文字を `--act`）は押せない chip と確率分布の累積（条件でない）には付けない | `button.tchip[aria-pressed]`（並びは `.tchips`）、仮定の印 `.chg`（`simCond`、`condView`、`candSimView` が付ける）— src/ds.css |
| choice chip | 使う所は時間帯の切り替え（起床中・睡眠中。選ばなければ 1 日。おてつだいとレギュラー選抜）だけ。初めは起床中。名前の左に昼夜のアイコン（起床中は太陽、睡眠中は月。色はグラフの時間帯の色）、右に回数 | `button.chc[aria-pressed]` — src/ds.css。時間帯の並びは `.ybands`、昼夜のアイコンは `.sun`、`.moon` — src/ds-app.css、src/box/detail.css |
| dropdown chip | 使う所は進化、眠った時間（おてつだい、レギュラー選抜）、おてつだいスピードダウン（なし、15%、35%）。中立の選び肢の名前は「なし」（レギュラー選抜の進化は「なし（今の姿で比べる）」で、全員を今の姿のまま比べる。初めは最終進化。おてつだいの眠った時間の選ぶ画面は「なし（2,063h）」の形で今の数を添える）。中立と違うときは名前と値の文字を `--act` | `label.tchip.sel` の中の `select` と `.sv`、開いている間は `.open`、仮定の印 `.chg`、押せない `.tchip.sel[aria-disabled=true]`、選ぶ画面は `.ddm`（`.ddm-opt`、後ろは `.ddm-bg`）— src/ds.css。動きと置き方は src/lib/dropdown.js（`dropdownChip`。src/box/app/20-detail.js がページ全体に付ける）。切り離しと崩れは test/dropdown.test.mjs |
| chip のアイコン | 使う所は時間帯の切り替えの太陽と月 | `.ybands .chc .sun`、`.ybands .chc .moon`（時間帯の切り替え）— src/box/detail.css、src/ds-app.css |
| increment chip | 使う所は週数、睡眠EXPボーナス、リラックスチケット、おてつだいボーナス（おてつだいとレギュラー選抜の「環境」の行。チームの数。おてつだいは個体自身の開放分から始まりそれより減らせない。選抜は 0 から始まり、各個体は chip の数と自分の開放分の大きい方で計算する） | `.cchip`（`.cchip .ci`、`.cchip .nm`）— src/box/cand.css、src/ds.css、src/box/ident.css、src/box/list.css |
| chip の中の部品 | 上限が条件で変わる週数は、一番大きい上限（9 週）の幅を取る | `button.tchip::after`（✓ の箱）、`.tchip.sel::after`（▾）、`.cchip .ci`（−、＋）、幅を変えない値の入れ物 `.stk`（上限が条件で変わる週数は `counterChip` の `wide` で 9 週の幅）— src/box/base.css、src/box/cand.css、src/ds.css |
| chip の押した見え方とフォーカス | テンプレートの決まりのとおり | `-webkit-tap-highlight-color: transparent` と `@media (hover: none)` の `:active`、`:focus-visible` — src/box/base.css、src/ds.css |
| 条件の組 | 使う所はおてつだいのシミュレーションとレギュラー選抜の比較の条件。組は「育成<br>ﾌﾞｰｽﾄ」（進化、銀種、金種、真っ白ミント（おてつだいだけ）、眠った時間）、「環境」（いいキャンプチケット、常時いつのまに育成、おてつだいスピードダウン、おてつだいボーナス（中立はおてつだいでは個体自身の開放分、選抜では 0））、「稼働」の slider の行（確率分布の面も「稼働」）。計算レベルは組の上に幅いっぱい。戻すアイコンは、選抜では「環境」の行の右端、おてつだいでは section の見出しの右端で、中立へ戻す（計算レベルはおてつだいでは今、選抜では Lv70。時間帯は戻さない）。レベリングの設定も同じ形（「睡眠」「おひ<br>るね」（おひるね島。左の列の幅を「育成<br>ﾌﾞｰｽﾄ」とそろえる）。中立は週数 0、ボーナスは個体の値、チケット 0、ものひろいのアメなし）で、おてつだいの戻すアイコンは見えている方だけを戻す。開いたときの値：一覧から開いたおてつだいは中立、選抜は Lv70・銀種あり・進化は最終、選抜から開いたおてつだいは選抜から写した値。個体や系統を開くたびに、開いたときの値から始める | card は `.ccard`、組の並びは `.cgrid`（左の列の名前 `.cl`、`.cl.row`、chip の並び `.tchips`）、戻す `.creset` — src/ds.css。稼働時間の行の中身は `.cgrid > .ywork` — src/box/detail.css。レベリングの設定は `.gset.cgrid`、2 つの中身を重ねる `.lvsw`（隠れた方は高さ 0）— src/box/detail.css |
| 注意書き | 注意の色：計算できない理由（「計算できません：…」「せいかくが未登録です…」「食材活用に使えない：…」「食材活用を開けません：…」）、一括更新の「止まりました」「書き込めませんでした」「画像を読めませんでした」「読み取れなかった画面があります」（右に「読み直す」）、面の一部が使えないとき（「この画面ではファイルを選べません」など）。中立の色：削除待ち（見出し「削除待ち」、右に「削除を取り消す」）と、一覧の頭の一括登録の取り消し（見出しなし、右に「取り消す」） | `.note`、`.note.neutral` — src/ds.css。置き場は一覧の取り消しの `.note.undo`（src/box/list.css）、一括更新の URL の行 `.bu .note .url`（src/box/bulk.css） |
| 空の画面 | 「この画面では使えない」は、バックアップの「この画面では確かめられません」。読み込み失敗（ボックス、バックアップ）だけ `--err` | `.empty`、読み込み失敗は `.empty.err` — src/ds.css。置き場（主のボタンの左寄せ）は src/box/list.css。食材活用の `.uc5 .uc5-empty` は空の枠の印で、空の画面ではない — src/uc5/style.css |
| loading | 待ちの文 `.loading` は pane の中身の代わりと、食材活用の料理の一覧に使う。進みの棒 `.pbar` は、比較の表の上に重ねる札と一括更新の読み取りの進みに使う。比較の札は回る印を持たず、150ms 待ってから札を出し、後ろの表を 35% に薄める。最初の読み込みは skeleton（`.tile.skel`） | `.loading`（`loading()`、src/box/app/70-actions.js）、`.pbar`、`.ccov`（src/box/app/35-cand.js）— src/box/cand.css、src/ds.css、src/box/uc5.css |
| 通知 | テンプレートの決まりのとおり | `.toast`（`toast()`、src/box/app/00-base.js）— src/ds.css。取り消しつきは `.toast.ctoast` — src/ds.css、src/box/info.css |
| 確認 | テンプレートの決まりのとおり | 「確かめのダイアログ」と同じ `.cdlg` — src/ds.css |
| 計算の前提 | テンプレートの決まりのとおり | 「?」は `.qb[data-pre]` — src/ds.css。吹き出しは「説明の吹き出し」の `.pop` |
| 説明の吹き出し | いくつもの面に効く前提は、元の面（おてつだい）に 1 回だけ書く | 「?」は `.qb` — src/ds.css。吹き出しは `.pop`、後ろは `.popbg`（`openPop()`、src/box/app/00-base.js）— src/box/detail.css、src/ds.css、src/box/growth.css |
| メニュー | テンプレートの決まりのとおり。歯車のメニューの一番上は「チャットで相談」で、個体か系統を開いているときだけ出す。相談の会話を開く行なので `<a role="menuitem" target="_blank">` | 入口は `.kebab`、歯車は `.topbar .gear`、面は `.cmenu`（`button.danger`、知らせの点 `.dot`、状態の文 `small`。`openCMenu()`、src/box/app/36-menu.js）— src/ds.css |
| 等級の札 | このアプリだけの部品。ゲームの等級（サブスキルの金・銀・白）を、ゲームと同じ丸い札で出す。地は `--grade1`〜`--grade3`、文字はいつも `--ink`、`--text-s`。白の札が面と見分けられるよう、`--bg` の地の上に並べる。まだ開いていない枠は、札の地を `--dim` に薄め（`color-mix` の割合）、文字は `--ink3`。空の枠は `--line` の点線。色だけで等級を伝えるのは、ゲームと同じなので許す | `.info .isbt.g1〜g3`、まだ開いていない `.ilock`、空 `.g0` — src/box/info.css |
| 産量の枠 | このアプリだけの部品。おてつだいの産量の「きのみ」「食材」「スキル」の枠（スキルの効果がきのみか食材の枠に入るだけの個体は、スキルの枠を出さずに 2 枠）。上から、丸の絵と周りの輪、値、順位の 1 行の 3 段。輪は起床中（`--cat3`）と睡眠中（`--cat4`）の割合で、今の時間帯でない方は `--line`。食材が 2〜4 種類なら絵を 16px にして丸の中に寄せる。スキルの分が入る枠（きのみの枠のスキルのエナジー・仲間のきのみ・きのみゾーン、食材の枠の食材ゲット・食材セレクト）は、スキルの絵も同じ置き方で丸の中に寄せる（食材の枠は食材 3 種類までとスキル）。順位の 1 行は小さいピラミッド（線の高さがレアさの桁）と「99.8 %ile」（下から何 %、小数 1 桁。50 に届かなければ `--ink3`）。枠はどれも押せるボタンで、押すと下に内訳が開く（開閉の印は `--act` の山） | `.yvals`、`button.yv`、輪 `.yring`（`.rb`、`.ra`、`.rs`）と絵 `.yi`（`.m2`〜`.m4`）、順位 `.yrk`（`.pyr`、`.odds`、`.odds.lo`）— src/box/detail.css。値と順位は src/box/app/20-detail.js と src/box/app/22-rating.js |
| 内訳の行 | このアプリだけの部品。産量の枠を押して開く内訳（「きのみの内訳」「食材の内訳」「スキルの内訳」）の中の行。見出しの右に「?」（比べる相手と 1 回の量の出どころ）。きのみと食材は、絵（24px）、名前（`--text-s`。値の `--text-m` の太字より一段小さい）、値、単位の縦並び。決まったきのみや食材を指さない行（仲間のきのみ、食材ゲットで並びにない「その他の食材」）の絵は、ゲームの絵を使わず `--line` の丸に「…」。スキルは、発動回数の分布の棒（高さ 20px。15% 以上の区切りだけ、棒の中に回数、下に割合）と、線 1 本の下に効果ごとの行（名前、補足は「1 匹あたり」「チーム全体で」だけ、値）。単位の列は固定幅で、単位の有無で値の右端をずらさない。内訳の高さは行の数で変わる（決まった高さにしない） | `.ydet`（`.gh` と `.qb`）、行の並び `.drows`、行 `.drow`（`.dic`、`.dother`、`.dnm small`、`b`、`.dun`）、効果の行の並び `.dfx`、分布 `.dsk`（`.dbar i`、`.dlab`）— src/box/detail.css。中身は src/box/app/20-detail.js の detailBody |
| 確かめのダイアログ | 例外：一括更新の更新のダイアログ（新規の行の「<名前>を更新」を押した後）は、外を押すと「やめる」と同じに閉じ、中身が長いので面の中を縦に送る。今の個体と違う所（今から変わる所）は 2px の `--ink` の枠で示す。ボックスから外す確認の失敗の文は `.cdlg p.warn` | `.cdlg`（`.cdlg .row`）— src/ds.css。HTML は src/box/app/05-navstate.js、47-bulk.js、48-remove.js の 3 か所で組む。更新のダイアログは `.cdlg.bu-pv` — src/box/bulk.css |
| 下に貼り付く操作の帯 | テンプレートの決まりのとおり。使う所は一括更新の中だけ（「更新する」）。確認を挟む段は持たない | `.bu .dock`（出ているときは `.show`）— src/box/bulk.css、src/ds.css。出し入れは src/box/app/47-bulk.js |
| 下から出る面 | host の中では使わないので作らない | 未実装 |

## 区切りの例外

1 行に並べる区切りはテンプレートのとおり「 / 」にし、次の 2 つだけを例外にする。

- 読み取りの進み「12 / 30 画面・0:15」は、数の「 / 」と紛れるので、時間の前を「・」にする
- バックアップの保存できなかった行の「らちこの Lv」の形は、持ち主と項目の関係なので「の」で書く

## ゲームの色を写す例外

せいかくの色は、状態の色でなくゲームの画面の色を写す。等級の札と同じく、ゲームで見慣れた見た目を保つための例外で、「色の意味」の表の外にある。

- せいかくの上がる能力（▲）と下がる能力（▼）の文字（`.info .iud .iu`、`.id_` — src/box/info.css）は `--nat-up` と `--nat-down` にする。ダークはゲームの色のまま（`--surface` の上で 5.33、5.49）、ライトは同じ色相のまま暗くして `--bg` と `--surface` の上で 4.5:1 以上にする（上がる 4.95・5.49、下がる 4.91・5.45）。色だけで伝えず、▲▼ と読み上げの「上がる」「下がる」を添える

## `--act` の例外

押せない値の文字に `--act` を使うのは、次の 1 つだけにする。

- レベリングと育成計画の道の「手持ちのアメ N」の数（`.road .own b` — src/box/growth.css）は `--act` の太字にする。数は道の塗り（`--act`）の端の真上にあり、同じ色で「どの塗りの数か」を示す凡例なので、テンプレートの「図の塗りとその凡例は図の色として例外」に当たる

## ブラウザのメニューと文字の選択

決まりはテンプレートの「ブラウザのメニューと文字の選択」のとおり。このアプリの写して使う文字（`.selectable`）は、一括更新の「この画面ではファイルを選べません」の URL の行と、ライセンスの画面の出典とリポジトリの場所だけ。長押しに操作を持たせる所（比較の表の絵の長押しで個体情報）も、メニューを止めるのはこの決まりに任せる。

## 外枠と送れる箱

決まりはテンプレートの「外枠と送れる箱」のとおり。根（`#app-root`）は `src/box.html` が帯、横に並ぶ pane、作業の画面を包む。重なる面（メニュー、説明の吹き出し、確かめのダイアログ、ボックスから外す確認、通知）は `appRoot()` に足す。このアプリで `data-scroller` を付けた送れる箱は次の 2 つだけ。

- 作業の画面の面 `.wpane`（`src/box.html`）：full-screen dialog の中の pane
- 食材活用の一覧 `#uc5list`（`src/box/app/50-uc5.js`）：例外。食材活用は pane の中に画面の高さの入れ物を置き、上に図、下に送れる一覧を並べる形なので、一覧が pane の中のもう 1 つの縦に送れる箱になる。直すなら食材活用を pane に組み直す

`overflow: hidden` を残すのは、横に送る pane の並び（`.panes`。JS が `scrollLeft` で面を移すので送れる箱のまま要る）だけ。

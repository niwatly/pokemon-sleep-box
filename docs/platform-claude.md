# プラットフォーム仕様書 Claude 版

ボックスが Claude の Artifact として動くときの仕様を、[プラットフォーム対応表](platform-features.md) の機能の順に定める。Artifact そのものの挙動（誰が開くかでできること、DB、端末ごとの差、公開し直し、履歴）はテンプレートから取り込む [Artifact の挙動の台帳](../.claude/rules/artifact-runtime.md) が正本であり、Muse 版の仕様は [プラットフォーム仕様書 Muse 版](platform-muse.md) が扱うため、ここではボックスが Artifact をどう使うかだけを扱う。

## データの保存

ページは `window.claude.use("db")` で Artifact の DB を読み書きする。ページは利用者のリポジトリの `user/my-pokemon.json` に、DB の collection `changes` にある反映待ちの束（画面で変えた分）を重ねて最新の個体を作る。個体の置き場と反映待ちの束は [UC2](uc/uc2-box-data.md)、読み取りの途中から戻す保存は [UC8](uc/uc8-update-from-video.md)、相談の写し `consult/<id>` は [相談の手順書](consult-runbook.md) にある。

ページは一覧を描き直すたびに 1 秒待ってまとめ、重ねた後の手持ちの指紋（個体の数 `count`、個体の並びの sha256 `hash`、時刻 `at`）が前と違えば DB の文書 `meta/state` に書く。バックアップと自分専用モードへの移行は、束を当てた後の `user/` の指紋が `meta/state` と合うときだけ束を消す。お試しモードでは DB の文書 `meta/owner` がボックスの URL、相談の会話、版を持つ（自分専用モードではリポジトリの `user/owner.json` と `VERSION` が持つ。詳しくは下の「お試しモード」）。また、ページが畳んだ束は「最後の元の束の id」に `-fNN` を付けた id を持ち、`folded` に元の束の id の一覧を持つ。

## 持ち主の判定

ページは `window.claude.use("user")` で閲覧者を得る（Artifact がこの能力を渡す）。閲覧者を得られないとき（サインインしていないとき）、ページは一覧の代わりに「手持ちの個体は、Claude にサインインしたオーナーだけが見られます」と出す。[Artifact の挙動の台帳](../.claude/rules/artifact-runtime.md) が、誰が開くかでできることの詳細を定める。

## 画像の読み取り

ページは `sample` で自分の Claude に画面収録のコマを 4 画面ずつ渡して読ませる。Claude は利用者の利用量を消費して画像を読み取る。持ち主でない人など、ページから Claude を呼べない人は画像を読み取れない。読み取りの流れは [UC8](uc/uc8-update-from-video.md) が定める。

## 絵の保存

ページは `window.claude.use("assets")` で Artifact の assets を使い、一括更新で読み取りの途中から戻すための絵を置く。これを使えないとき（能力を宣言していないとき、編集できない人が開いたとき）、ページは絵を残さず、利用者は読み終えた後からだけ戻せる。[UC8](uc/uc8-update-from-video.md) がこの流れを定める。

## チャットへの知らせ

歯車の「チャットで相談」は、利用者が決めた相談の会話に Artifact のコメントとして面の要約を送り、全文を DB の `consult/<id>` に置く。会話の側の手順は [相談の手順書](consult-runbook.md) が定め、届け先の決め方は [作業手順書 Claude 版](user-runbook.md#相談の会話を決める) が定める。

## バックアップ

毎朝の予定のタスクが、DB の反映待ちの束を利用者のリポジトリの `user/` に当てて commit し、ボックスを公開し直す。ページは `mcp` で予定のタスクの有無を確かめ、無ければバックアップの面に作り方を出す。お試しモードはバックアップを持たない。

テンプレートから取り込む [書き戻しの仕組み](writeback-design.md) が、書き戻しの仕組みの土台である。ボックスは束を畳む仕組みを足したため、書き戻しのコード（`src/lib/writeback.js`、`scripts/apply-changes.mjs`）と [書き戻しの手順書](writeback-runbook.md) を自分で持ち、テンプレートの取り込み直しでこれらを置き換えない（`template.json` の `skip` で指定する）。

## お試しモード

build は、`user/owner.json` の `repository` が空なら（利用者のリポジトリが無いなら）お試しモードとしてページを作る。ページは帯の歯車の左に「お試し」の札を出し、利用者がこれを押すとバックアップの面を開く。バックアップの面は、バックアップの代わりに自分専用モードへ移す案内を出す。ページは DB を 20 秒まで待っても読めないとき（束が多いと読むのに時間がかかるため）、空のボックスとして描かず、読めなかったことを出して止まる。ページは反映待ちの印を出さず、削除待ちと一括登録の取り消しは 7 日より前のものを出さない。AI（Claude）は Artifact の道具で、ボックスの URL、相談の会話、版、公開の控えを、DB の文書 `meta/owner` に `{ url, chat, version, published }` の形で書く。ボックスの URL を残すファイルが無いため、AI は Artifact の一覧から `meta/owner` のあるボックスを探す（手順は [作業手順書 Claude 版](user-runbook.md#お試しのボックスを見つける)）。

お試しモードでは DB の `changes` に束（画面で変えた分のまとまり）が消えずにたまる。ページは開いたときに束が 300 件以上あれば、7 日より前の束を中身の結果が同じになる少ない束に畳む（一括登録の束は取り消せるように畳まない）。ページは畳んだ束を書き終えてから元の束を 1 回に 300 件まで消し、残りを次に開いたときに消す。ページは束を重ねるとき、畳んだ束の `folded` にある元の束が残っていてもそれを重ねない。`scripts/apply-changes.mjs` は畳んだ束を当てたとき、元の束の id も控え `user/applied-changes.json` に足す。

## 画像で保存

歯車のメニューの「画像で保存」（おてつだいを開いているとき）は、個体とおてつだいを 1 枚の PNG にし、能力 `downloads` で端末に渡す。ページは画面の部品、使う字だけの書体（Google Fonts）、絵を 1 つの SVG に埋めて canvas に描く。書体を取れないときは端末の書体で描く。iPhone の Claude アプリでは共有の画面が開き、保存できないアプリ（Android の Claude アプリの一部）ではブラウザで開くよう伝える。

## 画面の履歴

ページは面の行き来、作業の画面、重なりの開閉で履歴を積み、利用者は端末の「戻る」で 1 つ前に戻る。Artifact での履歴の振る舞いは [Artifact の挙動の台帳](../.claude/rules/artifact-runtime.md) の「履歴と戻る操作」が定める。

## 作り方

`npm run build` が `dist/box/` を作り、開発者は Claude Code の Artifact の道具でそれを公開する。開発者はページが使う能力（`db`、`user`、`comments`、`sample`、`assets`、`mcp`、`downloads`）を `apps.json` の `capabilities` に宣言する。利用者が Artifact を作る手順と公開し直す手順は [作業手順書 Claude 版](user-runbook.md) の「セットアップ」と「同じ Artifact を更新する」が定める。

## 確かめ方

開発者は `npm test`（node の試験）と撮影の試験（`npm run shoot`。CI で撮った基準画像が正）で動きを確かめる。また、開発者は `npm run health` で正本のデータで壊れないかを確かめる。端末だけで起きる動きの確認は、[Artifact の挙動の台帳](../.claude/rules/artifact-runtime.md) に従う。

## 制約

[Artifact の挙動の台帳](../.claude/rules/artifact-runtime.md) が Artifact の制約（端末ごとの差、ページの制約、確かめていないこと）を定める。Android の Claude アプリの閲覧画面はファイルを選ぶ画面を開かないため、利用者は読み取りのときにブラウザでボックスを開き直す。

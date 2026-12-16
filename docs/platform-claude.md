# プラットフォーム仕様書 Claude 版

ボックスが Claude の Artifact として動くときの仕様を、[プラットフォーム対応表](platform-features.md) の機能の順に定める。Artifact そのものの挙動（誰が開くかでできること、DB、端末ごとの差、公開し直し、履歴）はテンプレートから取り込む [Artifact の挙動の台帳](../.claude/rules/artifact-runtime.md) が正本であり、Muse 版の仕様は [プラットフォーム仕様書 Muse 版](platform-muse.md) が扱うため、ここではボックスが Artifact をどう使うかだけを扱う。

## データの保存

ページは `window.claude.use("db")` で Artifact の DB を読み書きする。ページは利用者のリポジトリの `user/my-pokemon.json` に、DB の collection `changes` にある反映待ちの束（画面で変えた分）を重ねて最新の個体を作る。個体の置き場と反映待ちの束は [UC2](uc/uc2-box-data.md)、読み取りの途中から戻す保存は [UC8](uc/uc8-update-from-video.md)、相談の写し `consult/<id>` は [相談の手順書](consult-runbook.md) にある。

## 画像の読み取り

ページは `sample` で自分の Claude に画面収録のコマを 4 画面ずつ渡して読ませる。Claude は利用者の利用量を消費して画像を読み取る。持ち主でない人など、ページから Claude を呼べない人は画像を読み取れない。読み取りの流れは [UC8](uc/uc8-update-from-video.md) が定める。

## チャットへの知らせ

歯車の「チャットで相談」は、利用者が決めた相談の会話に Artifact のコメントとして面の要約を送り、全文を DB の `consult/<id>` に置く。会話の側の手順は [相談の手順書](consult-runbook.md) が定め、届け先の決め方は [作業手順書 Claude 版](user-runbook.md#相談の会話を決める) が定める。

## バックアップ

毎朝の予定のタスクが、DB の反映待ちの束を利用者のリポジトリの `user/` に当てて commit し、ボックスを公開し直す。ページは `mcp` で予定のタスクの有無を確かめ、無ければバックアップの面に作り方を出す。しくみはテンプレートを正本とする [書き戻しの仕組み](writeback-design.md) が定め、手順は同じくテンプレートを正本とする [書き戻しの手順書](writeback-runbook.md) が定める。

## 画面の履歴

ページは面の行き来、作業の画面、重なりの開閉で履歴を積み、利用者は端末の「戻る」で 1 つ前に戻る。Artifact での履歴の振る舞いは [Artifact の挙動の台帳](../.claude/rules/artifact-runtime.md) の「履歴と戻る操作」が定める。

## 作り方

`npm run build` が `dist/box/` を作り、開発者は Claude Code の Artifact の道具でそれを公開する。開発者はページが使う能力（`db`、`user`、`comments`、`sample`、`assets`、`mcp`）を `apps.json` の `capabilities` に宣言する。利用者が Artifact を作る手順と公開し直す手順は [作業手順書 Claude 版](user-runbook.md) の「セットアップ」と「同じ Artifact を更新する」が定める。

## 制約

[Artifact の挙動の台帳](../.claude/rules/artifact-runtime.md) が Artifact の制約（端末ごとの差、ページの制約、確かめていないこと）を定める。Android の Claude アプリの閲覧画面はファイルを選ぶ画面を開かないため、利用者は読み取りのときにブラウザでボックスを開き直す。

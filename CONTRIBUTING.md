# upstream の変更を利用者に届ける決まり

upstream（このリポジトリ、niwatly/pokemon-sleep-box）の main は、版を上げればそのまま利用者のボックス（各利用者のリポジトリで公開したアプリ）に届く。そのため main はいつでも届けられる状態に保ち、確かめていない版は開発者のボックスにだけ届ける。この決まりは、upstream に Pull Request を出す開発者と Claude に当たる。

コードの決まり（個体のデータを入れない、色はトークンを使うなど）は [CLAUDE.md](CLAUDE.md) にある。

## 前提

決まりは、GitHub の ruleset と squash merge の設定、版を出す Actions、各ボックスの `channel` の 4 つに乗っている。

表：前提と、それに乗る規則

| 前提 | 確かめ先 | 乗る規則 |
|---|---|---|
| main への直の push を ruleset が止める | リポジトリの Settings の Rules | 1 |
| 取り込みは squash merge だけで、Pull Request の題が main の commit の題になる | リポジトリの Settings の General | 4、5 |
| 検査（test、build、撮影の試験の shoot）は `.github/workflows/ci.yml` が Pull Request で回す（main への push では回さない）。Actions の無料枠に収めるため、build が変わったファイルを見て、表示に効くファイルが無ければ shoot を、文書だけなら test をとばす（とばした検査は通った扱い）。全部を回すときは ci を手で起動する | 同じファイル | 5 |
| `VERSION` を上げた Pull Request が main に入ると、`.github/workflows/release.yml` が tag `v<版>` と GitHub Release を作る | 同じファイル | 7〜15 |
| ボックスは `user/owner.json` の `channel` で取る版を決める。`channel` が無いときと `release` は「出した版」だけを、`test` は「試す版」も取る | `scripts/user.mjs` の `latest` | 9〜12 |

「出した版」は PATCH が 0 の版（v0.4.0 など）で、すべてのボックスに届く。「試す版」は PATCH が 0 でない版（v0.3.1 など）で、`channel` が `test` のボックス（開発者のボックス）にだけ届く。

## ブランチと Pull Request の規則

main だけを長く持ち、変更はどれも短いブランチから Pull Request で入れる。

1. main に直に push しない
2. develop や release のブランチを作らない
3. ブランチの名前は、Claude が `claude/<話題>`、開発者が `<GitHub の名前>/<話題>`（例 `alice/fix-tile`）。話題は英小文字、数字、ハイフンで書く
4. Pull Request の題は日本語で、利用者か開発者から見て何が変わるかを書く
5. 検査が通った Pull Request は、作った人が squash merge してよい
6. 版を上げる Pull Request のほかは `VERSION` を変えない

## 版の規則

版は `VERSION`（MAJOR.MINOR.PATCH）で、上げた桁で届く先が決まる。

表：上げる桁と届く先

| 上げる桁 | 例 | 版の名前 | 届く先 |
|---|---|---|---|
| PATCH | v1.0.1 | 試す版 | 開発者のボックスだけ |
| MINOR | v1.1.0 | 出した版 | すべてのボックス |
| MAJOR | v2.0.0 | 出した版 | すべてのボックス |

7. 版を上げる Pull Request は、開発者に頼まれたときだけ Claude が作る
8. 版を上げる Pull Request は、`VERSION` と変更履歴だけを変える
9. 開発者が「試したい」と言ったら PATCH を上げる
10. 開発者が確かめて「出して」と言ったら MINOR を上げ、PATCH を 0 に戻す
11. 出した版でボックスが壊れていたら、その直しは次の MINOR で届ける
12. 個体のデータの形が変わる変更は、ほかの利用者にはいつも MINOR で届ける

版を上げる Pull Request と `scripts/fetch-img.mjs`、`public/img/index.json` を変える Pull Request は、merge の前に開発者に配信の側を整えてもらう（付録のゲームの絵の段落）。整ったかは CI の「配信から絵を取れるか」が確かめ、整う前は落ちる。整った後に、その job を撃ち直す。

## 変更履歴の規則

変更履歴は Release の本文になり、アップデートのときに Claude が利用者に伝える要点にもなる。

13. MINOR を上げる Pull Request で `docs/releases/v<版>.md` を書く。前の MINOR から取り込んだ変更をすべて含める
14. 利用者から見て変わること（できるようになったこと、直ったこと、見た目）だけを書く。試験や文書だけの変更は書かない
15. 最後の行に、個体のデータの形が変わるかを「個体のデータの形は変わっていません」か「個体のデータの形が変わりました」で書く
16. PATCH には変更履歴を書かない（Release の本文は GitHub が自動で作る）

## 境界と例外

試す版と、版を上げる前の main は、規則 12 の外にある。

- 試す版では、個体のデータの形が変わってもよい（届くのは開発者のボックスだけ）。そのときは、次の MINOR の変更履歴の最後の行に書く
- 版を上げるまで main の変更はどのボックスにも届かないので、届く前の変更は何度入れ直してもよい
- 見てほしい変更（データの形、規則、手順書を変えるもの）は、規則 5 の前に開発者にレビューを頼んでよい

Actions の分数が予算に届いて検査が止まった月は、規則 5 の外にする（2026-12-06 持ち主が「止まったら手で外す」を選んだ）。

- Actions の予算は $0 で、使い切ると止まる（勝手に課金されない）。止まると必須の検査が回らず、Pull Request を merge できない
- 止まった月は、持ち主が Settings の Rules で main の ruleset から必須の検査（test、build、shoot）を外す。Claude は外さない
- 外している間は、merge の前に、作った人が手元で `npm test`、`npm run calc && npm run test:calc`、`npm run build`、`node scripts/lint-upstream.mjs --dist` を通す。shoot は手元では基準画像と画素が合わないので、見た目を変える Pull Request は次の月まで待つ
- 月が替わったら、持ち主が必須の検査を戻す

## 未決

今の MAJOR の 1 は、招待した人に使ってもらうために upstream を作り直したときに付けた（v1.0.0）。この先 MAJOR を上げる条件（一般公開の基準）と、それを決める人は決めていない。一般公開を考えるときに開発者が決める。

## 付録

コマンドの一覧は `package.json` の `scripts` にある。

基準画像は、Actions の `shoot-update`（`.github/workflows/shoot-update.yml`）を「撮るブランチ」に作業のブランチを入れて手で起動して撮り直す。できたブランチ `golden/<番号>` を `git fetch origin golden/<番号>` して作業のブランチに merge する。merge で衝突したら、開発者に聞く。手元の `npm run shoot:update` で撮った画像は commit しない。

ゲームの絵は repository に無く、build が配信（`scripts/fetch-img.mjs` の `IMG_BASE`）から、一覧（`public/img/index.json`）の `bundle` の束を取る。版を上げる Pull Request と `scripts/fetch-img.mjs` を変える Pull Request は、merge の前に開発者が配信の側を整える（整うまでの間、その版の build は絵なしで動く）。絵を変えるときは、一覧の `bundle`、`bundle_sha256`、`files` を新しい束に合わせて変える。試験と撮影（`npm run build:fixed`）は、`SLEEPBOX_IMG=fake` で一覧と同じ名前と大きさの仮の絵（色の丸）を作って使い、ゲームの絵を写さない。

# upstream の変更を利用者に届ける決まり

upstream（このリポジトリ、niwatly/pokemon-sleep-box）の main で版を上げると、その版が、利用者が「アップデートして」と頼んだときに取る版になる。そのため main はいつでも届けられる状態に保ち、確かめていない版は開発者のボックスにだけ届ける。この決まりは、upstream に Pull Request を出す開発者と Claude に当たる。

コードの決まり（個体のデータを入れない、色はトークンを使うなど）は [CLAUDE.md](CLAUDE.md) にある。ボックスが動くプラットフォーム（Claude の Artifact と Muse のスペース）の差と、それぞれの確かめ方は [プラットフォーム対応表](docs/platform-features.md) にある。

## 前提

決まりは、GitHub のリポジトリの設定と、検査と版を出す Actions と、各ボックスの `channel` に乗っている。

表：前提と、それに乗る規則

| 前提 | 確かめ先 | 乗る規則 |
|---|---|---|
| main への直の push を ruleset が止める | リポジトリの Settings の Rules | 1 |
| 取り込みは squash merge だけで、Pull Request の題が main の commit の題になる | リポジトリの Settings の General | 4、5 |
| 検査（test、build、撮影の試験の shoot）は Pull Request で回り、変わったファイルに効かない検査はとばして通った扱いにする | `.github/workflows/ci.yml` | 5 |
| Actions の予算は $0 で、その月の分数を使い切ると検査が回らない | アカウントの Settings の Billing | 5 |
| `VERSION` を上げた Pull Request が main に入ると、tag `v<版>` と GitHub Release ができる。安定版なら既定のブランチ stable がその commit へ進む | `.github/workflows/release.yml` | 2、6〜17 |
| ボックスは `user/owner.json` の `channel` で取る版を決める。`channel` が無いときと `stable` は安定版だけを、`beta` はベータ版も取る（古い値の `release` は `stable`、`test` は `beta` と読む） | `scripts/user.mjs` の `latest` | 9〜12 |

## ブランチと Pull Request の規則

開発は main だけを長く持ち、変更はどれも短いブランチから Pull Request で入れる。利用者に届く既定のブランチ stable は、安定版を出したときだけ進む。

1. main に直に push しない
2. develop や release のブランチは作らず、開発のブランチは main だけとする。安定版だけを置く既定のブランチ stable は、安定版を出すと release の workflow がその commit へ進める。利用者が Use this template で作るリポジトリとお試しの clone は stable の中身から始まるため、版の tag と中身がそろう。開発者も Claude も stable に直に push したり Pull Request を出したりしない。workflow の job が失敗を出して stable を進められなかったときだけ、開発者がその安定版の tag の commit へ stable を進める。ruleset「main」は main を名指しで守り、Pull Request と検査を求め、強制 push と削除を止める。ruleset「stable」は stable の強制 push と削除を止める。
3. ブランチの名前は、Claude が `claude/<話題>`、開発者が `<GitHub の名前>/<話題>`（例 `alice/fix-tile`）。話題は英小文字、数字、ハイフンで書く
4. Pull Request の題は日本語で、利用者か開発者から見て何が変わるかを書く
5. 検査が通った Pull Request は、作った人が squash merge してよい（Claude が作ったものは Claude が merge してよい）。データの形、規則、手順書を変えるものは、merge の前に開発者にレビューを頼んでよい
6. 版を上げる Pull Request のほかは `VERSION` を変えない

## 版の規則

版は `VERSION`（MAJOR.MINOR.PATCH）で、PATCH が 0 かどうかで届く先が決まる。

表：版の種類と届く先

| 版の種類 | 形 | 例 | 届く先 |
|---|---|---|---|
| ベータ版（beta） | PATCH が 0 でない | v1.0.1 | `channel` が `beta` のボックス（開発者のボックス）だけ |
| 安定版（stable） | PATCH が 0（MINOR か MAJOR を上げた版） | v1.1.0 | すべてのボックス |

7. 版を上げる Pull Request は、開発者に頼まれたときだけ Claude が作る
8. 版を上げる Pull Request は、`VERSION` だけを変える
9. 開発者が「試したい」と言ったら PATCH を上げる
10. 開発者が確かめて「出して」と言ったら MINOR を上げ、PATCH を 0 に戻す。**戻せない**：merge するとすべてのボックスのアップデートの取り先になり、取り下げられない。stable を進めるまでがひと続きの作業で、`git ls-remote origin refs/heads/stable 'refs/tags/v<版>'` の 2 行の commit が同じになったら完了とする。違えば規則 2 の最後のとおりに stable を進める
11. 安定版でボックスが壊れていたら、その直しは次の MINOR で届ける
12. 個体のデータの形（`user/` の JSON の項目の増減か意味の変化）が変わる変更は、ほかの利用者には安定版で届ける
13. MINOR か MAJOR を上げる Pull Request と、`scripts/fetch-img.mjs` か `public/img/index.json` を変える Pull Request は、merge の前に開発者に配信の側を整えてもらう（[ゲームの絵の配信](#ゲームの絵の配信)）

## 変更履歴の規則

変更履歴は Release の本文に書き、アップデートのときに Claude が利用者に伝える要点にもなる。main に Pull Request が merge されるたびに、Release Drafter が前の安定版からの「利用者向け」の Pull Request の題を並べて、「次の版」の下書きの Release を作る（`.github/release-drafter.yml`）。

14. Pull Request には、利用者から見て変わるもの（できるようになったこと、直ったこと、見た目）なら「利用者向け」、試験、文書、作り方だけの変更なら「内部」のラベルを 1 つ付ける。個体のデータの形を変えるものには「データの形」も足す。CI の「変更履歴の仕分け」が付け忘れを止める
15. 「利用者向け」の Pull Request の題は下書きの箇条書きに載るので、利用者の言葉で、何が変わるかを書く
16. MINOR を上げる Pull Request を merge する直前に、下書きを次の形に書き直す。書き直した後にほかの Pull Request を merge すると下書きが作り直されるので、書き直し直す
    - 1 行目：どういう版かを 1 文で書く（例「招待した人に使ってもらうために、本体のリポジトリを作り直した最初の版です。」）
    - 箇条書き：利用者から見て変わったことを、敬体の「〜しました」で書く。利用者がすることがあれば、その項目に書く
    - 要るときだけ：前の版から移るときの注意を、箇条書きの後に地の文で書く
    - 最後の行：「個体のデータの形は変わっていません。」か「個体のデータの形が変わりました。」。下書きが「データの形」のラベルから書くので、そのまま残す
17. PATCH には変更履歴を書かない（下書きは使わず、Release の本文は GitHub が自動で作る）

## 基準画像の撮り直し

基準画像（`test/golden/linux/`）は CI で撮ったものが正なので（CLAUDE.md の基準画像の規則）、Actions の `shoot-update`（`.github/workflows/shoot-update.yml`）で撮り直し、手元の `npm run shoot:update` で撮った画像は commit しない。`shoot-update` は「撮るブランチ」に作業のブランチを入れて手で起動し、できたブランチ `golden/<番号>` を作業のブランチに merge する。衝突したら開発者に聞く。

## ゲームの絵の配信

ゲームの絵は repository に無く、build が配信（`scripts/fetch-img.mjs` の `IMG_BASE`）から、一覧（`public/img/index.json`）の `bundle` の束を取る（規則 13）。

- 配信の側が整うまで、その版の build は絵なしで動き、CI の「配信から絵を取れるか」が落ちる。開発者が整えたら、その job をもう一度実行する
- 絵を変えるときは、一覧の `bundle`、`bundle_sha256`、`files` を新しい束に合わせて変える
- 試験と撮影（`npm run build:fixed`）は、`SLEEPBOX_IMG=fake` で一覧と同じ名前と大きさの仮の絵（色の丸）を作って使い、ゲームの絵を写さない

## 境界と例外

ベータ版と、版を上げる前の main の変更は規則 12 の外にあり、検査が回らない月は規則 5 の外にある。

- ベータ版では、個体のデータの形が変わってもよい（届くのは開発者のボックスだけ）。そのときも「データの形」のラベルを付ける（次の MINOR の変更履歴の最後の行に出る）
- 版を上げるまで main の変更はどのボックスにも届かないので、届く前の変更は何度入れ直してもよい
- 検査が回らない月は、job が始まらずに止まり、アカウントの Billing の画面で Actions の分数を使い切っている
- 検査が回らない月は、開発者が Settings の Rules で main の ruleset から必須の検査（test、build、shoot）を外す。Claude は外さない。外している間は、merge の前に、作った人が手元で `npm test`、`npm run calc && npm run test:calc`、`npm run build`、`node scripts/lint-upstream.mjs --dist` を通す。shoot は手元では基準画像と画素が合わないので、見た目を変える Pull Request は次の月まで待つ。手元で通したコマンドは Pull Request の本文に書く。月が替わったら、開発者が必須の検査を戻す

## 未決

MAJOR を上げる条件は決めていない。今の MAJOR の 1 は、最初の版（v1.0.0）に付けた。

## 付録

コマンドの一覧は `package.json` の `scripts` にある。`scripts/fetch-img.mjs` の知らせが指す「付録のゲームの絵の段落」は、今は[ゲームの絵の配信](#ゲームの絵の配信)の節にある（次に `scripts/fetch-img.mjs` を変えるときに、知らせの文を直す）。

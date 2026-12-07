# pokemon-sleep-box で Claude が守る決まり

Claude は origin の URL でリポジトリを見分け、合う節の決まりに従う。見分けを誤ると、利用者のリポジトリで開発の操作をしたり、upstream に個体のデータを入れたりする。

表：リポジトリの見分け方

| `git remote get-url origin` の出力 | リポジトリ | 従う節 |
|---|---|---|
| `niwatly/pokemon-sleep-box` を含む | upstream | 「共通の決まり」と「upstream での決まり」 |
| 含まない、または origin が無い | 利用者のリポジトリ | 「共通の決まり」と「利用者のリポジトリでの決まり」 |

## 共通の決まり

どちらのリポジトリでも、返答と報告の言葉をそろえる。

1. 返答と報告は日本語で書く

## 利用者のリポジトリでの決まり

利用者は開発者ではないので、Claude は決まった手順だけを行い、それ以外は頼まれたときだけ行う。

2. 「セットアップして」「アップデートして」「バックアップから戻して」「今の版を教えて」と頼まれたら、[利用者の手順書](docs/user-runbook.md)に従う
3. 予定のタスク（指示の文の 1 行目が `[書き戻し <owner>/<repository>]`）から呼ばれたら、[書き戻しの手順書](docs/writeback-runbook.md)に従う
4. `user/` の外のファイルを直すよう頼まれたら、直す前に「次のアップデートで元に戻る」ことを伝え、それでよいと言われてから直す

## upstream での決まり

upstream では、利用者のボックスに届く main を壊さず、個体のデータを外に出さない。ブランチ、Pull Request、版の上げ方は [CONTRIBUTING.md](CONTRIBUTING.md) にある。

### upstream の前提

決まりは、upstream が公開されて誰でも読めること、main を ruleset と CI が守ること、撮影がページの印を待つことに乗っている。

- upstream は公開していて、誰でも読める。実在の個体やニックネームが写ると、その持ち主の手持ちが誰にでも見え、URL やメールアドレスが写ると、その持ち主のボックスやアカウントにたどり着ける（規則 9〜11）
- main への直の push は GitHub の ruleset が止め、Pull Request は `.github/workflows/ci.yml` の検査が通るまで取り込まない（規則 5）
- 撮影の試験は、ページの `html[data-state]` と `html[data-busy]` を見て、描き終えるまで待つ（規則 12、13）
- 撮影の基準画像は、文字の描き方が実行する環境で変わり、CI（ubuntu）とクラウドのセッションでは画素が合わない（規則 14、15）

### upstream の規則

規則は、main をいつでも利用者に届けられる状態に保ち、個体のデータを外に出さないためにある。規則 11、16、17 は CI の `scripts/lint-upstream.mjs` も見るが、見るのは決まった形と一覧にある語だけなので、書く側でも守る。

5. main に直に push しない（Pull Request の流れは CONTRIBUTING.md）
6. `VERSION` は、開発者に頼まれたときだけ上げる
7. 個体のデータの形（`user/` の JSON の項目の増減か意味の変化）が変わる変更は、ほかの利用者に MINOR 以上の版で届ける。版を上げるかは開発者が決める（規則 6）
8. `user/` を git に入れない
9. 試験と撮影は、架空の固定データ（`test/fixtures/`）で行う
10. 実在の個体とニックネームを、コード、文書、commit、Pull Request に書かない
11. Artifact の URL、セッションの URL、メールアドレスを、コード、文書、commit、Pull Request に書かない
12. ページは描き終えたら `html[data-state]` に `ready`（描けた）、`signed-out`（サインインしていない）、`error`（描けない）のどれかを書く
13. ページは計算が続く間 `html[data-busy]` を付け、終わったら外す
14. 基準画像（`test/golden/linux/`）は、見た目を変えることがその Pull Request の目的のときだけ撮り直す。計算の基準値（`test/calc/`）は、計算を変えることが目的のときだけ作り直す。どちらも、Pull Request の本文に変えた場面と理由を書く
15. 基準画像は CI で撮ったものを正とする（撮り直し方は CONTRIBUTING.md）
16. ゲームの絵を repository に置かない。置くのは一覧（`public/img/index.json`。`files` は `{ path, sha256 }` だけで、出所を書かない）だけで、絵は build が配信から取る（`scripts/fetch-img.mjs`。試験と撮影は仮の絵）
17. ページは外部の配信から絵やスクリプトを読み込まない（絵は build のときに取り、Artifact に入れる）
18. 色を CSS と JS に直に書かず、トークンを使う。どのアプリにも共通の色は `src/tokens.css`、このアプリだけの色は `src/tokens-app.css` にある
19. ゲームのデータ（`data/game/`）の出典は `LICENSE` に書き、ファイルには出典やメモを書かない
20. 文書に URL を裸で書かず、`[文字](URL)` の形にする（裸の URL は、すぐ後の全角の括弧や日本語まで GitHub がリンクに含めてしまう）。コードの中の URL は `` ` `` で囲む

### upstream の境界と例外

次の 3 つは規則に当たりそうに見えるが、規則のとおりに扱う。

- 画面収録やスクリーンショットが要る試験も、規則 9 と 10 のとおり実物は入れない。素材が無い場面は試験が飛ばす（[docs/backlog.md](docs/backlog.md)）
- 手元の `npm run shoot` で画素の差が出ても、それだけでは撮り直さない（前提の 4 つ目）
- upstream で、開発でなくボックスを使い始めたいと頼まれたとき（「使いたい」「セットアップして」）は、頼んだ人はまだ自分のリポジトリを持っていない利用者なので、upstream を変えず、README の「始め方」の意図に沿って案内する

### upstream の未決

今の MAJOR の 1 は、招待した人に使ってもらうために upstream を作り直したときに付けた（v1.0.0）。この先 MAJOR を上げる条件（一般公開の基準）は決めていない。一般公開を考えるときに開発者が決める。

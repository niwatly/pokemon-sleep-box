---
paths:
  - "src/**"
  - "test/**"
---

# Claude の Artifact の挙動の台帳

Claude の Artifact（Claude Code から公開し、ページが `claude.use()` で能力を使う形）で動くページの、開く人と端末による挙動の台帳。挙動の正本は Claude の側（型定義、公式の文書、アプリ）にあり、ここは確かめた結果と確かめた日を持つ。

## 対象と更新の作法

台帳の項目は、設計書と実装の前提になる。ここに無い挙動は確かめていないものとして、設計書の「懸念」に書く。

- 確認先の種類：型定義（契約の版を添える）、公式（ヘルプセンターと道具の説明）、実地（端末か アカウントで試した。端末と版を添える）、未確認（推定だけ）
- 更新：違う挙動に当たったら、その項目の挙動と最終確認日を書き換え、調べた記録を `docs/research/` に足す。同じだと確かめたときも最終確認日だけを書き換える
- 落とす基準：Claude の側で挙動が無くなったら、その項目を消す（履歴は git にある）
- 依存：その挙動が崩れたときに直す所（設計書の節、デザインシステムの部品、部品のファイル）

## 項目

いま最も対処を要するのは、Android の Claude アプリでファイルを選べないことである。ファイルを読む画面は、Chrome で開くよう案内する形でしか使えない。

### 誰が開くかで、できること

Claude の呼び出しと本人専用の保存を使えるのは、持ち主と、原本を自分のアカウントに複製した人だけである。確認先は実地と公式（2026-10-27）で、「未確認」はヘルプセンターの記述か型定義からの推定。依存は設計書の「Artifact の構成」の共有の段階。

表：開く人ごとの能力

| 開く人 | Claude の呼び出し | 本人専用の保存 | 共有データ |
|---|---|---|---|
| 持ち主本人 | できる | できる | 読み書きできる |
| メールで「編集可」に招いた人（公開リンクを出していない間） | できない（未確認） | できる（未確認） | 読み書きできる（未確認） |
| 公開リンクで開いた、サインイン済みの組織の外の人 | できない | できない（利用者 ID が渡らない） | 読むだけ（書き込みは断られる） |
| 公開リンクで開いた、サインアウトした人 | できない | できない | できない |
| 原本を自分のアカウントに複製した人（無料プランでも） | できる（本人の利用枠を使う） | できる | 読み書きできる |

ブラウザ内の保存（localStorage）は誰が開いても使える。個人プランでは、持ち主のほかは全員が組織の外の人として扱われる。

### 複製と版

複製は原本と別の Artifact になり、原本の公開し直しもデータも届かない。

表：複製と版の挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| 複製は、複製した人のアカウントが持つ別の Artifact になる。能力の宣言は引き継がれ、原本の DB のデータは入らない | 実地 | 2026-10-27 | 設計書の「Artifact の構成」の版の届け方 |
| 原本を公開し直しても、すでにある複製は元の版のまま。複製し直すと新しい版になるが、前の複製のデータは入らない | 実地 | 2026-10-27 | 同上 |
| 複製の持ち主は、ページから `artifact.publish(html)` で複製を新しい版に書き換えられ、能力の宣言と DB のデータは残る | 実地（1 回） | 2026-10-27 | 同上 |
| ページから能力の宣言は変えられない | 型定義 | 2026-10-27 | 同上 |
| 持ち主が Claude Code から公開し直しても、DB のデータは残る | 実地 | 2026-11-03 | 公開の手順 |

### DB

DB は Artifact ごとに 1 つのドキュメントストアで、本人専用の領域と共有の領域を持つ。確認先はどれも型定義（契約 0.2.91）と実地で、最終確認日は 2026-10-27。依存は設計書の「データの置き場」。

表：DB の挙動

| 挙動 | 上限や値 |
|---|---|
| パスはコレクションとドキュメントを交互にたどる（Firestore に近い） | — |
| `data/users/<利用者 ID>/` の下は本人専用で、持ち主からも見えない。利用者 ID は `user` 能力の `id()` から取り、ほかの値は受け付けない | — |
| 持ち主は Claude Code の ArtifactData で、自分の本人専用の領域と共有の領域を読み書きできる | パスの `data/users/me` は持ち主の ID に置き換わる |
| 大きさの上限 | 1 ドキュメント 256KiB、入れ子 32 段、1 Artifact に 25,000 ドキュメント |
| 書き込み | `set` は丸ごと置き換え、`update` はマージ。トランザクションは無く後から書いた方が残る。排他は短いリース（`acquire`） |
| 検索 | 条件 10 個、並べ替え 1 つ、1,000 件まで。インデックスが無く全件をたどる |
| 残る期間 | 読み込み直し、公開し直し、セッションをまたいで残り、Artifact を削除すると消える |

### ブラウザ内の保存（localStorage）

localStorage はアカウントでなくブラウザごとに分かれ、消えることがある。確認先は実地（2026-10-27）。依存は設計書の「データの置き場」。

- origin は Artifact ごとに分かれ、Claude のアカウントではなくブラウザごとに分かれる。同じブラウザで別のアカウントに切り替えると、前のアカウントの値が見える
- シークレットウィンドウを閉じると消える

### ページの制約

ページは、同じ Artifact のファイルと決まった配信のほかには通信できず、ブラウザの確認の画面も出せない。

表：ページの制約

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| 通信（fetch）が届くのは、同じ Artifact が公開したファイルと Google Fonts だけ。原本と複製、別の Artifact のあいだでは読み合えない | 型定義、実地 | 2026-10-27 | 設計書の「データの置き場」 |
| 同じ Artifact が公開した JS のファイルは、`<script src>` でも、module の中の `import()` でも読める | 実地（iPhone の Claude アプリ） | 2026-11-03 | `scripts/build.mjs` |
| 外部のスクリプトは、cdnjs、jsDelivr の `/npm/`、unpkg などから、版を固定した URL でだけ読み込める | 公式 | 2026-10-27 | `test/routes.json` |
| `alert()`、`confirm()`、`prompt()` は出ない | 実地 | 2026-10-27 | デザインシステムの「確認」 |
| ダウンロードは `downloads` 能力の宣言と、閲覧者の確認が要る | 型定義 | 2026-10-27 | 設計書の「Artifact の構成」 |
| ページからの Claude の呼び出し（`sample`）は会話の記憶を持たず、初めて呼ぶときに閲覧者の許可の確認が出る。利用枠は閲覧者のもの。Web 検索は持たず、渡せる道具はページの関数だけ | 型定義（契約 0.2.92） | 2026-10-27 | 設計書の「Artifact の構成」 |

### 端末

端末の違いは、ファイルの選び方、画面の下の端、文字の測り方、ホームに追加したアプリに出る。確認先はどれも実地。Android の Claude アプリと iOS の Safari では、この表のほかは確かめていない。

表：端末ごとの挙動

| 端末 | 挙動 | 最終確認日 | 依存 |
|---|---|---|---|
| PC の Claude アプリ、PC のブラウザ、Android の Chrome | 持ち主なら、Claude の呼び出しと DB が動く | 2026-10-27 | — |
| Mac の Claude アプリ（4.29.0） | db、user、sample（画像つき。1 回 4 枚、1 枚 20MB まで。JPEG、PNG、WebP、GIF）、assets が使える | 2026-10-29 | — |
| iPhone の Claude アプリ（1.261028.19）、iPhone の Chrome（CriOS 156） | 持ち主なら、db、user、sample（画像つき）、assets が使える | 2026-11-02 | — |
| iPhone の Claude アプリ | 描いた後に要素の幅を測る形（`scrollWidth`、`getBoundingClientRect`）は「…」で切る箱の幅を返す。canvas の `measureText` とコンテナクエリの単位は効く | 2026-11-03 | 文字を縮める部品 |
| iPhone の Claude アプリ | 閲覧画面の中で `env(safe-area-inset-bottom)` が 0 になるのに、ページの下の端はホームのバーの下まで伸びる | 2026-11-08 | デザインシステムの「下に貼り付く操作の帯」 |
| Android の Claude アプリ | 閲覧画面ではファイルを選ぶ画面が開かず、`<input type="file">` は 2〜23ms で `cancel` を返す。`showOpenFilePicker` は `SecurityError` で断られる | 2026-11-08 | ファイルを読む画面の案内（Chrome で開く） |
| Android の Chrome | iPhone の画面収録（HEVC）は、`currentTime` で送ると 1 回 2 秒近くかかり、WebCodecs（`VideoDecoder`）なら前面で毎秒 180 コマほど取り出せる | 2026-11-08 | 動画を読む部品 |
| どの端末も | ページが前面にない間は、動画の再生も処理も止まる | 2026-11-07 | 動画を読む部品 |
| Android のホームに追加した Artifact | `<a href="https://claude.ai/..." target="_blank">` は Claude アプリに渡る。iOS のホームのアプリでは、アプリの中の Web ページで開く。`intent://` と `claude://` はどちらでも移らない | 2026-11-02 | — |
| Android の Claude アプリと Chrome | 「ホームに追加」でアプリとして入り、名前は「<title> – Claude artifact」。名前はアンインストールして入れ直すまで変わらない。2 つ目の Artifact が WebAPK にならず Chrome のショートカットになることがあった（理由は確かめていない） | 2026-11-03 | `apps.json` の title |

動画の試しの詳細は[動画のファイルの記録](../../docs/research/2026-11-07-video-files.md)に、ホームのアプリからのリンクの詳細は[ホームのアプリのリンクの記録](../../docs/research/2026-11-02-home-app-links.md)にある。

### スクロールと動き

スクロールの位置を JS で決める部品は、Android の Chrome と iOS の WebKit で、時刻のずれ、位置の補正、書き込みの無視に当たる。どれもクラウドの Chromium では起きない。確認先は実地（collapsing tile を直したとき）。依存は `src/lib/collapse.js`。

表：スクロールと動きの挙動

| 端末 | 挙動 | 最終確認日 |
|---|---|---|
| Android の Chrome | `requestAnimationFrame` のコールバックが受け取る時刻は、押したときに読んだ `performance.now()` より前になることがある（押した直後の最初のコマ）。経過の割合はマイナスになりうる | 2026-11-30 |
| Chrome | スクロールする要素の中で、見えている所より上の要素の大きさが変わると、`scrollTop` を自分で直し（scroll anchoring）、`scroll` の出来事を出す。`overflow-anchor: none` で止まる。iOS の Safari には無い | 2026-11-30 |
| iOS の WebKit | 慣性スクロールの途中に JS で書いた `scrollTop` は無視される（WebKit bug 187449 とみているが、端末の記録では確かめていない）。`overflow-y: hidden` を一瞬付けて外すと慣性が止まる | 2026-11-30 |

### 公開し直し

公開し直すと開いているページは読み込み直され、残るのは `sessionStorage` と DB だけである。確認先は型定義（契約 0.2.96 の `artifact.d.ts`）と Artifact ツールの説明。依存は設計書の「版の届け方」。

表：公開し直しの挙動

| 挙動 | 最終確認日 |
|---|---|
| 新しい版が公開されると、開いているページは新しい版に読み込み直される。JS の変数は残らない | 2026-11-08 |
| ページ自身の `artifact.publish(html)` では、公開したページも含めて全部が読み込み直される | 2026-11-08 |
| ファイルの形の `artifact.publish(files)` では、公開したページは動き続け、ほかのページだけが読み込み直される | 2026-11-08 |
| `preflight.js`（Artifact の最上位に置く、8 KiB 以下で既定の export が関数の JS モジュール）は、Claude が公開し直すときに開いているページに対して動く。引数と戻り値の意味は書かれていない。`files` に入れた公開は受け付けられた | 2026-11-08 |

### 履歴と戻る操作

履歴を積んだページでは、端末の「戻る」がページに届く。確認先は実地。依存は `src/lib/overlay-back.js` と、ページの popstate の受け手。

表：履歴と戻る操作の挙動

| 端末 | 挙動 | 最終確認日 |
|---|---|---|
| Android の Claude アプリ（Pixel 10、ジェスチャーナビ） | `pushState` で積んだ項目がある間は、端からの「戻る」が `popstate` で届き、画面は閉じない。項目が 1 つだけのときは閉じる。1 回目のスワイプで `popstate` が来なかったことが 1 度ある（原因は分かっていない） | 2026-11-11 |
| Chromium | 積む項目の URL にハッシュ（`#<要素の id>`）を付けると、`history.go` で戻ったときに同じ id の要素まで縦に送られる | 2026-11-11 |
| Android の Chrome | 積んだ項目へ端からのスワイプで戻ると、0.3〜0.5 秒、地の色に favicon だけの画面が出る。iframe の中で履歴を積むためで、ページからは止められない。iOS の WebKit では、項目を積んだ時点の画面の写しが出る。詳細は[戻る操作の記録](../../docs/research/2026-12-02-back-gesture.md) | 2026-12-02 |
| Chrome 88 以降 | 利用者の操作（タップ、キー。スクロールは数えない）が無いまま積んだ項目を、ブラウザの「戻る」で飛ばす。Playwright の `goBack` は再現しない | 2026-11-08 |
| Playwright の Chromium | 読み込み直しの後、内側の要素の横スクロールの位置は戻らない。`sessionStorage` は残る | 2026-11-08 |

### 作る環境

クラウドのセッションは、公開と DB の読み書きはできるが、Artifact をブラウザで開けない。確認先は実地（2026-11-03）。依存は `claude-app` スキルの公開の手順。

- repository の `CLAUDE.md` と `.claude/`（rules と skills）は、クラウドのセッションでも読まれる
- クラウドのセッションは、開いた repository に対してだけ GitHub を操作できる。GraphQL は使えず、repository は作れない
- クラウドのセッションに組み込みのブラウザは無い。Playwright はあるが、サインインしていないので Artifact を開けない
- クラウドのセッションから、Artifact ツールでの公開、同じ URL への公開し直し（能力の宣言は引き継がれる）、ArtifactData での DB の読み書きができる。公開し直しても DB の文書は残る

### アイコン

Artifact のアイコンは、絵柄の名前と色で決まる。確認先は claude.ai の Artifact の枠のコードと実地（2026-11-02）。依存は `apps.json` の icon。

- 絵柄は下の 155 種類だけ。画像は `https://claude.ai/images/artifact-icons/<名前>-180.png` にある
- 色は gray、red、orange、yellow、green、aqua、blue、violet、magenta の 9 色で、決めていなければ blue。公開の道具には色を指定する口が無く、サーバーの側で決まる
- 公開の道具の `icon` には、絵柄の名前をそのまま渡す。英語の語（`food`、`map`、`star` など）も絵柄に読み替えられるが、読み替えられない語（`wine`、`cup` など）は何も言われずに共通のアイコンになる
- ページに書いた `<link rel="icon">` と `apple-touch-icon` は使われない
- Android でホームに入れると、Chrome はアイコンを含むマニフェストを 1 つの値に埋め込む。絵柄の画像が大きいと上限を超え、WebAPK にならず Chrome のショートカットになる（2026-11-03。4,339 バイトで失敗し、3,385 バイトで成功した）

使える絵柄：`Activity`、`AddCircle`、`Agent`、`AgentsSimple`、`Alarm`、`Archive`、`Atom`、`Attachment`、`Bank`、`Batch`、`Beaker`、`Binoculars`、`Book`、`BookClosed`、`BookText`、`Bookmark`、`Box`、`Bullhorn`、`Cache`、`Calendar`、`Camera`、`ChangesPlusMinus`、`Chart`、`ChartLine`、`Chat`、`Chats`、`CheckCircle`、`Checklist`、`Clipboard`、`Clock`、`Cloud`、`Code`、`CodeBlock`、`CodeBrackets`、`CodeFilled`、`CoffeeCup`、`CommandLine`、`CommandLinePrompt`、`Computer`、`ComputerClassic`、`Concierge`、`Connectors`、`CreditCard`、`DNA`、`Database`、`Dispatch`、`DollarSign`、`Edit`、`Email`、`Eye`、`EyeFrame`、`File`、`FileAdd`、`FileUpload`、`Files`、`Flag`、`Folder`、`FolderOpen`、`FolderPlus`、`Frame`、`Ghost`、`Gift`、`GitBranch`、`GitCommit`、`GitDiff`、`GitFork`、`GitMerge`、`GitMergeConflict`、`GitMergeQueue`、`GitPullRequest`、`GitPullRequestClosed`、`GitPullRequestDraft`、`Globe`、`Goal`、`GraduationCap`、`Grid`、`Hammer`、`Hand`、`HandHeart`、`Haptics`、`Heart`、`Help`、`Home`、`ID`、`Image`、`Info`、`Interactive`、`Key`、`Keyboard`、`Laptop`、`Library`、`Lightbulb`、`Lightning`、`Link`、`ListBullet`、`ListNumbered`、`Location`、`LocationQuestionMark`、`Lock`、`LockOpen`、`LockShield`、`Mailbox`、`MapPin`、`Mention`、`Menu`、`Microphone`、`MobilePhone`、`Moon`、`MoonStars`、`Note`、`Notification`、`Orbit`、`Organization`、`Owl`、`Palette`、`PaperPlane`、`Phone`、`Play`、`PlayCircle`、`Plugin`、`Press`、`Prompt`、`Quote`、`Recording`、`Reorder`、`Scale`、`Screenshare`、`Scroll`、`Search`、`Settings`、`Shapes`、`ShieldSearch`、`Signpost`、`Slides`、`Smiley`、`Speaker`、`Spreadsheet`、`Star`、`Styles`、`Sun`、`SunHorizon`、`Tasks`、`Team`、`Temperature`、`TextAa`、`Timer`、`Tool`、`Trust`、`User`、`UserCircle`、`Users`、`Voice`、`WarningShield`、`Workspace`、`Wrench`

### 確かめていないこと

次の挙動は未確認で、それを前提にする機能を作るときに確かめる。

表：未確認の挙動

| 挙動 | 確かめる時 |
|---|---|
| 公開し直したときに、URL のハッシュと `history.state` が残るか | 公開し直しの後に画面の位置を戻す機能を作るとき |
| `preflight.js` がページの中で動くか | `preflight.js` を使うとき |
| 閉じて開き直したときに `localStorage` が残るか | localStorage に値を置くとき |
| iPhone の Claude アプリで、`pushState` の項目がある間に端からの「戻る」で閉じないか | iPhone で戻る操作を使う画面を出すとき |
| `paths` で絞った rules がクラウドのセッションで効くか | rules に `paths` を足すとき |

## 項目の雛形

項目は、分類の見出しの下の表に 1 行で足す。列は次の 4 つ。

```markdown
| 挙動 | 確認先 | 最終確認日 | 依存 |
```

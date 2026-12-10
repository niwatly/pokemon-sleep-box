---
paths:
  - "src/**"
  - "test/**"
---

# Claude の Artifact の挙動の台帳

Claude の Artifact（Claude Code から公開し、ページが `claude.use()` で能力を使う形）で動くページは、開く人と端末で使える能力と挙動が変わる。能力（capability）は、`db`、`user`、`sample`、`comments`、`mcp`、`downloads` など、公開するときに宣言する機能の単位である。挙動の正本は Claude の側（型定義、公式の文書、アプリ）にあってページの側では変えられず、確かめた日より後に変わっていることがある。

## 対象と更新の作法

台帳の項目は設計書と実装の前提になり、ここに無い挙動は確かめていないものとして設計書の「懸念」に書く。

- **確認先**：型定義（契約の版を添える）、公式（ヘルプセンターと道具の説明）、枠のコード（claude.ai の Artifact の枠の JS）、実地（端末かアカウントで試した。分かっていれば端末と版を添える）、推定（公式の記述か型定義から推し量っただけで、試していない。表では「（推定）」と書く）のどれか
- **更新**：違う挙動に当たったら、その項目の挙動と最終確認日を書き換え、調べた記録を `docs/research/` に足す。同じだと確かめたときは最終確認日だけを書き換える。型定義の契約の版が上がったときと、項目が名指す端末やアプリの版を変えたときに、関わる項目を確かめ直す
- **落とす基準**：Claude の側で挙動が無くなったら、その項目を消す（履歴は git にある）。「確かめていないこと」の項目は、確かめたら表から消し、分類の表に項目として足す
- **依存**：その挙動が崩れたときに直す所（設計書の節、デザインシステムの部品、テンプレートかアプリのファイル）。直す所が無く、設計の材料にだけ使う項目は「—」と書く
- **形の例外**：「誰が開くかで、できること」だけは、開く人と能力の組を 1 つの表に並べ、確認先と最終確認日を節の頭にまとめる

## 項目

いま最も対処を要するのは、Android の Claude アプリでファイルを選べないことである（「端末」の表）。ファイルを読む画面は、Chrome で開くよう案内する形でしか使えない。

### 誰が開くかで、できること

Claude の呼び出しと本人専用の保存を使えるのは、持ち主と、原本を自分のアカウントに複製した人だけである。確認先は実地と公式（2026-10-27）。依存は設計書の「Artifact の構成」の共有の段階。

表：開く人ごとの能力

| 開く人 | Claude の呼び出し | 本人専用の保存 | 共有データ |
|---|---|---|---|
| 持ち主本人 | できる | できる | 読み書きできる |
| メールで「編集可」に招いた人（公開リンクを出していない間） | できない（推定） | できる（推定） | 読み書きできる（推定） |
| 公開リンクで開いた、サインイン済みの組織の外の人 | できない | できない（利用者 ID が渡らない） | 読むだけ（書き込みは断られる） |
| 公開リンクで開いた、サインアウトした人 | できない | できない | できない |
| 原本を自分のアカウントに複製した人（無料プランでも） | できる（本人の利用枠を使う） | できる | 読み書きできる |

個人プランでは、持ち主のほかは全員が組織の外の人として扱われる。ブラウザ内の保存（localStorage）は誰が開いても使える（「ブラウザ内の保存」の表）。

### 複製と版

複製は原本と別の Artifact になり、原本の公開し直しもデータも届かない。

表：複製と版の挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| 複製は複製した人のアカウントが持つ別の Artifact になる。能力の宣言は引き継がれ、原本の DB のデータは入らない | 実地 | 2026-10-27 | 設計書の「Artifact の構成」の版の届け方 |
| 原本を公開し直しても、すでにある複製は元の版のまま。複製し直すと新しい版になるが、前の複製のデータは入らない | 実地 | 2026-10-27 | 同上 |
| 複製の持ち主は、ページから `artifact.publish(html)` で複製を新しい版に書き換えられ、能力の宣言と DB のデータは残る | 実地（1 回） | 2026-10-27 | 同上 |
| ページから能力の宣言は変えられない | 型定義 | 2026-10-27 | 同上 |

### DB

DB（能力 `db`）は Artifact ごとに 1 つのドキュメントストアで、本人専用の領域と共有の領域を持つ。

表：DB の挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| パスはコレクションとドキュメントを交互にたどる（Firestore に近い） | 型定義（契約 0.2.91） | 2026-10-27 | 設計書の「Artifact の構成」のデータの置き場 |
| `data/users/<利用者 ID>/` の下は本人専用で、持ち主からも見えない。利用者 ID は `user` 能力の `id()` から取り、ほかの値は受け付けない | 型定義（契約 0.2.91）、実地 | 2026-10-27 | 同上 |
| 持ち主は Claude Code の ArtifactData で、自分の本人専用の領域と共有の領域を読み書きできる。パスの `data/users/me` は持ち主の ID に置き換わる | 実地 | 2026-10-27 | 同上 |
| 大きさの上限は、1 ドキュメント 256KiB、入れ子 32 段、1 Artifact に 25,000 ドキュメント | 型定義（契約 0.2.91） | 2026-10-27 | 同上 |
| `set` は丸ごと置き換え、`update` はマージ。トランザクションは無く後から書いた方が残る。排他は短いリース（`acquire`） | 型定義（契約 0.2.91） | 2026-10-27 | 同上 |
| 検索は条件 10 個、並べ替え 1 つ、1,000 件まで。インデックスが無く全件をたどる | 型定義（契約 0.2.91） | 2026-10-27 | 同上 |
| 文書は読み込み直し、セッション、持ち主が Claude Code から公開し直したあとも残り、Artifact を削除すると消える | 実地 | 2026-11-03 | 同上 |

### ブラウザ内の保存（localStorage）

localStorage はアカウントでなくブラウザごとに分かれ、消えることがある。

表：localStorage の挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| origin は Artifact ごとに分かれ、Claude のアカウントではなくブラウザごとに分かれる。同じブラウザで別のアカウントに切り替えると、前のアカウントの値が見える | 実地 | 2026-10-27 | 設計書の「Artifact の構成」のデータの置き場 |
| シークレットウィンドウを閉じると消える | 実地 | 2026-10-27 | 同上 |
| 誰が開いても使える | 実地 | 2026-10-27 | 同上 |

### ページの制約

ページは同じ Artifact のファイル、Google Fonts、版を固定したスクリプトの配信のほかには通信できず、ブラウザの確認の画面も出せない。

表：ページの制約

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| 通信（fetch）が届くのは、同じ Artifact が公開したファイルと Google Fonts だけ。原本と複製、別の Artifact のあいだでは読み合えない | 型定義、実地 | 2026-10-27 | 設計書の「Artifact の構成」のデータの置き場 |
| 同じ Artifact が公開した JS のファイルは、`<script src>` でも、module の中の `import()` でも読める | 実地（iPhone の Claude アプリ） | 2026-11-03 | `scripts/build.mjs` |
| 外部のスクリプトは、cdnjs、jsDelivr の `/npm/`、unpkg などから、版を固定した URL でだけ読み込める | 公式 | 2026-10-27 | アプリが置く `test/routes.json` |
| `alert()`、`confirm()`、`prompt()` は出ない | 実地 | 2026-10-27 | デザインシステムの「確認」 |
| ダウンロードは `downloads` 能力の宣言と、閲覧者の確認が要る | 型定義 | 2026-10-27 | 設計書の「Artifact の構成」 |
| ページからの Claude の呼び出し（能力 `sample`）は会話の記憶を持たず、初めて呼ぶときに閲覧者の許可の確認が出る。利用枠は閲覧者のもの。Web 検索は持たず、渡せる道具はページの関数だけ | 型定義（契約 0.2.92） | 2026-10-27 | 設計書の「Artifact の構成」 |

### 端末

端末ごとに、使える能力と、ファイルの選び方、画面の下の端、文字の測り方、動画、ホームに追加したアプリの挙動が違う。

表：端末ごとの挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| PC の Claude アプリ、PC のブラウザ、Android の Chrome：持ち主なら、Claude の呼び出しと DB が動く | 実地 | 2026-10-27 | — |
| Mac の Claude アプリ（4.29.0）：db、user、sample（画像つき。1 回 4 枚、1 枚 20MB まで。JPEG、PNG、WebP、GIF）、assets が使える | 実地 | 2026-10-29 | — |
| iPhone の Claude アプリ（1.261028.19）、iPhone の Chrome（CriOS 156）：持ち主なら、db、user、sample（画像つき）、assets が使える | 実地 | 2026-11-02 | — |
| iPhone の Claude アプリ：描いた後に要素の幅を測る形（`scrollWidth`、`getBoundingClientRect`）は「…」で切る箱の幅を返す。canvas の `measureText` とコンテナクエリの単位は効く | 実地 | 2026-11-03 | 文字を縮めて収めるアプリの部品 |
| iPhone の Claude アプリ：閲覧画面の中で `env(safe-area-inset-bottom)` が 0 になるのに、ページの下の端はホームのバーの下まで伸びる | 実地 | 2026-11-08 | デザインシステムの「下に貼り付く操作の帯」 |
| Android の Claude アプリ：閲覧画面ではファイルを選ぶ画面が開かず、`<input type="file">` は 2〜23ms で `cancel` を返す。`showOpenFilePicker` は `SecurityError` で断られる | 実地 | 2026-11-08 | ファイルを読むアプリの画面（Chrome で開くよう案内する） |
| Android の Chrome：iPhone の画面収録（HEVC）は、`currentTime` で送ると 1 回 2 秒近くかかり、WebCodecs（`VideoDecoder`）なら前面で毎秒 180 コマほど取り出せる | 実地 | 2026-11-08 | 動画を読むアプリの部品 |
| どの端末も：ページが前面にない間は、動画の再生も処理も止まる | 実地 | 2026-11-07 | 同上 |
| Android のホームに追加した Artifact：`<a href="https://claude.ai/..." target="_blank">` は Claude アプリに渡る。iOS のホームのアプリでは、アプリの中の Web ページで開く。`intent://` と `claude://` はどちらでも移らない | 実地 | 2026-11-02 | — |
| Android の Claude アプリと Chrome：「ホームに追加」でアプリとして入り、名前は「<title> – Claude artifact」。名前はアンインストールして入れ直すまで変わらない。2 つ目の Artifact が WebAPK にならず Chrome のショートカットになることがあった | 実地 | 2026-11-03 | `apps.json` の title |

動画の試しの詳細は[動画のファイルの記録](../../docs/research/2026-11-07-video-files.md)に、ホームのアプリからのリンクの詳細は[ホームのアプリのリンクの記録](../../docs/research/2026-11-02-home-app-links.md)にある。

### スクロールと動き

スクロールの位置を JS で決める部品は、Android の Chrome と iOS の WebKit で、時刻のずれ、位置の補正、書き込みの無視に当たる。どれもクラウドの Chromium では起きない。

表：スクロールと動きの挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| Android の Chrome：`requestAnimationFrame` のコールバックが受け取る時刻は、押したときに読んだ `performance.now()` より前になることがある（押した直後の最初のコマ）。経過の割合はマイナスになりうる | 実地 | 2026-11-30 | `src/lib/collapse.js` |
| Chrome：スクロールする要素の中で、見えている所より上の要素の大きさが変わると、`scrollTop` を自分で直し（scroll anchoring）、`scroll` の出来事を出す。`overflow-anchor: none` で止まる。iOS の Safari には無い | 実地 | 2026-11-30 | 同上 |
| iOS の WebKit：慣性スクロールの途中に JS で書いた `scrollTop` は無視される。`overflow-y: hidden` を一瞬付けて外すと慣性が止まる | 実地 | 2026-11-30 | 同上 |

### 公開し直し

公開し直すと、開いているページは読み込み直される（ファイルの形の公開では、公開したページだけは動き続ける）。

表：公開し直しの挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| 新しい版が公開されると、開いているページは新しい版に読み込み直される。JS の変数は残らない | 型定義（契約 0.2.96 の `artifact.d.ts`） | 2026-11-08 | 設計書の「Artifact の構成」の版の届け方 |
| ページ自身の `artifact.publish(html)` では、公開したページも含めて全部が読み込み直される | 型定義（契約 0.2.96） | 2026-11-08 | 同上 |
| ファイルの形の `artifact.publish(files)` では、公開したページは動き続け、ほかのページだけが読み込み直される | 型定義（契約 0.2.96） | 2026-11-08 | 同上 |
| `preflight.js`（Artifact の最上位に置く、8 KiB 以下で既定の export が関数の JS モジュール）は、Claude が公開し直すときに開いているページに対して動く。引数と戻り値の意味は書かれていない。`files` に入れた公開は受け付けられた | 型定義（契約 0.2.96）、公式（Artifact ツールの説明）、実地 | 2026-11-08 | — |

### 履歴と戻る操作

履歴を積んだページでは、端末の「戻る」がページに届く。

表：履歴と戻る操作の挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| Android の Claude アプリ（Pixel 10、ジェスチャーナビ）：`pushState` で積んだ項目がある間は、端からの「戻る」が `popstate` で届き、画面は閉じない。項目が 1 つだけのときは閉じる | 実地 | 2026-11-11 | `src/lib/overlay-back.js` と、ページの popstate の受け手 |
| Chromium：積む項目の URL にハッシュ（`#<要素の id>`）を付けると、`history.go` で戻ったときに同じ id の要素まで縦に送られる | 実地 | 2026-11-11 | 同上 |
| Android の Chrome：積んだ項目へ端からのスワイプで戻ると、0.3〜0.5 秒、地の色に favicon だけの画面が出る。iframe の中で履歴を積むためで、ページからは止められない。iOS の WebKit では、項目を積んだ時点の画面の写しが出る。詳細は[戻る操作の記録](../../docs/research/2026-12-02-back-gesture.md) | 実地 | 2026-12-02 | — |
| Chrome 88 以降：利用者の操作（タップ、キー。スクロールは数えない）が無いまま積んだ項目を、ブラウザの「戻る」で飛ばす。Playwright の `goBack` は再現しない | 実地 | 2026-11-08 | `src/lib/overlay-back.js` |
| Playwright の Chromium：読み込み直しの後、内側の要素の横スクロールの位置は戻らない。`sessionStorage` は残る | 実地 | 2026-11-08 | `test/lib/page.mjs` |

### 会話との行き来

ページから、見張っている Claude Code の会話（公開した会話か、watch をかけた会話）へ、面の情報を持って移れる。今開いている会話へ文を入れる手段は無い。詳細は[会話へ渡す記録](../../docs/research/2026-12-09-chat-handoff.md)と、スマホの[ホームのアプリからの記録](../../docs/research/2026-12-10-chat-handoff-phone.md)、[実際のアプリで使った記録](../../docs/research/2026-12-10-consult-real-app.md)。

表：ページから会話への挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| `comments` の `sendToClaude` で送った文（4 KB まで）は、その Artifact を見張っている会話にコメントとして届き、会話が起きる。初めて送るときに閲覧者の許可の確認が出る。editor だけが使え、閲覧者の直前の操作（click）の中で待たずに呼ばないと `claude_unavailable` で断られる | 型定義（契約 0.2.109）、実地（Mac の Chrome、iPhone（iOS 18.7）と Android（10、Chrome 158）のホームに追加した Artifact） | 2026-12-10 | `src/lib/consult.js` |
| 見張っている会話：Artifact を公開した会話と、Artifact ツールの watch をかけた会話（プロジェクトのチャットのように公開しない会話も、watch で見張れる）。別の会話が公開し直すと見張る会話が増え、前の会話も残る。会話が終わっても（解決済みのスレッドも）見張りは残り、知らせで起きる。unwatch でその会話だけが外れる | 実地（Mac の Chrome、iPhone と Android のホームに追加した Artifact） | 2026-12-10 | `src/lib/consult.js`、`docs/writeback-runbook.md` の手順 12 の 8、`claude-app` スキルの「公開する」 |
| `openComposer({element})` は claude.ai のコメント欄を要素に付けて開き、確認なしで「@Claude」が入る。送ると公開した会話に知らせが届く | 実地（Mac の Chrome） | 2026-12-09 | 同上 |
| 送るのと、会話の URL への `<a target="_blank">` を開くのは、1 回の押す動作で済む（DB への書き込みと `anchorFor` は `pointerdown` で先に済ませる）。ただし初めて送るときは、許可の確認がページの上に出たまま会話へ移り、確認は裏に隠れて送られない（iPhone のホームのアプリ）。その端末で 1 度送れるまでは、送ってから会話を開く 2 段にする。会話の URL はページからは分からず、アプリの側に置いておく | 実地（Mac の Chrome、iPhone と Android のホームに追加した Artifact。許可の確認と 2 段の流れは iPhone と Android のホームに追加した Artifact） | 2026-12-10 | `src/lib/consult.js`、通知の部品のリンク |
| `comments` は契約 0.2.109 から。契約 0.2.96 のまま公開した Artifact では、押しても知らせが届かなかった。公開するときに契約の版を 0.2.109 以上にする | 型定義（契約 0.2.109）、実地（iPhone のホームに追加した Artifact） | 2026-12-10 | `claude-app` スキルの「公開する」 |
| 端末：iPhone と Android のホームに追加した Artifact からの claude.ai へのリンクは、Claude アプリにも Safari、Chrome にも移らず、ホームのアプリの中の画面で開き、会話を読んで書き込める | 実地（iOS 18.7、Android 10） | 2026-12-10 | — |
| プロジェクトの URL（`/code/project/<id>`）は、`?thread=` が無いか空だと、その端末で最後に開いていたスレッドを付け直して開く。存在しない値（`?thread=none`）なら付け直さず、プロジェクトのチャットが開く。公開された仕様ではない | 実地（Mac の Chrome、iPhone と Android のホームに追加した Artifact） | 2026-12-10 | 会話の URL を置くアプリ |
| `https://claude.ai/new?q=<文>` は、入力欄に文が入った新しい会話を開く（送信はされず、注意の文が出る）。URL 16,000 字までは開き、32,000 字は止まる。公開された仕様ではない | 実地（Mac の Chrome） | 2026-12-09 | — |
| `sample` の答えはページの中に留まり、会話へは移らない | 実地（Mac の Chrome） | 2026-12-09 | — |

### 予定のタスクとページからの呼び出し

repository に書き戻すのは、claude.ai のフォームで repository を付けて作った予定のタスク（Claude Code のクラウドのセッションを決まった時刻に動かす、claude.ai のスケジュール済みタスク）だけができる。ページから repository 入りのセッションを起こす道は無い。詳細は[書き戻しの記録](../../docs/research/2026-11-07-scheduled-writeback.md)。

表：予定のタスクとページからの呼び出しの挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| フォーム（「新しいスケジュール済みタスク」の詳細設定）で repository を付けた予定のタスクは、毎回新しいセッションで clone した状態で動き、指示の文を利用者の指示として扱い、pull、main への push、公開し直し、DB の読み書きを承認なしで通す | 実地 | 2026-11-08 | `docs/writeback-design.md` |
| Claude Code の道具（`create_trigger`）や、自然言語で頼んで作った予定のタスクには、repository を付けられない | 実地 | 2026-11-07 | 同上 |
| フォームで作った予定のタスクは、Claude Code の道具からもページからも、書き換えと起動（`fire_trigger`）を断られる | 実地 | 2026-11-07 | 同上 |
| ページの `mcp` で Claude Code Remote を宣言しても、呼べるのは `list_triggers`、`fire_trigger`、`list_environments` だけ。セッションを扱う道具は `listTools()` に出ても `blocked_by_policy` で断られる | 実地 | 2026-11-07 | 同上 |
| `fire_trigger` で起こすと、送り先のセッションを決めた予定のタスクでも新しいセッション（repository なし）が起きる。送り先が使われるのはスケジュールで動いたときだけ | 実地 | 2026-11-07 | 同上 |
| 予定のタスクは有料プラン（Pro 以上）でだけ使える | 実地 | 2026-11-07 | 同上 |

### 作る環境

クラウドのセッションは、公開と DB の読み書きはできるが、Artifact をブラウザで開けない。

表：作る環境の挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| repository の `CLAUDE.md` と `.claude/`（rules と skills）は、クラウドのセッションでも読まれる | 実地 | 2026-11-03 | — |
| クラウドのセッションは、開いた repository に対してだけ GitHub を操作できる。GraphQL は使えず、repository は作れない | 実地 | 2026-11-03 | — |
| クラウドのセッションに組み込みのブラウザは無い。Playwright はあるが、サインインしていないので Artifact を開けない | 実地 | 2026-11-03 | `claude-app` スキルの「公開する」の手順 6 |
| クラウドのセッションから、Artifact ツールでの公開、同じ URL への公開し直し（能力の宣言は引き継がれる）、ArtifactData での DB の読み書きができる | 実地 | 2026-11-03 | `claude-app` スキルの「公開する」 |

### アイコン

Artifact のアイコンは、絵柄の名前と色で決まる。

表：アイコンの挙動

| 挙動 | 確認先 | 最終確認日 | 依存 |
|---|---|---|---|
| 絵柄は下の一覧のものだけ | 枠のコード | 2026-11-02 | `apps.json` の icon |
| 色は gray、red、orange、yellow、green、aqua、blue、violet、magenta の 9 色で、決めていなければ blue。公開の道具には色を指定する口が無く、サーバーの側で決まる | 枠のコード、実地 | 2026-11-02 | — |
| 公開の道具の `icon` には、絵柄の名前をそのまま渡す。英語の語（`food`、`map`、`star` など）も絵柄に読み替えられるが、読み替えられない語（`wine`、`cup` など）は何も言われずに共通のアイコンになる | 実地 | 2026-11-02 | `apps.json` の icon |
| ページに書いた `<link rel="icon">` と `apple-touch-icon` は使われない | 実地 | 2026-11-02 | — |
| Android でホームに入れると、Chrome はアイコンを含むマニフェストを 1 つの値に埋め込む。絵柄の画像が大きいと上限を超え、WebAPK にならず Chrome のショートカットになる（4,339 バイトで失敗し、3,385 バイトで成功した） | 実地 | 2026-11-03 | — |

一覧は 2026-11-02 に枠のコードから写したもので、クラウドのセッションは枠のコードを読めないので、ここに置く。増減は枠のコードで確かめる。絵柄の画像は `https://claude.ai/images/artifact-icons/<名前>-180.png` にある。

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
| Android の Claude アプリで、1 回目のスワイプで `popstate` が来なかったこと（1 度あった）の原因 | Android で戻る操作を使う画面を出すとき |
| iOS の WebKit で慣性スクロール中の `scrollTop` が無視されるのが、WebKit bug 187449 によるか | スクロールの位置を JS で決める部品を iPhone で直すとき |
| Android で、2 つ目の Artifact が WebAPK にならずショートカットになることがあった理由 | ホームに入れて使うアプリを作るとき |
| Android の Claude アプリと iOS の Safari で、「端末」の表のほかの挙動 | その端末で使う機能を作るとき |
| `paths` で絞った rules がクラウドのセッションで効くか | rules に `paths` を足すとき |
| 見張っている会話をアーカイブした後と、終わった会話（予定のタスクの回）に `sendToClaude` で起きるか（`canSendToClaude` が `no_session` を返す場合がある） | 会話へ渡す部品を使うアプリで、受け取る会話を決めるとき |
| Claude アプリの中の閲覧画面とスマホのブラウザでの、`sendToClaude` と会話へのリンクの開き方 | 同上 |
| クラウドセッションの URL（`/code/session_<id>`）をホームに追加した Artifact から開いたときの行き先 | 同上 |

## 項目の雛形

項目は、分類の見出しの下の表に、次の列で 1 行に足す。端末ごとの挙動は、挙動の頭に「端末：」と書く。

```markdown
| 挙動 | 確認先 | 最終確認日 | 依存 |
```

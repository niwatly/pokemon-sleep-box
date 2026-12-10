# Artifact のページから Claude の会話へ、見ている面を渡す

Artifact のページから、今見ている面の中身を持って Claude の会話へ移れるかを試した記録（2026-12-09）。要点は `.claude/rules/artifact-runtime.md` の「会話との行き来」にある。この記録は書いた後に更新しない。

## 問いと答え

ねらいは、ページの決まった画面から、会話の自由なやり取りへ文脈を移すこと。行き先は、利用者が普段やり取りしている会話（Artifact を公開した Claude Code の会話）を第一とし、面の情報は Artifact の DB に一時に置いてよいとした。

**公開した会話へ移れるか**：移れる。根拠は試しのページでの実測（観測 5、6、7）。

- ページの `comments` の能力の `sendToClaude` で、面の情報と質問をコメントとして送ると、その Artifact を公開した Claude Code の会話（プロジェクトのスレッドかクラウドのセッション）に知らせが届き、会話が起きる
- 同じ押す動作で、会話の URL への `<a target="_blank">` を開ける。送るのと移るのを 1 回で済ませられる（観測 7）
- 会話の URL はページからは分からない。会話の側が自分の URL を Artifact の DB に書いておき、ページがそれを読む形で試した
- 起きた会話は、DB に置いた面の情報を読み、会話の中で答えられる。コメントで答えることもできる

**新しい会話を文入りで開けるか**：開ける。根拠は実測（観測 1、2）。

- `https://claude.ai/new?q=<文>` で、入力欄に文が入った新しい会話が開く。送信はされない。公開された仕様ではなく、前に一時効かなくなったという報告がある（[anthropics/claude-code#8827](https://github.com/anthropics/claude-code/issues/8827)）

**今開いている会話に文を入れられるか**：入れられない。根拠は能力の一覧（観測 8）。

## 手段

試しのページ（private の Artifact、架空のデータ）を作り、Mac の Chrome の claude.ai の Artifact の画面で押して確かめた。会話の側は、ページを公開したプロジェクトのスレッドのセッション。

| 手段 | 中身 |
|---|---|
| 能力の一覧 | `describe_capabilities`（runtime contract 0.2.109）の一覧と、`sample`、`db`、`artifact`、`comments` の説明と型 |
| 試しのページ | A：`?q=` と `?prompt=` のリンク（URL の長さ 2,000〜32,000 字）、B：クリップボード、C：DB に書く、D：`sample`、E1：`openComposer`、E2：`sendToClaude`、E3：`sendToClaude` と会話へのリンクを 1 回で、E4：送ってから会話へのリンクを出す |

## 観測

| # | 観測 | 支える答え |
|---|---|---|
| 1 | `?q=` は改行ごと入力欄に入り、送られない。入力欄の上に「このプロンプトを実行する前にご注意ください。悪意のあるコンテンツによって…」の注意が出る。`?prompt=` は入らない | 新しい会話 |
| 2 | URL 16,000 字（日本語の文で約 1,800 字）までは開き、32,000 字は Artifact の画面が「このリンクはここでは開けません。」と止めた | 新しい会話 |
| 3 | `navigator.clipboard.writeText` は押したときに通る | 控え |
| 4 | `sample` は初めて呼ぶと「この Artifacts にアクセスを許可しますか？／Claude を使用」の確認が出る。答えはページの中に留まる | 会話へ移らない |
| 5 | `openComposer({element})`：claude.ai のコメント欄が要素に付いて開き、「@Claude」「Claude に送信」が初めから入る。確認は出ない。送ると約 1 秒で、公開した会話に知らせ（slug とスレッドの id だけ）が届いた。`read_comments` で位置と文、`db_get` で面の情報を読め、`reply_comment` の返事はページのコメント欄に出た | 移れる |
| 6 | `sendToClaude`：`canSendToClaude` は `available`。初めて送ると「この Artifacts に Claude セッションへのメッセージ送信を許可しますか？」の確認が出る。ページが書いた文（4 KB まで）がそのままコメントになり、会話に届いた。コメントは `source: page` と記録される | 移れる |
| 7 | 会話へのリンクの click の中で `await`（DB への書き込みと `anchorFor`）の後に `sendToClaude` を呼ぶと、新しいタブに移った後で `claude_unavailable`「send to Claude only from the viewer's own gesture」で断られた。`pointerdown` で DB と `anchorFor` を先に用意し、`click` では待たずに `sendToClaude` を呼ぶと、送るのと会話のタブを開くのが 1 回で済んだ | 1 回で移れる |
| 8 | 能力の一覧（artifact、assets、comments、db、desktop、dictation、downloads、files、mcp、room、sample、tts、user）に、会話へ文を入れるものは無い。Artifact の画面の右上の「チャットする」は、その Artifact を作った会話へ移るが、ページからは押せない | 今の会話には入れられない |

## 確かめていないこと

実装の前に確かめることのうち、一番重いのは、コメントがどの会話に届くか。

- 毎朝の予定のタスク（書き戻し）がページを公開し直すアプリでは、公開した会話が起きる側に登録される（公開の結果の `wake: armed`）ので、コメントが利用者の会話でなく、予定のタスクの回の会話へ届くおそれがある。予定のタスクが公開の後に `unwatch` するか、利用者の会話が `watch` し直せば避けられそうだが、試していない
- 公開した会話を閉じた（アーカイブした、長く放っておいた）ときに起きるか。`canSendToClaude` が `no_session` を返す場合がある
- 会話の URL を会話の側がどう知り、DB のどこに書くか（試しでは手で書いた）
- スマホのアプリでのコメントの経路と、リンクの開き方

## 付録

- 試しのページの DB：`consult/latest`（面の情報）と `meta/home`（会話の URL）
- 型の要点：`comments` は `{comments: {}}` で全部、`{comments: {"composer_only": true}}` で `openComposer` と `anchorFor` だけ（確認なし）。`sendToClaude` は editor だけで、閲覧者の直前の操作からだけ呼べる

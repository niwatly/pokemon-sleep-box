# ページの変更を、予定のタスクで repository に書き戻す

ページで利用者が直した値を、repository の正本に戻して公開し直す道を試した記録（2026-11-07〜08）。ここから決まった形は `docs/writeback-design.md`、手順は `docs/writeback-runbook.md`、端末と道具の要点は `.claude/rules/artifact-runtime.md` の「予定のタスクとページからの呼び出し」にある。この記録は書いた後に更新しない。

## 問いと答え

**ページから、repository 入りのセッションをすぐに起こせるか**：起こせない。ページから呼べる Claude Code Remote の道具は予定のタスクと環境のものだけで、起こしたセッションには repository が付かない（観測 1〜6）。

**予定のタスクで、repository に書き戻して公開し直せるか**：できる。claude.ai の「新しいスケジュール済みタスク」のフォームで repository を付けて作った予定のタスクは、毎回新しいセッションで clone した状態で動き、pull、main への push、公開し直し、DB の読み書きを承認なしで通した（観測 9）。

## 観測

| # | 観測 |
|---|---|
| 1 | Claude Code の道具（`create_trigger`）で作った予定のタスクで起きたセッションには、`mcp__` の道具（`add_repo` を含む）が 1 つも無く、作業場所は空だった。`create_trigger` には repository（`session_request.config.sources`）を埋める引数が無い。モデルは指定しないと Sonnet になり、終わると端末に通知が届いた |
| 2 | claude.ai の、自然言語で頼んで予定のタスクを作る機能も、repository を指定できない。repository を付けられるのは「新しいスケジュール済みタスク」のフォーム（詳細設定）だけと見ている |
| 3 | フォームで作った予定のタスク（記録の `created_via` は `http_api`）は、Claude Code の道具からも、ページのコネクタからも、書き換え（`update_trigger`）と起動（`fire_trigger`）を断られる（「Agents can only update/fire routines they created」）。ページから起こせるのは、Claude が道具で作った予定のタスクだけ |
| 4 | ページの `mcp` で Claude Code Remote を宣言すると、`listTools()` に `list_triggers`、`fire_trigger`、`create_session`、`send_message`、`get_session`、`list_sessions`、`list_environments` が出る。実際に呼べたのは `list_triggers`、`fire_trigger`、`list_environments` だけで、セッションを扱う道具は読むだけのものも `blocked_by_policy` だった。ページには「この Artifacts が使用するコネクタツールの一部がオフになっているか、ブロックされています」と出る。道具ごとの許可を変える欄は無い |
| 5 | `create_trigger` の `connectors` の引数は「この組織では使えない」と断られた |
| 6 | 送り先のセッション（`persistent_session_id`）を決めた予定のタスクでも、`fire_trigger` で起こすと送り先は使われず、新しいセッション（repository なし、`origin: force_run_trigger`）が起きる。送り先が使われるのはスケジュールで動いたときだけ |
| 7 | スケジュールで送り先のセッションに届いたとき、DB を読むのは通ったが、書くのは断られた（予定のタスクの文は、外を変える指示として受けない）。送り先を作るときの文で、許す操作の範囲（pull、決めたファイルの commit と push、公開し直し、DB の読み書き）を決めておくと、すべて止まらずに通った（届いてから 25〜41 秒） |
| 8 | 送り先のセッションの clone は作ったときの main のままで、`git fetch` と `git pull --ff-only` で最新にできた。能力の宣言（`db`、`mcp`、`user`）を持つページの公開し直しも承認待ちにならず、宣言はそのまま残った |
| 9 | フォームで repository を付けた予定のタスクを「今すぐ実行」で動かすと、毎回新しいセッションのまま、pull、1 ファイルの commit と main への push、公開し直し、DB への書き込みが止まらずに通った（48 秒）。フォームの指示の文は利用者の指示として扱われる。時刻を実際に取らずに書いたので、手順書で `date -u` を取らせることにした |
| 10 | 予定の時刻に動いたときも同じように通った（2026-11-08、束が無い日は 19 秒で終わった） |
| 11 | 予定のタスクの API トリガー（`POST https://api.anthropic.com/v1/claude_code/routines/{id}/fire`、予定のタスクごとの鍵）は、ブラウザからは呼べない（OPTIONS に 405、CORS の応答ヘッダーなし）。CI や Webhook から起こす用途 |
| 12 | フォームで作った予定のタスクも、`list_triggers` でエージェントとページの両方から同じ中身で見え、`derived_state.prompt` の 1 行目でページが見分けられる。一覧に repository の欄は無い |
| 13 | 予定のタスクは Claude の有料プラン（Pro 以上）でだけ使える |

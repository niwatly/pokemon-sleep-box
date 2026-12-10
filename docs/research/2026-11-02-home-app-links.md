# ホームに追加した Artifact から Claude アプリへ移る

ホームに追加した Artifact のページから、Claude アプリの画面へ移るリンクの形を試した記録（2026-11-02）。要点は `.claude/rules/artifact-runtime.md` の「端末」にある。この記録は書いた後に更新しない。

## 観測

- 閲覧画面の「チャットで開く」は、Android の対応リンクの設定が済んでいても、Claude アプリではなく、ホームのアプリの中の Web ページで開く
- ページに置いた `<a href="https://claude.ai/..." target="_blank">` は、Android のホームのアプリでは Claude アプリに渡った。`/new` でもプロジェクトのページ（`/project/<ID>`）でも、アプリの中でその画面まで開いた。iOS のホームのアプリでは、ホームのアプリの中で Web ページが開いた
- `intent://` で Claude アプリ（`com.anthropic.claude`）を名指しするリンクと、`claude://code` のリンクは、Android でも iOS でも Claude アプリに移らなかった
- 新しいタブで開くリンクだけが Android で通ったのは、ホームのアプリの外へ出たところで対応リンクの設定が効くためと推測している（確かめていない）
- iOS で通らない理由として、出典で確かめたのは 2 つ。Universal Links は、同じドメインのページから押したリンクではアプリを開かない（[Apple の文書](https://developer.apple.com/documentation/xcode/allowing-apps-and-websites-to-link-to-your-content)。Artifact は claude.ai で動くので、claude.ai へのリンクはこれに当たる）。ホーム画面に追加した Web アプリでは、外部のリンクも Universal Link もアプリの中のビューで開くというバグ報告がある（[WebKit bug 247270](https://bugs.webkit.org/show_bug.cgi?id=247270)、2022 年、Apple の内部の追跡に移された）。カスタム URL スキームがホーム画面の Web アプリや sandbox 付きの iframe から開かないことを定めた一次情報は見つかっていない

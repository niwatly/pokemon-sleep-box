# 端からのスワイプの「戻る」と Artifact の履歴

Android の Chrome で Artifact のページを端からスワイプして戻ると、0.3〜0.5 秒ほど画面が空になる。原因は、Chrome が戻り先の写しを持たず、代わりの画面を出すことにある。ページの側からは防げない。

## 問いと答え

答えはどれも、Artifact のページが claude.ai の中の枠（iframe）で動き、履歴の項目をその枠の中で積む（`history.pushState`）ことから来る。

きっかけは 2026-12-02 の観察。面を横に並べるアプリで、端からのスワイプの「戻る」のたびに、画面全体が地の色だけになり、真ん中に小さなアイコンが出てから戻り先の画面に替わった。ページの面の動き（重なりを閉じる、前の面へ戻る）はどれも正しく動いたが、戻るたびに一瞬空になるので、ネイティブのアプリの「戻る」に見えない。

**Android（Chrome）で空になる原因**：Chrome の戻る・進むの予告の動き（back-forward transitions）が、戻り先の項目に写しが無いときに出す代わりの画面である。根拠はコードと実測（観測 1、2）。

- Chrome は項目から離れるときにその画面の写しを撮り、その項目に付ける。撮るのは、離れる遷移が一番外のページ（primary main frame）のものだけで、ページの中の切り替え（same-document）でもページの移動（cross-document）でも同じ（コード）
- 中の枠の遷移で離れた項目には写しが付かない。origin が同じ枠でも同じ（コード）
- 写しが無い項目へ戻るときは、地の色の全面と、真ん中の角の丸い四角に入った favicon の画面を出し、遷移が済むと実際の画面に溶けて替わる（コード、実測）
- Artifact は履歴をすべて枠の中で積むので、Android の Chrome ではいつもこの代わりの画面になる

**ページから防げるか**：防げない。根拠はコードと実測（観測 1、3）。

- 予告の動きを出すかを決める関数が受け取るのは、戻る向きとスワイプした端だけで、ページの指定を受け取る口が無い（コード。関数の宣言だけを読み、中身は読んでいない）
- ページに届く `popstate` の `hasUAVisualTransition` は、ブラウザが動きを描いたことをページに知らせる印で、ブラウザの動きを止めない（スワイプの回は実測で毎回 `true`。仕様の文書は読んでいない）
- その印を見て、ページの面の滑りを止めて一度に切り替えた版を試した。空の画面は残り、「戻る」の後も前の面に残る不具合が出たので戻した（実測。不具合の原因は確かめていない）

**iOS（WebKit）ではどうなるか**：写しが出る。根拠はコードと実測（観測 4）。

- WebKit は項目を足す・移るたびに画面全体の写しを撮り、枠で分けない。端からのスワイプで、その写しを横から引き出す（コード。中の枠の `pushState` がこの経路を通ることは推測）
- 写しは項目を足した時点の画面になる。押した同じ処理の中で選択の印を描き替えて `pushState` すると、描き替える前の画面が写しになり、戻り終えると前の選択から描き直されて見えた（実測）
- 重なり（メニューなど）を開くたびに印の項目を積むと、重なりの有無だけが違う同じ画面が入れ替わる動きになった（実測）

**Artifact の外で開いたらどうなるか**：自分の origin の一番外のページとして開けば、Android の Chrome でも写しが付き、前の画面が引き出される見込み。根拠はコードからの推測で、実測していない。

## 手段

Chromium と WebKit のソースを読み、Artifact のページに一時の記録の仕組みを入れて端末で測った。

| 手段 | 中身 |
|---|---|
| 端末の記録 | ページが「戻る」（`popstate`）の前 1.5 秒と後 2.5 秒の出来事を、Artifact の DB に書いた。記録したのは `popstate` と `navigate` とその `hasUAVisualTransition`、40ms を超えたコマの間、`visibilitychange`、`resize`、`visualViewport` の変化、指の `touchstart` と `touchend` と `touchcancel` |
| 端末の録画 | 利用者が端末の画面を録画し、コマごとに並べて見た |
| ソース | Chromium の main（HEAD `f536387c`、2026-12-02 取得）と WebKit の main |
| 端末 | Android 10 の Chrome 158（ホームに入れた Artifact。UA に WebView の印 `wv` が無い）、iPhone の Claude アプリ |

観測できない範囲：Chrome 158 の枝のソース、Chromium の課題（crbug 40896219）の本文、Android の Claude アプリ（WebView）での動き。

## 観測

Android の記録 11 回のうち、スワイプの「戻る」には毎回 `hasUAVisualTransition: true` が付き、空の間もページはコマを描き続けていた。空の画面がブラウザの重ねたものだという答えを支える。

| # | 観測 | 出所 | 支える答え |
|---|---|---|---|
| 1 | 端からのスワイプの `popstate` と `navigate` に `hasUAVisualTransition: true`（11 回中、指が端から入った回はすべて）。直前に端からの指が無い回は `false`（ページ自身の `history.go` による戻りとみているが、確かめていない） | 端末の記録 | 原因、防げるか |
| 2 | 空の間（`popstate` から 0.3〜0.5 秒）に、40ms を超えるコマの間も `visibilitychange` も無い。指は x が 3〜7px で `touchstart` し、`touchcancel` で終わる | 端末の記録 | 原因 |
| 3 | ページの滑りを止めた版でも、空の画面の真ん中にアイコンが出た。その版では「戻る」の後に前の面に残ることがあった | 端末の録画（Android、2 回） | 防げるか |
| 4 | iOS のスワイプ中に見える前の画面は、1 つ前に選んでいたタイルに選択の枠があり、戻り終えると今の選択に描き直された。重なりの印の項目では、重なりの無い同じ画面が引き出された | 端末の録画（iOS、2 回） | iOS |
| 5 | `navigation_transition_utils.cc` の `ShouldSkipScreenshotWithMissReason` が、`!IsInPrimaryMainFrame()` の遷移を `kCacheMissNonPrimaryMainFrame` で外す（注釈「See crbug.com/40896219: We will present the fallback UX for navigations in the subframes」）。レンダラ側も `IsCompositedOutermostMainFrame` のときだけ写しを頼む | Chromium のソース | 原因 |
| 6 | `back_forward_transition_animator.cc` の `ShouldUseFallbackScreenshot` が、有効な写しの無い項目で代わりの画面を選ぶ。代わりの画面は 56dp・半径 20dp の角丸の四角に favicon。`DidFinishNavigation` の注釈「For subframe navigation, we bring the fallback UX to the full viewport when the subframe navigation commits」 | Chromium のソース | 原因 |
| 7 | `ShouldAnimateNavigationTransition(navigation_direction, edge)` と `ShouldAnimateBackForwardTransitions()` の宣言 | Chromium のソース（`back_forward_transition_animation_manager.h`） | 防げるか |
| 8 | `WebBackForwardList::addItem` と `goToItem` が `recordAutomaticNavigationSnapshot()` を呼び、`ViewSnapshotStore::recordSnapshot` が今の項目に画面全体の写しを付ける。枠を分ける条件は無い | WebKit のソース | iOS |

## 保留

答えの読みを最も左右するのは、Chrome 158 の枝が main と同じかどうか。挙動は観測と合っているが、枝のソースは読んでいない。

- crbug 40896219 の本文（枠の中の項目にも写しを撮る予定があるか）。読むなら課題のページから
- 利用者の側から予告の動きを切る方法（chrome://flags の項目の名前と、Chrome 158 に残っているか）。端末の chrome://flags で「back forward」を探すのが早い
- `ShouldAnimateNavigationTransition` の中身（端末の設定を見ているか）
- WebKit で中の枠の `pushState` が `addItem` に届くこと（コードで通しては追っていない）
- iOS で、写しに新しい選択を写す方法。項目を積むのを 2 コマ遅らせた版は、写しが滑り始めた面（描き替える前の中身）になり、戻った後に面が半分重なって止まった（2026-12-02 の追記）
- ページの滑りを止めた版で、前の面に残った不具合の原因
- Android の Claude アプリ（WebView）で同じ代わりの画面が出るか

## 付録

- Chromium：`content/browser/renderer_host/navigation_transitions/navigation_transition_utils.cc`、`navigation_transition_data.h`、`content/browser/navigation_transitions/back_forward_transition_animator.cc`、`content/public/browser/back_forward_transition_animation_manager.h`、`third_party/blink/renderer/core/frame/local_frame_client_impl.cc`、`chrome/android/java/src/org/chromium/chrome/browser/tab/TabWebContentsDelegateAndroidImpl.java`（代わりの画面の色）
- WebKit：`Source/WebKit/UIProcess/WebBackForwardList.cpp`、`ViewSnapshotStore.cpp`、`WebPageProxy.cpp`
- 端末の記録の仕組み：`popstate`（capture）、`window.navigation` の `navigate` と `currententrychange`、`requestAnimationFrame` のコマの間、`visibilitychange`、`pagehide`、`pageshow`、`resize`、`visualViewport` の `resize` と `scroll`、`pointerdown` と `touch*` を、`popstate` の前後の窓で DB の `diag/back-<端末>-<時刻>` に書いた。読んだ後に仕組みと文書を消した（`CLAUDE.md` の「端末だけで起きる動きの不具合」の手順）

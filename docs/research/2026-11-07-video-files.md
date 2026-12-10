# 動画のファイルをページで読む

画面収録の動画から項目を読む試し（2026-11-07〜08）で、端末ごとに分かったこと。要点は `.claude/rules/artifact-runtime.md` の「端末」にある。この記録は書いた後に更新しない。

## 観測

- iPhone の Claude アプリ（1.261104.19）では、`<input type="file" accept="video/*">` で画面収録を選べ、73MB・43 秒の動画が 0.2 秒で開いた。`currentTime` で送る（seek）のは 1 回 50ms ほど
- Android の Claude アプリの閲覧画面では、ファイルを選ぶ画面が開かなかった。Android の Chrome で開くと選べた。2026-11-08 に切り分けた（Claude/1.261104.19、Android 10）：`accept` の指定（なし、`image/*`、`video/*`、`video/mp4`、拡張子、`*/*`）と、ラベルから押す形・JS の `click()` のどれでも、選ぶ画面は開かず、押して 2〜23ms で `cancel` が返る。アプリが WebView のファイル選択を受け持っていないとみられ、ページの側からは直せない。File System Access API の `showOpenFilePicker` は、ある（`true`）が、呼ぶと `SecurityError: Cross origin sub frames aren't allowed to show a file picker` で断られる（Artifact のページは別の origin の中の枠で動くため。Chrome の決まりなので、ほかの端末でも同じとみられる）。ページは、すぐ返る `cancel`（0.5 秒未満）で見分けて、Chrome で開くよう案内する
- Android の Chrome では、iPhone の画面収録（HEVC、1126×2436）を `currentTime` で送るのに 1 回 2 秒近くかかり、8 秒待っても送れないことがあった。早送りで再生し、`requestVideoFrameCallback` でコマを受け取る形にした
- 早送りの速さは、Android の Chrome（19 秒の HEVC の収録）で、2 倍だと受け取りの 6%、1.5 倍だと 2% のコマが抜け、1 倍で抜けが無くなった
- 再生せずに WebCodecs（`VideoDecoder`）でコマを取り出す形（2026-11-08、Android 10 の Chrome 156。箱は mp4box.js 0.5.2 で解いた）：iPhone の画面収録（`hvc1.1.6.L150.b0`、1126×2436、46.8 秒、2770 コマ、77MB）を、ハードのデコーダで全コマ取り出せた（ソフトは HEVC 非対応）。前面では毎秒 180 コマほど（動画の 3 倍ほどの速さ。この動画なら 15 秒ほど）で、0.25 秒ごとに 1 コマを絵にしても変わらない。ファイルの読み込みは 0.4 秒
- 前面にない間（ホーム画面に移った）は、デコードは毎秒 20 コマほどに落ち、移ってから 104 秒で `freeze`（ページが止まる）が来た。止まった後は戻るまで進まない。前面にない間に進むことには頼れない
- ページの Claude の呼び出し（`sample`、短い問い）は、前面から外れた直後も続けて返ってきた（5 回、1 回 0.8〜0.9 秒）。`freeze` の後に送った呼び出しは試していない
- ページが前面にない間（ほかのアプリに切り替えた、画面が消えた）は、動画の再生も処理も止まる（2026-11-07）。処理の間は `navigator.wakeLock.request("screen")` で画面を点けたままにし、`visibilitychange` で前面に戻ったら再生を続ける

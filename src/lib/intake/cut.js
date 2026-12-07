// 動画のコマから、ゲームの画面を 1 枚ずつ切り出す（一括更新の M1。ボックスの 47-bulk.js と、切り出しの試験 test/cut/ が使う）。
// コマの出どころ（feed）は 2 つ：再生せずにデコーダで取り出す（lib/frames.js）か、動画を再生して受け取るか。どちらも onSample(絵, 時刻) を呼ぶ。
//
// 決まり（PoC 版 19 から。2026-11-08 に、端末の記録で 2 つの値を直した）
// - 縮めた絵（45×98 の明るさ）を見て、前のコマとの差が CHANGE を超えたら別の画面の始まりとする
// - 同じ中身が MIN_RUN 回以上続いた組だけを画面とみなす（指で送る途中のコマを捨てる）
// - 組の 2 回目のコマの絵を取る。直前に取った画面と同じかどうかでは捨てない（2026-11-08 にやめた）。下の画面は個体が違っても並びがほぼ同じで、
//   差は文字の分しかない。差で捨てる境目を 0.03 にしたら、iPhone で 3 体の下の画面を捨て、0.01 に下げても、別の画面の差の最小（0.0107、試験 test/cut/ の暗い版）と
//   すれすれだった。捨てずにおくと同じ画面の 2 枚目が 1 割ほど増えるが、読み取りの組の数は変わらず、照合は同じ個体の画面をまとめる
// - デコーダの形は 0.05 秒ごと、再生の形は 0.1 秒ごとに見る。0.1 秒ごとだと、指で送る途中に 0.2 秒ほどしか止まらない画面を 1 回しか見られず、
//   組にならずに捨てた。端末で 2 回、同じ画面で起きた（iPhone と Android、ぷるのの下・へもたの上。2026-11-08）。0.05 秒ごとでは取れた
export const CUT = { STEP_DECODE: 0.05, STEP_PLAY: 0.1, CHANGE: 0.03, MIN_RUN: 2, W: 600, SW: 45, SH: 98 };

// feed(onSample) を待ち、取った画面 { frames: [{ t, pick }], tiles: [{ fr: [frames の要素], blob }], groups: [{ t, n }] } を返す（groups は画面とみなした組。n はその組で見た回数）。
//  tiles は、取った画面を per 枚ずつ（時刻の順）tile(canvas の配列) で 1 枚の canvas に並べ、jpeg(canvas) で JPEG の Blob にしたもの。読み取り（47-bulk.js）はこの絵をそのまま送る。
//   前は画面ごとに JPEG にし、読み取りの前にそれをデコードして並べ、もう一度 JPEG にしていた（2026-11-11 に、切り出しの canvas から直に並べる形にした）。tile を渡さなければ並べない
//  onProgress(t) は進みを知らせる。pick(canvas) を渡すと、取った絵ごとに呼び、戻り値を frames[].pick に入れる（食材の個数の札を読む lib/tags.js など）
// stats を渡すと、進みの数を書き込む（止まった所を調べるため。2026-11-08）：groups 画面とみなした組、jpegStart と jpegDone 並べた絵を JPEG にし始めた数と終えた数、
//  fed 出どころを終えたか、done 札と並べるまでを終えた組、ms その処理（札と並べた絵の JPEG）の時間の計（ミリ秒。done と ms は 2026-11-11）。
//  t は処理ごとの時間の計（ミリ秒。2026-11-12）：sig 毎コマの縮めた絵、draw 組の絵（幅 W）への描き込み、pick 札、tile 並べる、jpeg 並べた絵の JPEG。n は sig を見たコマの数
export async function cut(feed, { tile = null, jpeg = null, per = 4, onProgress = () => {}, pick = null, opts = {}, stats = {} } = {}) {
  const T = { sig: 0, draw: 0, pick: 0, tile: 0, jpeg: 0, n: 0 };
  Object.assign(stats, { groups: 0, done: 0, jpegStart: 0, jpegDone: 0, fed: false, ms: 0, t: T });
  const now = () => performance.now();
  const C = { ...CUT, ...opts };
  const W = C.W, SW = C.SW, SH = C.SH;
  let H = 0; // 縦の大きさは、最初のコマの縦横の比から決める
  const sc = document.createElement("canvas"); sc.width = SW; sc.height = SH; const sx = sc.getContext("2d", { willReadFrequently: true });
  const sig = (src) => { sx.drawImage(src, 0, 0, SW, SH); const d = sx.getImageData(0, 0, SW, SH).data; const g = new Uint8Array(SW * SH); for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10; return g; };
  const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 24) n++; return n / a.length; };
  const frames = [], groups = [], tiles = [];
  let cur = null, chain = Promise.resolve(), pend = []; // pend：並べる前の画面（per 枚までの canvas）
  const flush = async () => {
    if (!pend.length) return;
    const ps = pend; pend = [];
    if (!tile) return;
    stats.jpegStart++;
    try {
      let a = now(); const c = tile(ps.map((p) => p.c)); T.tile += now() - a;
      a = now(); const blob = await jpeg(c); T.jpeg += now() - a;
      if (blob) tiles.push({ fr: ps.map((p) => p.f), blob });
    } catch (e) { /* この絵は取れなかった（ほかの絵は続ける） */ }
    stats.jpegDone++;
  };
  const close = (gr) => {
    const m = gr.items[0];
    if (gr.n < C.MIN_RUN || !m) return;
    stats.groups++;
    chain = chain.then(async () => {
      const a = now();
      groups.push({ t: +m.t.toFixed(2), n: gr.n });
      let pk = null;
      try { pk = pick ? pick(m.c) : null; } catch (e) { /* 札を読めなかった（LLM の読みを使う） */ }
      T.pick += now() - a;
      const f = { t: m.t, ...(pick ? { pick: pk } : {}) };
      frames.push(f); pend.push({ f, c: m.c });
      if (pend.length >= per) await flush();
      stats.ms += now() - a; stats.done++;
    });
  };
  const onSample = async (src, t) => {
    if (!H) H = Math.round((src.videoHeight || src.displayHeight) * W / (src.videoWidth || src.displayWidth));
    let a = now(); const g = sig(src); T.sig += now() - a; T.n++;
    if (!cur || diff(g, cur.rep) > C.CHANGE) { if (cur) close(cur); cur = { rep: g, items: [], n: 0 }; }
    cur.n++;
    // 組の 2 回目のコマの絵を取る。その場で canvas に描いて写す（デコーダのコマは onSample が返ると閉じ、再生中の動画は次のコマへ進むので、待たずに写す）
    if (cur.n === 2) {
      // 組の絵は、縮めた絵（sig）と同じく CPU の canvas（willReadFrequently）に描く（2026-11-12）。GPU の canvas だと、札の getImageData と JPEG が
      //  GPU からの読み戻しになる。Android 10 の端末の記録で、組ごとの処理（札と、4 組ごとの並べた絵の JPEG）が 1 組約 1 秒かかった一方、
      //  毎コマ CPU の canvas に描いて読む sig を含む取り出しは、前の溜める形の記録（2026-11-11）で全体の 1 割で済んでいた。手元（GPU は SwiftShader）では差が出ないので、次の記録の stats.cut.t で確かめる
      a = now();
      const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, W, H);
      cur.items.push({ t, c });
      T.draw += now() - a;
    }
    onProgress(t);
    // 閉じた組の札と（per 枚そろえば）並べた絵の JPEG を終えるまで、次のコマを待たせる（デコーダの形は onSample を待つので、取り出しがここで待つ）。
    //  前は待たずに取り出しを進め、組の絵（600×1300 ほどの canvas）を溜めた。Android 10 の端末で、271 秒の動画のコマを取り出し終えた後（2026-11-11 の記録）、
    //  まだ 389 組のうち 133 組を JPEG にしておらず、その待ちが全体の 8 割になった（1 枚 1.4 秒ほど。手元では JPEG と札で 1 枚 10 ミリ秒）。
    //  溜めなければ、進み（動画の時刻）がそのまま残りを表す。再生の形は onSample を待たない（コマは止められない）ので、前と同じく溜まる
    await chain;
  };
  await feed(onSample);
  stats.fed = true;
  if (cur) close(cur);
  await chain;
  await flush();
  return { frames, tiles, groups };
}

// 動画を再生して、step 秒ごとにコマを受け取る feed（デコーダが使えない端末で使う。onSample(動画の要素, 時刻)）。
//  video は読み込み済み（loadedmetadata）の要素。rate は再生の速さ。前面にない間は再生が止まるので、前面に戻ったら呼ぶ側が play() し直す
export const playFeed = (video, { step = CUT.STEP_PLAY, rate = 1 } = {}) => (onSample) => new Promise((res, rej) => {
  const v = video;
  if (!v.requestVideoFrameCallback) { rej(new Error("この端末のブラウザでは動画を切り出せません。Android の Chrome などで開いてください")); return; }
  let next = 0;
  const cb = (_n, meta) => {
    if (meta.mediaTime + 1e-3 >= next) { next = (Math.floor(meta.mediaTime / step) + 1) * step; onSample(v, meta.mediaTime); }
    if (!v.ended) v.requestVideoFrameCallback(cb);
  };
  v.currentTime = 0; v.playbackRate = rate;
  v.requestVideoFrameCallback(cb);
  v.addEventListener("ended", () => { v.pause(); v.playbackRate = 1; res(); }, { once: true });
  v.onerror = () => rej(new Error("動画の再生が止まりました"));
  // 裏に回った直後の再生の失敗（AbortError など）は、前面に戻ったときに続きから再生する。ほかの失敗は止める
  v.play().catch((e) => { if (!(document.hidden || e?.name === "AbortError" || e?.name === "NotAllowedError")) rej(e); });
});

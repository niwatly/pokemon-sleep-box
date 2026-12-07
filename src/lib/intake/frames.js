// 動画を再生せずに、ブラウザのデコーダ（WebCodecs の VideoDecoder）でコマを取り出す（R9。2026-11-08 利用者「おけ」）。
// 試し docs/poc/07-webcodecs/ で、Android の Chrome が iPhone の画面収録（HEVC）を、前面で動画の 3 倍ほどの速さで全コマ取り出せた。
// 前面にない間は遅くなり、104 秒ほどでページが止まるので、前面で待つ前提は変わらない（.claude/rules/artifact-runtime.md）。
// 箱（MP4 / MOV）は mp4box.js で解く。使えない端末（VideoDecoder が無い、形式に対応しない、箱を解けない）では
// Unsupported を投げるので、呼ぶ側は再生して読む形に戻す。断片の mp4（moof の形）も Unsupported にする（画面収録はこの形ではない）。
//
//   await decodeFrames(file, { step: 0.1, onFrame: async (frame, t) => {...} })
//     step 秒ごとに 1 コマを onFrame に渡す（動画の時刻 t 秒）。onFrame が返す Promise を待ってから、そのコマを閉じる。
//     戻り値 { duration, frames }（動画の長さの秒、デコードしたコマの数）
//
// 動画の全体は読まない（2026-11-21。11 分・840.9MB の画面収録で iPhone の Claude アプリのページが落ちた。丸ごと arrayBuffer にし、
// mp4box にも丸ごと渡し、中身つきの全サンプルを集めていたので、動画の 3 倍ほどのメモリを抱えた）。
// 最上位の箱は頭（8 か 16 バイト）だけを blob.slice で読んで数え、目次（moov。前でも後ろでもよい）だけを mp4box に渡す。
// サンプルの表（位置、大きさ、時刻、キーフレーム）は track の samples（中身なし）から取り、デコードするときに
// 数 MB ずつ blob.slice で読む（次の分を 1 つ先読みする）。読み終えた分は持たない
const MP4BOX_URL = "https://cdn.jsdelivr.net/npm/mp4box@0.5.2/dist/mp4box.all.min.js";

export class Unsupported extends Error {}

let loading = null;
function loadMp4box() {
  if (globalThis.MP4Box) return Promise.resolve();
  loading ??= new Promise((ok, ng) => {
    const s = document.createElement("script");
    s.src = MP4BOX_URL; s.onload = ok; s.onerror = () => { loading = null; ng(new Unsupported("mp4box を読めなかった")); };
    document.head.append(s);
  });
  return loading;
}

// デコーダに渡す description（avcC / hvcC などの箱の中身。箱の頭の 8 バイトを除く）
function description(file, trackId) {
  const trak = file.getTrackById(trackId);
  for (const e of trak.mdia.minf.stbl.stsd.entries) {
    const box = e.avcC || e.hvcC || e.vpcC || e.av1C;
    if (box) { const s = new DataStream(undefined, 0, DataStream.BIG_ENDIAN); box.write(s); return new Uint8Array(s.buffer, 8); }
  }
  return undefined;
}

// 最上位の箱を、頭だけ読んで並べる：[{ type, start, size }]
async function topBoxes(blob) {
  const out = [];
  for (let o = 0; o + 8 <= blob.size;) {
    const v = new DataView(await blob.slice(o, Math.min(o + 16, blob.size)).arrayBuffer());
    let size = v.getUint32(0), head = 8;
    const type = String.fromCharCode(v.getUint8(4), v.getUint8(5), v.getUint8(6), v.getUint8(7));
    if (size === 1) { if (v.byteLength < 16) break; size = Number(v.getBigUint64(8)); head = 16; } else if (size === 0) size = blob.size - o; // 1：64 ビットの大きさ、0：終わりまで
    if (size < head) throw new Unsupported(`箱（${type}）の大きさがおかしい`);
    out.push({ type, start: o, size });
    o += size;
  }
  return out;
}

const RUN = 4 << 20; // 一度に読む大きさの上限（4MB。これより大きいサンプルは 1 つで読む）

// stats を渡すと、進みの数を書き込む（止まった所を調べるため。2026-11-08）：fed 渡したコマ、out 出たコマ、done onFrame を終えたコマ、flush 最後の吐き出し（0 まだ、1 始めた、2 終えた）、queue デコーダの列の長さ
export async function decodeFrames(blob, { step, onFrame, onInfo, stats = {} }) {
  Object.assign(stats, { fed: 0, out: 0, done: 0, flush: 0, queue: 0 });
  if (!("VideoDecoder" in globalThis)) throw new Unsupported("VideoDecoder が無い");
  await loadMp4box();
  const mp4 = MP4Box.createFile();
  let info;
  try {
    // ftyp と moov だけを 1 つにつないで渡す（サンプルの位置は stco の値のままで、動画の中の位置を指す）
    const boxes = await topBoxes(blob);
    const moov = boxes.find((b) => b.type === "moov");
    if (!moov) throw new Error("目次（moov）が無い");
    const parts = [boxes.find((b) => b.type === "ftyp"), moov].filter(Boolean);
    const buf = await new Blob(parts.map((b) => blob.slice(b.start, b.start + b.size))).arrayBuffer();
    info = await new Promise((ok, ng) => { mp4.onReady = ok; mp4.onError = ng; buf.fileStart = 0; mp4.appendBuffer(buf); mp4.flush(); ng(new Error("目次を読み終えなかった")); });
  } catch (e) { throw e instanceof Unsupported ? e : new Unsupported(`箱を解けなかった：${e?.message || e}`); }
  const tr = info?.videoTracks?.[0];
  if (!tr) throw new Unsupported("動画の track が無い");
  const samples = mp4.getTrackById(tr.id)?.samples || []; // 中身なし（offset、size、cts、duration、timescale、is_sync）
  if (!samples.length) throw new Unsupported("コマが無い");
  const config = { codec: tr.codec.startsWith("vp08") ? "vp8" : tr.codec, codedWidth: tr.video.width, codedHeight: tr.video.height, description: description(mp4, tr.id) };
  const sup = await VideoDecoder.isConfigSupported(config).catch(() => ({ supported: false }));
  if (!sup.supported) throw new Unsupported(`この形式（${tr.codec}）をデコードできない`);
  onInfo?.({ duration: tr.duration / tr.timescale, width: tr.video.width, height: tr.video.height, codec: tr.codec, samples: samples.length });

  // デコーダは出したコマを待たないので、渡すコマは列に置き、1 つずつ onFrame を待ってから閉じる
  const STEP = Math.round(step * 1e6);
  let next = 0, frames = 0, failed = null;
  const queue = [];
  let wake = null;
  const work = (async () => {
    for (;;) {
      if (!queue.length) { await new Promise((r) => { wake = r; }); wake = null; continue; }
      const f = queue.shift();
      if (f === null) return;
      try { if (!failed) await onFrame(f, f.timestamp / 1e6); } catch (e) { failed ??= e; } finally { f.close(); stats.done++; }
    }
  })();
  const push = (f) => { queue.push(f); wake?.(); };
  const dec = new VideoDecoder({
    output: (f) => {
      frames++; stats.out++;
      if (f.timestamp + 1000 >= next) { next = (Math.floor(f.timestamp / STEP) + 1) * STEP; push(f); } else f.close();
    },
    error: (e) => { failed ??= e; },
  });
  dec.configure(config);
  // 並びの続くサンプルを RUN まで 1 回で読む。読むのは今の分と、先読みの 1 つだけ
  const readRun = (from) => {
    const start = samples[from].offset;
    let to = from + 1, end = start + samples[from].size;
    while (to < samples.length) {
      const s = samples[to];
      if (s.offset < end || s.offset + s.size - start > RUN) break; // 前に戻る、または大きくなりすぎる所で切る
      end = s.offset + s.size; to++;
    }
    const p = blob.slice(start, end).arrayBuffer().then((b) => new Uint8Array(b));
    p.catch(() => {}); // 先読みが使われずに終わるときの、拾われない失敗を出さない
    return { from, to, start, p };
  };
  for (let run = readRun(0); run && !failed;) {
    let bytes;
    try { bytes = await run.p; } catch (e) { failed ??= e; break; }
    const ahead = run.to < samples.length ? readRun(run.to) : null; // 次の分を先に読み始める
    for (let k = run.from; k < run.to; k++) {
      if (failed) break;
      const s = samples[k];
      // デコーダの列と、待っているコマの列が長くなりすぎないように待つ（大きな絵を溜めない）
      while (!failed && (dec.decodeQueueSize > 8 || queue.length > 3)) await new Promise((r) => setTimeout(r, 4));
      if (failed) break;
      stats.fed++; stats.queue = dec.decodeQueueSize;
      dec.decode(new EncodedVideoChunk({ type: s.is_sync ? "key" : "delta", timestamp: 1e6 * s.cts / s.timescale, duration: 1e6 * s.duration / s.timescale, data: bytes.subarray(s.offset - run.start, s.offset - run.start + s.size) }));
    }
    bytes = null; // EncodedVideoChunk は作るときに中身を写すので、読んだ分はもう持たない
    run = ahead;
  }
  stats.flush = 1;
  if (!failed) await dec.flush().catch((e) => { failed ??= e; });
  stats.flush = 2;
  push(null);
  await work;
  if (dec.state !== "closed") dec.close();
  for (const f of queue) f?.close();
  if (failed) throw frames ? failed : new Unsupported(`デコードできなかった：${failed?.message || failed}`);
  return { duration: tr.duration / tr.timescale, frames };
}

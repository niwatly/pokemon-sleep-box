// 一括更新の読み取り（M2）の部品：ページの Claude に渡す指示、4 画面を 1 枚に並べる処理、返事から JSON を取り出す処理。
// ボックスの 47-bulk.js が使う（2026-11-08。読み取りの揺れを測るページ docs/poc/09-read-variance/ も使っていた。作業ツリーから外した。docs/archive.md）。
// prompt の D はポケモン図鑑（lib/dex.json）。tile の jpeg(canvas) は canvas を JPEG の Blob にする関数
// 画面に出ているものだけを、見たまま報告させる。種族も画面の種類も決めさせない（PoC 版 11 の指示に、次の Lv までの EXP を足した。2026-11-07）
export const prompt = (D, k) => `次の ${k} 枚の画像は、スマホゲーム「ポケモンスリープ」の画面収録から切り出した静止画を、4 画面ずつ 2×2 に並べたものです（順に画像 1〜${k}。画面の位置は 1 = 左上、2 = 右上、3 = 左下、4 = 右下。最後の 1 枚は 4 画面より少ないことがあります）。
画面ごとに、見えている文字と絵を報告してください。文字は推測で補わず、見えたとおりに写します。食材の名前と、大きな絵のポケモンの名前だけは、絵を見て下の一覧から選びます。見えない項目、読めない項目は書きません。横に滑っている途中などで読めない画面は、image と pos だけを書きます。
文字は画面の表記のまま書きます（「34分28秒ごと」「48個」「1134時間15分」など）。名前は、下の一覧に同じものがあれば一覧の表記にそろえます。

報告する項目（画面に出ているものだけ）
- nickname：ニックネーム（Lv の右の名前）
- level：Lv の数
- exp_text：次の Lv までの経験値（「あと」と「EXP」の間の数の文字）
- sp：「SP」の右の数
- candy_of：「〇〇のアメ」の〇〇（文字のまま）
- candy：アメの数
- specialty：「とくいなもの」の札の文字（きのみ、食材、スキル、オール）
- gender：「せいべつ」の丸の記号（♂ か ♀）。丸が無ければ書かない
- help_text：「おてつだい時間」の右の文字
- ingredients：「食材」の段の枠ごとに、[絵の食材の名前, 枠の右下の数（×1 なら 1）]。鍵の付いた枠も含める
- sprite_guess：大きな絵（下の画面では左上の小さな絵）のポケモンの名前
- carry_text：「最大所持数」の右の文字
- main_skill、skill_level：メインスキルの名前（画面のまま）と Lv
- subskills：サブスキルの枠を、上から左右の順に全部。枠ごとの名前（鍵の付いた枠も含める）
- nature：「せいかく」の枠の文字
- sleep_text：「一緒に眠った時間」の右の文字
- caught_text：「出会った日」の右の文字（「2024年7月22日」など）
- field_text：「出会ったフィールド」の右の文字（「ワカクサ本島」など）

性格: ${Object.keys(D.natures).join("、")}
サブスキル: ${D.subskills.join("、")}
食材: ${D.ingredients.join("、")}
メインスキル: ${D.skills.join("、")}
ポケモン: ${D.species.map((s) => s.n).join("、")}

答えは JSON の配列だけにし、画面ごとに 1 つ、画像の順、位置の順に並べます。値の無い項目は書きません（null も書きません）。1 画面の形：
{"image":number,"pos":number,"nickname":string,"level":number,"exp_text":string,"sp":number,"candy_of":string,"candy":number,"specialty":string,"gender":string,"help_text":string,"ingredients":[[string,number]],"sprite_guess":string,"carry_text":string,"main_skill":string,"skill_level":number,"subskills":[string],"nature":string,"sleep_text":string,"caught_text":string,"field_text":string}`;
// 4 画面を 2×2 に並べた 1 枚にする。1.15 メガ画素に縮める
// 4 画面（canvas や ImageBitmap。同じ大きさ）を 2×2 に並べた canvas。送る絵の画素を 1.15M までに縮める
export const tileCanvas = (srcs) => {
  const W = srcs[0].width, H = srcs[0].height, rows = Math.ceil(srcs.length / 2), cols = srcs.length > 1 ? 2 : 1;
  const fw = cols * W + (cols - 1) * 10, fh = rows * H + (rows - 1) * 10, k = Math.min(1, Math.sqrt(1.15e6 / (fw * fh)));
  const c = document.createElement("canvas"); c.width = Math.round(fw * k); c.height = Math.round(fh * k);
  const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); // CPU の canvas（JPEG にするときに GPU から読み戻さない。lib/cut.js の組の絵と同じ。2026-11-12）
  srcs.forEach((b, i) => x.drawImage(b, (i % 2) * (W + 10) * k, Math.floor(i / 2) * (H + 10) * k, W * k, H * k));
  return c;
};
// 画面の JPEG（fs2[].blob）から並べた絵を作る（個別登録のスクリーンショット。動画は切り出し lib/cut.js が canvas から直に並べる）
export const tile = async (fs2, jpeg) => {
  const bm = await Promise.all(fs2.map((f) => createImageBitmap(f.blob)));
  const c = tileCanvas(bm);
  bm.forEach((b) => b.close?.());
  return jpeg(c);
};
// 返事の文から JSON を取り出す（前後の文や ``` の囲みがあっても読む）。
//  答えは値の無い項目を省き、食材とサブスキルを [名前, 数] の配列で書く（2026-11-08。出す字数を減らすため。docs/notes/read-input-redesign.md の案 1）。
//  照合（engine.js）が読む形（{ name, count }、{ name, lock_level }）に戻して返す
const expand = (x) => {
  if (!x || typeof x !== "object") return x;
  const y = { ...x };
  if (Array.isArray(y.ingredients)) y.ingredients = y.ingredients.map((g) => Array.isArray(g) ? { name: g[0] ?? null, count: g[1] ?? null } : g);
  if (Array.isArray(y.subskills)) y.subskills = y.subskills.map((g) => Array.isArray(g) ? { name: g[0] ?? null, lock_level: g[1] ?? null } : typeof g === "string" ? { name: g, lock_level: null } : g);
  return y;
};
export const parse = (text) => { const v = parse0(text); return Array.isArray(v) ? v.map(expand) : expand(v); };
const parse0 = (text) => { const t = String(text ?? ""), a = t.indexOf("["), z = t.lastIndexOf("]"); if (a < 0 || z < a) throw new Error("読み取りの返事が JSON でない"); return JSON.parse(t.slice(a, z + 1)); };

// LLM の答えの 1 画面に、札を見本で読んだ結果（lib/tags.js の { counts, same }。counts の読めない枠は null）を当てる（2026-11-08）。
// - 食材の絵どうしが同じか（same）を ing_same として添える（照合が、種族の候補と合わせて食材の名前を決める）
// - 食材の枠は 3 つ。LLM が上の「きのみ」の段まで数えて 4 つ以上返したら、後ろの 3 つを使う（Android の記録のれもぽ）
// - 個数は、札を読めた枠だけ札の数にする（LLM は小さな札をときどき読み違えた。Android の記録のきるぽ、ふりぽ）
// - 同じ画面で読んだ Lv より上の枠（Lv30、Lv60 で開く。鍵の付いた枠）は、LLM が鍵の札の「Lv.60」を個数と読むことがある（Android、らちこ。2026-11-08）。
//   名前は残し、個数は札を読めたときだけ札の数にして、locked を付ける（2026-11-11 利用者「未開放の時も検出でき食材種別は示して」。前は枠ごと空にした）
export const applyTags = (raw, tags) => {
  const counts = tags?.counts || null;
  if (!raw || !Array.isArray(raw.ingredients)) return raw;
  const lv = Number(raw.level);
  const ing3 = (raw.ingredients.length > 3 ? raw.ingredients.slice(-3) : raw.ingredients).map((g, i) => lv > 0 && lv < [1, 30, 60][i] ? (g?.name ? { name: g.name, count: counts?.[i] ?? null, locked: true } : null) : g);
  return { ...raw, ingredients: counts ? ing3.map((g, i) => counts[i] != null && g && !g.locked ? { ...g, count: counts[i] } : g) : ing3, ...(tags?.same ? { ing_same: tags.same } : {}) };
};

// ページの Claude を呼び、1 組の読み取りの時刻を記録する（docs/backlog/01-register.md の未決定事項 6。2026-11-09）。
//  Android の Chrome では、同じ動画の 1 組（16 画面）が iPhone の 3 倍ほど（40 秒ほど）かかった。絵を作る（JPEG）のは 1 組 1 秒もかからない（クラウドで CPU を 6 倍遅くして 0.8 秒）。
//  送ってから最初の文字が返るまでか、文字が返る速さかを分けるため、呼んだ時刻、最初の文字の時刻、終えた時刻、文字数、onText の回数、段（modelTierApplied）を残す。処理は変えない
//  now は秒を返す関数。失敗したときも、その時までの記録を e.rec に付けて投げる
export async function sampleTimed(sample, text, opts, now) {
  const rec = { call: now(), first: null, end: null, chunks: 0, chars: null, tier: null, truncated: null };
  const onText = opts.onText;
  try {
    const res = await sample(text, { ...opts, onText: (e) => { rec.chunks++; rec.first ??= now(); onText?.(e); } });
    Object.assign(rec, { end: now(), chars: String(res?.text ?? "").length, tier: res?.modelTierApplied ?? null, truncated: res?.truncated ?? null });
    return { res, rec };
  } catch (e) { rec.end = now(); if (e && typeof e === "object") e.rec = rec; throw e; }
}

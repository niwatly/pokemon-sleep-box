// ボックス更新（動画・画像で更新）の途中から戻すための保存の決まり。
//  ページは区切りごとに DB へ保存を残し、開いたときはこの保存だけを見て、どの画面から始めるかを決める。更新し終えたら保存を消す。
//  保存は 1 つだけで、端末で分けない（どの端末で開いても同じ所から続く）。期限は持たない（次の動画、更新、やり直しのどれかで消える）
// 置き場：
//  - HEAD（intake/run）：頭。回の id、束の id、新規の個体の id の元、保存の形の版、段の印（placed 画像を置き終えた、written ボックスに書いた）
//  - grp(k)（intake/run-<k>）：読み取りの組ごとの画面（時刻、札の読み、組の番号）、画像の参照、状態（wait、done、fail）、答え
//  - SEL（intake/run-sel）：確かめる画面で選んだ内容と、画像で読み直した結果
//  画像そのものは文書に入れない（ページが持つ画像の置き場に置き、参照だけを残す）
// ボックス（src/box/app/47-bulk.js）が lib/run.js として import し、node --test（test/intake-run.test.mjs）が試す

export const RUN_VER = 1;
export const HEAD = "intake/run", SEL = "intake/run-sel";
export const grp = (k) => `intake/run-${k}`;

// 頭を作る。id は切り出しを終えたときに 1 度だけ決め、開き直して照合し直しても変えない（「更新する」を 2 回押しても同じ束になる）
export function newHead({ id, batch, stamp, src, seconds, groups, imgs, now = new Date() }) {
  const at = now.toISOString();
  return { v: RUN_VER, id, batch: batch ?? null, stamp, src, seconds: seconds || 0, groups, imgs: !!imgs, placed: false, written: false, created_at: at, updated_at: at };
}

// 開いたときに始める画面。head は頭（無ければ null）、groups は組の文書（読めなかったものは null）。
// 返す値：{ view, clean }。view は
//  "pick"：動画を選ぶ画面。clean が true なら、残っている保存と画像を消してから
//  "read"：読み取りの画面から続ける（読んでいない組がある）
//  "check"：確かめる画面（全部読めた、または読めなかった組だけが残った）
export function startView(head, groups = []) {
  if (!head) return { view: "pick", clean: false };
  if (head.v !== RUN_VER || !head.id) return { view: "pick", clean: true };
  // ボックスに書いた後に閉じた：消す続きだけをする（もう一度書かない）
  if (head.written) return { view: "pick", clean: true };
  // 画像を置き終える前に閉じた：置きかけの画像では続けられないので、動画を選び直してもらう
  if (!head.placed) return { view: "pick", clean: true };
  // 組の文書が欠けた、ほかの回のものが混じった：どの画面を読んだか分からないので、選び直してもらう
  if (groups.length !== head.groups || groups.some((g) => !g || g.run !== head.id)) return { view: "pick", clean: true };
  const left = groups.some((g) => g.state !== "done" && g.state !== "fail");
  // 画像を置けなかった回（置き場が無い）は、読み残しを読めないので選び直し。読み終えていれば確かめる画面から
  if (left) return head.imgs ? { view: "read", clean: false } : { view: "pick", clean: true };
  return { view: "check", clean: false };
}

// 組の文書を作る。fr は組の画面（{ t, pick, pair }）、refs は画像の参照（絵ごとに 1 つ、置けなかったら null）
export const groupDoc = (run, i, tiles, refs) => ({ run, i, tiles: tiles.map((fr, j) => ({ fr: fr.map(({ t, pick, pair }) => ({ t, pick: pick ?? null, ...(pair != null ? { pair } : {}) })), ref: refs?.[j] ?? null })), state: "wait", screens: [] });

// 確かめる画面で選んだ内容を、行の番号でなく個体を言い当てる値で持つ。
//  key：読んだ名前と、上と下の画面の時刻（同じ回の同じ答えなら、開き直しても同じ）
//  verdict：照合が付けた判定（新規か、どの個体の更新か、どの候補から選ぶか）。開き直してボックスが変わっていれば、判定も変わる
export const itemKey = (r0) => `${r0?.nickname ?? ""}|${r0?.top_t ?? ""}|${r0?.bot_t ?? ""}`;
export const verdictOf = (it) => it.cands ? `ask:${it.cands.map((c) => c.id).sort().join(",")}` : it.isNew ? (it.near?.id ? `near:${it.near.id}` : "new") : `upd:${it.match?.id ?? ""}`;

// 選んだ内容の 1 行。勧めのまま（何も変えていない）行は残さない
export function selOf(it, { off, kind, chosen, skip }) {
  const s = { key: it.key, verdict: it.verdict };
  if (off) s.off = true;
  if (kind) s.kind = kind;
  if (chosen != null && chosen !== "new") s.chosen = chosen;
  const sk = skip ? [...skip] : [];
  if (sk.length) s.skip = sk.sort();
  return Object.keys(s).length > 2 ? s : null;
}

// 保存した選択を、照合し直した行に当てる。判定が変わった行の選択は捨て、勧めの答えに戻す。
// items：{ i, key, verdict }。返す値：[{ i, sel }]（当てる行だけ）と、捨てた数
export function matchSel(items, sels = []) {
  const by = new Map(), out = [];
  let dropped = 0;
  for (const s of sels) if (s?.key != null) by.set(s.key, s);
  const used = new Set();
  for (const it of items) {
    const s = by.get(it.key); if (!s || used.has(it.key)) continue;
    used.add(it.key);
    if (s.verdict !== it.verdict) { dropped++; continue; }
    out.push({ i: it.i, sel: s });
  }
  for (const k of by.keys()) if (!used.has(k)) dropped++;
  return { apply: out, dropped };
}

// 回の中の、読み終えていない組の番号
export const leftGroups = (groups) => groups.filter((g) => g && g.state !== "done" && g.state !== "fail").map((g) => g.i);

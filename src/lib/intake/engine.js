// 取り込みの段 2（図鑑と照らし合わせる）と段 3（ボックスと照らし合わせる）。ページにもそのまま入り、node でも試せる（版 11）
// 入力：画面ごとの読み取り（LLM が見たまま報告したもの）、図鑑 DB（dex.json）、ボックスの写し
const ENGINE = (() => {
  const canon = (s) => s == null ? null : String(s).normalize("NFKC").replace(/\s+/g, "").replace(/（/g, "(").replace(/）/g, ")");
  const TYPES = "ノーマル|ほのお|みず|でんき|くさ|こおり|かくとう|どく|じめん|ひこう|エスパー|むし|いわ|ゴースト|ドラゴン|あく|はがね|フェアリー";
  // スキル名が合うか：図鑑の「技 (系統)」「系統 (ランダム)」に対し、読みが全体、括弧の外、括弧の中のどれかと合えばよい
  const skillMatch = (dexName, read) => { const a = skillKey(dexName), b = skillKey(read); if (!a || !b) return null; if (a === b) return true; const m = a.match(/^(.*)\((.*)\)$/); return !!m && (m[1] === b || (m[2] !== "ランダム" && m[2] === b && false) || b.startsWith(m[1])); };
  const skillKey = (s) => { const c = canon(s); if (!c) return null; return c.replace(new RegExp(`\\((${TYPES})\\)$`), "").replace(/^オールマイティー\(.*\)$/, "オールマイティー"); };
  const num = (s) => { if (s == null) return null; const m = String(s).normalize("NFKC").replace(/,/g, "").match(/\d+/); return m ? Number(m[0]) : null; };
  // 「34分28秒ごと」→ 2068 秒。「1時間5分2秒」も読む
  const helpSec = (s) => { if (s == null) return null; const t = String(s).normalize("NFKC"); const h = +(t.match(/(\d+)時間/)?.[1] || 0), m = +(t.match(/(\d+)分/)?.[1] || 0), sec = +(t.match(/(\d+)秒/)?.[1] || 0); return h || m || sec ? h * 3600 + m * 60 + sec : null; };
  // 「1134時間15分」→ 分
  // 「出会った日」（「2024年7月22日」）→ "2024-07-22"。読めない、ありえない日付は null（2026-11-20 caught_at を足した）
  const ymd = (s) => { if (s == null) return null; const m = String(s).normalize("NFKC").replace(/\s/g, "").match(/(\d{4})[年/.-](\d{1,2})[月/.-](\d{1,2})/); if (!m) return null; const [y, mo, d] = [+m[1], +m[2], +m[3]]; if (y < 2023 || mo < 1 || mo > 12 || d < 1 || d > 31) return null; return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`; };
  const minutes = (s) => { if (s == null) return null; const t = String(s).normalize("NFKC").replace(/,/g, ""); const h = t.match(/(\d+)時間/), m = t.match(/(\d+)分/); return h || m ? (+(h?.[1] || 0)) * 60 + (+(m?.[1] || 0)) : null; };
  // 色違い（2026-12-04 backlog 21）：上の画面の大きな絵の色（lib/tags.js の pkHist。色を 16 段に丸めた画素の数）を、種族のふつうの絵と色違いの絵の色の代表
  //  （dex.shiny_pal。scripts/assets.py が作る lib/shiny-pal.json）と比べる。画素ごとに、近い方の絵の色が SHINY.M 以上はっきり近く、どちらかに SHINY.T 以内なら 1 票。
  //  絵（顔の大写し）と画面（全身）は写る所が違うので、色の割合（ヒストグラムの距離）では比べない。ふつうと色違いで違う色が、画面にどちらの形で出ているかを数える。
  //  色違いの票の割合が SHINY.YES 以上なら色違い、SHINY.NO 以下ならふつう。その間と、票が画素の SHINY.COV に満たない（色の差が小さい種族）ときは決めない（null）。
  //  試験の動画（test/cut/rec-31.mp4。npm run cut:shiny）で、色違いの 2 体は 0.98 と 1.00、ふつうは高くて 0.87（ウェーニバル。脚の紫が色違いの頭の色に近い）。
  //  ふつうを色違いと取り違えないよう、YES を高めに置いた
  const SHINY = { M: 20, T: 40, YES: 0.95, NO: 0.5, COV: 0.05 };
  const shinyScore = (hist, pal) => {
    if (!hist || !pal) return null;
    const near = (c, ps) => { let m = Infinity; for (const p of ps) { const d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]); if (d < m) m = d; } return m; };
    let vn = 0, vs = 0, n = 0;
    for (const [k, cnt] of Object.entries(hist)) {
      const q = Number(k), c = [((q >> 8) & 15) * 16 + 8, ((q >> 4) & 15) * 16 + 8, (q & 15) * 16 + 8];
      const dn = near(c, pal.n), ds = near(c, pal.s); n += cnt;
      if (Math.min(dn, ds) >= SHINY.T) continue;
      if (ds - dn > SHINY.M) vn += cnt; else if (dn - ds > SHINY.M) vs += cnt;
    }
    return n ? { vn, vs, n } : null;
  };
  const shinyOf = (sc) => { if (!sc || (sc.vn + sc.vs) < sc.n * SHINY.COV) return null; const r = sc.vs / (sc.vn + sc.vs); return r >= SHINY.YES ? true : r <= SHINY.NO ? false : null; };
  const shinyRead = (dex, rec) => { const sc = shinyScore(rec.pk_hist, dex.shiny_pal?.[rec.species]); rec.shiny_sc = sc; return shinyOf(sc); };
  // 「せいべつ」の記号 → "♂" / "♀"（オス、メス、male、female の書き方も読む）。ほかは null
  const genderOf = (s) => { if (s == null) return null; const t = String(s).normalize("NFKC").trim().toLowerCase(); return /♂|オス|^male$|^m$/.test(t) ? "♂" : /♀|メス|^female$|^f$/.test(t) ? "♀" : null; };
  const ribbon = (min) => { const h = min / 60; return h >= 2000 ? 4 : h >= 1000 ? 3 : h >= 500 ? 2 : h >= 200 ? 1 : 0; };

  // 表示のおてつだい時間（calc/js/uc1.js の derived() と同じ式。check-predict.mjs で DB の画面の値と突き合わせた）
  const ribCutOf = (sp, rib) => sp.evoLeft > 0 ? (rib >= 4 ? ({ 2: 0.25, 1: 0.12 }[sp.evoLeft] || 0) : rib >= 2 ? ({ 2: 0.11, 1: 0.05 }[sp.evoLeft] || 0) : 0) : 0;
  const helpOf = (sp, level, natT, speedCut, rib) => Math.floor(sp.freq * (Math.floor((1 - (level - 1) * 0.002) * natT * (1 - speedCut) * (1 - ribCutOf(sp, rib)) * 10000 + 1e-6) / 10000) + 1e-9);
  // 表示のおてつだい時間と最大所持数
  function predict(dex, sp, { level, nature, subs, sleepMin }) {
    const nat = dex.natures[nature]; if (!nat || !level) return null;
    const speedCut = Math.min(0.35, subs.reduce((a, s) => a + (dex.speed[s] || 0), 0));
    const rib = sleepMin == null ? null : ribbon(sleepMin);
    const disp = helpOf(sp, level, nat[0], speedCut, rib ?? 0);
    const carry = rib == null ? null : sp.carry + [0, 1, 3, 6, 8][rib] + 6 * subs.reduce((a, s) => a + (dex.carryUp[s] || 0), 0);
    return { help: disp, carry };
  }

  // 画面の種類は中身で決める
  const kindOf = (r) => !r ? null : (r.nature || r.main_skill || r.carry_text || (r.subskills || []).some((x) => x && x.name)) ? "下" : (r.candy_of || r.candy != null || r.help_text || (r.ingredients || []).some((x) => x && x.name)) ? "上" : null;
  const vote = (vals) => { const c = new Map(); for (const v of vals) if (v != null && v !== "") { const k = JSON.stringify(v); c.set(k, (c.get(k) || 0) + 1); } const all = [...c.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => [JSON.parse(k), n]); return { value: all[0]?.[0] ?? null, split: all.length > 1, votes: all }; };
  const inList = (list, s) => { const c = canon(s); return c ? list.find((x) => canon(x) === c) ?? null : null; };

  // 段 2：画面を個体に束ね、図鑑で正しいデータにする
  // hint(ニックネーム) は、ボックスにいる個体ならその種族を返す（無ければ null）。読みと矛盾しなければ、その種族を採る
  // 束ね方は撮影の順による（2026-11-09。docs/backlog/01-register.md の未決定事項 1）：利用者は全個体の上の画面を順に撮り、続けて下の画面を逆の順に撮る。
  //  上の画面の列と、逆にした下の列を、両方に出る値（Lv、SP、ニックネーム）で整列させて組む。前はニックネームで束ねていて、同じ名前の別の個体の画面を 1 体にした
  //  画像（スクリーンショット）のときは、利用者が選んだ順に 2 枚ずつ（上・下）を 1 体の組とし、画面に組の番号 pair を付けて渡す（2026-11-16 backlog 01）。
  //  pair を持つ画面があれば、組ごとに分けて同じ整列で束ねる（組の中に上と下が 1 枚ずつなら 1 体。上と上など組が崩れたら、上だけ・下だけの個体になり、
  //  確かめる段で動画と同じ「下の画面がない」などの文になる）。組の中の上と下の順は問わない（画面の種類は中身で決める）
  function toRecords(dex, screens, hint = () => null) {
    // 画像の組の番号 pair だけでは束ねない（2026-11-16。iPhone の写真の選び方は、選んだ順にファイルを渡さないことがある：
    //  利用者が 2 体の上と下を選んだ記録 intake/last-ios で、届いた順は「れるり上・ふりぽ下・れるり下・ふりぽ上」で、組ごとに束ねると 4 体が上だけ・下だけになった）。
    //  画像のときは、上の画面ごとに、値（Lv、SP、ニックネーム）の最もよく合う下の画面を選び、動画と同じ並び（全員の上 → 全員の下を逆順）に置き直してから、
    //  動画と同じ整列（align）に渡す。値の合う下が無い上は、上だけの個体になる（確かめる段で動画と同じ扱い）
    if (screens.some((r) => r && r.pair != null)) {
      const rs = screens.filter(Boolean).map((r) => ({ ...r })), N = rs.length;
      rs.forEach((r, i) => { r.kind = kindOf(r); r.t = i; });
      const K = (r) => ({ lv: num(r.level), sp: num(r.sp), nick: r.nickname ? canon(r.nickname) : null });
      const fit = (a, b) => { let v = 0; const f = (u, w, ok, ng) => { if (u != null && w != null) v += u === w ? ok : ng; }; f(a.lv, b.lv, 1, -2); f(a.sp, b.sp, 2, -2); f(a.nick, b.nick, 1, -0.5); return v; };
      const tops = rs.filter((r) => r.kind === "上"), bots = rs.filter((r) => r.kind === "下"), used = new Set();
      tops.forEach((t, ti) => {
        t.t = ti;
        let best = null, bs = 0;
        for (const b of bots) { if (used.has(b)) continue; const v = fit(K(t), K(b)); if (v > bs || (best && v === bs && b.pair === t.pair && best.pair !== t.pair)) { best = b; bs = v; } }
        if (best) { used.add(best); best.t = 2 * N - ti; }
      });
      bots.filter((b) => !used.has(b)).forEach((b, i) => { b.t = 3 * N + i; });
      return align(dex, rs, hint);
    }
    return align(dex, screens, hint);
  }
  function align(dex, screens, hint) {
    const rs = screens.filter((r) => (r.kind = kindOf(r)));
    const key = (r) => ({ lv: num(r.level), sp: num(r.sp), nick: r.nickname ? canon(r.nickname) : null });
    const subsOf = (r) => (r.subskills || []).map((x) => x?.name ? canon(x.name) : null);
    // 続けて出た同じ個体の画面（止めている間に 2 回切り出された）を 1 つにする。Lv と SP が読めて同じなら同じ個体（名前の読み違いは許す）。
    //  読めていなければ、読めた値（名前、Lv、SP、下は性格とサブスキル、上はアメの種類）が 1 つも食い違わず、2 つ以上合うときだけ
    const sameShot = (a, b) => {
      const x = key(a), y = key(b), both = (u, v) => u != null && v != null;
      const pairs = [[x.lv, y.lv], [x.sp, y.sp], [x.nick, y.nick]];
      if (a.kind === "下") { pairs.push([a.nature ?? null, b.nature ?? null]); const sa = subsOf(a), sb = subsOf(b); for (let i = 0; i < Math.max(sa.length, sb.length); i++) pairs.push([sa[i] ?? null, sb[i] ?? null]); }
      else { const c = (r) => r.candy_of ? canon(String(r.candy_of).replace(/のアメ$/, "")) : null; pairs.push([c(a), c(b)]); }
      if (both(x.lv, y.lv) && both(x.sp, y.sp)) return x.lv === y.lv && x.sp === y.sp && pairs.slice(3).every(([u, v]) => !both(u, v) || u === v);
      const read = pairs.filter(([u, v]) => both(u, v));
      return read.every(([u, v]) => u === v) && read.length >= 2;
    };
    const groups = (list) => { const G = []; for (const r of list) { const g = G[G.length - 1]; if (g && sameShot(g.rs[g.rs.length - 1], r)) g.rs.push(r); else G.push({ rs: [r] }); } for (const g of G) { const v = (f) => vote(g.rs.map((r) => key(r)[f])).value; g.lv = v("lv"); g.sp = v("sp"); g.nick = v("nick"); } return G; };
    const byT = (a, b) => (a.t ?? 0) - (b.t ?? 0);
    const T = groups(rs.filter((r) => r.kind === "上").sort(byT)), B = groups(rs.filter((r) => r.kind === "下").sort(byT)).reverse();
    // 組める点：Lv が合えば 1、SP が合えば 2、名前が合えば 1。Lv と SP の食い違いは -2、名前の食い違いは -0.5（読み違いが多い）。点が負の組は組まない
    const fit = (a, b) => { let s = 0; const f = (u, v, ok, ng) => { if (u != null && v != null) s += u === v ? ok : ng; }; f(a.lv, b.lv, 1, -2); f(a.sp, b.sp, 2, -2); f(a.nick, b.nick, 1, -0.5); return s; };
    // 点の合計が最大になる整列（組まない画面は飛ばす）。点が同じなら組む方を採る
    const n = T.length, m = B.length, D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) { const s = fit(T[i], B[j]); D[i][j] = Math.max(D[i + 1][j], D[i][j + 1], s >= 0 ? s + D[i + 1][j + 1] : -Infinity); }
    const out = []; let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m) { const s = fit(T[i], B[j]); if (s >= 0 && D[i][j] === s + D[i + 1][j + 1]) { out.push([T[i], B[j]]); i++; j++; continue; } }
      if (i < n && (j >= m || D[i][j] === D[i + 1][j])) out.push([T[i++], null]); else out.push([null, B[j++]]);
    }
    // 組を時刻の順（上の画面の順）に返す。下の画面だけの組は、下の画面の時刻から決まる位置のまま
    return out.map(([a, b]) => {
      const nick = a?.nick ?? b?.nick ?? null, alias = a && b && a.nick && b.nick && a.nick !== b.nick ? b.nick : null;
      return record(dex, { nick, alias, rs: [...(a?.rs || []), ...(b?.rs || [])] }, hint);
    });
  }

  function record(dex, g, hint) {
    const top = g.rs.filter((r) => r.kind === "上"), bot = g.rs.filter((r) => r.kind === "下");
    const flags = [], ev = {};
    const pick = (k, rs, f = (x) => x) => { const v = vote(rs.map((r) => f(r[k]))); if (v.split) flags.push({ field: k, why: "票が割れた", votes: v.votes }); return v.value; };
    const notes0 = g.alias && g.alias !== g.nick ? [`名前の読みが割れた（上部：${g.nick}、下部：${g.alias}）。撮影の順と Lv、SP で同じ個体とした`] : [];
    const tmin = (rs) => { const ts = rs.map((r) => r.t).filter((t) => t != null); return ts.length ? Math.min(...ts) : null; };
    // 名前の後ろに 3 桁以上の数が付いて読めることがある（「むちり 806」「きもり881」。2 つの記録で同じ個体が同じ数。ボックスでは「むちり」）。読み違いとして外す
    //  （2026-11-11 利用者が了承。1〜2 桁は名前の一部のことがある：「むちの」「ぬもり」）
    const unnum = (x) => { if (!x) return x; const y = x.replace(/\d{3,}$/, ""); return y || x; };
    const rec = { nickname: unnum(g.nick), alias: unnum(g.alias) ?? null, screens: { top: top.length, bottom: bot.length }, times: g.rs.map((r) => r.t).filter((t) => t != null), top_t: tmin(top), bot_t: tmin(bot) };
    rec.level = pick("level", g.rs, num); rec.sp = pick("sp", g.rs, num);
    rec.candy = pick("candy", top, num);
    rec.nature = pick("nature", bot, (x) => inList(Object.keys(dex.natures), x));
    rec.main_skill_read = pick("main_skill", bot, (x) => x ? String(x).normalize("NFKC") : null);
    rec.skill_level = pick("skill_level", bot, num);
    rec.sleep_min = pick("sleep_text", bot, minutes);
    rec.caught_at = pick("caught_text", bot, ymd); // 出会った日（下の画面。答えに無ければ null）
    rec.caught_field = pick("field_text", bot, (x) => (x ? String(x).normalize("NFKC").trim() || null : null)); // 出会ったフィールド（下の画面。将来のため記録だけ。2026-11-21 利用者）
    rec.exp = pick("exp_text", g.rs, num); // 次の Lv までの EXP（「あと 275 EXP」。2026-11-07 読む項目に足した）
    rec.help_sec = pick("help_text", top, helpSec);
    rec.carry_read = pick("carry_text", bot, num);
    // サブスキルは返った順に枠へ当てるので、読み落としがあると後ろの枠がずれる（2026-11-21 ユキカブリ：Lv50 の 1 つを飛ばして 4 つだけ返り、Lv70・Lv80 がずれた）。
    //  下の画面が複数あれば、いちばん多く読めた画面だけで票を取る。5 つ未満しか読めなかったら、下で種族が決まってから書かない（幻のポケモンを除く。ミュウは 4 つ、ダークライは 3 つがゲームどおり。2026-11-21 利用者）
    const nSub = Math.max(0, ...bot.map((r) => (r.subskills || []).length));
    const botSub = bot.filter((r) => (r.subskills || []).length === nSub);
    rec.subskills = Array.from({ length: nSub }, (_, i) => { const v = vote(botSub.map((r) => inList(dex.subskills, r.subskills?.[i]?.name))); if (v.split) flags.push({ field: `subskill${i + 1}`, why: `サブスキル ${i + 1} の票が割れた（${v.votes.map(([a, n]) => `${a}${n}`).join("・")}）` }); return { name: v.value }; });
    const nIng = Math.max(0, ...top.map((r) => (r.ingredients || []).length));
    // 食材の絵どうしが同じか（lib/tags.js。[1-2 枠, 1-3 枠, 2-3 枠]）。上の画面の票で決める
    rec.ing_same = (() => { const v = vote(top.map((r) => Array.isArray(r.ing_same) ? r.ing_same : null)); return v.value || null; })();
    // 鍵の枠の食材の絵を見本と照らした相関（lib/tags.js の ingScores。枠ごとに { 名前: 相関 }）。上の画面の平均をとる（2026-11-21）
    rec.ing_sc = [0, 1, 2].map((i) => {
      const acc = {}; let n = 0;
      for (const r of top) { const sc = r.tag_counts?.ing_sc?.[i]; if (!sc) continue; n++; const lo = Math.min(...Object.values(sc)); for (const nm of new Set([...Object.keys(acc), ...Object.keys(sc)])) acc[nm] = (acc[nm] ?? lo * (n - 1)) + (sc[nm] ?? lo); }
      return n ? Object.fromEntries(Object.entries(acc).map(([nm, v]) => [nm, +(v / n).toFixed(3)])) : null;
    });
    // Lv の足りない枠（鍵の付いた枠）も、ゲームは食材の絵と数を出している（2026-11-11 利用者「未開放の時も検出でき食材種別は示して」）。
    //  名前は LLM の読み（lib/read.js の applyTags が locked を付けて残す）、数は札の読み（tag_counts）だけを使う。前の記録（名前を捨てていた）は札の数だけで決める
    const SLOT_LV = [1, 30, 60], lvTop = vote(top.map((r) => num(r.level))).value;
    rec.ing_locked = SLOT_LV.map((L) => lvTop != null && lvTop < L);
    const ingOf = (r, i) => { const x = r.ingredients?.[i]; if (rec.ing_locked[i]) { const c = r.tag_counts?.counts?.[i] ?? (x?.locked ? num(x.count) : null); return x?.name || c != null ? [inList(dex.ingredients, x?.name), c] : null; } return x && (x.name || x.count != null) ? [inList(dex.ingredients, x.name), num(x.count)] : null; };
    const nIngAll = Math.max(nIng, ...top.map((r) => r.tag_counts?.counts?.length ? 3 : 0));
    rec.ingredients_read = Array.from({ length: nIngAll }, (_, i) => vote(top.map((r) => ingOf(r, i))).value);
    rec.spec_read = pick("specialty", top, (x) => x ? canon(x) : null);
    // 性別（上の画面の頭の「せいべつ」の丸。♂ / ♀。性別の無い種族と読めなかった画面は null。2026-12-04 backlog 21）
    rec.gender = pick("gender", top, genderOf);
    // 上の画面の大きな絵の色（tag_counts.pk。[色, 数, 色, 数…]）を上の画面の分だけ足す。色違いは種族が決まってから決める（下の shinyRead）
    rec.pk_hist = null;
    for (const r of top) { const a = r.tag_counts?.pk; if (!Array.isArray(a)) continue; rec.pk_hist ??= {}; for (let i = 0; i + 1 < a.length; i += 2) rec.pk_hist[a[i]] = (rec.pk_hist[a[i]] || 0) + a[i + 1]; }
    const candyOf = pick("candy_of", top, (x) => x ? canon(String(x).replace(/のアメ$/, "")) : null);
    const spriteGuess = vote(g.rs.map((r) => r.sprite_guess ? canon(r.sprite_guess) : null)).value;

    // 解放しているサブスキル：鍵の札が無い枠（札があっても Lv が届いていれば解放）
    // サブスキルが開いているかは、枠の位置と決まった開放レベル（Lv10 / 25 / 50 / 70 / 80。docs/spec/individual-stats.md）で決める。
    //  読んだ鍵の札の Lv は使わない（Android で「Lv.80」を 60 と読み、開いていない枠を開いた扱いにして、おてつだい時間が合わなくなった。2026-11-08 ぱるの）
    const active = rec.subskills.filter((s, i) => s.name && rec.level && rec.level >= [10, 25, 50, 70, 80][i]).map((s) => s.name);

    // 種族を決める（2026-11-07 の壁打ちで決めた形）
    // - 段を分けるのは、おてつだい時間（主）と最大所持数（従）。同じ系統の中では、食材の枠、スキル、とくいはほぼ同じ
    // - 食材の枠、スキル、とくいは、系統の取り違え（アメの名前の読み違い）を見つけるのに使う
    // - 性格、スピードのサブスキル、リボンが読めていなければ、取りうる値をすべて試し、どれかで合えば合うとする
    const skill = skillKey(rec.main_skill_read);
    const NAT_T = [...new Set(Object.values(dex.natures).map((v) => v[0]))];
    const speedOpts = bot.length ? null : [0, 0.07, 0.14, 0.21, 0.28, 0.35];
    const helpFits = (sp) => {
      if (rec.help_sec == null || !rec.level) return null;
      const nats = rec.nature ? [dex.natures[rec.nature][0]] : NAT_T;
      const cuts = speedOpts || [Math.min(0.35, active.reduce((a, x) => a + (dex.speed[x] || 0), 0))];
      const ribs = rec.sleep_min != null ? [ribbon(rec.sleep_min)] : [0, 1, 2, 3, 4];
      let bestD = Infinity, exact = false;
      for (const nt of nats) for (const cut of cuts) for (const rb of ribs) {
        const d = Math.abs(helpOf(sp, rec.level, nt, cut, rb) - rec.help_sec) / rec.help_sec;
        if (d < bestD) bestD = d; if (d === 0) exact = true;
      }
      return { ok: bestD <= 0.01, d: bestD, exact, unsure: nats.length > 1 || cuts.length > 1 || ribs.length > 1 };
    };
    const hardChecks = (s) => {
      const why = [];
      if (skill && skillMatch(s.skill, rec.main_skill_read) === false) why.push("メインスキル");
      if (rec.spec_read && canon(s.spec) !== rec.spec_read) why.push("とくい");
      // 食材は数で確かめる。小さな絵の名前は取り違えやすい（版 11 の作業役の読みで 11 体中 4 体）が、数は外れなかった
      rec.ingredients_read.forEach((x, i) => { if (!x || x[1] == null || !s.slots[i] || rec.ing_locked[i]) return; if (!s.slots[i].some(([, cn]) => cn === x[1])) why.push(`食材 ${i + 1} の数`); });
      return why;
    };
    const evalCand = (s) => {
      const c = { n: s.n, hard: hardChecks(s), help: helpFits(s) };
      const p = predict(dex, s, { level: rec.level, nature: rec.nature, subs: active, sleepMin: rec.sleep_min });
      c.carry_ok = p && p.carry != null && rec.carry_read != null && bot.length ? p.carry === rec.carry_read : null;
      c.sprite = spriteGuess ? canon(s.n) === spriteGuess : null;
      // 点：合わない確かめの重さ。食材、スキル、とくいは 3（種族そのものの印）、おてつだい時間は 2（性格などの読み違いでもずれる）、所持数は 0.5、絵は 0.25
      c.score = 3 * c.hard.length + (c.help && !c.help.ok ? 2 : 0) + (c.carry_ok === false ? 0.5 : 0) + (c.sprite === false ? 0.25 : 0);
      return c;
    };
    // アメの〇〇：図鑑の名前に完全に合わなければ、1 文字違いまでの名前を探す
    const near = (t) => { if (!t) return []; if (dex.candyFam[t]) return dex.candyFam[t]; const ks = Object.keys(dex.candyFam).filter((k) => k.length === t.length && [...k].filter((ch, i) => ch !== t[i]).length <= 1); return [...new Set(ks.flatMap((k) => dex.candyFam[k]))]; };
    let fams = near(candyOf);
    ev.candy_of = candyOf;
    if (!fams.length && spriteGuess) { const s = dex.species.find((x) => canon(x.n) === spriteGuess); if (s) { fams = [s.fam]; ev.from = "絵の見立て"; } }
    let checks = dex.species.filter((s) => fams.includes(s.fam)).map(evalCand);
    checks.sort((a, b) => a.score - b.score);
    // ボックスにいる個体：ボックスの種族が読みと矛盾しなければ（食材の数、スキル、とくいが合い、おてつだい時間が合うか読めていない）、それを採る
    // 進化させた個体は、ボックスの種族ではおてつだい時間が合わなくなるので、ここを通らず、系統の中から決まる
    const hinted = hint(g.nick) || (g.alias ? hint(g.alias) : null);
    if (hinted) { const hs = dex.species.find((x) => x.n === hinted); if (hs) { const c = evalCand(hs); if (!c.hard.length && (!c.help || c.help.ok)) { checks = [c, ...checks.filter((x) => x.n !== c.n)]; ev.from = "ボックスの種族が読みと合う"; } } }
    ev.species_checks = checks.map((c) => ({ n: c.n, score: c.score, hard: c.hard, help: c.help && { ok: c.help.ok, d: +c.help.d.toFixed(4), unsure: c.help.unsure }, carry_ok: c.carry_ok, sprite: c.sprite }));
    const best = checks[0], second = checks[1];
    if (!best) { rec.species = null; flags.push({ field: "species", why: candyOf ? `「${candyOf}のアメ」の系統が図鑑に無い` : "アメの名前が読めていない" }); }
    else {
      rec.species = best.n;
      // おてつだい時間が合っていて、合わないのが 1 つだけなら、種族は確かとみなし、その項目の印に任せる
      const helpGood = best.help && best.help.ok && !best.help.unsure;
      if ((best.hard.length && !(helpGood && best.hard.length === 1)) || (best.help && !best.help.ok)) flags.push({ field: "species", why: `どの候補も合わない（${best.n}：${[...best.hard, ...(best.help && !best.help.ok ? ["おてつだい時間"] : [])].join("、")}が合わない）` });
      else if (ev.from !== "ボックスの種族が読みと合う" && second && second.score === best.score) flags.push({ field: "species", cands: checks.filter((c) => c.score === best.score).map((c) => c.n), why: `段が決まらない（${best.n} か ${second.n}${best.help == null ? "。おてつだい時間が読めていない" : ""}）` });
    }
    // 決まった種族で、ほかの項目を図鑑の形にする（直さず、合うかを記録する）
    const S = dex.species.find((x) => x.n === rec.species);
    rec.main_skill = S && skill && skillMatch(S.skill, rec.main_skill_read) ? S.skill : rec.main_skill_read;
    if (S && skill && !skillMatch(S.skill, rec.main_skill_read)) flags.push({ field: "main_skill", why: `メインスキルが${S.n}のもの（${S.skill}）と違う（読み：${rec.main_skill_read}）` });
    if (S && rec.spec_read && canon(S.spec) !== rec.spec_read) flags.push({ field: "specialty", why: `とくいが${S.n}のもの（${S.spec}）と違う（読み：${rec.spec_read}）` });
    if (S && best?.carry_ok === false) flags.push({ field: "species", why: `最大所持数が${S.n}の計算と合わない（読み：${rec.carry_read}）。進化の段を確かめて` });
    // 食材の名前は、種族の枠と数で決める。数で 1 つに決まらなければ、読んだ名前で選ぶ。それでも決まらなければ印
    rec.notes = [];
    if (S && rec.subskills.length && rec.subskills.length < 5 && !(S.slots || []).some((sl) => sl.some(([nm]) => nm === "unknown"))) {
      rec.notes.push(`サブスキルが ${rec.subskills.length} つしか読めなかった（どの枠を読み落としたか分からないので書かない）`);
      rec.subskills = [];
    }
    // 同じサブスキルが 2 つ読めたら、どこかの枠の読み違い（ゲームでは同じ個体に同じサブスキルは重ならない）。どの枠か分からないので書かない
    //  （2026-11-21 利用者「同じスキルが2つあるのはバグだな」。一括更新でメタモンの Lv70 の食材確率アップS をスキル確率アップS と読み、6 体に重なりが出た）
    const subNames = rec.subskills.map((x) => x.name).filter(Boolean);
    if (subNames.some((n, i) => subNames.indexOf(n) !== i)) {
      rec.notes.push(`同じサブスキルが 2 つ読めた（${[...new Set(subNames.filter((n, i) => subNames.indexOf(n) !== i))].join("、")}。どの枠の読み違いか分からないので書かない）`);
      rec.subskills = [];
    }
    // 絵どうしの同じ・違うが分かれば、名前は読まずに決める：1 枠目は種族から 1 通り。2・3 枠目は、前の枠と同じ絵ならその名前、
    //  違う絵なら候補から前の枠の名前を除いた残り（1 通りに決まるときだけ）（2026-11-08 らるり。LLM がコーヒーをキノコと読んだ）
    const iconName = [];
    if (S && rec.ing_same) {
      const names = (i) => [...new Set((S.slots[i] || []).map(([nm]) => nm))];
      const L = rec.ing_locked, [s01, s02, s12] = rec.ing_same.map((v, k) => [[0, 1], [0, 2], [1, 2]][k].some((i) => L[i]) ? null : v); // 鍵の枠の絵は薄く、同じ・違うを当てにしない
      iconName[0] = names(0).length === 1 ? names(0)[0] : null;
      const rest = (i, used) => { const r = names(i).filter((nm) => !used.includes(nm)); return r.length === 1 ? r[0] : null; };
      iconName[1] = s01 == null ? null : iconName[0] && s01 ? iconName[0] : iconName[0] ? rest(1, [iconName[0]]) : null;
      iconName[2] = s02 == null && s12 == null ? null : iconName[0] && s02 ? iconName[0] : iconName[1] && s12 ? iconName[1] : iconName[0] && iconName[1] && s02 != null && s12 != null ? rest(2, [iconName[0], iconName[1]]) : null;
      // 2・3 枠目がどちらも鍵の枠（Lv30 未満）なら、薄い絵どうしの同じ・違うは当てになる（2026-11-12 の Android の記録で、数で名前が 1 つに決まる
      //  鍵の枠どうし 38 組：同じ食材の差は最大 8.7、違う食材は最小 18.5。薄い絵と濃い絵の差は同じ食材でも 50 まであるので、1 枠目とは比べない）。
      //  片方が数で 1 つに決まれば、同じならその名前、違うなら数の合う候補からその名前を除いた残り（1 つに決まるときだけ）。LLM の読み（鍵の枠では 140 枠のうち 104 だけ合っていた）より先に使う
      if (L[1] && L[2] && rec.ing_same[2] != null) {
        const byCnt = (i) => { const c = rec.ingredients_read[i]?.[1]; return [...new Set((S.slots[i] || []).filter(([, cn]) => c == null || cn === c).map(([nm]) => nm))]; };
        const one = (i) => { const n = byCnt(i); return n.length === 1 ? n[0] : null; };
        const from = (i, j) => { const o = one(j); if (!o) return null; const n = byCnt(i).filter((nm) => rec.ing_same[2] ? nm === o : nm !== o); return n.length === 1 ? n[0] : null; };
        iconName[1] ??= from(1, 2); iconName[2] ??= from(2, 1);
      }
    }
    // 鍵の枠：薄い絵を食材の見本と照らした相関で、数の合う候補から 1 つ選ぶ（2026-11-21。LLM は鍵の枠の名前を当てずっぽうで返すので、LLM の名前より先に使う）。
    //  2 番目との差が 0.12（lib/tags.js の ING.MARGIN と同じ。2026-11-21 iPhone の 11 分の動画の記録で、0.08 だとポテトとカボチャを 2 枠取り違えた。0.12 で 146 枠のうち当たり 132、外れ 0）に満たなければ決めない。見本に残っていない候補は、残った一番下の値とみなす
    if (S) for (const i of [1, 2]) {
      const sc = rec.ing_sc?.[i];
      if (iconName[i] || !rec.ing_locked?.[i] || !sc) continue;
      // 数で絞る。読んだ数がどの候補とも合わない（札が読めず、LLM の数が外れた。2026-11-21 ディグダの「×8」）ときは、その枠の候補の全部から選ぶ
      const c = rec.ingredients_read[i]?.[1], all = [...new Set((S.slots[i] || []).map(([nm]) => nm))], byC = [...new Set((S.slots[i] || []).filter(([, cn]) => c == null || cn === c).map(([nm]) => nm))];
      const cs = byC.length ? byC : all;
      if (cs.length < 2) continue;
      const lo = Math.min(...Object.values(sc)), r = cs.map((nm) => [nm, sc[nm] ?? lo]).sort((a, b) => b[1] - a[1]);
      if (r[0][0] in sc && r[0][1] - r[1][1] >= 0.12) iconName[i] = r[0][0];
    }
    // 食材の名前の決め方を枠ごとに残す（ing_src）：絵（icon）、種族と数（count）、読んだ名前（name）。照合は名前で決めた枠を使わない（小さな絵の名前は読み違えやすい）
    rec.ing_src = [];
    rec.ingredients = rec.ingredients_read.map((x, i) => {
      if (!S || !x) return x;
      const byCount0 = S.slots[i]?.filter(([, cn]) => x[1] == null || cn === x[1]) || [];
      // 鍵の枠で、読んだ数がどの候補とも合わないが、絵で名前が決まったときは、その名前の候補（数は種族の値）にする（2026-11-21）
      const byCount = !byCount0.length && rec.ing_locked[i] && iconName[i] ? (S.slots[i] || []).filter(([nm]) => nm === iconName[i]) : byCount0;
      const byIcon = iconName[i] ? byCount.filter(([nm]) => nm === iconName[i]) : [];
      let ok = byIcon.length === 1 ? byIcon : byCount.length > 1 ? byCount.filter(([nm]) => nm === x[0]) : byCount;
      rec.ing_src[i] = rec.ing_locked[i] ? "locked" : byIcon.length === 1 ? "icon" : byCount.length > 1 ? "name" : "count"; // 鍵の枠は照合に使わない（ボックスの未確認の値と食い違うことがある。long-android-167 のくりた）
      if (ok.length === 1) { if (x[0] && ok[0][0] !== x[0]) rec.notes.push(`食材 ${i + 1}：絵は「${x[0]}」と読んだが、種族と数から「${ok[0][0]}」`); return ok[0]; }
      if (rec.ing_locked[i]) return null; // 鍵の枠は、決まらなければ空のまま（確かめる所に出さない）
      flags.push({ field: `ingredient${i + 1}`, cands: byCount.length > 1 ? byCount : null, why: byCount.length ? `食材 ${i + 1} が決まらない（${byCount.map(([n2, c2]) => `${n2}×${c2}`).join(" か ")}）` : `${S.n}の食材 ${i + 1} に、数 ${x[1]} の枠が無い` });
      return byCount.length > 1 ? null : x;
    });
    if (S && rec.ingredients.length && S.slots[0]?.length === 1 && !rec.ingredients[0]) { rec.ingredients[0] = S.slots[0][0]; rec.ing_src[0] = "count"; }
    if (!top.length) flags.push({ field: "screens", why: "上の画面が無い（アメ、食材、おてつだい時間が読めていない）" });
    if (!bot.length) flags.push({ field: "screens", why: "下の画面が無い（性格、スキル、サブスキル、最大所持数が読めていない）" });
    rec.flags = flags; rec.evidence = ev; rec.notes = [...notes0, ...(rec.notes || [])];
    rec.shiny = shinyRead(dex, rec); // 色違い（true / false / 決まらない null）
    return rec;
  }

  // 段 3：ボックスと照らし合わせる
  // 照合の主キーは個体の値（2026-11-09。docs/backlog/01-register.md の未決定事項 2）。前はニックネームで探し、同じ名前の別の個体を選ぶことがあった
  //  - 系統が同じボックスの個体だけが候補。読めなかった値は使わない
  //  - 減らない値：Lv、一緒に眠った時間、進化の段がボックス（ゲームの画面で確かめた値）より小さければ別の個体
  //  - 変わらない値：サブスキル（銀種で 1 段上がるのは起こりうる変化）、食材の種類（幻のポケモンを除く。名前を読んだだけの枠は使わない）。
  //    合わない枠を数え、0 なら同じ個体、1 なら同じ個体として確かめる所に出し、2 以上なら別の個体。
  //    性格はミントで変わるので数えず、変わっていれば「変わる所」に出す
  //    この区切りは long-android-167（180 体）で、正解の対応（test/cut/long-android-167.truth.json）の分布を見て決めた：同じ個体は 50 体が 0、
  //    1 体（ぺっの。読み違いかボックスの誤り）が 1、別の個体は全員が 2 以上
  //  - ボックスの値が未確認（RaenonX から取り込んだもの。verified でない）の個体は、サブスキルの段（S／M／L）と並びが画面と違うことが多い
  //    （同じ記録で、同じ個体と分かる 27 体のうち 8 体）。そこで段と並びを見ずに、ボックスのサブスキルが読んだサブスキルにすべてあり、
  //    性格が同じなら同じ個体とする（同じ記録で、同じ個体は全員これを満たし、別の個体で満たすものは無かった）。Lv と種族の段も当てにならないので比べない
  //  - 候補が 2 体以上残れば、合わない枠が少ない方、合う枠が多い方、ニックネームが同じ方の順に選び、決まらなければ利用者に選ばせる（status「要選択」、cands）
  // 入口：judge(dex, rec, box, { pick }) → { status: "新規" | "既存" | "要選択", db_id, changes: [[項目, 前, 後]...], issues: [文...], cand, cands: [{ id, nickname, species, level, bad }], near }
  //  near（新規のときだけ）：似た個体 { id, nickname, species, level, bad }。いなければ null
  //  rec は toRecords の 1 件（個別登録も、上下 2 枚の画面を toRecords に渡して作る）。box は 47-bulk.js の buBox の形
  //  pick：利用者が「要選択」の候補から選んだボックスの個体の id（"new" なら新規）。選んだ個体との違いは、確かめる所にせず、すべて「変わる所」に出す
  //  judge は rec を書き換える（進化の段と食材を、ボックスの値で決める）。選び直すときは、toRecords が返した rec の写しを渡す
  const UP1 = { "スキルレベルアップS": "スキルレベルアップM", "スキル確率アップS": "スキル確率アップM", "おてつだいスピードS": "おてつだいスピードM", "食材確率アップS": "食材確率アップM", "最大所持数アップS": "最大所持数アップM", "最大所持数アップM": "最大所持数アップL" }; // 銀種（docs/spec/growth-items.md）
  const subBase = (x) => x.replace(/[SML]$/, "");
  function judge(dex, rec, box, { pick = null } = {}) {
    const shown = (p) => canon((p.nickname ?? p.species).replace(/\s+\d+$/, ""));
    const spOf = (n) => dex.species.find((x) => x.n === n);
    const famOf = (n) => spOf(n)?.fam;
    if (pick === "new" || !rec.species) return { status: "新規", changes: [], issues: [], cands: [] };
    const myth = (n) => (spOf(n)?.slots || []).some((sl) => sl.some(([nm]) => nm === "unknown"));
    const readSubs = rec.subskills.map((x) => x.name || null);
    const hasBottom = !!rec.nature || readSubs.some(Boolean);
    // 候補 1 体を値で比べる：hard（別の個体と決まる理由）、bad（合わない枠）、good（合う枠）、ups（銀種で上がった枠）
    const evalP = (p) => {
      const e = { p, hard: [], bad: [], good: 0, ups: [] };
      const so = spOf(p.species)?.stage, sn = spOf(rec.species)?.stage;
      if (p.verified) {
        if (rec.level != null && p.level != null && rec.level < p.level) e.hard.push(`Lv がボックスより低い（${p.level} → ${rec.level}）`);
        if (so != null && sn != null && sn < so) e.hard.push(`進化がボックスより前（${p.species} → ${rec.species}）`);
      }
      if (rec.sleep_min != null && p.sleep != null && rec.sleep_min < p.sleep) e.hard.push(`一緒に眠った時間がボックスより短い`);
      // 性別は捕まえた後に変わらない（2026-12-04 backlog 21）
      if (rec.gender && p.gender && rec.gender !== p.gender) e.hard.push(`性別がボックスと違う（${p.gender} → ${rec.gender}）`);
      if (p.verified) readSubs.forEach((nm, i) => { const o = p.subskills?.[i]; if (!nm || !o) return; if (nm === o) e.good++; else if (UP1[o] === nm) e.ups.push(i); else e.bad.push(`サブスキル ${i + 1}（${o} → ${nm}）`); });
      else {
        const left = readSubs.filter(Boolean).map(subBase);
        if (left.length) for (const o of (p.subskills || []).filter(Boolean)) { const k = left.indexOf(subBase(o)); if (k >= 0) { e.good++; left.splice(k, 1); } else e.bad.push(`サブスキル（${o} が無い）`); }
        if (rec.nature && p.nature && p.nature !== "無補正" && rec.nature !== p.nature) e.bad.push(`性格（${p.nature} → ${rec.nature}）`);
      }
      if (!myth(rec.species) && !myth(p.species)) rec.ingredients.forEach((g, i) => { const o = p.ingredients?.[i]; if (!g || !g[0] || !o || !o[0] || !["icon", "count"].includes(rec.ing_src?.[i])) return; if (g[0] === o[0]) e.good++; else e.bad.push(`食材 ${i + 1}（${o[0]} → ${g[0]}）`); });
      // 同じ個体とみなせるか：確かめた値の個体は合わない枠が 1 つまで（1 つなら確かめる所に出す）、未確認の値の個体は 0
      e.ok = !e.hard.length && (p.verified ? e.bad.length <= 1 : e.bad.length === 0);
      return e;
    };
    const all = box.filter((p) => pick ? p.id === pick : famOf(p.species) === famOf(rec.species)).map(evalP);
    if (pick && all.length) return against(all[0], false);
    // 下の画面が無いと、性格とサブスキルで見分けられない。同じ系統の個体がいれば、決めずに利用者に任せる
    if (!hasBottom) {
      const c = all.filter((e) => !e.hard.length);
      return c.length ? { status: "要選択", changes: [], issues: [`下の画面が無いので、ボックスの同じ系統の個体（${c.map((e) => e.p.nickname || e.p.species).join("、")}）と見分けられない`], cands: c.map((e) => candOut(e)) } : { status: "新規", changes: [], issues: [], cands: [] };
    }
    const ok = all.filter((e) => e.ok).sort((a, b) => a.bad.length - b.bad.length || (b.good + b.ups.length) - (a.good + a.ups.length) || (shown(b.p) === rec.nickname) - (shown(a.p) === rec.nickname));
    // 新規と決めたが、似た個体がボックスにいる（同じ系統で、別の個体と決まる理由が無く、合わない枠が 1 つ以下か、同じニックネーム）。
    //  確認画面はこの 1 体と並べて「同じ個体か」を確かめさせる（2026-11-11 利用者。docs/notes/confirm-ux-2026-11-11.md）。
    //  未確認の値の個体は合わない枠を 1 つも許さないので、1 枠違いの同じ個体（2026-11-11 の記録のにもた）がここに来る
    if (!ok.length) {
      const nr = all.filter((e) => !e.hard.length && (e.bad.length <= 1 || (!!rec.nickname && shown(e.p) === rec.nickname))).sort((a, b) => a.bad.length - b.bad.length || b.good - a.good)[0];
      return { status: "新規", changes: [], issues: [], cands: [], near: nr ? candOut(nr) : null };
    }
    const tie = (a, b) => a.bad.length === b.bad.length && a.good + a.ups.length === b.good + b.ups.length && (shown(a.p) === rec.nickname) === (shown(b.p) === rec.nickname);
    if (ok.length > 1 && tie(ok[0], ok[1])) { const c = ok.filter((e) => tie(e, ok[0])); return { status: "要選択", changes: [], issues: [`ボックスに、値の合う個体が ${c.length} 体いる（${c.map((e) => e.p.nickname || e.p.species).join("、")}）`], cands: c.map((e) => candOut(e)) }; }
    return against(ok[0], true);
  // 決めた 1 体との違いを、変わる所（changes）と確かめる所（issues）に分ける。strict でない（利用者が選んだ）ときは、確かめる所も変わる所に出す
  function against(E0, strict) {
    const p = E0.p;
    const changes = [], issues = [], check = (label, o, n, why) => strict ? issues.push(why) : changes.push([`${label}（ボックスと違う）`, o, n]);
    const cand = !!rec.nickname && shown(p) !== rec.nickname;
    if (cand) changes.push(["ニックネーム", p.nickname, rec.nickname]);
    // 段 2 で進化の段が決まらなかった（おてつだい時間の手がかりが足りない）とき、ボックスの種族が候補にあればそれを採る
    const amb = rec.flags.find((f) => f.field === "species" && f.cands);
    if (amb && amb.cands.includes(p.species)) { rec.species = p.species; rec.flags = rec.flags.filter((f) => f !== amb); rec.shiny = shinyRead(dex, rec); }
    const diff = (label, a, b) => { if (b != null && JSON.stringify(a) !== JSON.stringify(b)) changes.push([label, a, b]); };
    if (rec.species !== p.species) changes.push(["種族（進化）", p.species, rec.species]);
    diff("Lv", p.level, rec.level);
    diff("アメ", p.candy, rec.candy);
    if (strict && p.verified && rec.skill_level != null && p.skill_level != null && rec.skill_level < p.skill_level) issues.push(`スキル Lv が下がっている（${p.skill_level} → ${rec.skill_level}）`); else diff("スキル Lv", p.skill_level, rec.skill_level);
    if (rec.main_skill && p.main_skill && !skillMatch(rec.main_skill, p.main_skill) && !skillMatch(p.main_skill, rec.main_skill)) check("メインスキル", p.main_skill, rec.main_skill, `メインスキルが違う（${p.main_skill} → ${rec.main_skill}）`);
    // 変わる所：ボックスの値が確かめたものなら、ミント（性格）と銀種（サブスキル）で起こりうる変化として出す。未確認の値なら、画面の値で直す更新
    const tag = p.verified ? null : "（ボックスは未確認の値）";
    if (rec.nature && p.nature !== rec.nature) changes.push([p.nature && p.nature !== "無補正" ? `性格${tag || "（ミントで変わった）"}` : "性格", p.nature, rec.nature]);
    readSubs.forEach((nm, i) => { if (!nm) return; const o = p.subskills?.[i]; if (o === nm) return; if (!o) { changes.push([`サブスキル ${i + 1}`, null, nm]); return; } if (!p.verified) changes.push([`サブスキル ${i + 1} ${tag}`, o, nm]); else if (UP1[o] === nm) changes.push([`サブスキル ${i + 1}（サブスキルのたねで上がった）`, o, nm]); else check(`サブスキル ${i + 1} `, o, nm, `サブスキル ${i + 1} が違う（${o} → ${nm}）`); });
    // 段 2 で決まらなかった食材（数が同じ候補が 2 つ）は、ボックスの値が候補にあればそれを採る（食材は捕まえた後に変わらない）
    rec.flags.filter((f) => /^ingredient\d$/.test(f.field) && f.cands).forEach((f) => { const i = Number(f.field.slice(-1)) - 1, o = p.ingredients?.[i]; if (o && f.cands.some((c) => JSON.stringify(c) === JSON.stringify(o))) { rec.ingredients[i] = o; f.resolved = `ボックスの値（${o[0]}×${o[1]}）が候補にあるので採った`; } });
    rec.flags = rec.flags.filter((f) => !f.resolved);
    rec.ingredients.forEach((x, i) => { if (!x || x[0] == null) return; const o = p.ingredients?.[i];
      if (rec.ing_locked?.[i] && o) { rec.ingredients[i] = o; return; } // 鍵の枠：ボックスに値があればそのまま（空の枠だけ画面の値で埋める）
      if (o && JSON.stringify(o) !== JSON.stringify(x)) { if (p.verified || o[0] !== x[0]) check(`食材 ${i + 1} `, `${o[0]}×${o[1]}`, `${x[0]}×${x[1]}`, `食材 ${i + 1} が違う（${o[0]}×${o[1]} → ${x[0]}×${x[1]}）`); else changes.push([`食材 ${i + 1} ${tag}`, `${o[0]}×${o[1]}`, `${x[0]}×${x[1]}`]); } else if (!o) changes.push([`食材 ${i + 1}`, null, `${x[0]}×${x[1]}`]); });
    return { status: "既存", db_id: p.id, changes, issues, cand, cands: [] };
  }
  }
  const candOut = (e) => ({ id: e.p.id, nickname: e.p.nickname ?? null, species: e.p.species, level: e.p.level, bad: e.bad });

  // ボックスから hint を作る：表示名（番号を外したニックネーム、無ければ種族名）→ 種族。同じ名前が複数いて種族が違えば使わない
  const hintFrom = (box) => { const m = new Map(); for (const p of box) { const k = canon((p.nickname ?? p.species).replace(/\s+\d+$/, "")); m.set(k, m.has(k) && m.get(k) !== p.species ? null : p.species); } return (nick) => nick ? m.get(canon(nick)) ?? null : null; };
  return { toRecords, judge, hintFrom, shinyScore, shinyOf, SHINY, predict, helpSec, minutes, ymd, skillKey, skillMatch, canon, ribbon };
})();
if (typeof module !== "undefined") module.exports = ENGINE;

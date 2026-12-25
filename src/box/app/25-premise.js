// ボックス 25-premise.js：条件の部品。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  比較の面（35-cand.js、名前は「比較の条件」）と育成計画（30-growth.js、名前は「育成の条件」）が同じ部品を使う。値は面ごとに持ち、ほかの面と共有しない。
const PM_SLEEPS = ["now", 500, 1000, 2000]; // 一緒に眠った時間（時間）。now は個体の今の値
// p を渡すと「今の値」をその個体の数（時間、切り捨て）で書く。登録していなければ「未登録」
//  今の値の選び肢の名前は「そのまま」。おてつだいでは数を添える（「そのまま（2,063h）」）
//  今の値の名前は「なし」
const pmSleepL = (v, p) => (v !== "now" ? `${v}h` : !p ? "なし" : `なし（${p.sleep_together_minutes == null ? "未登録" : `${Math.floor(p.sleep_together_minutes / 60).toLocaleString("ja-JP")}h`}）`);
const pmSleepMin = (v) => (v === "now" ? null : v * 60);

// 進化の行き先（解決層と同じたどり方。calc/js/resolver.js の evoReachKeys を U から使う）。
//  個体の種族から進化でたどれる種族を、最終の段（finals）と途中の段（mids）に分けて返す（日本語名）。進化しない・もう最終なら両方空
const evoReach = (p) => FM().evoReach(p); // 中身は calc/js/box.js の familyModel
// 育成計画の進化の選び肢。値は進化先の種族（日本語名）で、今の種族が「進化させない」。既定は、最終進化が 1 つならそれ、複数（イーブイなど）なら進化させない
function growthEvo(p) {
  const r = evoReach(p);
  if (!r.finals.length) return { opts: null, def: p.species_ja, text: r.known ? `${p.species_ja}（最終進化）` : `${p.species_ja}（進化しない）`, val: p.species_ja };
  return { opts: [[p.species_ja, "なし"], ...r.finals.map((x) => [x, x]), ...r.mids.map((x) => [x, x])], def: r.finals.length === 1 ? r.finals[0] : p.species_ja };
}
// おてつだいの「?」は 2 つ。
//  計算の前提（detailPre）：いつも出る行に、開いている枠の値に効いている行を足した箇条。値に効かないこと（スキルの 1 回の効果量など）は書かない
//  順位について（rankPre）：%ile の意味と今の枠の順位、輪の色の帯、比べる相手
const ingFactor = (ctx) => U.SKILL_ING_FACTOR[ctx.skillName] ?? 1; // 1 回の量に掛けた期待値の係数（表は calc/js/uc1.js の SKILL_ING_FACTOR）
function detailPre(id) {
  // 確率分布と比較の面に共通の前提は、ここ（おてつだい）に書く。真っ白ミントなど、画面の chip に出ている条件は書かない
  return [`起床中：げんき 81 以上を維持${SNEAKY ? "" : "、おてつだいごとに回収、スキル天井を考慮"}`, `睡眠中：げんき 100 で就寝${SNEAKY ? "" : "、所持数は平均のペースで増える"}`, "フィールドボーナス、料理の補正は含まない", ...(DET ? framePre(id, DET) : [])];
}
// 開いている枠の行（k：b きのみ、i 食材、s スキル）
function framePre(id, k) {
  const { H, ind, ctx } = yieldCols(id), h = H[BAND], f = fxOf(ind), u = unitE(ind), lb = skillLabel(ctx.skillName), out = [];
  const num = (x) => Math.round(x).toLocaleString("ja-JP"), other = (h.other ?? 0) > 0; // other：食材ゲットで出る、食材配列にない食材
  if (k === "s") {
    if (FX.teamBerry(f.eff, f.lv) > 0) out.push("仲間が獲得するきのみは、エナジーに含まない");
    if (other) out.push("食材配列にない食材は、エナジーに含まない");
    if (FX.isCopySkill(f.en, f.vt)) out.push("発動するスキルの抽選確率が不明なため、効果量は非表示");
    return out;
  }
  if (k === "b") {
    out.push(`${ctx.berryName}：${num(u.berry)} エナジー（Lv${ind.level}${FAV ? `、好きなきのみで ${EN.FAV_BERRY} 倍` : ""}）`);
    // 未登録の Lv は効果の表が Lv1 として引く（calc/js/effects.js の at）
    if (u.skill > 0) out.push(`${lb}：${num(u.skill)} エナジー（${f.lv != null ? `スキル Lv${f.lv}` : "スキル Lv は未登録のため Lv1"}）`);
    if (FX.zoneRate(f.eff, f.lv, 1) > 0) out.push("きのみゾーンのエナジー上昇は含まない");
  } else {
    for (const x of Object.keys(h.byKind)) if (ingE(x) > 0) out.push(`${U.INGREDIENT_JA[x] || x}：${num(ingE(x))} エナジー`);
    if (other) out.push("食材配列にない食材は含まない");
  }
  return [...out, ...skillPre(id, k, ctx, lb)];
}
// スキルで得る分が、きのみの枠（k = b）か食材の枠（i）の値に入るときの行
function skillPre(id, k, ctx, lb) {
  const out = [], en = ctx.ind.base.skill, lv = cond(id).lv;
  if (k === "i" && ctx.kind === "ing") {
    const cands = drawCands(id, lv);
    if (cands?.any) out.push(`${lb}：食材配列の食材を 1 回に各 ${P.pyFixed(ctx.per / cands.any, 1)} 個（全食材を入手済みとして計算）`);
    else if (Array.isArray(cands)) out.push(`${lb}：候補の食材 ${cands.length} 種類のどれかを 1 回に ${P.pyG(Math.round(ctx.per / ingFactor(ctx)))} 個${en === "Ingredient Draw S (Super Luck)" ? "（食材の獲得は確率 86%）" : ""}`);
    if (en === "Ingredient Draw S (Hyper Cutter)") out.push(`${lb}の大成功（確率 ${P.pyG(Math.round((ingFactor(ctx) - 1) * 10000) / 100)}%、獲得量 2 倍）を含む`);
  }
  if (k === "b" && ctx.kind === "berry") {
    const g = U.skillGreat(ctx.skillName);
    out.push(`${lb}：1 回に ${P.pyG(ctx.per)} 個（自分の獲得分のみ）`);
    if (/Draco Meteor/.test(en)) out.push("ラティアスと同じチームに編成した場合の値");
    else if (g) out.push(`大成功（確率 ${P.pyG(g.rate * 100)}%、獲得量 ${g.mult} 倍、1 日 1 回まで）を含む`);
  }
  if (extraHelps(id, lv) > 0) {
    out.push(`${lb}によるおてつだいを含む`);
    if (D5.skillKind(en) === "boost") out.push("同じタイプのポケモンがチームに 3 体いる場合の値");
  }
  return out;
}
// 順位について。順位が出るまで（計算の間）は、順位の数と帯の印を出さない
//  「理想個体から数えて」：順位は枠の値の大きい方から数えた位置（calc/js/rating.js の topPercent）なので、先頭はその枠の値が一番高い個体
function rankPre(id) {
  const t = rankTop(id, DET), pct = t == null ? null : rankPct(t), [gold, silver, white] = [1, 2, 3].map((k) => Math.round(RK.TIER_WEIGHT[k] * 100));
  const pos = pct == null ? "" : `<b>理想個体から数えて、1,000 体中 ${Math.max(1, Math.round((100 - pct) * 10)).toLocaleString("ja-JP")} 番目</b>`;
  const vs = ["Lv とスキル Lv は同じ", `せいかくとサブスキルはランダム（サブスキルの出現率：金 ${gold}%、銀 ${silver}%、白 ${white}%）`];
  if (RANK_GOLD[DET] && RK.leadingGold(rowP(id).subskills)) vs.push("銅メダルの効果（1 枠目が金スキル確定）を適用");
  return { title: "順位について", html: `<p>%ile（パーセンタイル）は、同じ種族、同じ食材配列の中での順位。${pos}</p>${rankBands(pct)}<b>比較対象</b><ul>${vs.map((x) => `<li>${x}</li>`).join("")}</ul>` };
}

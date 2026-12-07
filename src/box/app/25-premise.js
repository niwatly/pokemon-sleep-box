// ボックス 25-premise.js：条件の部品（backlog 15。見本 docs/mock/15-premise/、2026-11-20 利用者が確認）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
//  比較の面（35-cand.js、名前は「比較の条件」）と育成計画（30-growth.js、名前は「育成の条件」）が同じ部品を使う。値は面ごとに持ち、ほかの面と共有しない。
const PM_SLEEPS = ["now", 500, 1000, 2000]; // 一緒に眠った時間（時間）。now は個体の今の値
// 2026-11-20 利用者「h でそろえていい」。p を渡すと「今の値」をその個体の数（時間、切り捨て）で書く。登録していなければ「未登録」
//  （2026-11-23 利用者のコメント「今の値って出してる部分具体的な数字にして」。おてつだい結果の条件。比較の面は個体ごとに違うので「今の値」のまま）
//  今の値の選び肢の名前は「そのまま」（2026-12-02 利用者「眠った時間もそのままって表現に揃えて」。進化の「そのまま」とそろえた。前は「今の値」）。おてつだいでは数を添える（「そのまま（2,063h）」）
//  今の値の名前は「なし」（何も仮定しない。2026-12-04 周 9。利用者「他と同じくブーストってつければ、「なし」で揃えられる」。chip の値は「なし」、おてつだいの選ぶ画面は「なし（268h）」）
const pmSleepL = (v, p) => (v !== "now" ? `${v}h` : !p ? "なし" : `なし（${p.sleep_together_minutes == null ? "未登録" : `${Math.floor(p.sleep_together_minutes / 60).toLocaleString("ja-JP")}h`}）`);
const pmSleepMin = (v) => (v === "now" ? null : v * 60);

// 進化の行き先（解決層と同じたどり方。calc/js/resolver.js の evoReachKeys を U から使う）。
//  個体の種族から進化でたどれる種族を、最終の段（finals）と途中の段（mids）に分けて返す（日本語名）。進化しない・もう最終なら両方空
function evoReach(p) {
  const ev = data.evolution.species, k = keyOf(p);
  if (!ev[k]) return { finals: [], mids: [], known: false };
  const { reach: all, nexts } = U.evoReachKeys(ev, k);
  // 性別で決まる進化先（evolution.json の sex。エルレイドは ♂ だけ）：性別が分かっていて違う個体には出さない。分からない個体は今までどおり出す（2026-12-04 backlog 21）
  const reach = all.filter((x) => !ev[x].sex || !p.gender || ev[x].sex === p.gender);
  const ja = (x) => spk()[x]?.name_ja;
  return { finals: reach.filter((x) => !nexts(x).length).map(ja).filter(Boolean), mids: reach.filter((x) => nexts(x).length).map(ja).filter(Boolean), known: true };
}
// 育成計画の進化の選び肢。値は進化先の種族（日本語名）で、今の種族が「進化させない」。既定は、最終進化が 1 つならそれ、複数（イーブイなど）なら進化させない
function growthEvo(p) {
  const r = evoReach(p);
  if (!r.finals.length) return { opts: null, def: p.species_ja, text: r.known ? `${p.species_ja}（最終進化）` : `${p.species_ja}（進化しない）`, val: p.species_ja };
  return { opts: [[p.species_ja, "なし"], ...r.finals.map((x) => [x, x]), ...r.mids.map((x) => [x, x])], def: r.finals.length === 1 ? r.finals[0] : p.species_ja };
}

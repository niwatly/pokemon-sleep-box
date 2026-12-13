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

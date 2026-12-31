// UC1: 個体のおてつだい産出量。calc/py/uc1_engine.py を移したもの
//
// - 非睡眠はげんき常に最大、睡眠は開始時のげんきから10分ごとに1減る
// - 各区間は所持数0・スキル待機なし・不発カウント0から始める
// - 状態（所持数・スキル待機・不発カウント・スキル発動回数）を確率付きで厳密に追う
// - 個体は解決層（resolver.js）を通して受け取る。データ（個体の DB、種族、進化）は引数 data = {db, species, evolution}
// - 回答は uc1Report() で、Python の uc1_report と一字一句同じ Markdown を作る
// - いいキャンプチケット: campTicket=true で おてつだいスピード1.2倍（時間は÷1.2）と最大所持数1.2倍（切り上げ）
// - おてつだいスピードダウン: speedDown=1.15 や 1.35 で おてつだい時間に掛ける（EX フィールドの合わないポケモンの仮定。速くなる側は扱わない）
// - おてつだいボーナス: helpBonus=チームのおてつだいボーナスの数（自分の分を含む）。1 つにつき おてつだいスピードのサブスキルと同じ軽減幅に 0.05 を足す（上限 0.35 は共通）。
//   0（既定）はステータス画面の値（自分の分も含めない）で、チーム編成画面の値は数を渡す
// - UC5 向けに、1時間あたりの食材の期待値を ingredientsPerHour() で返す
//
// Python と合わせるための書き方:
// - 状態の辞書（タプルのキー）は Map（文字列のキー）にし、挿入順で回す（浮動小数の和の順を保つ）
// - sum() は pySum（Python 3.12+ の補正つきの和）、round() は pyRound、書式は pyFixed / pyG（偶数への丸め）
// - derived() と simulate() が返す値のキーは Python と同じ（snake_case）
import { resolve } from "./resolver.js";
import {
  ValueError, NotImplementedError, get, item, at, pyRound, pySum, pyFixed, pyG, pyIntComma, divmod, cmpStr,
} from "./py.js";

export const ENERGY_MAX_FACTOR = 0.45; // げんき80超のおてつだい時間倍率（げんき常に最大）
export const CAMP_SPEED = 1.2; // いいキャンプチケットのおてつだいスピード倍率。時間はこれで割る

// 食材の正式名称（spec/ingredients.md）
export const INGREDIENT_JA = {
  leek: "ふといながねぎ", mushroom: "あじわいキノコ", egg: "とくせんエッグ", potato: "ほっこりポテト",
  apple: "とくせんリンゴ", herb: "げきからハーブ", sausage: "マメミート", milk: "モーモーミルク",
  honey: "あまいミツ", oil: "ピュアなオイル", ginger: "あったかジンジャー", tomato: "あんみんトマト",
  cacao: "リラックスカカオ", tail: "おいしいシッポ", soy: "ワカクサ大豆", corn: "ワカクサコーン",
  coffee: "めざましコーヒー", pumpkin: "ずっしりカボチャ", avocado: "つやつやアボカド", nuts: "ひとくちナッツ",
};

// せいかく: [おてつだい時間倍率, 食材確率倍率, スキル確率倍率]。RaenonX「せいかく」(R1)
export const NATURES = {
  "さみしがり": [0.9, 1, 1], "いじっぱり": [0.9, 0.8, 1], "やんちゃ": [0.9, 1, 0.8], "ゆうかん": [0.9, 1, 1],
  "ずぶとい": [1.075, 1, 1], "わんぱく": [1, 0.8, 1], "のうてんき": [1, 1, 0.8], "のんき": [1, 1, 1],
  "ひかえめ": [1.075, 1.2, 1], "おっとり": [1, 1.2, 1], "うっかりや": [1, 1.2, 0.8], "れいせい": [1, 1.2, 1],
  "おだやか": [1.075, 1, 1.2], "おとなしい": [1, 1, 1.2], "しんちょう": [1, 0.8, 1.2], "なまいき": [1, 1, 1.2],
  "おくびょう": [1.075, 1, 1], "せっかち": [1, 1, 1], "ようき": [1, 0.8, 1], "むじゃき": [1, 1, 0.8],
  "てれや": [1, 1, 1], "がんばりや": [1, 1, 1], "すなお": [1, 1, 1], "きまぐれ": [1, 1, 1], "まじめ": [1, 1, 1],
  "無補正": [1, 1, 1], // 補正なしのせいかく（種類不明）
};

export const SUBSKILL_SPEED = { "おてつだいスピードS": 0.07, "おてつだいスピードM": 0.14 };
export const HELP_BONUS_SPEED = 0.05; // おてつだいボーナス 1 つの軽減幅（チーム全体に効く）
export const HELP_BONUS_MAX = 5; // チームは 5 体で、同じサブスキルは 1 体に 1 つ
export const SUBSKILL_ING = { "食材確率アップS": 1, "食材確率アップM": 2 }; // 単位×0.18
export const SUBSKILL_SKILL = { "スキル確率アップS": 1, "スキル確率アップM": 2 }; // 単位×0.18
export const SUBSKILL_CARRY = { "最大所持数アップS": 1, "最大所持数アップM": 2, "最大所持数アップL": 3 }; // 単位×6

// メインスキル: [種類, Lv別の値]。種類: ing=ランダム食材, berry=自分のきのみ
export const MAIN_SKILLS = {
  "食材ゲットS": ["ing", [6, 8, 11, 14, 17, 21, 24]],
  "ビルドアップ（料理アシストS）": ["ing", [6, 8, 11, 14, 17, 21, 24]],
  "プレゼント（食材ゲットS）": ["ing", [4, 6, 8, 10, 12, 15, 17]],
  "きのみバースト": ["berry", [11, 14, 21, 24, 27, 30]],
  "りゅうせいぐん（きのみバースト）": ["berry", [12, 21, 29, 38, 43, 48]], // 同タイプ1種族のみ
  "ばけのかわ（きのみバースト）": ["berry", [8, 10, 15, 17, 19, 21]], // 。大成功は SKILL_GREAT
  "みかづきのいのり（げんきオールS）": ["berry", [5, 9, 13, 17, 21, 25]], // 同タイプ1種族のみ
  // 。出す量は合計個数の期待値だけ（種類は扱わない）
  "食材セレクトS": ["ing", [5, 6, 8, 11, 13, 16, 18]],
  "きょううん（食材セレクトS）": ["ing", [5, 6, 8, 11, 13, 16, 18]],
  "かいりきバサミ（食材セレクトS）": ["ing", [5, 6, 8, 11, 13, 16, 18]],
  "プラス（食材ゲットS）": ["ing", [5, 7, 9, 11, 13, 16, 18]],
};
// 1 回あたりの個数に掛ける期待値の係数（N1 src/util/MainSkill.ts の superLuckIngRate・hyperCutterSuccess）
export const SKILL_ING_FACTOR = {
  "きょううん（食材セレクトS）": 0.86,
  "かいりきバサミ（食材セレクトS）": 1 + 0.1668,
};
// 大成功のあるスキル：
//  rate：発動ごとの大成功の確率、mult：大成功のときの量の倍率。大成功は次の睡眠リサーチまで起きない＝1 日に 1 回まで。
//  ばけのかわ：0.185（RaenonX の実測 7932 回）、3 倍（自分の分もチーム分も）。
//  1 日の発動回数 k のとき、大成功の上乗せは (mult - 1)·B·(1 - (1 - rate)^k)（B は 1 回の量）。発動ごとに rate·(mult - 1) を掛けると 1 日の上限の分だけ多く出る。
//  simulate は berry_from_skill を大成功なしの量（回数 × B）のままにし、上乗せは skill_great（その時間帯の P(1 回以上大成功)）として返す。足すのは greatBerry
export const SKILL_GREAT = { "ばけのかわ（きのみバースト）": { rate: 0.185, mult: 3 } };
/** スキル名（表記ゆれは吸収）の大成功の決まり { rate, mult }。無ければ null */
export const skillGreat = (name) => SKILL_GREAT[normParen(String(name ?? "").replaceAll(" ", ""))] ?? null;
/** 発動回数の分布 {回数: 確率}（または平均の回数）から、1 回以上大成功する確率。
 *  分布なら Σ_k P(k)·(1 - (1 - rate)^k)（正確）。平均 n だけなら 1 - (1 - rate)^n（近似。Jensen の不等式で正確な値より少し大きい） */
export function greatProb(distOrMean, rate) {
  const q = 1 - rate;
  if (distOrMean == null) return 0;
  if (typeof distOrMean === "number") return 1 - q ** distOrMean;
  return pySum(Object.entries(distOrMean).map(([k, p]) => p * (1 - q ** Number(k))));
}
/** 大成功の上乗せのきのみ { day, aw, sl }（起床中 a と睡眠中 z の simulate の結果から。どちらかは null か skill_great の無い結果でよい）。
 *  1 日は、2 つの時間帯の発動が独立（どちらも区間の始めから計算する）なので P(1 日に 1 回以上) = 1 - (1 - Pa)(1 - Pz)。
 *  分布があれば、1 日の回数の分布（2 つの畳み込み）で Σ_k P(k)·(1 - q^k) とした値と同じ（test/disguise.test.mjs）。
 *  時間帯ごとの分は、1 日の上乗せを、時間帯だけで見た確率 Pa、Pz の比で割る（どちらの時間帯の発動が先に大成功を使うかの順番を出典で確かめられないため。
 *  aw + sl = day で、どちらもその時間帯だけで式を使った値 (mult - 1)·B·P を超えない） */
export function greatBerry(a, z) {
  const ga = a?.skill_great, gz = z?.skill_great, extra = ga?.extra ?? gz?.extra ?? 0;
  const pa = ga?.p ?? 0, pz = gz?.p ?? 0;
  if (!extra || pa + pz <= 0) return { day: 0, aw: 0, sl: 0 };
  const day = extra * (1 - (1 - pa) * (1 - pz));
  return { day, aw: day * pa / (pa + pz), sl: day * pz / (pa + pz) };
}
// 注記に添える、産出の数え方の補足
export const SKILL_NOTES = {
  "食材セレクトS": "食材セレクトSで得る食材は合計個数の期待値（候補の種類は扱わない）",
  "きょううん（食材セレクトS）": "きょううんで得る食材は、食材が出る確率0.86を掛けた合計個数の期待値（ゆめのかけらは含めない）",
  "かいりきバサミ（食材セレクトS）": "かいりきバサミで得る食材は、追加の成功率0.1668を含めた合計個数の期待値",
  "プラス（食材ゲットS）": "プラスで得る食材は基本の個数だけ（チームの条件で増える追加分は含めない）",
};
export const NO_OUTPUT_SKILLS = [
  "げんきオールS", "げんきチャージS", "げんきエールS", "つきのひかり（げんきチャージS）",
  "エナジーチャージS", "エナジーチャージM", "ゆめのかけらゲットS", "料理パワーアップS", "料理チャンスS",
  "おてつだいサポートS", "おてつだいカバーS", "おてつだいブースト", "ゆびをふる", "へんしん（スキルコピー）", "ものまね（スキルコピー）",
  "きのみゾーン", "マジカルフレイム（料理アドバンスS）", // 鍋の容量と料理の大成功の確率を上げる（自分の産出には入らない）
];

// オールマイティー（ミュウ）: 指しているスキルごとの基礎スキル確率（%）。RaenonX
export const VERSATILE_SKILL_RATE = {
  "エナジーチャージS": 6.4, "げんきチャージS": 6.4, "げんきエールS": 4.39, "エナジーチャージM": 4.0,
  "ゆめのかけらゲットS": 4.0, "おてつだいサポートS": 4.0, "食材ゲットS": 4.0, "料理パワーアップS": 4.0,
  "ゆびをふる": 4.0, "料理チャンスS": 4.0, "げんきオールS": 3.37, "きのみバースト": 2.84,
};

const normParen = (s) => s.replaceAll("(", "（").replaceAll(")", "）");
const sortedStrs = (it) => [...new Set(it)].sort(cmpStr);

/** オールマイティーが指しているスキル名（versatile_target）。versatile_skill を優先し、なければ表示名の括弧内 */
export function versatileTarget(mainSkill) {
  const name = mainSkill.name;
  if (!name.startsWith("オールマイティー")) return null;
  if (get(mainSkill, "versatile_skill")) return mainSkill.versatile_skill;
  const norm = normParen(name);
  if (norm.includes("（")) {
    const j = norm.lastIndexOf("）");
    if (j < 0) throw new ValueError("substring not found");
    return norm.slice(norm.indexOf("（") + 1, j);
  }
  return "ゆびをふる";
}

export function ribbonStage(minutes) {
  const h = minutes / 60;
  return h >= 2000 ? 4 : h >= 1000 ? 3 : h >= 500 ? 2 : h >= 200 ? 1 : 0;
}

export class Individual {
  constructor(species_key, level, nature, subskills, ingredients, main_skill, sleep_together_minutes,
    base = null, camp_ticket = false, pair = false) {
    this.species_key = species_key;
    this.level = level;
    this.nature = nature;
    this.subskills = subskills; // [{unlock_level, name}]
    this.ingredients = ingredients; // [{slot_level, key, count}]
    this.main_skill = main_skill;
    this.sleep_together_minutes = sleep_together_minutes;
    this.base = base; // species.json の種族の行
    this.camp_ticket = camp_ticket; // いいキャンプチケットを使っているか
    this.pair = pair; // チームの条件：ラティオスとラティアスを一緒に編成するか（下の TEAM_BOX）
    this.speed_down = 1; // おてつだいスピードダウン（おてつだい時間に掛ける。1 はなし）
    this.help_bonus = 0; // チームのおてつだいボーナスの数（自分の分を含む。0 はステータス画面の値）
  }

  get activeSubskills() {
    return this.subskills.filter((s) => s.name && this.level >= s.unlock_level).map((s) => s.name);
  }

  derived() {
    const b = this.base;
    const [natTime, natIng, natSkill] = item(NATURES, this.nature);
    const subs = this.activeSubskills;
    const speeds = subs.map((s) => get(SUBSKILL_SPEED, s, 0));
    if (this.help_bonus) speeds.push(HELP_BONUS_SPEED * this.help_bonus); // 0 のときは足さない（Python の版と同じ値のまま）
    const speedCut = Math.min(0.35, pySum(speeds));
    const rib = ribbonStage(this.sleep_together_minutes);
    const left = b.evolutionLeft;
    let ribCut = 0.0;
    if (left > 0) {
      if (rib >= 4) ribCut = item({ 2: 0.25, 1: 0.12 }, left);
      else if (rib >= 2) ribCut = item({ 2: 0.11, 1: 0.05 }, left);
    }
    const levelF = 1 - (this.level - 1) * 0.002;
    // 表示おてつだい時間: 補正倍率を小数第4位で切り捨ててから基準時間に掛け、秒を切り捨てる（N1と同じ）
    const mult = Math.floor(levelF * natTime * (1 - speedCut) * (1 - ribCut) * 10000 + 1e-6) / 10000;
    const disp = Math.floor(b.frequency * mult + 1e-9);
    const ingUnits = pySum(subs.map((s) => get(SUBSKILL_ING, s, 0)));
    const skillUnits = pySum(subs.map((s) => get(SUBSKILL_SKILL, s, 0)));
    const ingRate = b.ingRate / 100 * natIng * (1 + 0.18 * ingUnits);
    let baseSkill = b.skillRate;
    const vt = versatileTarget(this.main_skill);
    if (vt !== null) baseSkill = item(VERSATILE_SKILL_RATE, vt); // オールマイティーは指しているスキルの基礎確率
    const skillRate = baseSkill / 100 * natSkill * (1 + 0.18 * skillUnits);
    let carry = (b.carryLimit + 5 * Math.max(0, b.evolutionCount) + [0, 1, 3, 6, 8][rib]
      + 6 * pySum(subs.map((s) => get(SUBSKILL_CARRY, s, 0))));
    const carryDisplay = carry;
    // いいキャンプチケット: 間隔は表示値÷1.2、最大所持数は1.2倍を切り上げ（整数で計算する。-(-carry*12//10)）
    let helpSec = this.camp_ticket ? disp / CAMP_SPEED : disp;
    if (this.speed_down !== 1) helpSec *= this.speed_down; // 1 のときは掛けない（Python の版と同じ値のまま）
    if (this.camp_ticket) {
      const n = carry * 12;
      carry = (n - (n % 10)) / 10 + (n % 10 ? 1 : 0);
    }
    const berryCount = (["Berries", "All"].includes(b.specialty) ? 2 : 1) + (subs.includes("きのみの数S") ? 1 : 0);
    const slots = this.ingredients.filter((i) => i.key && this.level >= i.slot_level).map((i) => [i.key, i.count]);
    const isSkillType = ["Skills", "All"].includes(b.specialty);
    // 天井：この回数だけ続けて外れると、次の抽選で必ず当たる。必ず当たるのは、きのみ・食材とくいが 78 回目、スキル・オールとくいが 142000 ÷ 基準の時間（切り上げ）回目
    const pity = (isSkillType ? Math.ceil(142000 / b.frequency) : 78) - 1;
    const stockCap = isSkillType ? 2 : 1;
    return {
      display_sec: disp, help_sec: helpSec, interval_sec: helpSec * ENERGY_MAX_FACTOR, ing_rate: ingRate,
      skill_rate: skillRate, carry, carry_display: carryDisplay, berry_count: berryCount,
      slots, pity, stock_cap: stockCap, ribbon_stage: rib, camp_ticket: this.camp_ticket,
    };
  }
}

/** げんきの区分によるおてつだい時間の倍率（energy_factor） */
export function energyFactor(energy) {
  if (energy > 80) return 0.45;
  if (energy > 60) return 0.52;
  if (energy > 40) return 0.58;
  if (energy > 1) return 0.66;
  return 1.0;
}

/** 区間内に完了するおてつだいの [開始時刻, 完了時刻, 開始時のげんき] の一覧（help_times。秒、区間の開始から）。
 *  非睡眠: げんき常に最大（倍率0.45。げんきは null）。
 *  睡眠: 開始時のげんきから、睡眠開始のちょうど10分後から10分ごとに1ずつ減る（下限0） */
export function helpTimes(d, mode, durationSec, sleepStartEnergy = 100.0) {
  const disp = d.help_sec;
  const out = [];
  let t = 0.0;
  for (;;) {
    const e = mode === "sleep" ? Math.max(0.0, sleepStartEnergy - Math.floor(t / 600 + 1e-9)) : null;
    const f = e === null ? ENERGY_MAX_FACTOR : energyFactor(e);
    const end = t + disp * f;
    if (end > durationSec + 1e-6) break;
    out.push([t, end, e]);
    t = end;
  }
  return out;
}

// チームの編成の条件（JS だけ。calc/py には無い）。pair：ラティオスとラティアスを一緒に編成する。
//  条件は引数で渡す（skillItems の { pair }、loadIndividual の pair、Individual の pair、uc5data.js の buildDS の pair）。既定は false で、基準値（test/calc/）はこちら。
//  ボックスのページ、build の食材活用の写し、チャット（scripts/pokesleep.mjs）は TEAM_BOX を渡す。
//  書き換えられる global（TEAM.pair）をやめた：ページだけ true にしていて、build の写しとページが作り直す写しで値が違った
export const TEAM_BOX = Object.freeze({ pair: true });
// pair のときのスキル 1 回の量。りゅうせいぐん：チームのドラゴンタイプがラティオスとラティアスの 2 種族（n=2）に、ラティアスがいるときの自分の分の加算（Lv1〜6 で +2、+4、+6、+8、+9、+10）
//  を足した数。出典：nitoyon の計算機 src/util/MainSkill.ts の getDracoMeteorBerryCount
export const PAIR_SKILLS = { "りゅうせいぐん（きのみバースト）": [16, 28, 35, 47, 53, 60] };
/** スキル1回あたり [種類, 個数]（skill_items）。発動回数のみのスキルは [null, 0] */
export function skillItems(name, level, { pair = false } = {}) {
  // 表記ゆれを吸収する（半角括弧・スペース）
  const normName = normParen(name.replaceAll(" ", ""));
  if (Object.hasOwn(MAIN_SKILLS, normName)) name = normName;
  if (Object.hasOwn(MAIN_SKILLS, name)) {
    const [kind, vals0] = MAIN_SKILLS[name], vals = pair && Object.hasOwn(PAIR_SKILLS, name) ? PAIR_SKILLS[name] : vals0;
    if (level == null) {
      throw new ValueError(`メインスキル（${name}）のLvが未登録。食材・きのみの量に効くので、Lvを確認してから計算する`);
    }
    return [kind, at(vals, level - 1) * get(SKILL_ING_FACTOR, name, 1)];
  }
  if (name.startsWith("オールマイティー")) {
    // 指しているスキルとして効果を計算する
    const target = versatileTarget({ name });
    if (Object.hasOwn(MAIN_SKILLS, target)) {
      const [kind, vals] = MAIN_SKILLS[target];
      if (level == null) throw new ValueError(`オールマイティー（${target}）のLvが未登録。Lvを確認してから計算する`);
      // 指している効果の最大Lvを超える分は、その最大Lvの効果量で打ち切る
      return [kind, at(vals, Math.min(level, vals.length) - 1)];
    }
    if (NO_OUTPUT_SKILLS.includes(target)) return [null, 0];
    throw new NotImplementedError(`オールマイティーの対象スキル未対応: ${target}`);
  }
  if (NO_OUTPUT_SKILLS.includes(name) || NO_OUTPUT_SKILLS.includes(normName)) return [null, 0];
  // 派生スキル「〇〇（元のスキル）」: 元のスキルが産出なしなら発動回数のみ
  const norm = normParen(name).replaceAll(" ", "");
  if (norm.includes("（") && norm.endsWith("）")) {
    const parent = norm.slice(norm.indexOf("（") + 1, -1);
    const head = norm.slice(0, norm.indexOf("（"));
    if (NO_OUTPUT_SKILLS.includes(parent)) return [null, 0];
    if (NO_OUTPUT_SKILLS.includes(head)) return [null, 0];
  }
  throw new NotImplementedError(`メインスキル未対応: ${name}`);
}

// defaultdict(float) を Map で（挿入順を保つ）
function addTo(m, key, v) {
  m.set(key, (m.has(key) ? m.get(key) : 0.0) + v);
}
// 状態（タプル）を数のキーにした Map に足す。値は [タプル, 確率]。Map は挿入順で回る（Python の dict と同じ）。
// キーは各要素を 12 ビットずつ並べた数（要素は 0 以上 4096 未満の整数。所持数・待機・不発カウント・発動回数）
function stateKey(tup) {
  let k = 0;
  for (const x of tup) k = k * 4096 + x;
  return k;
}
function addState(m, tup, pr) {
  const k = stateKey(tup);
  const cur = m.get(k);
  if (cur) cur[1] += pr;
  else m.set(k, [tup, 0.0 + pr]);
}
// simulate の 4 要素の状態（配列を作らずに足す）
function addState4(m, inv, pend, pit, cnt, pr) {
  const k = ((inv * 4096 + pend) * 4096 + pit) * 4096 + cnt;
  const cur = m.get(k);
  if (cur) cur[1] += pr;
  else m.set(k, [[inv, pend, pit, cnt], 0.0 + pr]);
}
// 整数をキーにした分布を、キーの昇順の object にする（dict(sorted(...))）
function sortedDist(m) {
  const out = {};
  for (const k of [...m.keys()].sort((a, b) => a - b)) out[k] = m.get(k);
  return out;
}

/** mode: 'awake' or 'sleep'（simulate）。tapIntervalSec: 非睡眠の回収間隔（null なら毎回すぐ回収）。
 *  sleepStartEnergy: 睡眠開始時のげんき（睡眠のみ。既定100）
 *  dist: false なら、スキルの回数の分布（skill_dist）を出さず、平均（skill_count）だけを出す。
 *   発動した回数（状態の cnt）を状態に持たず、確率 × 発動した数を 1 つの合計に足す。cnt は先の分かれ方（満杯、ストック、天井）に効かないので、
 *   ほかの出力は同じ。起床中（毎回すぐ回収）は状態が cnt で分かれなくなり、状態の数が h の 2 乗から 1 次に減る（比較の面と食材活用が使う）。
 *   state_peak：おてつだい 1 回の後の状態の数の最大（重さの目安。test/simulate-mean.test.mjs） */
// sneaky：常時いつのまに育成（所持枠がいつも満杯。おてつだいは毎回いつのまに育成で、きのみだけを持ち、スキルの抽選も無い。起床中も回収しない）。
//  ボックスのシミュレーションの「環境・イベント」。JS だけ（calc/py には無い。既定の false は前と同じ）
export function simulate(ind, mode, durationSec, tapIntervalSec = null, sleepStartEnergy = 100.0, { dist = true, sneaky = false } = {}) {
  const d = ind.derived();
  const interval = d.interval_sec;
  const times = helpTimes(d, mode, durationSec, sleepStartEnergy);
  const nHelps = times.length;
  const carry = d.carry, K = d.pity, cap = d.stock_cap;
  const pIng = d.ing_rate, pSkill = d.skill_rate;
  const slots = d.slots;
  const vt = versatileTarget(ind.main_skill);
  const skName = vt ? `オールマイティー（${vt}）` : ind.main_skill.name;
  const [skKind, skCount] = skillItems(skName, item(ind.main_skill, "level"), { pair: !!ind.pair });
  const FULL = carry; // inv==carry を満杯（以上）として扱う

  // 状態: [inv, pending, pity, skill_count] -> 確率
  let state = new Map([[0, [[sneaky ? FULL : 0, 0, 0, 0], 1.0]]]);
  let skillMean = 0.0, statePeak = 1; // dist: false のときの発動の回数の合計（確率 × 発動した数）と、状態の数の最大
  // 期待値の累計（Python の exp = defaultdict(float)。0 から足すので、項目を先に 0 で置いても値は同じ）
  const exp = { normal_helps: 0.0, berry_helps: 0.0, ing_helps: 0.0, sneaky_helps: 0.0, berry_from_help: 0.0,
    berry_from_skill: 0.0, ing_from_skill_total: 0.0 };
  const ingFromHelp = {}, ingOverflow = {}; // exp["ing_from_help:" + key]、exp["ing_overflow:" + key]
  for (const [key] of slots) ingFromHelp[key] = ingOverflow[key] = 0.0;
  // 持ってくるもの（Python はおてつだいごとに作り直すが、中身は同じ）
  const outcomes = [[1 - pIng, "berry", d.berry_count]];
  for (const [key, c] of slots) outcomes.push([pIng / slots.length, key, c]);
  const fullCdf = []; // n回目のおてつだい後に満杯である確率（睡眠用）
  const fullAfter = []; // n回目のおてつだい直後に満杯である確率（回収前）

  const addItems = (inv, n) => Math.min(FULL, inv + n);
  function fire(pr, pend) {
    // 待機中のスキルが発動。得たきのみ・食材はその場で回収（所持枠は使わない）
    if (pend === 0) return;
    if (skKind === "berry") exp.berry_from_skill += pr * pend * skCount;
    else if (skKind === "ing") exp.ing_from_skill_total += pr * pend * skCount;
  }

  for (let h = 1; h <= nHelps; h++) {
    const t = times[h - 1][1];
    const tPrev = times[h - 1][0];
    const nw = new Map();
    let reset = false;
    if (mode === "awake") {
      if (sneaky) reset = false; // 常時いつのまに育成：回収しない
      else if (tapIntervalSec == null) reset = true;
      else reset = Math.floor(t / tapIntervalSec + 1e-9) > Math.floor(tPrev / tapIntervalSec + 1e-9);
    }
    for (const [[inv0, pend0, pit, cnt0], pr] of state.values()) {
      let inv = inv0, pend = pend0, cnt = cnt0;
      if (pr === 0) continue;
      if (reset) {
        inv = 0;
        fire(pr, pend);
        if (dist) cnt += pend;
        else skillMean += pr * pend;
        pend = 0;
      }
      if (inv >= FULL) { // いつのまに育成（スキル判定なし）
        exp.sneaky_helps += pr;
        exp.berry_from_help += pr * d.berry_count;
        addState4(nw, inv, pend, pit, cnt, pr);
        continue;
      }
      exp.normal_helps += pr;
      for (const [pO, key, c] of outcomes) {
        if (pO === 0) continue;
        const q = pr * pO;
        let inv2;
        if (key === "berry") {
          exp.berry_helps += q;
          exp.berry_from_help += q * c;
          inv2 = addItems(inv, c);
        } else {
          exp.ing_helps += q;
          const got = Math.min(c, FULL - inv);
          ingFromHelp[key] += q * got;
          ingOverflow[key] += q * (c - got);
          inv2 = addItems(inv, got);
        }
        // スキル抽選（待機が上限なら抽選なし）
        if (pend >= cap) {
          addState4(nw, inv2, pend, pit, cnt, q);
          continue;
        }
        const pWin = pit >= K ? 1.0 : pSkill;
        if (pWin > 0) addState4(nw, inv2, pend + 1, 0, cnt, q * pWin);
        if (pWin < 1) addState4(nw, inv2, pend, pit + 1, cnt, q * (1 - pWin));
      }
    }
    state = nw;
    if (state.size > statePeak) statePeak = state.size;
    fullAfter.push(pySum([...state.values()].filter(([[inv]]) => inv >= FULL).map(([, pr]) => pr)));
    if (mode === "sleep") fullCdf.push(fullAfter[fullAfter.length - 1]);
  }

  // 区間の終わり: 待機中のスキルが発動
  const skillDistM = new Map();
  for (const [[, pend, , cnt], pr] of state.values()) {
    if (dist) addTo(skillDistM, cnt + pend, pr);
    else skillMean += pr * pend;
    fire(pr, pend);
  }
  const skillDist = sortedDist(skillDistM);
  const great = skKind === "berry" ? skillGreat(skName) : null;

  const ingTypes = sortedStrs(slots.map(([k]) => k));
  const out = {
    mode,
    duration_min: durationSec / 60,
    tap_interval_min: tapIntervalSec == null ? null : tapIntervalSec / 60,
    display_helping_sec: d.display_sec,
    interval_sec: mode === "awake" ? interval : null,
    help_times: times,
    sleep_start_energy: mode === "sleep" ? sleepStartEnergy : null,
    helps: nHelps,
    normal_helps: exp.normal_helps,
    berry_helps: exp.berry_helps,
    ing_helps: exp.ing_helps,
    sneaky_helps: exp.sneaky_helps,
    skill_count: dist ? pySum(Object.entries(skillDist).map(([k, v]) => Number(k) * v)) : skillMean,
    skill_dist: dist ? skillDist : null,
    state_peak: statePeak,
    berry_from_help: exp.berry_from_help,
    berry_from_skill: exp.berry_from_skill, // 大成功の上乗せは含めない（skill_great と greatBerry）
    // 大成功のあるスキル（SKILL_GREAT）だけ：extra は大成功 1 回の上乗せ（(mult - 1)·B）、p はこの時間帯に 1 回以上大成功する確率（dist: false は平均の回数からの近似）
    skill_great: great ? { rate: great.rate, mult: great.mult, extra: (great.mult - 1) * skCount,
      p: greatProb(dist ? skillDist : skillMean, great.rate), approx: !dist } : null,
    ing_from_help: Object.fromEntries(ingTypes.map((k) => [k, ingFromHelp[k]])),
    ing_overflow: Object.fromEntries(ingTypes.map((k) => [k, ingOverflow[k]])),
    ing_from_skill_total: exp.ing_from_skill_total,
    derived: d,
  };
  // 時間で見た内訳: 満杯の状態でいる時間＝いつのまに育成の時間
  //  sneaky は区間の始まり（0 秒）から終わりまで満杯（起床中も回収しない）なので、区間全体
  let sneakyTime = sneaky ? durationSec : 0.0;
  if (!sneaky) times.forEach(([, t1], h) => {
    let nxt = h + 1 < nHelps ? times[h + 1][1] : durationSec;
    if (mode === "awake" && tapIntervalSec != null) {
      nxt = Math.min(nxt, (Math.floor(t1 / tapIntervalSec + 1e-9) + 1) * tapIntervalSec);
    } else if (mode === "awake") {
      nxt = t1; // 常時回収は満杯にならない
    }
    sneakyTime += fullAfter[h] * Math.max(0.0, nxt - t1);
  });
  out.sneaky_time_sec = sneakyTime;
  // いつのまに育成による食材ロス: いつのまに育成の回数の期待値 × 1回あたりの食材の期待値
  out.ing_sneaky_loss = Object.fromEntries(ingTypes.map((k) => [k,
    exp.sneaky_helps * pySum(slots.filter(([kk]) => kk === k).map(([, c]) => pIng / slots.length * c))]));
  out.normal_time_sec = durationSec - sneakyTime;
  if (mode === "sleep") {
    out.full_cdf_by_help = fullCdf;
    // 満杯になる時刻の期待値（区間内に満杯になる場合の条件付き期待値）と、区間内に満杯になる確率
    const pFull = fullCdf.length ? fullCdf[fullCdf.length - 1] : 0.0;
    let eT = 0.0, prev = 0.0;
    fullCdf.forEach((c, k) => {
      eT += (c - prev) * times[k][1];
      prev = c;
    });
    out.full_prob = sneaky ? 1.0 : pFull;
    out.full_time_expected_sec = sneaky ? 0.0 : pFull > 0 ? eT / pFull : null; // sneaky は始めから満杯
  }
  return out;
}

/** 睡眠中（durationSec 秒、げんき startEnergy から。1 度も回収しない）のおてつだいの期待値。simulate（dist: false）と同じ名前の項目で返す。
 *  前提：所持数は、おてつだい 1 回の平均の個数ずつ、一定のペースで増える（夜ごとのばらつきは追わない）。満杯の後はきのみだけを持ち、スキルの抽選は無い。
 *   スキルの発動は、満杯までのおてつだいで当たった回数を待機の上限で打ち切った平均。天井は数えない
 *  おてつだいの面、レギュラー選抜、順位（calc/js/rating.js）、チャットの回答が使う。回数ごとの確率が要る確率分布の面だけは simulate を使う
 *  full_sec：満杯になる（いつのまに育成になる）時刻（秒、眠ってから。区間の中で満杯にならなければ null） */
export function sleepMean(ind, durationSec, startEnergy = 100.0, { sneaky = false } = {}) {
  const d = ind.derived(), times = helpTimes(d, "sleep", durationSec, startEnergy), n = times.length;
  const vt = versatileTarget(ind.main_skill), name = vt ? `オールマイティー（${vt}）` : ind.main_skill.name;
  const [kind, count] = skillItems(name, item(ind.main_skill, "level"), { pair: !!ind.pair });
  const pI = d.ing_rate, pS = d.skill_rate, FULL = d.carry, bc = d.berry_count, ns = d.slots.length;
  // おてつだい 1 回で増える所持数の平均（m1）と 2 乗の平均（m2）
  let m1 = (1 - pI) * bc, m2 = (1 - pI) * bc * bc;
  for (const [, c] of d.slots) { const x = Math.min(c, FULL); m1 += pI / ns * x; m2 += pI / ns * x * x; }
  // 満杯までのおてつだいの回数（端数も持つ）。所持数は 1 回の個数の公約数 g の倍数にしかならないので、上限 FULL 以上の最小の倍数 lim に届くまでを数える。
  //  最後の 1 回は lim からはみ出すので、はみ出しの平均（(m2/m1 − g)/2 個）を足して割る
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const g = (pI > 0 ? d.slots : []).reduce((a, [, c]) => gcd(a, Math.min(c, FULL)), bc) || 1, lim = Math.ceil(FULL / g) * g;
  const top = lim + (m1 > 0 ? (m2 / m1 - g) / 2 : 0), need = sneaky ? 0 : m1 > 0 ? top / m1 : Infinity, k = Math.min(n, need);
  // 食材は、上限からはみ出した分を持てないので、その平均を 1 回ごとに均して引く
  const ing = {}; for (const [key] of d.slots) ing[key] = 0;
  for (const [key, c] of d.slots) { const x = Math.min(c, FULL); ing[key] += k * pI / ns * x * (1 - (lim - FULL + (x - g) / 2) / top); }
  // h 回の抽選で当たった回数が j 回以上の確率（二項分布）を、待機の上限まで足す。端数の回数は前後の整数の間を比例で取る
  const hits = (h) => {
    if (pS >= 1) return Math.min(h, d.stock_cap);
    let sum = 0, below = 0, t = (1 - pS) ** h;
    for (let j = 1; j <= d.stock_cap; j++) { below += t; sum += 1 - below; t *= (h - j + 1) / j * pS / (1 - pS); }
    return sum;
  };
  const kf = Math.floor(k), skill = kf === k ? hits(kf) : hits(kf) * (1 - k + kf) + hits(kf + 1) * (k - kf);
  const at = (i) => (i === 0 ? 0 : times[i - 1][1]); // at(i)：i 回目のおてつだいが終わる時刻
  const fullSec = sneaky ? 0 : need > n + 1e-9 ? null : k === kf ? at(kf) : at(kf) + (k - kf) * (at(kf + 1) - at(kf));
  const sneakyTime = fullSec == null ? 0 : durationSec - fullSec;
  const great = kind === "berry" ? skillGreat(name) : null;
  return {
    mode: "sleep", helps: n, normal_helps: k, sneaky_helps: n - k,
    berry_from_help: k * (1 - pI) * bc + (n - k) * bc, berry_from_skill: kind === "berry" ? skill * count : 0,
    ing_from_help: ing, ing_from_skill_total: kind === "ing" ? skill * count : 0, skill_count: skill,
    skill_great: great ? { rate: great.rate, mult: great.mult, extra: (great.mult - 1) * count, p: greatProb(skill, great.rate), approx: true } : null,
    full_sec: fullSec, sneaky_time_sec: sneakyTime, normal_time_sec: durationSec - sneakyTime,
  };
}

/** [Individual, Resolved] を返す（load_individual）。個体は解決層を通して受け取る。
 *  欠けている項目のうち、UC1が止めるのはせいかくだけ（メインスキルLvは効果量が要るときに skillItems で止める） */
// sleepMinutes: 一緒に眠った時間を仮定する（分）。null なら個体の今の値（未登録なら区分で代用した値）
// pair：チームの条件（上の TEAM_BOX）
// speedDown：おてつだいスピードダウン（おてつだい時間に掛ける。1 はなし。JS だけ）
// helpBonus：チームのおてつだいボーナスの数（自分の分を含む。0 はステータス画面の値。JS だけ）
export function loadIndividual(data, ref, { assumedLevel = null, evolveTo = null, campTicket = false, seeds = {}, sleepMinutes = null, nature = null, pair = false, speedDown = 1, helpBonus = 0 } = {}) {
  const r = resolve(data, ref, assumedLevel, evolveTo, seeds);
  if (sleepMinutes != null && sleepMinutes !== r.sleep_minutes) {
    r.sleep_minutes = sleepMinutes;
    r.assumptions = [...r.assumptions.filter((a) => a !== "一緒に眠った時間は今の値のまま"), `一緒に眠った時間${pyIntComma(Math.floor(sleepMinutes / 60))}時間`];
    r.virtual = true;
  }
  // nature：せいかくを仮定で替える
  //  mint_used：真っ白ミントを使った個体。せいかくの名前は元のまま持ち、計算はいつも補正なしのせいかく（まじめ）で
  if (!nature && r.record.mint_used) nature = "まじめ";
  const p = nature ? { ...r.record, nature } : r.record;
  if (!nature && r.missing.includes("nature")) {
    throw new ValueError(`${p.nickname || p.species_ja}のせいかくが未登録。せいかくを確認してから計算する（UC2）`);
  }
  const ind = new Individual(p.species_key, p.level, p.nature, p.subskills, p.ingredients,
    { ...p.main_skill }, r.sleep_minutes, r.base, campTicket, pair);
  ind.speed_down = speedDown;
  ind.help_bonus = helpBonus;
  return [ind, r];
}

/** おてつだいで持ってくる食材の個数の分布（ingredient_distribution。スキルで得る食材は含まない）。
 *  返り値: {per_kind: {食材: {個数: 確率}}, total: {個数: 確率}} */
export function ingredientDistribution(ind, mode, durationSec, tapIntervalSec = null, sleepStartEnergy = 100.0) {
  const d = ind.derived();
  const times = helpTimes(d, mode, durationSec, sleepStartEnergy);
  const FULL = d.carry;
  const pIng = d.ing_rate;
  const slots = d.slots;
  const outcomes = [[1 - pIng, null, d.berry_count], ...slots.map(([k, c]) => [pIng / slots.length, k, c])];

  const resets = times.map(([tPrev, t]) => {
    if (mode !== "awake") return false;
    if (tapIntervalSec == null) return true;
    return Math.floor(t / tapIntervalSec + 1e-9) > Math.floor(tPrev / tapIntervalSec + 1e-9);
  });

  function run(target) {
    // target: 食材キー、または null（すべての食材の合計）
    let state = new Map([[0, [[0, 0], 1.0]]]);
    for (const reset of resets) {
      const nw = new Map();
      for (const [[inv0, cnt], pr] of state.values()) {
        const inv = reset ? 0 : inv0;
        if (inv >= FULL) { // いつのまに育成（食材なし）
          addState(nw, [inv, cnt], pr);
          continue;
        }
        for (const [pO, key, c] of outcomes) {
          if (pO === 0) continue;
          if (key === null) {
            addState(nw, [Math.min(FULL, inv + c), cnt], pr * pO);
          } else {
            const got = Math.min(c, FULL - inv);
            const hit = target === null || key === target;
            addState(nw, [inv + got, cnt + (hit ? got : 0)], pr * pO);
          }
        }
      }
      state = nw;
    }
    const dist = new Map();
    for (const [[, cnt], pr] of state.values()) addTo(dist, cnt, pr);
    return sortedDist(dist);
  }

  const kinds = sortedStrs(slots.map(([k]) => k));
  return { per_kind: Object.fromEntries(kinds.map((k) => [k, run(k)])), total: run(null) };
}

/** 分布 {値: 確率} で、値が x 以上になる確率（prob_at_least） */
export function probAtLeast(dist, x) {
  return pySum(Object.entries(dist).filter(([v]) => Number(v) >= x).map(([, p]) => p));
}

/** 非睡眠（げんき常に最大）で、所持数の上限を考えないときの、1時間あたりに持ってくる食材の期待値（ingredients_per_hour）。
 *  {食材キー: 個数}。スキルで得る食材は含まない。いいキャンプチケットは derived() の間隔に入っている */
export function ingredientsPerHour(ind) {
  const d = ind.derived();
  const slots = d.slots;
  const perHelp = new Map();
  for (const [key, c] of slots) addTo(perHelp, key, d.ing_rate / slots.length * c);
  return Object.fromEntries([...perHelp].map(([k, v]) => [k, v / d.interval_sec * 3600]));
}

// ---------------------------------------------------------------------------
// 回答の作成（UC1の定義「出力」の形式）
// ---------------------------------------------------------------------------
export const DEFAULTS = { awake_min: 930, tap_min: null, sleep_min: 510, sleep_energy: 100.0 }; // 非睡眠は常時回収

export function _hm(sec) {
  const m = pyRound(sec / 60);
  const [h, mm] = divmod(m, 60);
  if (h === 0) return `${mm}分`;
  return mm ? `${h}時間${mm}分` : `${h}時間`;
}

export function _ms(sec) {
  const [q, r] = divmod(sec, 60);
  return `${q}分${r}秒`;
}

export function _n(x, nd = 1) {
  return pyFixed(x, nd, true);
}

export function _pct(x) {
  return `${pyFixed(x * 100, 1)}%`;
}

/** UC1の回答（Markdown。uc1_report）。tapMin=null は常時回収。showAwakeSneaky=true で非睡眠のいつのまに育成関連の行も出す。
 *  assumedLevel・evolveTo: 解決層への仮定（想定Lv・進化先）。data = {db, species, evolution} */
export function uc1Report(data, ref, {
  awakeMin = DEFAULTS.awake_min, tapMin = DEFAULTS.tap_min, sleepMin = DEFAULTS.sleep_min,
  sleepEnergy = DEFAULTS.sleep_energy, showAwakeSneaky = false, assumedLevel = null, evolveTo = null,
  campTicket = false, pair = false,
} = {}) {
  const [ind, r] = loadIndividual(data, ref, { assumedLevel, evolveTo, campTicket, pair });
  const p = r.record;
  const d = ind.derived();
  const b = ind.base;
  const tapSec = tapMin == null ? null : tapMin * 60;
  const aw = simulate(ind, "awake", awakeMin * 60, tapSec);
  const sl = sleepMean(ind, sleepMin * 60, sleepEnergy);
  const vt = versatileTarget(ind.main_skill);
  const skillLabel = vt ? `オールマイティー：${vt}`
    : ind.main_skill.name.replaceAll(" (", "（").replaceAll("(", "（").replaceAll(")", "）");
  const ja = (k) => get(INGREDIENT_JA, k, k);
  const lines = [];

  // 1. Stats表（種族で決まる項目は省く）
  const name = p.nickname || get(p, "label") || p.species_ja;
  lines.push(`**${name}のStats**`);
  lines.push("");
  lines.push("| 項目 | 値 |");
  lines.push("|---|---|");
  // mint_used（真っ白ミントを使った個体）は、計算はせいかくの補正なし（loadIndividual）。名前だけ出すと補正が入った値と読めるので書き添える
  const mintTxt = p.mint_used ? "（真っ白ミント使用済み：補正なしで計算）" : "";
  lines.push(`| 種族・レベル・せいかく | ${p.species_ja} Lv${p.level}・${p.nature}${mintTxt} |`);
  if (campTicket) {
    lines.push(`| おてつだい時間 | ${_ms(d.display_sec)}（キャンチケ中の間隔 ${pyFixed(d.help_sec, 1)}秒） |`);
    lines.push(`| 最大所持数 | ${d.carry}（キャンチケ込み。表示値 ${d.carry_display}） |`);
  } else {
    lines.push(`| おてつだい時間 | ${_ms(d.display_sec)} |`);
    lines.push(`| 最大所持数 | ${d.carry} |`);
  }
  lines.push(`| きのみの数 | ${d.berry_count}個 |`);
  lines.push(`| 食材確率 | ${pyFixed(d.ing_rate * 100, 2)}% |`);
  lines.push(`| スキル確率 | ${pyFixed(d.skill_rate * 100, 2)}% |`);
  const slots = ind.ingredients.filter((i) => i.key && ind.level >= i.slot_level).map((i) => `${ja(i.key)}×${i.count}`);
  lines.push(`| 食材構成 | ${slots.join("／")} |`);
  const lv = get(ind.main_skill, "level", null);
  let lvTxt = lv ? `Lv${lv}` : "未登録";
  if (vt) lvTxt += `（オールマイティー：${vt}）`;
  lines.push(`| メインスキルLv | ${lvTxt} |`);
  lines.push(`| 有効なサブスキル | ${ind.activeSubskills.join("、") || "なし"} |`);
  const rib = d.ribbon_stage;
  let ribTxt;
  if (p.sleep_together_minutes != null) {
    ribTxt = rib ? `段階${rib}（一緒に眠った時間 ${pyIntComma(divmod(p.sleep_together_minutes, 60)[0])}時間）` : "なし";
  } else {
    const tier = get(p, "sleep_together_tier_hours") || 0;
    ribTxt = rib ? `段階${rib}（RaenonXの区分で${tier}時間以上）` : "なし（RaenonXの区分で200時間未満）";
  }
  lines.push(`| おやすみリボン | ${ribTxt} |`);
  let st = p.verified ? "確認済み（ゲーム画面）" : "未確認（RaenonXの登録値。古い可能性あり）";
  if (r.virtual) st = `仮定あり（注記を参照）。元のデータは${st}`;
  lines.push(`| データの状態 | ${st} |`);
  lines.push("");

  // 2. 条件
  const tapTxt = tapMin == null ? "常時回収" : `${_hm(tapMin * 60)}ごとに回収`;
  const ticketTxt = campTicket ? "・いいキャンプチケットあり" : "";
  lines.push(`**条件：** 非睡眠 ${_hm(awakeMin * 60)}・${tapTxt}／睡眠 ${_hm(sleepMin * 60)}・開始時のげんき${pyG(sleepEnergy)}${ticketTxt}`);
  lines.push("");

  // 3. 産出の表
  const isIngType = b.specialty === "Ingredients";
  lines.push("| 項目 | 非睡眠 | 睡眠 |");
  lines.push("|---|---|---|");
  const fullNote = sl.full_sec == null ? "（満杯にならない）" : "（＝満杯になるまで）";
  lines.push(`| 通常のおてつだいをする時間 | ${_hm(aw.normal_time_sec)} | ${_hm(sl.normal_time_sec)}${fullNote} |`);
  lines.push(`| いつのまに育成の時間 | ${showAwakeSneaky ? _hm(aw.sneaky_time_sec) : "—"} | ${_hm(sl.sneaky_time_sec)} |`);
  lines.push(`| きのみ | ${_n(aw.berry_from_help)}個 | ${_n(sl.berry_from_help)}個 |`);
  // 非睡眠の個数の降順。同値はキーの順（sort は安定）
  const kinds = Object.keys(aw.ing_from_help).sort((x, y) => (-aw.ing_from_help[x]) - (-aw.ing_from_help[y]));
  for (const k of kinds) {
    lines.push(`| ${ja(k)}（おてつだい分） | ${_n(aw.ing_from_help[k])}個 | ${_n(sl.ing_from_help[k])}個 |`);
  }
  if (isIngType) {
    const loss = (o, key) => kinds.map((k) => `${ja(k)}${_n(o[key][k], o[key][k] < 1 ? 2 : 1)}個`).join("／");
    // 睡眠は所持数を平均のペースで数えるので、満杯をはみ出した分は出さない。いつのまに育成の分は、回数 × 1 回あたりの食材の平均
    const slLoss = kinds.map((k) => { const v = sl.sneaky_helps * pySum(d.slots.filter(([kk]) => kk === k).map(([, c]) => d.ing_rate / d.slots.length * c)); return `${ja(k)}${_n(v, v < 1 ? 2 : 1)}個`; }).join("／");
    lines.push(`| いつのまに育成突入時の食材ロス | ${showAwakeSneaky ? loss(aw, "ing_overflow") : "—"} | — |`);
    lines.push(`| いつのまに育成による食材ロス | ${showAwakeSneaky ? loss(aw, "ing_sneaky_loss") : "—"} | ${slLoss} |`);
  }
  lines.push(`| スキル発動回数（${skillLabel}） | ${pyFixed(aw.skill_count, 2)}回 | ${pyFixed(sl.skill_count, 2)}回 |`);
  if (aw.ing_from_skill_total || sl.ing_from_skill_total) {
    const kindLabel = ind.main_skill.name.includes("食材セレクトS") ? "種類は候補から選ぶ" : "種類はランダム";
    lines.push(`| スキルで得る食材（${kindLabel}） | ${_n(aw.ing_from_skill_total)}個 | ${_n(sl.ing_from_skill_total)}個 |`);
  }
  const gb = greatBerry(aw, sl);
  if (aw.berry_from_skill || sl.berry_from_skill) {
    lines.push(`| スキルで得るきのみ${gb.day ? "（大成功を含む）" : ""} | ${_n(aw.berry_from_skill + gb.aw)}個 | ${_n(sl.berry_from_skill + gb.sl)}個 |`);
  }
  lines.push("");

  // 4. 注記
  const notes = ["非睡眠はげんき常に最大", "睡眠の所持数は平均のペースで増えるとした値", "非睡眠のスキルは天井までの不発カウント0から始めた値（天井の効果は少なめ）。睡眠は天井を数えない"];
  if (campTicket) {
    notes.push("いいキャンプチケットはおてつだいスピード1.2倍（間隔は表示値÷1.2）・最大所持数1.2倍（切り上げ）として計算。端数処理はN1に合わせた未確認の扱い");
  }
  let skKind = null;
  try {
    [skKind] = skillItems(vt ? `オールマイティー（${vt}）` : ind.main_skill.name, lv);
  } catch (e) {
    if (!(e instanceof ValueError)) throw e;
  }
  if (skKind === null) notes.push(`${skillLabel}は食材・きのみを生まないので、発動回数のみ`);
  if (pair && (Object.hasOwn(PAIR_SKILLS, ind.main_skill.name) || Object.hasOwn(PAIR_SKILLS, normParen(ind.main_skill.name.replaceAll(" ", ""))))) {
    notes.push("ラティオスとラティアスを一緒に編成した値（スキルの量に加算が入る）");
  }
  const skNorm = normParen(ind.main_skill.name.replaceAll(" ", ""));
  if (Object.hasOwn(SKILL_NOTES, skNorm)) notes.push(SKILL_NOTES[skNorm]);
  if (aw.skill_great) {
    const g = aw.skill_great;
    notes.push(`${skillLabel}の大成功（確率${pyG(g.rate * 100)}%、${g.mult}倍）は1日に1回まで（次の睡眠リサーチまで起きない）として、1日の発動回数の分布から上乗せを出した（1日で${_n(gb.day, 2)}個。非睡眠と睡眠の分は、時間帯ごとの大成功の確率の比で割った）`);
  }
  notes.push(...r.notes);
  if (p.mint_used) notes.push(`せいかくは${p.nature}に真っ白ミントを使ったので、補正なし（${ind.nature}）で計算`);
  if (r.virtual) notes.push("仮定: " + r.assumptions.join("／"));
  lines.push("※" + notes.join("。") + "。");
  return lines.join("\n");
}

/** チームの条件を既定にした skillItems と loadIndividual（ページが起動時に 1 回作り、モジュールの名前と差し替えて使う。
 *  呼ぶ側が条件を書けば、そちらが勝つ）。team：{ pair } */
export function withTeam(team) {
  return {
    skillItems: (name, level, o = {}) => skillItems(name, level, { ...team, ...o }),
    loadIndividual: (data, ref, o = {}) => loadIndividual(data, ref, { ...team, ...o }),
  };
}

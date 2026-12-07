// メインスキルの日本語名（species.json の英名 → 個体の DB の日本語名）。正本はここ（2026-11-15 解決層が進化でスキルが変わるときに使うため、src/lib/intake/skill-ja.mjs から移した。calc/py/skill_ja.py は同じ表の写し）
// dex.mjs（図鑑）と scripts/game-data-diff.mjs（RaenonX との比べ）が使う（2026-11-08 dex.mjs から切り出した）
const FAM = { "Ingredient Magnet": "食材ゲット", "Charge Energy": "げんきチャージ", "Charge Strength": "エナジーチャージ", "Dream Shard Magnet": "ゆめのかけらゲット", "Ingredient Draw": "食材セレクト", "Energizing Cheer": "げんきエール", "Extra Helpful": "おてつだいサポート", "Energy for Everyone": "げんきオール", "Cooking Power-Up": "料理パワーアップ", "Skill Copy": "スキルコピー", "Berry Zone": "きのみゾーン", "Cooking Assist": "料理アシスト", "Tasty Chance": "料理チャンス", "Cooking Advance": "料理アドバンス" };
const WHOLE = { Metronome: "ゆびをふる", Versatile: "オールマイティー", "Helper Boost": "おてつだいブースト", "Berry Burst": "きのみバースト" };
const MOVE = { Disguise: "ばけのかわ", "Draco Meteor": "りゅうせいぐん", Psystrike: "サイコブレイク", Moonlight: "つきのひかり", "Bad Dreams": "ナイトメア", Stockpile: "たくわえる", "Bulk Up": "ビルドアップ", Minus: "マイナス", "Aura Sphere": "はどうだん", "Heal Pulse": "いやしのはどう", Nuzzle: "ほっぺすりすり", "Berry Juice": "きのみジュース", "Lunar Blessing": "みかづきのいのり", "Hyper Cutter": "かいりきバサミ", "Super Luck": "きょううん", Plus: "プラス", Present: "プレゼント", Mimic: "ものまね", Transform: "へんしん", "Mystical Fire": "マジカルフレイム" };
const baseJa = (en) => { if (WHOLE[en]) return WHOLE[en]; const m = en.match(/^(.*?)(?: ([SM]))?$/); const f = FAM[m[1]]; if (!f) throw new Error("スキルの名前が無い: " + en); return f + (m[2] || ""); };
export const skillJa = (en) => {
  if (!en) return null;
  const m = en.match(/^(.*?) \((.*)\)$/);
  if (!m) return baseJa(en);
  if (m[2] === "Random") return `${baseJa(m[1])} (ランダム)`;
  if (!MOVE[m[2]]) throw new Error("技の名前が無い: " + en);
  return `${MOVE[m[2]]} (${baseJa(m[1])})`;
};

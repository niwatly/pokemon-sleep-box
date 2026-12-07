// 料理の一覧（data/game/meals.json）を、食材活用の計算（calc/js/uc5/*.js）が読む window.DSM の形にする（2026-11-29 backlog 33 の段 4）。
//  正本は data/game/meals.json だけ。前は src/uc5/kit/meals_all.js に手で写していた。build（dist/box/uc5/kit/meals_all.js）と
//  チャット（scripts/lib/uc5team.mjs）がこれで作る。項目と並びは前の meals_all.js と同じ（short が無い料理は null）

/** data/game/meals.json の中身 → window.DSM の配列 */
export function dsmFromMeals(j) {
  return j.meals.map((m) => ({ id: m.id, category: m.category, name: m.name, short: m.short ?? null, total: m.total, energy: m.energy_lv1,
    need: Object.fromEntries(m.ingredients.map((i) => [i.key, i.count])) }));
}

// 前の meals_all.js（Python の json.dumps）と同じ書き方：区切りは ", " と ": "、日本語はそのまま
const dumps = (x) => Array.isArray(x) ? `[${x.map(dumps).join(", ")}]`
  : x && typeof x === "object" ? `{${Object.entries(x).map(([k, v]) => `${JSON.stringify(k)}: ${dumps(v)}`).join(", ")}}`
  : JSON.stringify(x);

/** data/game/meals.json の中身 → kit/meals_all.js の中身（window.DSM に入れるスクリプト） */
export function mealsJs(j) {
  return `// 全料理のレシピ（data/meals.json から。出典: RaenonX、取得 2026-10-19）。食材のキーは英名（DS.ing_energy の key）\nwindow.DSM = ${dumps(dsmFromMeals(j))};\n`;
}

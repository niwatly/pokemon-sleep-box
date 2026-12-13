// ボックス 33-fam.js：進化の系統の部品（famOf、famInfo など）。図鑑（34-dex.js）、比較の面（35-cand.js）、進化のたどり（25-premise.js）、個体情報（55-info.js）、保存と復元（05-navstate.js）が使う。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする。
// 系統：evolution.json の family（載っていない種族は種族そのもの）を、姿の系統に分けたもの（calc/js/box.js の familyModel）。進化前は stage 0 の種族
// 中身は calc/js/box.js の familyModel（チャットの選抜のコマンドも同じものを使う）。ページは名前のまま使う
const FM = () => BX.familyModel(data, U);
const spk = () => FM().spk; // 英語名 → 種族
const keyOf = (p) => p.species_key ?? SP_BY[p.species_ja]?.name;
// 姿の系統：同じ family の中で、進化の行き先（to）が互いにつながらない姿違い（ロコンとアローラのロコンなど）は、別の系統にする（calc/js/box.js の familyModel の LINE）
const famOfKey = (k) => FM().famOfKey(k);
const famOf = (p) => famOfKey(keyOf(p));
// アメの名前の種族：姿の系統でなく元の系統（family）の進化前。アローラのロコンも「ロコンのアメ」
const candyRoot = (p) => FM().candyRoot(p);
const famInfo = (fam) => FM().famInfo(fam);

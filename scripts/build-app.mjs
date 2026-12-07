// このアプリだけの build の処理（テンプレートの scripts/build.mjs が呼ぶ。形は build.mjs の頭の注釈。テンプレートの取り込み直しで上書きされない）。
// 2026-11-30 テンプレートへの戻し（2 回目）と取り込み直しで、前の scripts/build.mjs のアプリだけの部分をここへ移した（作る中身は前と同じ）：
//  - page：__IMG_V__（画像の版の印）と、持ち主の設定（owner.json）の "__OWNER_<KEY>__" を置き換える。部品のカタログには、ボックスの CSS を入れる
//  - files：ボックスに正本のデータ（data/db）と計算（calc/js）、一括更新の部品（src/lib/intake）を写す。部品のカタログには、ページが名指した画像だけを写す
//  - after：ボックスの 3 枚目の食材の活用（src/uc5 と calc/js/uc5）を dist/box/uc5/ に作る
// ボックスのページの CSS（src/box/*.css）は、テンプレートの build が apps.json の box の css の順につなぎ、<!-- @box-css --> に入れる
//  （前は scripts/lib/box-css.mjs の BOX_CSS の順に <!-- @box-css --> へ、一括更新 bulk.css、個体情報 info.css、個体の識別 ident.css は別の印へ入れていた。
//  4 つの <style> がその順に並んでいたので、1 つにつないでもカスケードは同じ）。デザインシステムの部品の土台は src/ds.css（テンプレート）と src/ds-app.css（このアプリ）
// 持ち主の設定（owner.json。docs/fork.md）：ページの中の "__OWNER_<KEY>__"（引用符ごと）を、owner.json の <key>（小文字）の値の JSON の文字列に置き換える。
//  owner.json が無い、値が無いときは空の文字列にして、標準エラーに書く（止めない）。OWNER_FILE：置き場（既定は owner.json）。撮影（npm run build:fixed）は
//  固定の test/fixtures/owner.json を使い、fork した人が owner.json を差し替えても、撮影の場面（test/scenes.json）と基準画像は変わらない（2026-11-29 backlog 33 の後始末）
// DATA_DIR（テンプレートの build が dataDir に渡す）の置き場には my-pokemon、species、evolution、applied-changes、meal-hidden の JSON を置く。
//  uc5-dex.json（食材活用の想定個体）は置き場にあればそれを、無ければ calc/js のものを使う
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as D from "../calc/js/uc5data.js";
import { mealsJs } from "../calc/js/meals.js";
import { boxCss } from "./lib/box-css.mjs";
import { packSheets, SHEET_KINDS } from "./lib/img-sheets.mjs";
import { prepareImages } from "./fetch-img.mjs";

const root = new URL("../", import.meta.url);
const at = (p) => new URL(p, root);

// ゲームの絵は repository に無く、build の前に配信から取って public/img/ に開く（scripts/fetch-img.mjs。2026-12-06）。取れなければ絵なしで作る。
//  build（scripts/build.mjs）から読まれたときだけ。試験がこのファイルを import しても取りに行かない
if (/scripts[\\/]build\.mjs$/.test(process.argv[1] || "")) await prepareImages();
// 絵の一覧：public/img/index.json に、取って開いたタイプとスキルの SVG（public/img/svg.json）を svg として足す。files は public/img/ に今ある絵だけにする
//  （絵が無い build で、ページが無い絵を取りに行かないように）
export const imgIndex = () => {
  const idx = JSON.parse(readFileSync(at("public/img/index.json"), "utf8"));
  const svg = existsSync(at("public/img/svg.json")) ? JSON.parse(readFileSync(at("public/img/svg.json"), "utf8")) : {};
  const files = (idx.files || []).map((e) => (typeof e === "string" ? e : e.path)).filter((f) => existsSync(at(`public/img/${f}`)));
  const { bundle, bundle_sha256, svg_names, ...rest } = idx;
  return { ...rest, svg, files };
};
const hasImg = (rel) => existsSync(at(`public/img/${rel}`));

// __IMG_V__ は public/img の中身の短いハッシュ。画像を差し替えると変わり、端末に残った前の画像を読み直させる（ハッシュに入れるパスは repository の根からの形）
let imgV;
export const imgVersion = () => {
  if (imgV) return imgV;
  const h = createHash("sha1");
  const walk = (d) => { const abs = fileURLToPath(at(d)); if (!existsSync(abs)) return; for (const e of readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const f = `${d}/${e.name}`; if (e.isDirectory()) walk(f); else h.update(f).update(readFileSync(at(f))); } };
  walk("public/img");
  return (imgV = h.digest("hex").slice(0, 8));
};

const ownerFile = process.env.OWNER_FILE || (existsSync(at("user/owner.json")) ? "user/owner.json" : "user.example/owner.json");
let owner = null;
const ownerValue = (k) => {
  owner ??= existsSync(at(ownerFile)) ? JSON.parse(readFileSync(at(ownerFile), "utf8")) : (console.error(`${ownerFile} がありません（持ち主の設定は空のまま作ります。docs/fork.md）`), {});
  const v = owner[k.toLowerCase()]; if (typeof v === "string") return v;
  console.error(`${ownerFile} に ${k.toLowerCase()} がありません（空の文字列にしました）`); return "";
};

export async function page({ name, html, tools }) {
  // 部品のカタログ（src/catalog.html）：部品の CSS は写しを持たず、ボックスのもの（面ごとの CSS（scripts/lib/box-css.mjs。@scope ごと）、src/box/bulk.css、src/box/info.css）を
  //  そのまま入れる（デザインシステムの部品の土台は、テンプレートの build が <!-- @ds-css --> に入れる）。:focus-visible に .cat-fv を足すのは tools.fv
  if (name === "catalog") {
    const css = (s) => `<style>${tools.fv(s)}</style>`;
    html = html.replace("<!-- @box-css -->", () => css(boxCss(root)))
      .replace("<!-- @bulk-css -->", () => css(readFileSync(at("src/box/bulk.css"), "utf8")))
      .replace("<!-- @info-css -->", () => css(readFileSync(at("src/box/info.css"), "utf8")));
    // タイプとスキルの絵はファイルを持たず public/img/index.json の svg だけ（2026-12-04）。カタログの src="img/type/<英名>.webp" はボックスの iconSrc と同じ data URL に替える
    const svg = imgIndex().svg;
    html = html.replace(/src="img\/(type|skill)\/([^"/?]+)\.webp(?:\?v=__IMG_V__)?"/g, (all, k, n) => {
      const s = svg[k]?.[n]; if (!s) return `src=""`; // 絵がまだ無い（ゲームのファイルから取り出す前）。ページと同じく、空の絵は印で描く
      return `src="data:image/svg+xml,${encodeURIComponent(s).replace(/"/g, "%22")}"`;
    });
    // ほかの絵（img/pk など）は、一覧（public/img/index.json の files）に無ければ空にする（404 を出さない）
    const files = new Set(imgIndex().files); // public/img/ に今ある絵だけ
    html = html.replace(/src="img\/((?!type\/|skill\/)[^"?]+)(?:\?v=__IMG_V__)?"/g, (all, f) => (files.has(f) ? all : `src=""`));
  }
  // __VERSION__：一覧の下の「版」に出す版（VERSION の中身に v を付けたもの）。前は build の日時（__BUILD__）を出していた（2026-12-07 利用者「ここに出すのもバージョンにしようか」）
  const ver = existsSync(at("VERSION")) ? `v${readFileSync(at("VERSION"), "utf8").trim()}` : "—";
  return html.replaceAll("__VERSION__", ver).replace(/"__OWNER_([A-Z_]+)__"/g, (_, k) => JSON.stringify(ownerValue(k))).replaceAll("__IMG_V__", imgVersion());
}

// データの場所（DATA_DIR）に無いゲームのデータ（species、evolution、meals など）は data/game/ から読む（利用者の user/ にはゲームのデータを置かない）
const inData = (f, dataDir) => (existsSync(new URL(f, dataDir)) ? new URL(f, dataDir) : at(`data/game/${f}`));
const dexOf = (dataDir) => (existsSync(new URL("uc5-dex.json", dataDir)) ? new URL("uc5-dex.json", dataDir) : at("calc/js/uc5-dex.json"));

export async function files({ name, out, dataDir, built }) {
  if (name === "catalog") {
    // ページの画像は、src/catalog.html が src="img/…" で名指したものだけを public/ から写す（apps.json の catalog は "public": false。ボックスの JS とデータは入れない）
    const html = readFileSync(new URL("index.html", out), "utf8");
    for (const f of new Set([...html.matchAll(/src="(img\/[^"?]+)/g)].map((m) => m[1]))) {
      if (!existsSync(at(`public/${f}`))) continue; // 絵がまだ無い（ゲームのファイルから取り出す前）
      await mkdir(new URL(f.replace(/[^/]+$/, ""), out), { recursive: true });
      await cp(at(`public/${f}`), new URL(f, out));
    }
    await rm(new URL("lib/", out), { recursive: true, force: true }); // カタログは JS を持たない（テンプレートの build が写した src/lib/*.js を公開に載せない）
    return;
  }
  if (name !== "box") return;
  await mkdir(new URL("data/", out), { recursive: true });
  for (const f of ["my-pokemon.json", "species.json", "evolution.json", "applied-changes.json"]) await cp(inData(f, dataDir), new URL(`data/${f}`, out));
  await mkdir(new URL("calc/", out), { recursive: true });
  for (const f of ["py.js", "skill-ja.js", "resolver.js", "growth.js", "uc1.js", "uc5data.js"]) await cp(at(`calc/js/${f}`), new URL(`calc/${f}`, out));
  await cp(dexOf(dataDir), new URL("calc/uc5-dex.json", out)); // uc5-dex.json：反映待ちがあるときに食材活用の写しを作り直す（70-actions.js の uc5Pending）
  // 一括更新の部品（src/lib/intake。テンプレートの build が写す src/lib/*.js（書き戻しの writeback.js など）の外）。ES module のまま 47-bulk.js が import する
  await mkdir(new URL("lib/", out), { recursive: true });
  for (const f of ["frames.js", "cut.js", "read.js", "tags.js", "batch.js"]) await writeFile(new URL(`lib/${f}`, out), readFileSync(at(`src/lib/intake/${f}`), "utf8"));
  if (existsSync(at("src/lib/intake/tag-templates.json"))) await writeFile(new URL("lib/tag-templates.json", out), readFileSync(at("src/lib/intake/tag-templates.json"), "utf8")); // 食材の個数の札の見本
  if (existsSync(at("src/lib/intake/shiny-pal.json"))) await writeFile(new URL("lib/shiny-pal.json", out), readFileSync(at("src/lib/intake/shiny-pal.json"), "utf8")); // 色違いを読む見本（2026-12-04 backlog 21）
  // 一括登録の照合（src/lib/intake/engine.js。ページにそのまま入る形）と図鑑（dex.json）。engine は window.ENGINE に置く
  await writeFile(new URL("lib/engine.js", out), readFileSync(at("src/lib/intake/engine.js"), "utf8").replace(/\nif \(typeof module[^\n]*/, "") + "\nwindow.ENGINE = ENGINE;\n");
  await cp(at("src/lib/intake/dex.json"), new URL("lib/dex.json", out));
  // 色違いの絵（img/pk-shiny/）は、ボックスに色違いの個体がいる系統の分だけ公開する（2026-12-04 backlog 21）。
  //  1 つの Artifact に置けるファイルは 512 まで（公開が「manifest exceeds 512 entries」で断られた）で、全種族の 244 枚は入らない。
  //  img/index.json の shiny も同じ種族だけに絞り、ほかの種族の色違いの個体はふつうの絵（新しく色違いと読んだ個体は、次の公開から色違いの絵）
  const idxUrl = new URL("img/index.json", out);
  await rm(new URL("img/svg.json", out), { force: true }); // svg は一覧（index.json）の svg に入れる
  if (existsSync(idxUrl)) {
    const idx = imgIndex(), dexSp = JSON.parse(readFileSync(at("src/lib/intake/dex.json"), "utf8")).species;
    const fams = new Set(JSON.parse(readFileSync(new URL("my-pokemon.json", dataDir), "utf8")).pokemon.filter((p) => p.shiny === true).map((p) => dexSp.find((x) => x.n === p.species_ja)?.fam).filter((f) => f != null));
    const keep = Object.fromEntries(Object.entries(idx.shiny || {}).filter(([ja]) => fams.has(dexSp.find((x) => x.n === ja)?.fam)));
    const files = new Set(Object.values(keep));
    // 絵は 1 枚ずつ写さず、種類ごとに 64 枚をまとめたシート（img/sheet/。scripts/lib/img-sheets.mjs）だけを載せる（2026-12-04 利用者「お願い」。1 つの Artifact は 512 ファイルまで）。
    //  シートは build のたびに 1 枚ずつの絵（public/img/<種類>/）から作る。色違いは、載せる色違いの絵だけをシートにする
    //  ページは起動のときにシートを読んで 1 枚ずつの絵に切り分ける（src/box/app/00-base.js の loadSheets）
    const sheet = await packSheets({ imgDir: at("public/img/"), outDir: new URL("img/sheet/", out), keep: (kind, f) => kind !== "pk-shiny" || files.has(`pk-shiny/${f}`) });
    // files は公開に要るパスだけにする（sha256 は upstream の一覧にだけ置く。imgIndex がパスだけにしている）
    await writeFile(idxUrl, JSON.stringify({ ...idx, shiny: keep, sheet }));
    for (const k of SHEET_KINDS) await rm(new URL(`img/${k}/`, out), { recursive: true, force: true });
  }
}

// ボックスの 3 枚目の食材の活用（UC5）：画面の CSS と JS（src/uc5/）を dist/box/uc5/ に写し、計算（calc/js/uc5/*.js）と、
// 正本の DB から作った個体の写し（kit/data.js。calc/js/uc5data.js）を添える（2026-11-03。写しが古くなる問題をなくす）。
// 2026-11-06: iframe の中のページをやめ、ボックスのページが食材活用を初めて開くときに、ここに置いたファイル（style.css、kit/*.js、uc5/*.js、app.js）を読む（src/box/app/50-uc5.js の UC5FILES）
export async function after({ dist, apps, dataDir, tools }) {
  if (!apps.box) return;
  const out = new URL("box/uc5/", dist);
  await mkdir(new URL("kit/", out), { recursive: true });
  await writeFile(new URL("style.css", out), tools.stripCss(readFileSync(at("src/uc5/style.css"), "utf8"))); // コメントを落とす
  // 料理の一覧（window.DSM）は正本の data/game/meals.json から作る（2026-11-29 backlog 33 の段 4）。データの場所（DATA_DIR）に meals.json が無ければ data/db のもの
  const mealsFile = inData("meals.json", dataDir);
  await writeFile(new URL("kit/meals_all.js", out), mealsJs(JSON.parse(readFileSync(mealsFile, "utf8"))));
  // 画面の JS は区画ごとのファイル（src/uc5/app/*.js）を名前の順につなぎ、1 つの関数 window.UC5MOUNT に包む（2026-11-05）。
  //  ボックスが開くたびに UC5MOUNT(B) を呼び、戻り値（setCamp、setAwake、destroy）で動かす（2026-11-06）
  {
    const dir = at("src/uc5/app/"), parts = readdirSync(dir).filter((f) => f.endsWith(".js")).sort();
    const body = parts.map((f) => `// ---- ${f} ----\n` + readFileSync(new URL(f, dir), "utf8")).join("\n");
    const js = `window.UC5MOUNT = (B) => {\n'use strict';\n${body}\n};\n`;
    tools.checkSyntax(js, { module: false, label: "dist/box/uc5/app.js", dirLabel: "src/uc5/app/" });
    const bare = tools.stripJs(js, false); // コメントを落とす
    tools.checkSyntax(bare, { module: false, label: "dist/box/uc5/app.js（コメントを落とした後）" });
    await writeFile(new URL("app.js", out), bare);
  }
  await mkdir(new URL("uc5/", out), { recursive: true });
  for (const f of ["team", "meal", "rank", "chips", "world", "value"]) await cp(at(`calc/js/uc5/${f}.js`), new URL(`uc5/${f}.js`, out));
  const read = (f) => JSON.parse(readFileSync(f instanceof URL ? f : at(f), "utf8"));
  const data = (f) => read(inData(f, dataDir));
  const DS = D.buildDS({ db: data("my-pokemon.json"), species: data("species.json"), evolution: data("evolution.json"), dex: read(dexOf(dataDir)), pair: D.TEAM_BOX.pair }); // チームの条件はページと同じ（calc/js/uc1.js の TEAM_BOX）
  // 作った時刻（built_at）は書かない（2026-11-08。中身が同じでもビルドのたびに変わり、公開のたびに「変わった」扱いになっていた。新しさは meta.db_updated_at で分かる）
  await writeFile(new URL("kit/data.js", out), D.dataJs(DS));
  // 絵の対応（食材の日本語名 → 食材の絵、種族の日本語名 → ポケモンの絵）。絵はボックスと同じ img/ を使う。食材の英名と日本語名は正本の data/game/ingredients.json から
  const ING = Object.fromEntries(read("data/game/ingredients.json").ingredients.map((e) => [e.key, e.name_ja]));
  const pk = read("public/img/index.json").pokemon, v = imgVersion(); // 絵が無い build（取れなかった、CI）では、無い絵を載せない
  const map = { ing: Object.fromEntries(Object.entries(ING).filter(([k]) => hasImg(`ing/${k}.webp`)).map(([k, ja]) => [ja, `img/ing/${k}.webp?v=${v}`])), pk: Object.fromEntries(Object.entries(pk).filter(([, f]) => hasImg(f)).map(([ja, f]) => [ja, `img/${f}?v=${v}`])), meal: Object.fromEntries(Object.entries(read("public/img/index.json").meal || {}).filter(([, f]) => hasImg(f)).map(([ja, f]) => [ja, `img/${f}?v=${v}`])) };
  // ボックスの並び（UC5ORDER）とメインスキルの名前・Lv・絵（UC5SK）は calc/js/uc5data.js の boxOrder と skillKit で作る。
  //  反映待ちがあるときは、ページが重ねた個体から同じ関数で作り直す（src/box/app/50-uc5.js の uc5Open。2026-11-29 backlog 33 の不具合 2）
  const boxOrder = D.boxOrder(data("my-pokemon.json"));
  await writeFile(new URL("kit/sk.js", out), `window.UC5SK = ${JSON.stringify(D.skillKit({ db: data("my-pokemon.json"), species: data("species.json"), skIdx: read("public/img/index.json").skill || {}, v }))};\n`);
  await writeFile(new URL("kit/img.js", out), `window.UC5IMG = ${JSON.stringify(map)};\nwindow.UC5ORDER = ${JSON.stringify(boxOrder)};\nwindow.UC5HIDE = ${JSON.stringify(data("meal-hidden.json").hidden)};\n`); // 出さない料理（data/db/meal-hidden.json。2026-11-04 利用者）
}

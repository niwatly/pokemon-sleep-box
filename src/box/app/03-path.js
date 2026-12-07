// ボックス 03-path.js：面の並び（道筋）と、見える面・パンくずの決まり。DOM に触らない（test/path.test.mjs が node --test で、このファイルだけを読んで試す）。
// 設計書「画面遷移」（2026-11-22）：ノードは 7 つ。同じペインは 1 つのノードで、何段目かは道筋で決まる。
//  ind：ボックス → おてつだい → 掘り下げ（育成計画・確率分布・食材活用・個体情報。#growth に描く）
//  cand：ボックス（図鑑）→ レギュラー選抜
//  candd：ボックス（図鑑）→ レギュラー選抜 → おてつだい → 掘り下げ（行の絵から。4 段の例外はこの 1 通り）
const FLOWS = { ind: ["list", "detail", "growth"], cand: ["list", "cand"], candd: ["list", "cand", "detail", "growth"] };
// 見える枚数 k（720px 未満は 1、720〜1079px は 2、1080px 以上は 3）で、左端に来る面の番号。
//  1 枚：見る面。2 枚以上：見る面の手前を 1 枚添え、右へ詰める（並びの端より先へは行かない）。4 段で 3 枚なら、レギュラー選抜を見るときは一覧から、おてつだいより先は選抜から
const paneStart = (seq, i, k) => (k === 1 ? i : Math.max(0, Math.min(i - 1, seq.length - k)));
// パンくずに出す深さ（並びの番号）。見えている一番右の面まで。個体を選んでいない（noInd）なら一覧まで
const crumbDepth = (seq, i, k, noInd) => (noInd ? 0 : Math.min(seq.length - 1, paneStart(seq, i, k) + k - 1));
// パンくずの項目。狭い幅（1 枚）で 4 つ以上なら、最初と最後の 2 つを残して途中を「…」にたたむ（{ more: [たたんだ面の鍵] }。押すと、たたんだ面の一番右へ）
const crumbItems = (names, narrow) => (narrow && names.length >= 4 ? [names[0], { more: names.slice(1, -2) }, ...names.slice(-2)] : names);

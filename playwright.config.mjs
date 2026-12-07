import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

// クラウドのセッションには、版を固定した Playwright 用の Chromium が無く、代わりにこの場所に Chromium がある
const cloudChromium = "/opt/pw-browsers/chromium";

// 描画を毎回同じ画素にする：描き直した所だけを描く partial raster をやめ、raster を 1 本の thread で行う（CI で、縮めて描く絵の縁と角の丸い枠の縁が、
//  撮るたびに 1 画素ずつ違った。2026-12-06）
const RASTER = ["--disable-partial-raster", "--num-raster-threads=1"];

// 2 つの試験（docs/design.md「検証」の「テスト戦略」。2026-11-21 backlog 07）
//  - shoot（表示の回帰）：test/app.spec.mjs。固定したデータ（test/fixtures/db）で組み立てた test/.dist を撮り、基準画像と区画の決まりに一致するか。npm run shoot
//  - health（表示の健全性）：test/health.spec.mjs。正本のデータの dist/ で主な面を開き、壊れずに描き終えるか。撮って比べない。npm run health:view
// 基準画像は撮った環境ごとに分けて置く（{platform}）。正本はクラウドのセッション（linux）で撮ったもの。
export default defineConfig({
  testDir: "test",
  snapshotPathTemplate: "test/golden/{platform}/{arg}{ext}",
  fullyParallel: true,
  // 4 本で並べて撮る（2026-11-29 backlog 07。既定（CPU の半分。クラウドのセッションは 2 本）の 4.2 分が 3.0 分に。S188 の揺れを直した後に全場面を 2 回通して揺れ 0）
  workers: 4,
  reporter: [["list"]],
  // 1 画素でも違えば失敗にする。ボタンの角のような小さな変化も拾うため。
  // 画素ごとの色の差の閾値（threshold）も 0 にする。既定の 0.2 では、近い色のトークンの差し替え（--warn と --err など）を差に数えず、古い色の基準画像のまま通るため
  expect: { toHaveScreenshot: { maxDiffPixels: 0, threshold: 0, animations: "disabled" } },
  // 日付の表示がタイムゾーンで変わらないよう、撮る環境によらず日本時間に固定する
  use: { browserName: "chromium", deviceScaleFactor: 1, locale: "ja-JP", timezoneId: "Asia/Tokyo", launchOptions: { args: RASTER, ...(existsSync(cloudChromium) ? { executablePath: cloudChromium } : {}) } },
  projects: [
    // 揺れたら 1 回だけ自動でやり直す。やり直して通った場面は、最後の報告に「flaky」として出る（CLAUDE.md の決まりで backlog 07 に書き足す。2026-11-21 backlog 07 の 2）
    { name: "shoot", testMatch: "app.spec.mjs", retries: 1 },
    // 健全性はやり直さない（正本のデータで一度でも崩れれば知らせる）
    { name: "health", testMatch: "health.spec.mjs", retries: 0 },
  ],
});

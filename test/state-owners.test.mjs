// 状態の持ち主（scripts/state-owners.mjs）：つないだ JS の最上段の let と var を、宣言したファイルの外で書き換えていないか。
//  外から書くときは、持ち主のファイルに置いた関数（setX など）を通す
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { stateOwners, appDirs } from "../scripts/state-owners.mjs";

test("アプリの状態は、持ち主のファイルの外で書き換えない", () => {
  for (const { label, dir } of appDirs()) {
    const r = stateOwners(dir);
    assert.deepEqual(r.outside.map((o) => `${label}${o.name}（持ち主 ${o.owner}）: ${o.at.join(" ")}`), []);
  }
});

test("持ち主の外の代入、++、分割代入を数え、プロパティの書き込みと持ち主の中の書き込みは数えない", () => {
  const d = mkdtempSync(join(tmpdir(), "owners-"));
  try {
    writeFileSync(join(d, "00-a.js"), "let A = 0, B = 0, C = 0, D = {};\nfunction setA(v) { A = v; }\nconst k = 1;\n");
    writeFileSync(join(d, "10-b.js"), "function f() {\n  setA(1);\n  B++;\n  [C] = [2];\n  D.x = 3;\n}\n");
    const r = stateOwners(pathToFileURL(d + "/"));
    assert.equal(r.lets, 4);
    assert.deepEqual(r.outside, [
      { name: "B", owner: "00-a.js", at: ["10-b.js:3"] },
      { name: "C", owner: "00-a.js", at: ["10-b.js:4"] },
    ]);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

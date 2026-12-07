# upstream の残りの課題

upstream でまだ済んでいない課題の台帳。正本は各課題の確認先（コードと試験）にあり、ここは状態と最終確認日を持つ。

## 対象と更新の作法

課題は、手を付けたときと済んだときに書き換える。

- 何の台帳か：upstream で済んでいない課題（済んだと言える条件があるもの）
- 正本の場所：各項目の確認先
- 更新：課題に手を付けたら状態を書き換え、確かめた日を最終確認日にする。済んだら、その Pull Request で項目を消す（経緯は Pull Request の本文に、履歴は git にある）
- 足すとき：末尾の「項目の雛形」を写す

## 項目

いま最も対処を要するのは、動画と画面の写しの試験である。実物の素材を upstream に置けないので、読み取りの精度の試験が止まったままになっている。

### データの置き場

個体のデータは今、git の `user/` が正本で、ページの変更は毎日の書き戻しで反映される。

- **個体の正本を Artifact の DB にする**
  - 済んだと言える条件：ページが DB から個体を読み、DB に直に書く。`user/` は毎日のバックアップの写しだけになる
  - 確認先：`docs/writeback-runbook.md`、`scripts/apply-changes.mjs`
  - 状態：手を付けていない。今は、ページでの変更を DB の collection `changes` に束として積み、毎日の書き戻しが `user/` の JSON に当てている
  - 最終確認日：2026-12-06
  - 依存：`docs/writeback-runbook.md`、`writeback.json`、`scripts/apply-changes.mjs`

### 試験

実物の素材が要る試験と、絵の検査が足りていない。

- **動画と画面の写しの試験を架空の素材で戻す**
  - 済んだと言える条件：`test/app.spec.mjs` が「素材が無い」で飛ばす場面が 0 になり、`npm run cut` が通る
  - 確認先：`test/app.spec.mjs` の飛ばす場面、`package.json` の `cut` で始まる scripts
  - 状態：手を付けていない。実物の画面収録とスクリーンショットには実在の個体が写るので入れておらず、読み取りの精度の試験（`cut` で始まる scripts）が動かない。照合の振り分けだけは `npm run test:judge` が架空のボックスで確かめている
  - 最終確認日：2026-12-06
  - 依存：`test/fixtures/`、`test/app.spec.mjs`
- **絵の一覧の検査を強める**
  - 済んだと言える条件：`scripts/lint-upstream.mjs` が、公開データ（`data/game/`）に無い種族や料理の絵を一覧（`public/img/index.json`）に載せたら止める
  - 確認先：`scripts/lint-upstream.mjs`
  - 状態：一部済み。2026-12-06 に絵を repository から外し、`public/img/` に絵を置くことと、一覧に出所や svg を書くことを止めるようにした。絵の sha256 は build が束を開くときに照らす（`scripts/fetch-img.mjs`）。公開データと一覧の突き合わせはまだ
  - 最終確認日：2026-12-06
  - 依存：`scripts/lint-upstream.mjs`

## 項目の雛形

項目は、太字の課題名と次の 5 つの行を持つ。

```markdown
- **<課題>**
  - 済んだと言える条件：
  - 確認先：
  - 状態：
  - 最終確認日：
  - 依存：
```

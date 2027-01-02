# ボックスのユースケース

ボックスでできることを、利用者がしたいこと（ユースケース、以下 UC）ごとに定義する。ここに定義した UC は、どれもチャット（利用者のリポジトリを読める Claude か Muse）からも使える。画面を持つ UC は、画面とチャットのコマンドが同じ計算の部品を呼び、同じ条件なら同じ数を出す。

## UC の一覧

表：UC と、画面の面、チャットのコマンド

| UC | したいこと | 画面の面 | チャットのコマンド |
|---|---|---|---|
| [UC1](uc1-helping.md) | 1 体のおてつだいの産量を知る | おてつだい、個体分析、確率分布 | `uc1-box`（画面と同じ数）、`uc1`、`uc1-dist` |
| [UC2](uc2-box-data.md) | 手持ちの個体を持ち、見て、直す | ボックスの一覧、図鑑、個体情報、⋮ のメニュー | 読むだけ（直すのは画面） |
| [UC3](uc3-leveling.md) | 1 体を目標の Lv まで上げる道のりを知る | おてつだいのレベリング | `uc3` |
| [UC4](uc4-boost-plan.md) | アメブーストに向けて、どの個体にアメとかけらを使うかを決める | 無い（チャットだけ） | `boost` |
| [UC5](uc5-ingredient-usage.md) | エースの食材を活かす料理とチームを決める | 食材活用 | `uc5-data`、`uc5` |
| [UC7](uc7-regular-selection.md) | 同じ系統の中で、レギュラーにする 1 体を選ぶ | レギュラー選抜 | `uc7` |
| [UC8](uc8-update-from-video.md) | ゲームの画面の収録から、個体を足し、直す | 動画・画像で更新 | 無い（読み取りは画面だけ） |

UC6（ゲームのデータの更新）は開発側の作業で、利用者のリポジトリでは行わない。個体の指定のしかたと仮定の当て方は、どの UC も [解決層](resolver.md) を通す。

## 計算の部品の置き場

計算は `calc/js/` にあり、ページ（`src/box/app/`）とコマンド（`scripts/pokesleep.mjs`）の両方が同じファイルを読む。おてつだいの産量の計算の中身は[おてつだいの計算モデル](../calc-helping.md)、%ile の計算の中身は[%ile の計算モデル](../calc-rank.md)と[おてつだい能力の抽選確率計算モデル](../calc-draw.md)にある。

表：計算の部品

| ファイル | 中身 | 使う UC |
|---|---|---|
| `calc/js/uc1.js` | おてつだいの状態を追う計算、個体のステータス | UC1、UC5、UC7 |
| `calc/js/energy.js` | きのみ、食材、スキルのエナジーへの換算 | UC1 |
| `calc/js/effects.js` | エナジーにしないスキルの効果の量 | UC1 |
| `calc/js/rating.js` | 種族の中の順位（%ile） | UC1 |
| `calc/js/analysis.js` | ボーナスも持つ個体の割合と、ほかの種族の値の幅（個体分析） | UC1 |
| `calc/js/resolver.js` | 個体の指定から計算に使う個体を作る（解決層） | すべて |
| `calc/js/box.js` | 画面の条件で個体を作る、時間帯の産量、ゆめのかけらの量、レベリングの結果、系統、反映待ちの束の重ね方 | UC1、UC3、UC7、UC2 |
| `calc/js/growth.js` | EXP、アメ、ゆめのかけら、睡眠とおひるね島の日数 | UC3、UC4 |
| `calc/js/boost.js` | アメブーストの計画の表 | UC4 |
| `calc/js/uc5data.js`、`calc/js/uc5/` | 食材活用の個体の写しと、チームの値 | UC5 |

## チャットで計算するときの個体

チャットのコマンドは、画面と同じ個体（Artifact の DB にある最新の個体）で計算する。読めないときだけ、利用者のリポジトリの `user/my-pokemon.json`（毎日のバックアップの控え。前日までの変更しか入っていない）で計算し、その旨を答えに添える。

ボックスの個体は、`user/my-pokemon.json` に、Artifact の DB の collection `changes` にある反映待ちの束（画面で変えた分）を重ねたものである。コマンドに同じものを渡す手順は次のとおり。

1. ArtifactData で、ボックスの Artifact（URL は `user/owner.json` の `url` の `box`）の collection `changes` の文書を一覧して読む
2. 文書を 1 つずつ、作業用のフォルダ（リポジトリの外）に `<文書の id>.json` として書き出す
3. コマンドに `--pending <フォルダ>` を付ける。画面と同じ重ね方で、すでに当てた束（`user/applied-changes.json`）を除いて重ね、重ねた束の数を標準エラーに出す
4. 一覧が読めなかったら `--pending` を付けずに計算し、答えに「前日のバックアップの個体で計算した」と添える

チャットでは個体を直さない。直したいと言われたら、ボックスの画面で直すよう案内する（[UC2](uc2-box-data.md)）。

## 相談の条件をそのまま渡す

ボックスの「チャットで相談」の文書（`consult/<id>`）の `conditions` は、`uc1-box` と `uc7` に `--cond <ファイル>` でそのまま渡せる。`conditions` を JSON のファイルに書き出して渡すと、画面と同じ条件の引数に読み替える。コマンドに書いた引数は `conditions` より優先するので、条件を 1 つだけ変えた数は、変える引数を足して出す。

```sh
node scripts/pokesleep.mjs uc1-box <個体> --cond cond.json --pending changes/
node scripts/pokesleep.mjs uc1-box <個体> --cond cond.json --pending changes/ --lv 70   # 計算レベルだけ変える
```

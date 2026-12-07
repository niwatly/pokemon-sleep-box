// ボックス 01-busy.js：計算中の印 html[data-busy] の付け外し。中身はテンプレートの src/lib/busy.js（2026-11-30 テンプレートへの戻し（2 回目）でテンプレートへ移し、ここは import だけにした。試験は test/busy.test.mjs）。
// build（scripts/build.mjs）が src/box/app/*.js を名前の順につなぎ、src/box.html の 1 つの <script type="module"> の中身にする（import は module の頭へ持ち上がる）。
// 決まり（CLAUDE.md「途中の面を描き直す関数が、後から始めた計算の印を消さない」）：印の値は「誰が付けたか」（"1:<連番>" は 70-actions の later と afterSlide（busyTake）、
//  "cand" は比較の計算、"uc5" は食材活用の写しの読み込み、"backup" はバックアップの確かめ、"bulk"／"shot" は一括更新の読み取り）。
//  外すのは、自分が付けた印だけ。印は付けた計算ごとに持ち、全部が外れたときに html[data-busy] を消す。後から別の計算が付けていたら、その印が残る
//  （撮影と健全性は印が外れるのを待つ）。属性の値は、まだ残っている印のうち最後に付けたもの（値を読むのは人だけ。試験は有る無しを見る）
//  2026-11-29 backlog 33 段 10 の指摘 2：前は属性の値 1 つだけを持ち、後から付けた印が前の印を上書きした。食材活用の写しの読み込み（"uc5"）の間に
//  タイルを押すと later の "1" が上書きし、later が終えて "1" を外すと、写しが届いて描き直す前に印が無くなった
import { busyOn, busyOnIfFree, busyOff, busyTake } from "./lib/busy.js";

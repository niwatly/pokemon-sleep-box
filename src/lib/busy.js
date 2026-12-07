// 計算中の印 html[data-busy] の付け外し（CLAUDE.md の「守ること」：計算が続く間は html[data-busy] を付け、終えたら外す。撮影と健全性は外れるのを待つ）。
//   import { busyOn, busyOff, busyTake } from "./lib/busy.js";
// 決まり：途中の面を描き直す関数が、後から始めた計算の印を消さない。
//  - 印の値は「誰が付けたか」（計算の名前。呼ぶたびに別の印が要る所は busyTake）。外すのは、自分が付けた印だけ
//  - 印は付けた計算ごとに持ち、全部が外れたときに html[data-busy] を消す。後から別の計算が付けていたら、その印が残る
//  - 属性の値は、まだ残っている印のうち最後に付けたもの（値を読むのは人だけ。試験は有る無しを見る）
//  属性の値を 1 つだけ持つ形にすると、後から付けた印が前の印を上書きし、後の計算が終えて外したときに、前の計算がまだ続いているのに印が無くなる
// DOM の要素は引数で受ける（既定は document.documentElement。test/busy.test.mjs が dataset だけを持つ偽の要素で試す）
const HELD = new WeakMap();
const held = (el) => { let s = HELD.get(el); if (!s) HELD.set(el, (s = new Set())); return s; };
const show = (el, s) => { if (s.size) el.dataset.busy = [...s].at(-1); else delete el.dataset.busy; };
// 印を付ける（同じ印を付け直しても 1 つ）
export function busyOn(tag, el = document.documentElement) { const s = held(el); s.delete(tag); s.add(tag); show(el, s); }
// 印が 1 つも無いときだけ付ける。付けたら true
export function busyOnIfFree(tag, el = document.documentElement) { if (held(el).size || el.dataset.busy) return false; busyOn(tag, el); return true; }
// 自分（tag）の印を外す。外したら true（付けていなければ何もしない）
export function busyOff(tag, el = document.documentElement) { const s = held(el); if (!s.delete(tag)) return false; show(el, s); return true; }
// 呼ぶたびに別の印を付けて、その印を返す（続けて呼んでも、前の呼び出しが後の印を外さない。押すたびに走る計算など）
let seq = 0;
export function busyTake(prefix, el = document.documentElement) { const tag = `${prefix}:${++seq}`; busyOn(tag, el); return tag; }

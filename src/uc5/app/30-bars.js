// 食材活用 30-bars.js：料理の段とチームの段の区画。
// build（scripts/build.mjs）が src/uc5/app/*.js を名前の順につなぎ、1 つの関数 window.UC5MOUNT（'use strict'）に包んで dist/box/uc5/app.js にする。
// ファイルをまたいで同じ関数の中の名前として見える（2026-11-05 区画ごとに分けた。docs/design.md「食材活用の区画」）。
// ボックスが食材活用を開くたびに UC5MOUNT(B) を呼び、1 回分の画面を作る（2026-11-06 iframe から取り込んだ。B はボックスから渡すもの。00-base.js）
// ---------- 4 選ぶ枠（C 案） ----------
// 上の段に 料理の枠、その下に メンバーの枠（エース・サポート 4）。どの枠も「押すとその枠を選び、下の一覧がその枠の候補になる」
// 選んでいる枠をもう一度押すと外す（サポート。2026-11-04 利用者「タップで解除を戻せるのでは」）。外せる枠には右上に ×
function renderMealbar() {
  const meal = mealOf(), f = S.focus;
  const outM = !meal && S.meal ? W[!S.camp].M.meals.find((m) => m.name === S.meal) : null;
  // 2026-11-07 利用者のコメント「一回以下のときも 0.3 みたいにだそうか」: 1 回分に届かなくても札を出す（絵は薄いまま）。
  // 2026-11-05 利用者「料理の一覧の行の縮小版みたいに」: 選んだ料理の絵の右上に回分（×1.6。料理のカードと同じ決まり：メンバーがいて 1 回分に届けば。届かなければ絵を薄く）、
  //  右に料理のエナジー（今のチームの段の合計＝料理のカードの数と同じ）と単位。前は図の左上に「0.53 回分」
  let mv = '';
  if (meal && hasAce()) {
    const mp = VAL.mealPrep(D(), meal), ids = teamIds(S.team), h = Th(), B = allocRows(mp, ids, h), A = VAL.amounts(mp, ids, h);
    let s1 = Infinity; for (let i = 0; i < A.length; i++) s1 = Math.min(s1, A[i] / mp.need[i]);
    const withTeam = ids.length > 1, sc = s1, ok1 = sc >= 1 - 1e-9;
    // 1 回分に届かないときの数は、料理に使える食材が 1 回分の何割集まったか（料理の値 ÷ 料理のエナジー）。いちばん足りない食材の回分だと、持ってこない食材が 1 つあるだけで 0 になる
    const shown = ok1 ? sc : B.V / meal.energy;
    mv = { img: `<span class="mbiw${!withTeam || ok1 ? '' : ' dim'}">${mealIc(meal.name, 'mi')}${withTeam && shown >= 0.05 ? `<b class="vsv num">×${shown.toFixed(1)}</b>` : ''}</span>`, e: `<b class="mbe num" data-meal="${esc(meal.name)}">${fmtE(B.V)}<small>エナジー</small></b>` };
  }
  const base = `<button class="btn mb mbase ${meal ? '' : 'uc5-empty'} ${f === 'meal' ? 'focus' : ''}" data-mealbar="1" aria-pressed="${f === 'meal'}" aria-label="料理${meal ? ' ' + esc(meal.label) : 'を選ぶ'}">${meal ? (mv ? mv.img : mealIc(meal.name, 'mi')) : ''}<span class="mn">${meal ? esc(meal.label) : outM ? esc(outM.label) + 'は入らない' : '＋ 料理を選ぶ'}</span>${mv ? mv.e : ''}</button>`; // 料理が無いときは、メンバーの空き枠と同じ「＋」の形（下向きの印を付けない。2026-11-04 利用者「プルダウンの名残が残りすぎ」）
  // 料理のエナジーは操作の一番の結果なので、前の数から数え上げ／数え下げる（--duration、ease-out。2026-11-06 利用者「全部直そうか」）。動きを減らす設定ではそのまま
  //  料理を替えたときは別の料理の数なので、数えずにその場で替える
  const bar = byId('mealbar'), ob = bar.querySelector('.mbe'), from = ob && meal && ob.dataset.meal === meal.name ? +ob.firstChild.textContent.replace(/,/g, '') : null;
  bar.innerHTML = base;
  const nb = bar.querySelector('.mbe');
  cancelAnimationFrame(mbeRaf);
  if (!nb || from == null || !isFinite(from) || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  const to = +nb.firstChild.textContent.replace(/,/g, ''); if (!isFinite(to) || to === from) return;
  const tn = nb.firstChild, DUR = 200, ease = (t) => 1 - Math.pow(1 - t, 3); let t0 = null;
  tn.textContent = fmtE(from);
  const step = (now) => { if (t0 == null) t0 = now; const r = Math.min(1, (now - t0) / DUR); tn.textContent = fmtE(from + (to - from) * ease(r)); if (r < 1) mbeRaf = requestAnimationFrame(step); };
  mbeRaf = requestAnimationFrame(step);
}
let mbeRaf = 0;
// 2026-11-04（利用者 E1）: エースは ?ace で渡された個体に決まっている（ボックスのその個体の 3 枚目なので）。エースの枠は押せない形（枠も塗りもなし）で、
//  絵と名前だけを出す（エースの印の ★ は 2026-12-01 やめた。利用者「エースの印はなくしていいよ」。エースは先頭の枠で、枠も地も無い形で分かる）。エースを選ぶ一覧は持たない
// 2026-11-04（利用者 E2）: チームの手直しは枠の段で済ませる。埋まった枠を押す＝選んで右上に ×、× か選んだ枠をもう一度押す＝外す（選んだまま空の枠に）。
//  埋まった枠を選んでいる間に候補のカードを押すと入れ替える。空の枠を押すと選ぶ。一覧は足す（入れ替える）だけで、外すのは枠でだけ
function renderSlots() {
  // 名前が 1 行に入らない枠は、絵を小さくして名前を 2 行に折り返す（2026-11-04。「…」で切らず、文字は 13px のまま。幅は canvas で測る）
  const sw = byId('slots').clientWidth, inner = (sw - 4 * 5) / 5 - 6;
  const longN = (nm, bold) => false; // 2026-11-06: 絵があるときは名前を出さないので、名前の長さで絵を縮めない（絵が無い枠は名前を 1 行で「…」）
  byId('slots').innerHTML = S.team.map((key, i) => {
    const m = mem(key); const on = S.focus === i;
    if (i === 0) {
      if (!m) return '<div class="slot ace fixed uc5-none" aria-label="エースなし"><span class="uc5-nm"><span>エースなし</span></span></div>';
      const [lv, ty, nm] = idParts(m);
      return `<div class="slot ace fixed${longN(nm, true) ? ' long' : ''}" role="img" aria-label="エース ${lv} ${esc(ty)} ${esc(nm)}" style="--sc:${colorVar(key)}">${B.aceLv ? `<span class="glv" aria-label="育成後の Lv${B.aceLv} で計算">Lv${B.aceLv}</span>` : ''}${pkImg(m) ? `<img class="uc5-pk" src="${pkImg(m)}" alt="">` : `<span class="lt">${lv} ${esc(ty)}</span>`}<span class="uc5-nm"><span>${esc(nm)}</span></span></div>`; // 育成後で測るときはエースの枠の右上に Lv（2026-11-05。料理の一覧の見出しの行をなくしたので移した）
    }
    const cls = `btn slot sup ${m ? '' : 'uc5-empty'} ${on ? 'focus' : ''}`;
    const lab = 'サポート' + i;
    if (!m) return `<button class="${cls}" data-slot="${i}" aria-pressed="${on}" aria-label="${lab}（空き）">＋</button>`;
    const [lv, ty, nm] = idParts(m);
    const x = on ? '<i class="rmx" aria-hidden="true"></i>' : '';
    return `<button class="${cls}${longN(nm) ? ' long' : ''}" data-slot="${i}" aria-pressed="${on}" aria-label="${lab} ${lv} ${esc(ty)} ${esc(nm)}${x ? '（もう一度押すと外す）' : ''}" style="--sc:${colorVar(key)}">${pkImg(m) ? `<img class="uc5-pk" src="${pkImg(m)}" alt="">` : `<span class="lt">${lv} ${esc(ty)}</span>`}<span class="uc5-nm"><span>${esc(nm)}</span></span>${x}</button>`;
  }).join('');
}

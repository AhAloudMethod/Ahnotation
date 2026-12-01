// ---- RCEA（円形の仮想ジョイスティック・象限色・画面枠の色）。ジョイスティックは動画の外（ツールの列）に置く ----
(() => {
  const { pen } = AH;
  const { opts, h, stored, shown, nowRow, toggle, circleVal, bindHold, stick, RCEA_PAD: PAD, drawRceaFrame, drawRceaThumb, ringOf, showRing } = AH.ui;
  let pad, g, now;   // PAD：円の外に軸のラベルを書く余白
  const stk = stick(true);   // ジョイスティック（円の外は円周に吸着）
  const spring = () => !!opts().spring;
  AH.register({
    id: 'rcea', group: '時間連続・2次元', label: 'RCEA（円形ジョイスティック）', model: 'series', init: { v: 5, a: 5 }, side: 'normal', get animate() { return stk.on(); },
    options: { spring: false },
    writeMode: () => (spring() || stk.on() ? 'armed' : 'hold'), writeAxes: () => ['v', 'a'],
    sample: () => (stk.on() ? stk.val() : spring() && !pen.down ? { v: 5, a: 5 } : pen),
    help: '<p>右の円を押して動かします。画面の枠の色が今の象限を示し、濃さが強度です。</p>',
    mount({ panel }) {
      const box = h('div', { class: 'planeBox rceaBox' });
      pad = h('canvas', { class: 'plane rceaPad', 'aria-label': 'RCEA 仮想ジョイスティック' }); box.appendChild(pad); panel.appendChild(box);
      now = nowRow(box);
      const o = h('div', { class: 'opts' }); toggle(o, 'spring', '離すと中心へ'); box.appendChild(o);
      bindHold(pad, e => circleVal(pad, e, PAD));
    },
    resize() { g = AH.fitCanvas(pad); },
    update(t) {
      if (!g) return;
      const cur = stk.on() ? stk.shown(t) : spring() && !pen.down ? (AH.reviewing() ? stored(t) : { v: 5, a: 5 }) : shown(t);   // 離すと中心へ：押していなければ中心（視聴では記録済みの値）
      const { R, cx, cy } = drawRceaFrame(g, pad.clientWidth);
      drawRceaThumb(g, cx + (cur.v - 5) / 4 * R, cy - (cur.a - 5) / 4 * R);
      showRing(ringOf(cur.v, cur.a), pad.parentNode);   // 画面枠の色：動画の枠（別ウィンドウのときはジョイスティックの枠）
      now(cur);
    },
  });
})();

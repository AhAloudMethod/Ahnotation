// ---- FEELTRACE（円形・位置の色・感情語・縮む円の軌跡） ----
(() => {
  const { pen } = AH;
  const { shown, nowRow, circleVal, bindHold, planeCanvas, trail, stick, FT_PAD: PAD, drawFeeltraceFrame, drawShrinkTrail, drawWritingRing } = AH.ui;
  let c, g, now;
  const stk = stick(true);   // 円の外は円周に吸着
  AH.register({
    vaOnly: true,   // 絵・感情語が VA 前提なので、評価の軸の組にかかわらず VA（core/axes.js）
    id: 'feeltrace', group: '時間連続・2次元', label: 'FEELTRACE（マウス・円形）', model: 'series', init: { v: 5, a: 5 }, side: 'wide', get animate() { return stk.on(); },
    writeMode: () => (stk.on() ? 'armed' : 'hold'), writeAxes: () => ['v', 'a'], sample: () => (stk.on() ? stk.val() : pen),
    help: '<p>中央が中性、円周が最大強度です。</p>',
    mount({ panel }) {
      ({ c } = planeCanvas(panel, 'FEELTRACE の円')); now = nowRow(c.parentNode);
      bindHold(c, e => circleVal(c, e, PAD));
    },
    resize() { g = AH.fitCanvas(c); },
    update(t) {
      if (!g) return;
      const { X, Y } = drawFeeltraceFrame(g, c.clientWidth);
      const cur = stk.on() ? stk.shown(t) : shown(t);
      drawShrinkTrail(g, trail(t, 2, 8, cur), X, Y);   // 過去の位置を縮む円で
      if (AH.isWriting()) drawWritingRing(g, X(cur.v), Y(cur.a));
      now(cur);
    },
  });
})();

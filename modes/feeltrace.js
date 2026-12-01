// ---- FEELTRACE（円形・位置の色・感情語・縮む円の軌跡） ----
(() => {
  const { pen } = AH;
  const { shown, nowRow, circleVal, bindHold, planeCanvas, trail, stick, drawCircleFrame, strength } = AH.ui;
  let c, g, now; const PAD = 30;
  const stk = stick(true);   // 円の外は円周に吸着
  // 感情語の目印（角度: 0=快, 90=高覚醒）。原典の英語の語と配置は論文系/FEELTRACE の図で要確認
  const WORDS = [[20, '喜び'], [55, '興奮'], [100, '驚き'], [125, '恐れ'], [145, '怒り'], [165, '苛立ち'],
                 [200, '悲しみ'], [225, '憂鬱'], [250, '退屈'], [295, '穏やか'], [320, 'くつろぎ'], [340, '満足']];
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
      const { R, cx, cy, X, Y } = drawCircleFrame(g, c.clientWidth, PAD, { cross: true, gap: 12, labels: ['とても活発', 'とても不活発', 'とてもネガティブ', 'とてもポジティブ'] });
      g.textAlign = 'center';
      for (const [deg, wd] of WORDS) { const r = deg * Math.PI / 180; g.fillText(wd, cx + Math.cos(r) * R * 0.72, cy - Math.sin(r) * R * 0.72 + 4); }
      g.textAlign = 'left';
      const cur = stk.on() ? stk.shown(t) : shown(t);
      for (const p of trail(t, 2, 8, cur)) {   // 過去の位置を縮む円で
        const col = AH.gradColor(p.v, p.a), al = strength(AH.intensity(p.v, p.a));
        g.fillStyle = AH.rgba(col, p.age ? 0.5 * al * (1 - p.age) : al);
        g.beginPath(); g.arc(X(p.v), Y(p.a), p.age ? 9 * (1 - p.age) + 2 : 10, 0, 7); g.fill();
      }
      if (AH.isWriting()) { g.strokeStyle = AH.css('--pen'); g.lineWidth = 2; g.beginPath(); g.arc(X(cur.v), Y(cur.a), 12, 0, 7); g.stroke(); }
      now(cur);
    },
  });
})();

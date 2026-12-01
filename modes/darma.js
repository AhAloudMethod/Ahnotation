// ---- DARMA（物理ジョイスティック） ----
(() => {
  const { h, stored, nowRow, squareVal, bindHold, planeCanvas, drawSquareFrame, stick, DARMA_PAD: PAD, drawDarmaMarks, darmaStatus } = AH.ui;
  let c, g, now, stat;
  const stk = stick();   // スティックの位置＝値（遊びの外はスティック、遊びの中は押している間のマウス、どちらもなければ中性）
  AH.register({
    id: 'darma', group: '時間連続・2次元', label: 'DARMA（ジョイスティック・四角平面）', model: 'series', init: { v: 5, a: 5 }, side: 'wide', animate: true,
    writeMode: () => 'armed', writeAxes: () => ['v', 'a'], device: () => true, sample: () => stk.val(),
    help: '<p>スティックの位置がそのまま値です。マウス入力もできます。</p>',
    mount({ panel }) {
      ({ c } = planeCanvas(panel, 'DARMA の平面')); now = nowRow(c.parentNode);
      stat = h('div', { class: 'opts' }); c.parentNode.appendChild(stat);
      bindHold(c, e => squareVal(c, e, PAD));
    },
    resize() { g = AH.fitCanvas(c); },
    update(t) {
      if (!g) return;
      const q = drawSquareFrame(g, c, PAD);
      drawDarmaMarks(g, q, stored(t), stk.val());
      stat.textContent = darmaStatus(AH.padJoy());
      now(stk.shown(t));   // 数値も ○ と同じく、記録オン・スティック・押している間・練習中・聴いてから入力の予覧は今の入力、それ以外は記録済みの値
    },
  });
})();

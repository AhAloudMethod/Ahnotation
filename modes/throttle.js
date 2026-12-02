// ---- Full Throttle の操作（快度・覚醒度を両手で1軸ずつ） ----
(() => {
  const { video } = AH;
  const { follower, h, stored, heldRate, sliders, barRange, barX, drawBar, HOLD_RATE } = AH.ui;
  const follow = follower();
  let c, g; const ctrl = { v: 5, a: 5 };
  const kv = heldRate(['KeyW'], ['KeyS']), ka = heldRate(['ArrowUp'], ['ArrowDown']);
  const sl = sliders();   // 1本目＝横軸、2本目＝縦軸（位置がそのまま値）
  const withPad = () => ({ ...ctrl, ...(sl.owned() ? { pad: 'slider' } : {}) });
  AH.register({
    id: 'throttle', group: '時間連続・2次元', label: 'FullThrottle（両手・1軸ずつ）', model: 'series', init: { v: 5, a: 5 }, side: 'normal', animate: true,
    writeMode: () => 'armed', writeAxes: () => ['v', 'a'], sample: withPad, peek: () => ({ ...ctrl }),
    // 記録オンにした瞬間は、記録オフで動かした位置から始める
    help: '<p>左手 <kbd>W</kbd>/<kbd>S</kbd> で快度、右手 <kbd>↑</kbd>/<kbd>↓</kbd> で覚醒度のレバーを上下します。</p>',
    mount({ panel }) { const box = h('div', { class: 'planeBox' }); c = h('canvas', { class: 'bars', 'aria-label': 'スロットル' }); box.appendChild(c); panel.appendChild(box); },
    resize() { g = AH.fitCanvas(c); },
    tick(dt) {
      if (follow()) { Object.assign(ctrl, stored(video.currentTime)); sl.release(); }   // 追従に戻ったらスライダーを手放す
      const dv = kv.dir(), da = ka.dir();
      if (dv) sl.release(0); if (da) sl.release(1);   // キーを押したらキーが優先
      if (dv || da) follow.touch();
      ctrl.v = AH.r2(AH.clamp(ctrl.v + dv * HOLD_RATE * dt, 1, 9)); ctrl.a = AH.r2(AH.clamp(ctrl.a + da * HOLD_RATE * dt, 1, 9));
      const s0 = sl.get(0), s1 = sl.get(1);   // スライダーを動かしたら、その位置がそのまま値
      if (s0 != null) ctrl.v = s0; if (s1 != null) ctrl.a = s1;
      if (sl.owned()) follow.touch();
    },
    onKey(e) { return kv.key(e, true) || ka.key(e, true); },
    onKeyUp(e) { kv.key(e, false); ka.key(e, false); },
    onBlur() { kv.clear(); ka.clear(); },
    update() {
      if (!g) return;
      const w = c.clientWidth, H = c.clientHeight; g.clearRect(0, 0, w, H);
      const V = AH.ax('v'), A = AH.ax('a');
      const bars = [[V.name, sl.owned(0) ? 'スライダー1' : 'W / S', ctrl.v, AH.css('--axv'), V.hi, V.lo], [A.name, sl.owned(1) ? 'スライダー2' : '↑ / ↓', ctrl.a, AH.css('--axa'), A.hi, A.lo]];
      bars.forEach(([name, keys, val, col, hi, lo], i) => {
        const [y0, y1] = barRange(H), Y = v => y1 - (v - 1) / 8 * (y1 - y0);
        drawBar(g, H, barX(w, i), { name, keys, ends: true, hi, lo, Y, fill: true, val, col, digits: 2, side: i ? 1 : -1 });
      });
      g.textAlign = 'left';
    },
  });
})();

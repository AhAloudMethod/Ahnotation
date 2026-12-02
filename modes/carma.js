// ---- CARMA（1次元スライダー） ----
(() => {
  const { video } = AH;
  const { opts, follower, h, bindDrag, heldRate, sliders, passSelector, carmaRange, drawCarmaBar, HOLD_RATE } = AH.ui;
  const follow = follower();
  let c, g; let ctrl = 5, drag = false;
  const k = heldRate(['ArrowUp'], ['ArrowDown']);
  const sl = sliders();   // 評価している軸の回に1本目を使う（位置がそのまま値）
  const ax = () => opts().axis || 'v';
  const setFromY = e => { const r = c.getBoundingClientRect(), [y0, y1] = carmaRange(r.height); ctrl = AH.r2(AH.clamp(1 + (1 - (e.clientY - r.top - y0) / (y1 - y0)) * 8, 1, 9)); };
  AH.register({
    id: 'carma', group: '時間連続・1次元', label: 'CARMA（1次元スライダー・2回）', model: 'series', init: { v: 5, a: 5 }, side: 'normal', animate: true,
    options: { axis: 'v' },
    writeMode: () => 'armed', writeAxes: () => [ax()], graphAxes: () => [ax()], device: () => true, sample: () => ({ [ax()]: ctrl, ...(sl.owned(0) ? { pad: 'slider' } : {}) }), peek: () => ({ [ax()]: ctrl }),
    help: '<p>快度と覚醒度を1軸ずつ、2回に分けて評価します。マウスか <kbd>↑</kbd>/<kbd>↓</kbd> で動かします。</p>',
    mount({ panel }) {
      const box = h('div', { class: 'planeBox' }); passSelector(box);
      c = h('canvas', { class: 'bars', 'aria-label': 'CARMA スライダー' }); box.appendChild(c); panel.appendChild(box);
      bindDrag(c, e => { drag = true; follow.touch(); sl.release(); setFromY(e); }, e => { if (drag) setFromY(e); }, () => { drag = false; });   // 取り消されたとき（pointercancel）も離す
    },
    resize() { g = AH.fitCanvas(c); },
    tick(dt) {
      if (follow() && !drag) { ctrl = AH.valueAt(ax(), video.currentTime); sl.release(); }   // 追従に戻ったらスライダーを手放す
      if (k.any()) { follow.touch(); sl.release(); ctrl = AH.r2(AH.clamp(ctrl + k.dir() * HOLD_RATE * dt, 1, 9)); }   // キーが優先
      const s = drag ? null : sl.get(0);
      if (s != null) { ctrl = s; follow.touch(); }
    },
    onKey(e) { return k.key(e, true); },
    onKeyUp(e) { k.key(e, false); }, onBlur() { k.clear(); },
    update() {
      if (!g) return;
      const w = c.clientWidth, H = c.clientHeight;
      g.clearRect(0, 0, w, H);
      drawCarmaBar(g, H, w / 2, ax(), ctrl);
    },
  });
})();

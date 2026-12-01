// ---- RankTrace（1次元・上下限なし・ホイール／ジョイスティック・過去の軌跡全体を表示） ----
(() => {
  const { video } = AH;
  const { opts, follower, h, heldRate, passSelector, wheelStep } = AH.ui;
  const follow = follower();
  let c, g; let ctrl = 0;
  let byPad = false;   // 今の値をジョイスティックで動かしたか（書き込みの source を gamepad にする）
  const RATE = 2;  // ↑/↓ キーと、スティックを倒し切ったときの速さ（1秒あたり）
  const k = heldRate(['ArrowUp'], ['ArrowDown']);
  const ax = () => opts().axis || 'v';
  AH.register({
    id: 'ranktrace', group: '時間連続・1次元', label: 'RankTrace（上下限なし）', model: 'series', init: { v: 0, a: 0 }, unbounded: true, side: 'wide', animate: true,
    options: { axis: 'v' },
    writeMode: () => 'armed', writeAxes: () => [ax()], graphAxes: () => [ax()], sample: () => ({ [ax()]: ctrl, ...(byPad ? { pad: 'joy' } : {}) }), peek: () => ({ [ax()]: ctrl }),
    help: '<p>快度と覚醒度を1軸ずつ、2回に分けて評価します。マウスホイールや <kbd>↑</kbd>/<kbd>↓</kbd>で「さっきより上がった／下がった」を入力します。ジョイスティックは倒した量に応じた速さで値が動きます。上限・下限はなく、数値は表示しません。これまでの軌跡全体を見ながら相対的に判断してください。</p>',
    mount({ panel }) {
      const box = h('div', { class: 'planeBox' }); passSelector(box);
      c = h('canvas', { class: 'trace', 'aria-label': 'RankTrace の軌跡' }); box.appendChild(c); panel.appendChild(box);
      c.addEventListener('wheel', e => {
        e.preventDefault();
        follow.touch(); byPad = false;
        ctrl = AH.r2(ctrl + wheelStep(e));
      }, { passive: false });
    },
    resize() { g = AH.fitCanvas(c); },
    tick(dt) {
      if (follow()) ctrl = AH.valueAt(ax(), video.currentTime);
      if (k.any()) { follow.touch(); byPad = false; ctrl = AH.r2(ctrl + k.dir() * RATE * dt); }
      // ジョイスティック：縦の傾き（上＝＋）を速さにする。遊びの内側（離した）ならその値に留まる
      const j = AH.padJoy();
      if (j && j.y) { follow.touch(); byPad = true; ctrl = AH.r2(ctrl + j.y * RATE * dt); }
    },
    onKey(e) { return k.key(e, true); },
    onKeyUp(e) { k.key(e, false); }, onBlur() { k.clear(); },
    update(t) {
      if (!g) return;
      const w = c.clientWidth, H = c.clientHeight;
      g.clearRect(0, 0, w, H);
      AH.ui.drawRankTrace(g, 0, 0, w, H, ax(), t, ctrl);
    },
  });
})();

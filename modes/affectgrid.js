// ---- Affect Grid（9×9） ----
(() => {
  const { S } = AH;
  const { h, toggle, planeCanvas, secStrip, setBoth, autoNext, lockNote, gridFx } = AH.ui;
  let c, g, strip, lock, readout, fx;
  const PAD = 46;   // グリッドの外周：数字（1〜9）と 8 つのラベルを置く
  AH.register({
    vaOnly: true,   // 絵・感情語が VA 前提なので、評価の軸の組にかかわらず VA（core/axes.js）
    id: 'affectgrid', group: '離散', label: 'Affect Grid（9×9・クリック）', model: 'table', side: 'wide', init: { v: 5, a: 5 },
    options: { autoNext: false, prev: true, flash: true },   // prev：直前の区間のマスを薄く出す。flash：押したマスを一瞬光らせる（modes/_shared.js の gridFx）
    help: '<p>今の区間について、グリッドのマスを1つクリックします。横の数字が快度、縦の数字が覚醒度です。帯のマスを押すとその秒へ移動します。</p>',
    mount({ panel, under }) {
      ({ c } = planeCanvas(panel, 'Affect Grid'));
      fx = gridFx(c, () => PAD);
      // 今の区間に入っている値（入れたことが分かるように）
      readout = h('div', { class: 'nowRow agNow' }, '');
      c.parentNode.appendChild(readout);
      const o = h('div', { class: 'opts' }); toggle(o, 'autoNext', '入力後に次の区間へ'); toggle(o, 'prev', '直前の区間のマスを出す'); c.parentNode.appendChild(o);
      strip = secStrip(under); lock = lockNote(c.parentNode);
      c.addEventListener('pointerdown', e => {
        const ij = fx.cellAt(e); if (!ij) return;
        const s = AH.inputSec(); if (s == null) return;
        setBoth(s, ij[0] + 1, 9 - ij[1], 'grid');
        fx.hit(e);
        autoNext(s);
      });
    },
    resize() { g = AH.fitCanvas(c); },
    update() {
      if (lock) lock();
      if (!g) return;
      const w = c.clientWidth, s9 = (w - PAD * 2) / 9, s = AH.curSec();
      g.clearRect(0, 0, w, w);
      const pr = AH.ui.opts().prev, cv = S.data.cells.v[s], ca = S.data.cells.a[s];
      const pv = pr ? S.data.cells.v[s - 1] : null, pa = pr ? S.data.cells.a[s - 1] : null;
      for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
        const x = PAD + i * s9, y = PAD + j * s9;
        if (pv === i + 1 && pa === 9 - j) { g.fillStyle = AH.css('--grid'); g.fillRect(x, y, s9, s9); }
        if (cv === i + 1 && ca === 9 - j) { g.fillStyle = AH.css('--val'); g.fillRect(x, y, s9, s9); }
        g.strokeStyle = AH.css('--line'); g.lineWidth = (i === 4 || j === 4) ? 1.6 : 1; g.strokeRect(x, y, s9, s9);
      }
      fx.draw(g, cv, ca);
      const L = PAD, R = w - PAD, T = PAD, B = w - PAD, M = w / 2;
      g.fillStyle = AH.css('--muted'); g.font = '11px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText('覚醒', M, T - 8); g.fillText('眠気', M, B + 32);
      g.fillText('ストレス', L + 10, T - 8); g.fillText('興奮', R - 10, T - 8); g.fillText('憂鬱', L + 10, B + 32); g.fillText('安堵', R - 10, B + 32);
      g.save(); g.translate(L - 30, M); g.rotate(-Math.PI / 2); g.fillText('不快', 0, 0); g.restore();
      g.save(); g.translate(R + 12, M); g.rotate(Math.PI / 2); g.fillText('快', 0, 0); g.restore();
      g.textAlign = 'left';
      // 今の区間の値
      if (readout) readout.innerHTML = cv != null && ca != null
        ? `${AH.secLabel(s)} の区間　<span class="v">快度 <b>${cv}</b></span><span class="a">覚醒度 <b>${ca}</b></span>`
        : `${s >= 0 && s < AH.nSec() ? AH.secLabel(s) + ' の区間　' : ''}<span class="agEmpty">未入力</span>`;
      strip();
    },
  });
})();

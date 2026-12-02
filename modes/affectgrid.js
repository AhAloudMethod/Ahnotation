// ---- Affect Grid（9×9） ----
(() => {
  const { S } = AH;
  const { h, toggle, planeCanvas, secStrip, setBoth, autoNext, lockNote, gridFx, GRID_PAD: PAD, drawAffectGrid, agReadout } = AH.ui;
  let c, g, strip, lock, readout, fx;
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
      const s = AH.curSec(), pr = AH.ui.opts().prev, cv = S.data.cells.v[s], ca = S.data.cells.a[s];
      drawAffectGrid(g, c.clientWidth, PAD, cv, ca, pr ? S.data.cells.v[s - 1] : null, pr ? S.data.cells.a[s - 1] : null, fx);
      if (readout) readout.innerHTML = agReadout(s, cv, ca);   // 今の区間の値
      strip();
    },
  });
})();

// ---- Affect Grid（9×9） ----
(() => {
  const { S } = AH;
  const { h, toggle, planeCanvas, secStrip, setBoth, autoNext, lockNote, gridFx, GRID_PAD: PAD, drawAffectGrid, agReadout, nvBox } = AH.ui;
  let c, g, strip, lock, readout, fx, nvWrap, nvSync;
  AH.register({
    vaOnly: true,   // 絵・感情語が VA 前提なので、評価の軸の組にかかわらず VA（core/axes.js）
    id: 'affectgrid', group: '離散', label: 'Affect Grid（9×9・クリック）', model: 'table', side: 'wide', init: { v: 5, a: 5 },
    // prev：直前の区間のマスを薄く出す。flash：押したマスを一瞬光らせる（modes/_shared.js の gridFx）。novoice：発声なしのボタンを出す（マスに 0 が無いため）
    options: { autoNext: false, prev: true, flash: true, novoice: true },
    help: '<p>今の区間について、グリッドのマスを1つクリックします。横の数字が快度、縦の数字が覚醒度です。声のない区間は「発声なし」を押すと 0 になります（もう一度押すと空欄に戻ります）。帯のマスを押すとその秒へ移動します。</p>',
    mount({ panel, under }) {
      const { box } = planeCanvas(panel, 'Affect Grid');
      c = box.firstChild;
      fx = gridFx(c, () => PAD);
      // 今の区間に入っている値（入れたことが分かるように）
      readout = h('div', { class: 'nowRow agNow' }, '');
      c.parentNode.appendChild(readout);
      const o = h('div', { class: 'opts' }); toggle(o, 'autoNext', '入力後に次の区間へ'); toggle(o, 'prev', '直前の区間のマスを出す'); toggle(o, 'novoice', '発声なしのボタンを出す'); c.parentNode.appendChild(o);
      // 発声なしのボタン（グリッドの上）。入れ先はマスを押したときと同じ（inputSec：評価区間の外なら入れない）で、0 にしたら「入力後に次の区間へ」に従う。
      // 対象の区間はグリッドの下の区間の値の欄（curSec）に出ているので、ボタンの欄の「対象：」は出さない（グリッドを下げすぎない）
      nvWrap = h('div'); panel.insertBefore(nvWrap, box);
      nvSync = nvBox(nvWrap, ['v', 'a'], (s, on) => { if (on) autoNext(s); }, { input: AH.inputSec, show: AH.curSec });
      nvWrap.querySelector('.curveTgt').hidden = true;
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
      if (nvWrap) { nvWrap.hidden = !AH.ui.opts().novoice; nvSync(); }
      if (!g) return;
      const s = AH.curSec(), pr = AH.ui.opts().prev, cv = S.data.cells.v[s], ca = S.data.cells.a[s];
      drawAffectGrid(g, c.clientWidth, PAD, cv, ca, pr ? S.data.cells.v[s - 1] : null, pr ? S.data.cells.a[s - 1] : null, fx);
      if (readout) readout.innerHTML = agReadout(s, cv, ca);   // 今の区間の値
      strip();
    },
  });
})();

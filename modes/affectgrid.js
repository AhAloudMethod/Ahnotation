// ---- Affect Grid（9×9） ----
(() => {
  const { S } = AH;
  const { h, toggle, planeCanvas, secStrip, setBoth, autoNext, lockNote } = AH.ui;
  let c, g, strip, lock, readout;
  const PAD = 46;   // グリッドの外周：数字（1〜9）と 8 つのラベルを置く
  let hover = null;   // マウスが乗っているマス [i, j]
  let flash = null;   // 入れたマスを一瞬強調する { i, j, at }
  const FLASH_MS = 300;
  const cellAt = e => {
    const r = c.getBoundingClientRect(), s9 = (c.clientWidth - PAD * 2) / 9;
    const i = Math.floor((e.clientX - r.left - PAD) / s9), j = Math.floor((e.clientY - r.top - PAD) / s9);
    return i < 0 || i > 8 || j < 0 || j > 8 ? null : [i, j];
  };
  const same = (a, b) => (a && a.join()) === (b && b.join());
  function animateFlash() {
    AH.refresh();
    if (flash && performance.now() - flash.at < FLASH_MS) requestAnimationFrame(animateFlash); else { flash = null; AH.refresh(); }
  }
  AH.register({
    vaOnly: true,   // 絵・感情語が VA 前提なので、評価の軸の組にかかわらず VA（core/axes.js）
    id: 'affectgrid', group: '離散', label: 'Affect Grid（9×9・クリック）', model: 'table', side: 'wide', init: { v: 5, a: 5 },
    options: { autoNext: false, prev: true },   // prev：直前の区間のマスを薄く出す
    help: '<p>今の区間について、グリッドのマスを1つクリックします。横の数字が快度、縦の数字が覚醒度です。帯のマスを押すとその秒へ移動します。</p>',
    mount({ panel, under }) {
      ({ c } = planeCanvas(panel, 'Affect Grid'));
      // 今の区間に入っている値（入れたことが分かるように）
      readout = h('div', { class: 'nowRow agNow' }, '');
      c.parentNode.appendChild(readout);
      const o = h('div', { class: 'opts' }); toggle(o, 'autoNext', '入力後に次の区間へ'); toggle(o, 'prev', '直前の区間のマスを出す'); c.parentNode.appendChild(o);
      strip = secStrip(under); lock = lockNote(c.parentNode);
      c.addEventListener('pointerdown', e => {
        const ij = cellAt(e); if (!ij) return;
        const s = AH.inputSec(); if (s == null) return;
        const [i, j] = ij;
        setBoth(s, i + 1, 9 - j, 'grid');
        flash = { i, j, at: performance.now() }; requestAnimationFrame(animateFlash);
        autoNext(s);
      });
      c.addEventListener('pointermove', e => { const ij = cellAt(e); if (!same(ij, hover)) { hover = ij; AH.refresh(); } });
      c.addEventListener('pointerleave', () => { if (hover) { hover = null; AH.refresh(); } });
    },
    resize() { g = AH.fitCanvas(c); },
    update() {
      if (lock) lock();
      if (!g) return;
      const w = c.clientWidth, s9 = (w - PAD * 2) / 9, s = AH.curSec();
      g.clearRect(0, 0, w, w);
      const pr = AH.ui.opts().prev, cv = S.data.cells.v[s], ca = S.data.cells.a[s];
      const pv = pr ? S.data.cells.v[s - 1] : null, pa = pr ? S.data.cells.a[s - 1] : null;
      const val = AH.css('--val'), line = AH.css('--line');
      for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
        const x = PAD + i * s9, y = PAD + j * s9;
        if (pv === i + 1 && pa === 9 - j) { g.fillStyle = AH.css('--grid'); g.fillRect(x, y, s9, s9); }
        if (cv === i + 1 && ca === 9 - j) { g.fillStyle = val; g.fillRect(x, y, s9, s9); }
        g.strokeStyle = line; g.lineWidth = (i === 4 || j === 4) ? 1.6 : 1; g.strokeRect(x, y, s9, s9);
      }
      // マウスが乗っているマス：枠で示す
      if (hover) { g.strokeStyle = val; g.lineWidth = 2; g.strokeRect(PAD + hover[0] * s9 + 1, PAD + hover[1] * s9 + 1, s9 - 2, s9 - 2); }
      // 入れた直後：押したマスが一瞬明るくなって戻る（今の区間のマスなら白く、次の区間へ移っていれば値の色で薄く）
      if (flash) {
        const k = Math.min(1, (performance.now() - flash.at) / FLASH_MS), on = cv === flash.i + 1 && ca === 9 - flash.j;
        g.save(); g.globalAlpha = (on ? 0.45 : 0.35) * (1 - k); g.fillStyle = on ? '#fff' : val;
        g.fillRect(PAD + flash.i * s9 + 1, PAD + flash.j * s9 + 1, s9 - 2, s9 - 2); g.restore();
      }
      const L = PAD, R = w - PAD, T = PAD, B = w - PAD, M = w / 2;
      // 数字：横＝快度 1〜9（下）、縦＝覚醒度 1〜9（左）。今の区間の値は太字・色付き
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let k = 1; k <= 9; k++) {
        const on = cv === k;
        g.fillStyle = on ? val : AH.css('--ink'); g.font = `${on ? '700 ' : ''}13px system-ui, sans-serif`;
        g.fillText(String(k), PAD + (k - 0.5) * s9, B + 10);
      }
      g.textAlign = 'right';
      for (let k = 1; k <= 9; k++) {
        const on = ca === k;
        g.fillStyle = on ? val : AH.css('--ink'); g.font = `${on ? '700 ' : ''}13px system-ui, sans-serif`;
        g.fillText(String(k), L - 6, PAD + (9 - k + 0.5) * s9);
      }
      g.textBaseline = 'alphabetic';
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

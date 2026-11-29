// 評価グラフの欄の高さ：枠の上の縁のつまみを上下にドラッグして、評価者が評価グラフの本体（F0 の帯を除く）の高さを変える。
// 拡大の入力欄（core/curve-zoom.js）は評価グラフの欄に重ねて出すので、一緒に高くなる。高くした分は動画が縮み、下の表（#under）の高さは変わらない。
// 下限 160 px、上限は動画の行（main の 1fr の行）が 120 px になるまで。高さは保存し、画面が小さいときは上限まで縮める（保存した値は変えない）
(() => {
  const _ = AH._;
  const { $, tl, clamp, addLog } = _;
  const MIN_H = 160, MIN_ROW = 120, F0_H = 56, KEY = 'ahann_tlH';
  const grip = $('tlGrip');
  // 評価グラフの欄が出ていない。評価グラフを消していても、拡大の入力欄を開いている間は欄が出る（style.css）
  const hidden = () => tl.parentElement.offsetParent === null;

  const bodyH = () => tl.clientHeight - (document.body.classList.contains('f0') ? F0_H : 0);
  // 上限：今の高さに、動画の行の 120 px を超える分を足した高さ。行の高さは今の高さを含んだ値なので、続けて当てても動かない
  function tlHeightMax() {
    if (hidden()) return Infinity;
    const rows = getComputedStyle(document.querySelector('main')).gridTemplateRows.split(' ').map(parseFloat);
    // 1fr の行：幅 900 px 以下の 1 列表示では 2 行目（右の欄）。別ウィンドウのときは幅に関係なく 1 行目（style.css の body.pip main）
    const narrow = window.innerWidth <= 900 && !document.body.classList.contains('pip');
    const fr = rows[narrow ? 1 : 0];
    return Number.isFinite(fr) ? Math.max(MIN_H, bodyH() + fr - MIN_ROW) : Infinity;
  }
  function saved() {
    try { const v = parseFloat(localStorage.getItem(KEY)); return Number.isFinite(v) ? v : null; } catch (_) { return null; }
  }
  function store(px) {
    try { if (px == null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, String(px)); } catch (_) {}
  }
  // 高さを当てる。null なら CSS の既定（160 px、別ウィンドウのときは画面に合わせた高さ）に戻す
  function apply(px) {
    if (px == null) { document.body.style.removeProperty('--tlH'); return; }
    document.body.style.setProperty('--tlH', Math.round(clamp(px, MIN_H, tlHeightMax())) + 'px');
  }
  // ドラッグ：上へ動かすと高くなる。評価グラフのシークやなぞる操作には渡さない
  let drag = null;
  // 画面の大きさが変わったときに当て直す（core/layout.js の resize）。ドラッグ中は高さが変わるたびに呼ばれるので、ドラッグの値を当てる
  function fitTlHeight() { if (!hidden()) apply(drag ? drag.want : saved()); }
  grip.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    grip.setPointerCapture(e.pointerId); grip.classList.add('drag');
    drag = { y0: e.clientY, h0: bodyH(), want: bodyH(), moved: false };
  });
  grip.addEventListener('pointermove', e => {
    if (!drag || (!drag.moved && Math.abs(e.clientY - drag.y0) < 2)) return;
    drag.moved = true; apply(drag.want = drag.h0 + (drag.y0 - e.clientY));
  });
  const up = () => {
    if (!drag) return;
    const moved = drag.moved; drag = null; grip.classList.remove('drag');
    if (!moved) return;   // クリック・ダブルクリックだけなら、保存した高さ（画面に合わせて縮めている値）を上書きしない
    const px = bodyH(); store(px); addLog('tl_height', { value: String(px) });
  };
  grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
  grip.addEventListener('dblclick', e => {
    e.preventDefault(); e.stopPropagation();
    store(null); apply(null); addLog('tl_height', { value: 'reset' });
  });

  fitTlHeight();
  Object.assign(_, { fitTlHeight, tlHeightMax });
})();

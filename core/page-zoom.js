// ページ全体の拡大を止める：評価グラフを拡大するつもりで、グラフの外で Ctrl＋ホイールやピンチをしてページごと拡大してしまう誤操作を防ぐ。
// 評価グラフの上の Ctrl＋ホイールは core/timeline.js がそのまま時間軸の拡大に使う。Ctrl＋0 は、拡大してしまったページを戻せるよう止めない
(() => {
  // Ctrl／Cmd＋ホイール（トラックパッドのピンチもこれで届く）
  window.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) e.preventDefault(); }, { passive: false });
  // Ctrl／Cmd＋「+」「-」「=」「;」「_」とテンキーの ＋ −
  const ZOOM_KEYS = new Set(['+', '-', '=', ';', '_']), ZOOM_CODES = new Set(['NumpadAdd', 'NumpadSubtract']);
  window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (ZOOM_KEYS.has(e.key) || ZOOM_CODES.has(e.code))) e.preventDefault();
  });
  // Safari のピンチ
  for (const type of ['gesturestart', 'gesturechange']) window.addEventListener(type, e => e.preventDefault());
})();

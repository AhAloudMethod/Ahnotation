// 動画の読み込み・再生制御・ヘッダーのボタン
(() => {
  const _ = AH._;
  const { $, video, S, clamp, addLog, syncRangeUI, pen, endStroke, setArmed, refresh, selectMode, switchMode, newSession } = _;
  // ---------- 動画 ----------
  // シーク：前のシーク（フレームの読み込み）が終わる前に来た指示は最後の 1 つだけ残し、終わったらそこへ移る。
  // グラフのシークの帯をドラッグすると指示が続けて来るので、そのたびに位置を変えると詰まってカクカクする（止まっているときに目立つ）
  let pending = null;
  function seekTo(t) {
    if (!S.meta.duration) return;
    t = clamp(t, 0, S.meta.duration);
    if (video.seeking) { pending = t; refresh(); return; }
    pending = null; video.currentTime = t;
  }
  const seekTarget = () => (pending != null ? pending : video.currentTime);   // 向かっている位置（再生位置の線と時刻の表示に使う）
  function togglePlay() { if (!video.src) return; video.paused ? video.play() : video.pause(); }

  $('openBtn').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    openVideoFile(f);
    e.target.value = '';
  });
  // 動画のファイルを開く。onReady は読み込み（復元・評価区間の設定）を終えた後に呼ぶ（実験モードが使う）。
  // 開けない（形式に対応していない・壊れている）ときは onError(msg) を呼ぶ。無ければ知らせを出す
  function openVideoFile(f, onReady, onError) {
    setArmed(false); pen.down = false;   // 練習中の記録オンも解除
    if (video.src) { endStroke('reload'); _.autosave(); URL.revokeObjectURL(video.src); }
    video.src = URL.createObjectURL(f);
    _.videoFile = f;   // フレームレートをファイルの情報から読むのに使う（core/frame.js）
    S.videoSig = '';
    video.hidden = false; $('empty').hidden = true;
    S.meta.video_file = f.name; S.meta.participant = $('pid').value.trim();
    if (_.loadF0) _.loadF0(f);   // 動画の音声の F0 を計算しておく（表示しないときも。設定でいつでも出せるように）
    const fail = () => {
      video.removeEventListener('loadedmetadata', ready);
      const msg = `動画「${f.name}」を開けません（形式に対応していないか、ファイルが壊れています）`;
      addLog('video_error', { detail: `${f.name} code=${video.error ? video.error.code : ''}` });
      $('status').textContent = msg;
      if (onError) onError(msg); else alert(msg);
    };
    const ready = () => {
      video.removeEventListener('error', fail);
      S.meta.duration = video.duration;
      _.tlViewReset();   // 評価グラフのズームを動画全体に戻す（core/timeline.js）
      S.meta.range = null; S.meta.ref = null;   // 基準音声の時刻は実験モードで setup.json から当てる（core/ref.js）
      S.videoSig = `${f.size}:${video.duration.toFixed(2)}`;
      const imported = _.takeImport();   // 動画を開く前に読み込んだ結果（core/import.js）
      if (!imported && !_.tryRestore()) newSession(`${f.name} dur=${video.duration.toFixed(3)} mode=${S.meta.mode}`);
      // この動画に覚えてある評価区間を使う（ファイル名を変えていても）。実験モードでは使わない（区間は setup.json か、再開した試行の区間）。読み込んだ結果は、その区間を使う
      const saved = imported || (_.expOn && _.expOn()) ? null : _.loadRange(f.name, S.videoSig);
      if (saved) {
        if (JSON.stringify(saved) !== JSON.stringify(S.meta.range)) { S.meta.range = saved; addLog('range_restore', { detail: JSON.stringify(saved) }); }
        _.saveRange();   // 今の名前でも覚え直す
      }
      video.playbackRate = +$('rate').value;
      selectMode(S.meta.mode, true); syncRangeUI(); refresh();
      if (onReady) onReady();
    };
    video.addEventListener('loadedmetadata', ready, { once: true });
    video.addEventListener('error', fail, { once: true });
  }
  video.addEventListener('play', () => { pen.clickEdit = false; addLog('play'); refresh(); });
  video.addEventListener('pause', () => { endStroke('pause'); addLog('pause'); refresh(); });
  video.addEventListener('seeking', () => endStroke('seek'));
  video.addEventListener('seeked', () => {
    if (pending != null) { const t = pending; pending = null; video.currentTime = t; return; }   // 待っていた指示へ移る（途中の位置はログに残さない）
    addLog('seek', { detail: 'from ' + S.lastTime.toFixed(4) }); S.lastTime = video.currentTime; refresh();
  });
  video.addEventListener('ended', () => { endStroke('ended'); addLog('ended'); });
  $('rate').addEventListener('change', e => { video.playbackRate = +e.target.value; addLog('rate', { value: e.target.value }); e.target.blur(); refresh(); });
  $('pid').addEventListener('change', e => {
    const id = e.target.value.trim();
    if (!_.renameParticipant(S.meta.participant, id)) e.target.value = S.meta.participant;
    _.refresh();   // 参加者 ID で変わる表示（PANAS の項目の並び）をすぐ更新する
  });
  // Enter・Esc で入力欄を抜ける（カーソルが残ると、数字キーが方式の入力にならず ID の末尾に入る）。change は blur で確定する
  $('pid').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.target.blur(); } });
  $('mode').addEventListener('change', e => { switchMode(e.target.value); e.target.blur(); });
  $('playBtn').addEventListener('click', e => { togglePlay(); e.target.blur(); });
  $('backBtn').addEventListener('click', e => { seekTo(seekTarget() - 1); e.target.blur(); });
  $('fwdBtn').addEventListener('click', e => { seekTo(seekTarget() + 1); e.target.blur(); });
  $('armBtn').addEventListener('click', e => { setArmed(!S.armed); e.target.blur(); });
  $('resetBtn').addEventListener('click', e => {
    e.currentTarget.blur();
    if (!S.data || !confirm(_.mod('この動画・方式の評価の値をすべて消して、初期値に戻します（Ctrl+Z で戻せます）。よろしいですか？'))) return;
    _.resetData();
  });
  // 動画のシークバー（評価グラフを閉じているときに出す）。評価の区間を区切って並べ、今の区間を色で示し、再生位置は縦の線で示す。
  // クリック・ドラッグでその時刻へ移る。canvas なのでフォーカスを取らず、Enter・Space・←→ はそのままツールに届く
  const sc = $('seekCanvas');
  let seekDrag = false;
  const seekT = e => { const r = sc.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1) * (S.meta.duration || 0); };
  sc.addEventListener('pointerdown', e => {
    if (!S.meta.duration || e.button !== 0) return;
    seekDrag = true; sc.setPointerCapture(e.pointerId); seekTo(seekT(e));
  });
  sc.addEventListener('pointermove', e => { if (seekDrag) seekTo(seekT(e)); });
  const seekEnd = () => { if (!seekDrag) return; seekDrag = false; refresh(); };
  sc.addEventListener('pointerup', seekEnd); sc.addEventListener('pointercancel', seekEnd);
  function syncSeekBar() {
    if (!sc.offsetWidth) return;   // 隠れているとき（評価グラフを開いている）は描かない
    const dpr = window.devicePixelRatio || 1, W = Math.round(sc.clientWidth * dpr), H = Math.round(sc.clientHeight * dpr);
    if (sc.width !== W || sc.height !== H) { sc.width = W; sc.height = H; }
    const g = sc.getContext('2d'), cs = getComputedStyle(document.body), col = k => cs.getPropertyValue(k).trim();
    g.clearRect(0, 0, W, H);
    const d = S.meta.duration || 0, x = t => d ? t / d * W : 0;
    const y0 = Math.round(H * 0.2), bh = H - 2 * y0;
    g.fillStyle = col('--line'); g.fillRect(0, y0, W, bh);   // 動画全体（評価区間の外）
    if (!d) return;
    const t = seekTarget(), n = _.nSec(), cur = _.binAt(t);
    const gap = Math.max(1, Math.round(dpr));
    for (let s = 0; s < n; s++) {
      const a = x(_.binStart(s)), b = x(Math.min(_.binEnd(s), d));
      g.fillStyle = s === cur ? col('--val') : col('--panel');
      g.fillRect(a, y0, Math.max(1, b - a - gap), bh);
    }
    const lw = Math.max(2, Math.round(2 * dpr));   // 再生位置の線（両端でも切れないように内側へ寄せる）
    g.fillStyle = col('--ink'); g.fillRect(clamp(Math.round(x(t) - lw / 2), 0, W - lw), 0, lw, H);
  }
  $('graphEdit').addEventListener('change', e => { addLog('graph_edit', { value: e.target.checked }); e.target.blur(); });

  Object.assign(_, { seekTo, seekTarget, togglePlay, openVideoFile, syncSeekBar });
})();

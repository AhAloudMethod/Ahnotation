// カスタム：設計軸を自由に組み合わせる（先行研究にない組み合わせも作れる）
(() => {
  const { S, pen, video } = AH;
  const { opts, follower, h, stored, shown, nowRow, armHint, squareVal, circleVal, drawSquareFrame, drawCircleFrame, posColor, ringOf, showRing, drawTrailLine, GRID_PAD, barRange, barX, barFrac, drawBar, FT_PAD, drawFeeltraceFrame, drawShrinkTrail, drawWritingRing, RCEA_PAD, drawRceaFrame, drawRceaThumb, EMUJOY_PAD, DARMA_PAD, drawEmujoyDot, drawDarmaMarks, darmaStatus, carmaRange, drawCarmaBar, drawRankTrace, drawAffectGrid, agReadout, HOLD_RATE, wheelStep, gridFx, trail, secStrip, placeNow, nineRow, xlTable, xlRef, cutBox, nvBox, autoNext, samRows, drawFace, heldRate, stick, sliders, rankPad } = AH.ui;
  const o = () => opts();
  const follow = follower();
  // インタフェース（rep）。grid・sam・buttons は1〜9の整数だけ、rank8 は変化の方向（相対イベント）
  // excel は Excel の評価シート（区間ごとのセルにキーボードで入れる。値は整数か小数を選ぶ）
  const REPS = { plane: '四角平面', circle: '円', grid: '9×9グリッド', sam: 'SAMの絵', buttons: '1〜9ボタン', excel: 'Excel（セル）', sliders: 'スライダー2本', rank8: '8方向ボタン（変化の方向）' };
  const nine = r => ['grid', 'sam', 'buttons'].includes(r);
  // values：値の刻み（real＝連続。1〜9 の小数、int＝離散。1〜9 の整数）。インタフェースとは別に選ぶ
  // cuts：区間の区切り（fixed＝事前設定の区切り、sec1＝1秒固定。どちらも編集できない、self＝自分で区切る。Excel だけ）
  // curve：区間内で変化を使うか（on／off。Excel だけ）。選んだ区間だけ、区間の中の動きをグラフで入れる（core/curve.js）
  // curveInput：区間内で変化の入れ方（both＝描く・テンプレートの両方、draw＝描くだけ、template＝テンプレートだけ）
  // look：見た目。インタフェースごとに、元の方式（先行研究）と同じ描き方を選ぶ（plain＝カスタムの標準）。顔・軌跡・色などのフィードバックとは別に選べる
  //   円：feeltrace（とても〜の軸の語・感情語・縮む円の軌跡）・rcea（象限の色・白いつまみ）、四角：emujoy・darma（記録値の●と入力の○）、
  //   スライダー（絶対）：throttle（キーの札・中立からの塗り）・carma（1〜9 の目盛りの数字）、スライダー（相対）：ranktrace（軌跡のグラフ）、
  //   1〜9ボタン：key（大きな数値・キーの札・中立）、9×9グリッド：affectgrid（四隅の語・直前の区間のマス・区間の値）
  const DEF = { time: 'cont', rep: 'plane', input: 'mouse', dims: 'both', scale: 'abs', values: 'real', look: 'plain', face: false, trail: true, color: false, border: false, autoNext: false, cuts: 'fixed', curve: 'off', curveInput: 'both' };
  const looksOf = n => (n.rep === 'circle' ? [['feeltrace', 'FEELTRACE'], ['rcea', 'RCEA']] : n.rep === 'plane' ? [['emujoy', 'EMuJoy'], ['darma', 'DARMA']]
    : n.rep === 'sliders' ? (n.time === 'cont' && n.scale === 'rel' ? [['ranktrace', 'RankTrace']] : [['throttle', 'FullThrottle'], ['carma', 'CARMA']])
    : n.rep === 'buttons' ? [['key', 'テンキー']] : n.rep === 'grid' ? [['affectgrid', 'Affect Grid']] : []);
  const P = (t, r, i, extra = {}) => ({ ...DEF, time: t, rep: r, input: i, ...extra });
  const PRESETS = {
    emujoy: ['EMuJoy', P('cont', 'plane', 'mouse', { face: true, look: 'emujoy' })],
    feeltrace: ['FEELTRACE', P('cont', 'circle', 'mouse', { color: true, look: 'feeltrace' })],
    rcea: ['RCEA', P('cont', 'circle', 'mouse', { color: true, border: true, trail: false, look: 'rcea' })],
    darma: ['DARMA', P('cont', 'plane', 'gamepad', { trail: false, look: 'darma' })],
    throttle: ['FullThrottle', P('cont', 'sliders', 'keyboard', { trail: false, look: 'throttle' })],
    carma: ['CARMA', P('cont', 'sliders', 'mouse', { dims: 'v', trail: false, look: 'carma' })],
    ranktrace: ['RankTrace', P('cont', 'sliders', 'mouse', { dims: 'v', scale: 'rel', trail: false, look: 'ranktrace' })],
    key: ['テンキー', P('cont', 'buttons', 'keyboard', { trail: false, look: 'key' })],
    affectgrid: ['Affect Grid', P('disc', 'grid', 'mouse', { trail: false, look: 'affectgrid' })],
    sam: ['SAM', P('disc', 'sam', 'mouse', { trail: false })],
    affectrank: ['AffectRank', P('cont', 'rank8', 'mouse', { trail: false })],
    excel: ['Excel', P('disc', 'excel', 'keyboard', { values: 'int', trail: false })],
  };
  const KEYS = Object.keys(DEF).filter(k => !['autoNext', 'cuts', 'curve', 'curveInput'].includes(k));   // 区切りの選び方・区間内で変化はプリセットの判定に使わない
  function normalize(x) {
    const n = { ...DEF, ...x };
    if ((nine(n.rep) || n.time === 'disc') && n.input === 'gamepad') n.input = 'mouse';
    if (!(n.rep === 'sliders' && n.time === 'cont')) n.scale = 'abs';
    if (n.scale === 'rel' && n.input === 'gamepad') n.input = 'mouse';   // 相対尺度はホイールかキーで動かす（ゲームパッドの入力は無い）
    if (n.rep === 'rank8') Object.assign(n, { time: 'cont', input: n.input === 'gamepad' ? 'mouse' : n.input, face: false, trail: false, color: false, border: false });
    if (n.rep === 'excel') Object.assign(n, { time: 'disc', input: 'keyboard', face: false, trail: false, color: false, border: false, autoNext: false });
    else n.cuts = 'fixed';
    if (!['fixed', 'sec1', 'self'].includes(n.cuts)) n.cuts = 'fixed';
    if (nine(n.rep) || n.rep === 'rank8') n.values = 'int';
    if (n.scale === 'rel') n.values = 'real';
    if (n.values === 'curve') Object.assign(n, { values: 'real', curve: 'on' });   // 前の版の書き方（値の「区間内で変化」）
    if (n.rep !== 'excel') n.curve = 'off';
    if (!['both', 'draw', 'template'].includes(n.curveInput)) n.curveInput = 'both';
    if (!looksOf(n).some(([k]) => k === n.look)) n.look = 'plain';   // そのインタフェースに無い見た目は標準
    return n;
  }
  const rank = () => o().rep === 'rank8';
  const xl = () => o().rep === 'excel';
  const curve = () => xl() && o().curve === 'on';
  // 区間内で変化：今の入れ方（draw＝描く、template＝テンプレート）と、テンプレートで入れる形
  const CURVE_SHAPES = [['line', '直線'], ['early', '前半で変化'], ['late', '後半で変化']];
  let curveToolSel = 'draw', curveShapeSel = 'line';
  const curveTool = () => (o().curveInput === 'both' ? curveToolSel : o().curveInput);
  // 区間内で変化のパネル。対象の区間は、直前にクリックしたセルかグラフで押した区間（動画の位置が動いていなければ）か、今の区間（AH.ui.cellSec）。
  // 対象の区間は欄の文字・表の列の枠・グラフの枠で示す
  //  - 「なぞって評価する」（トグル）：対象の区間を変化の区間にする／普通のセルに戻す（区間の平均を丸めた値）
  //  - 「発声なし」（トグル）：対象の区間を両軸 0 にする／空欄に戻す（普通のセルでも、変化の区間でも）
  //  - 入れ方の切り替え（両方のときだけ）：対象の区間が普通のセルなら、変化の区間にしてから入れ方を切り替える
  //  - 入れ方の切り替え（両方のときだけ）と形のボタン。形のボタンは、次にテンプレートで入れる形を選び、対象の変化の区間に値があればその形に変える。
  //    描くときは次に入れる形が無いので、形のボタンを光らせない。描くときに形のボタンを押すと、テンプレートに切り替える
  let curveSync = () => {};
  // ショートカットキー：描く＝D、テンプレート＝T、形はボタンの並び順に Q・W・E、拡大＝F。押すとそのボタンを押したのと同じ（セルに入れている間も効く）
  const CURVE_KEYS = { draw: 'D', template: 'T', line: 'Q', early: 'W', late: 'E', zoom: 'F' };
  let curveKeyBtns = {};
  function curveKey(e) {
    if (!curve() || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
    const b = curveKeyBtns[e.code];
    if (!b || !b.isConnected) return false;
    b.click(); return true;
  }
  function curveBox(panel) {
    const box = h('div', { class: 'planeBox curveBox' }, '<div class="refTitle">区間内で変化</div>');
    const tgtL = h('div', { class: 'curveTgt' }); box.appendChild(tgtL);
    const btn = (label, cls, fn) => h('button', { type: 'button', class: cls, onclick: e => { e.currentTarget.blur(); if (!AH.reviewing()) { fn(); sync(); } } }, label);
    const tgt = () => AH.ui.cellSec();
    const isCv = s => act().some(ax => AH.curveIsCurve(ax, s));
    const row = h('div', { class: 'curveShapes' });
    // なぞって評価する：変化の区間にしたら、拡大の入力欄（core/curve-zoom.js）を開く
    const markB = btn('なぞって評価する', 'mark', () => { const s = tgt(); if (isCv(s)) AH.curveUnmark(s, act()); else if (AH.curveMark(s, act())) AH.curveZoom(s); });
    const nvB = btn('発声なし', 'novoice', () => AH.curveNoVoice(tgt(), act()));
    // 拡大：対象の区間を 1 軸ずつ画面いっぱいに出してなぞる（普通のセルなら変化の区間にしてから）。開いていれば閉じる
    const zoomB = btn('拡大', 'zoom', () => { const s = tgt(); if (!isCv(s)) AH.curveMark(s, act()); AH.curveZoomToggle(s); });
    zoomB.dataset.k = 'zoom';
    row.appendChild(markB); row.appendChild(nvB); row.appendChild(zoomB); box.appendChild(row);
    let tools = null;
    if (o().curveInput === 'both') {
      tools = h('div', { class: 'curveTools' });
      for (const [k, l] of [['draw', '描く'], ['template', 'テンプレート']]) tools.appendChild(btn(l, 'tool', () => { curveToolSel = k; AH.addLog('option', { detail: 'curveTool=' + k }); const s = tgt(); if (!isCv(s)) AH.curveMark(s, act()); })).dataset.k = k;
      box.appendChild(tools);
    }
    // 形のボタンはテンプレートを使えるときだけ出す（描くだけなら出さない）。「描く」のときに形を押したら「テンプレート」に切り替える（両方使えるとき）
    const shapes = h('div', { class: 'curveShapes' });
    if (o().curveInput !== 'draw') {
      for (const [k, l] of CURVE_SHAPES) shapes.appendChild(btn(l, 'shape', () => { curveShapeSel = k; if (o().curveInput === 'both' && curveToolSel !== 'template') { curveToolSel = 'template'; AH.addLog('option', { detail: 'curveTool=template' }); } AH.curveReshape(tgt(), k, act()); })).dataset.k = k;
      box.appendChild(shapes);
    }
    curveKeyBtns = {};
    for (const b of box.querySelectorAll('.tool, .shape, .zoom')) {
      const k = CURVE_KEYS[b.dataset.k];
      b.dataset.key = k; b.title = b.textContent + '（' + k + ' キー）'; curveKeyBtns['Key' + k] = b;
    }
    const sync = () => {
      const s = tgt();
      const tx = s >= 0 && s < AH.nSec() ? '対象：' + AH.secLabel(s) + (isCv(s) ? '（変化の区間）' : '') : '';
      if (tgtL.textContent !== tx) tgtL.textContent = tx;
      markB.classList.toggle('on', isCv(s));
      nvB.classList.toggle('on', AH.curveIsZero(s, act()));
      if (tools) for (const b of tools.children) b.classList.toggle('on', b.dataset.k === curveTool());
      const tpl = curveTool() === 'template';
      for (const b of shapes.children) b.classList.toggle('on', tpl && b.dataset.k === curveShapeSel);
    };
    curveSync = sync; sync(); panel.appendChild(box);
  }
  const act = () => (o().dims === 'both' ? ['v', 'a'] : [o().dims]);
  const pointType = () => o().time === 'disc' || nine(o().rep);
  const rel = () => o().scale === 'rel';
  const look = () => o().look;
  // 値の刻みと1軸のときの固定：qv は値を刻みに合わせ（相対尺度はそのまま）、評価しない軸を 5 にする
  const other = () => (o().dims === 'v' ? 'a' : o().dims === 'a' ? 'v' : null);
  const q = x => (o().values === 'int' ? Math.round(x) : AH.r2(x));
  function qv(vals) {
    const r = { ...vals };
    for (const ax of ['v', 'a']) if (r[ax] != null && !isNaN(r[ax]) && !rel()) r[ax] = AH.clamp(q(r[ax]), 1, 9);
    if (other()) r[other()] = 5;
    return r;
  }
  const kW = heldRate(['KeyW'], ['KeyS']), kUD = heldRate(['ArrowUp'], ['ArrowDown']), kAD = heldRate(['KeyD'], ['KeyA']);
  let ctrl = { v: 5, a: 5 }, dragAxis = null, sliderDrag = null, armDrag = null, lastAxis = 'v';
  // ゲームパッド：平面・円はジョイスティック（位置＝値）、スライダー（絶対・連続）はスライダーの機器（1本目＝横軸、2本目＝縦軸。1軸のときは1本目）
  const stkSq = stick(), stkC = stick(true), stk = () => (o().rep === 'circle' ? stkC : stkSq), sl = sliders();
  const joyMode = () => !pointType() && (o().rep === 'plane' || o().rep === 'circle') && (o().input === 'gamepad' || (o().input === 'mouse' && stk().on()));
  const slDev = () => o().rep === 'sliders' && o().time === 'cont' && !rel() && sl.on();
  const slIdx = ax => (act().length === 1 ? 0 : ax === 'v' ? 0 : 1);
  let c = null, g = null, rows = null, strip = null, note = null, table = null, memo = null, nvSync = null, ringBox = null;   // ringBox：別ウィンドウのときに画面枠の色を付ける入力の欄
  let keyNow = {}, agNow = null, darmaStat = null;   // テンキー・Affect Grid・DARMA の見た目の表示
  let PAD = 26, fx = null;   // グリッドは数字（1〜9）を置くので外周を広げる（mount で決める）。fx：グリッドの入力の手応え（modes/_shared.js の gridFx。options.flash＝false で光らせない）

  function writeMode() {
    if (rank() || curve() || pointType()) return null;   // 区間内で変化はグラフだけで入れる
    if (o().input !== 'mouse' || rel()) return 'armed';
    return (o().rep === 'sliders' ? slDev() : stk().on()) ? 'armed' : 'hold';   // マウスでも、機器が使える間は記録オン（B）の間の記録
  }
  function pointAction(vals) {
    const vv = {};
    for (const ax of act()) if (vals[ax] != null) vv[ax] = AH.clamp(q(vals[ax]), 1, 9);
    if (!Object.keys(vv).length) return;
    lastAxis = Object.keys(vv)[0];
    if (o().time === 'disc') {
      const s = AH.inputSec(); if (s == null) return;
      AH.setCells(s, vv, 'custom');
      if (act().every(ax => S.data.cells[ax][s] != null)) autoNext(s);
    } else {
      if (!placeNow(vv)) AH.refresh();   // 同じ値なら置かずに input_same を残す（テンキーと同じ）
    }
  }
  function cur(t) {
    if (o().time === 'disc') {
      const s = AH.curSec(), r = { v: S.data.cells.v[s], a: S.data.cells.a[s] };
      if (sliderDrag) r[sliderDrag.ax] = sliderDrag.val;
      return r;
    }
    if (joyMode()) return stk().shown(t);
    if (writeMode() === 'armed') return { ...ctrl };
    return shown(t);
  }
  function apply(patch) {
    AH.setArmed(false); AH.endStroke('option');
    const n = normalize({ ...o(), ...patch });
    for (const k of Object.keys(n)) S.meta.options[k] = n[k];
    AH.addLog('option', { detail: Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(' ') });   // AH.setOption と同じ k=v（プリセットは空白で並べる）
    if (patch.cuts === 'sec1' && AH.hasVideo()) AH.uniformRange(1);   // 1秒固定：評価区間を 1 秒ごとにする
    AH.remount();
  }
  function presetName() {
    const hit = Object.entries(PRESETS).find(([, [, p]]) => { const n = normalize(p); return KEYS.every(k => n[k] === o()[k]); });
    return hit ? `≒ ${hit[1][0]}` : 'プリセットに該当しない組み合わせ';
  }

  // ---- 設定欄 ----
  function config(panel) {
    const box = h('details', { class: 'planeBox cfg optCtl', open: '' }, '<summary>設計</summary>');
    const grid = h('div', { class: 'cfgGrid' });
    const sel = (label, key, choices) => {
      const s = h('select', { 'aria-label': label });
      for (const [v, t] of choices) { const op = h('option', { value: v }, t); if (o()[key] === v) op.selected = true; s.appendChild(op); }
      s.addEventListener('change', () => { apply({ [key]: s.value }); });
      grid.appendChild(h('span', {}, label)); grid.appendChild(s);
    };
    const ps = h('select', { 'aria-label': 'プリセット' }, '<option value="">プリセットから読み込む…</option>' + Object.entries(PRESETS).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join(''));
    ps.addEventListener('change', () => { if (ps.value) apply({ ...PRESETS[ps.value][1] }); });
    box.appendChild(ps);
    sel('インタフェース', 'rep', Object.entries(REPS));
    if (!rank() && !xl()) sel('時間', 'time', [['cont', '連続'], ['disc', '区間ごと']]);
    if (!nine(o().rep) && !rank() && !rel()) sel('値', 'values', [['real', '小数（1〜9）'], ['int', '整数（1〜9）']]);
    if (xl()) sel('区間内で変化', 'curve', [['off', '使わない'], ['on', '使う']]);
    if (curve()) sel('入れ方', 'curveInput', [['both', '描く・テンプレート'], ['draw', '描くだけ'], ['template', 'テンプレートだけ']]);
    const inputs = rank() ? [['mouse', 'マウス'], ['keyboard', 'テンキー']] : nine(o().rep) || o().time === 'disc' ? [['mouse', 'マウス'], ['keyboard', 'キーボード（数字）']] : [['mouse', 'マウス'], ['keyboard', 'キーボード'], ...(rel() ? [] : [['gamepad', 'ゲームパッド']])];
    if (!xl()) sel('入力', 'input', inputs);
    sel('次元', 'dims', [['both', '2軸同時'], ['v', AH.ax('v').name + 'のみ'], ['a', AH.ax('a').name + 'のみ']]);
    if (o().rep === 'sliders' && o().time === 'cont') sel('尺度', 'scale', [['abs', '絶対（1〜9）'], ['rel', '相対（上下限なし）']]);
    if (looksOf(o()).length) sel('見た目', 'look', [['plain', '標準'], ...looksOf(o())]);
    if (xl()) sel('区切り', 'cuts', [['fixed', '事前設定の区切り'], ['sec1', '1秒固定'], ['self', '自分で区切る']]);
    box.appendChild(grid);
    if (rank() || xl()) { note = h('div', { class: 'cfgNote' }, presetName()); box.appendChild(note); panel.appendChild(box); return; }   // 変化の方向と Excel にはフィードバックの欄がない
    const fb = h('div', { class: 'opts' }, 'フィードバック：');
    for (const [k, l] of [['face', '顔'], ['trail', '軌跡'], ['color', '位置の色'], ['border', '画面枠の色']]) {
      const lab = h('label', {}, `<input type="checkbox"> ${l}`), cb = lab.querySelector('input');
      cb.checked = !!o()[k]; cb.addEventListener('change', () => apply({ [k]: cb.checked })); fb.appendChild(lab);
    }
    if (o().time === 'disc') { const lab = h('label', {}, '<input type="checkbox"> 入力後に次の区間へ'), cb = lab.querySelector('input'); cb.checked = !!o().autoNext; cb.addEventListener('change', () => { AH.setOption('autoNext', cb.checked); cb.blur(); }); fb.appendChild(lab); }
    box.appendChild(fb);
    note = h('div', { class: 'cfgNote' }, presetName()); box.appendChild(note);
    panel.appendChild(box);
  }

  // ---- 入力面 ----
  function valFrom(e) {
    if (o().rep === 'circle') return qv(circleVal(c, e, PAD));
    const v = qv(squareVal(c, e, PAD));
    if (o().rep === 'grid') { const ij = fx.cellAt(e); return ij ? { v: ij[0] + 1, a: 9 - ij[1] } : null; }   // グリッドの外（外周の数字の欄）は null（Affect Grid と同じく入れない）
    return v;
  }
  function sliderVal(e) {
    const r = c.getBoundingClientRect();
    const ax = act().length === 1 ? act()[0] : (e.clientX - r.left < r.width / 2 ? 'v' : 'a');
    const fr = look() === 'carma' ? (() => { const [y0, y1] = carmaRange(r.height); return 1 - (e.clientY - r.top - y0) / (y1 - y0); })() : barFrac(c, e);
    return { ax, val: AH.clamp(q(1 + fr * 8), 1, 9) };
  }
  function bindCanvas() {
    c.addEventListener('pointerdown', e => {
      if (o().rep === 'sliders') {
        const { ax, val } = sliderVal(e);
        if (rel()) { armHint('ホイールで上下させます'); return; }
        if (o().time === 'disc') { c.setPointerCapture(e.pointerId); sliderDrag = { ax, val }; AH.refresh(); return; }
        if (o().input === 'mouse' && writeMode() === 'armed') {   // スライダーの機器が使える間のマウス：ドラッグで動かす（CARMA と同じ）
          c.setPointerCapture(e.pointerId); armDrag = ax; follow.touch(); sl.release(slIdx(ax)); ctrl[ax] = val; AH.refresh(); return;
        }
        if (o().input !== 'mouse') { armHint('この組み合わせはキーボード／ゲームパッドで操作します'); return; }
        c.setPointerCapture(e.pointerId); dragAxis = ax; AH.penDown({ ...stored(video.currentTime), [ax]: val }); return;
      }
      if (fx) fx.hit(e);
      if (pointType()) { const v = valFrom(e); if (v) pointAction(v); return; }
      if (o().input !== 'mouse') { armHint('この組み合わせはキーボード／ゲームパッドで操作します'); return; }
      c.setPointerCapture(e.pointerId); AH.penDown(valFrom(e));
    });
    c.addEventListener('pointermove', e => {
      if (sliderDrag) { sliderDrag.val = sliderVal(e).val; AH.refresh(); return; }
      if (armDrag) { ctrl[armDrag] = sliderVal(e).val; AH.refresh(); return; }
      if (!pen.down) return;
      if (o().rep === 'sliders') AH.penMove({ [dragAxis]: sliderVal(e).val }); else AH.penMove(valFrom(e));
    });
    const up = () => {
      if (armDrag) { armDrag = null; return; }
      if (sliderDrag) { const d = sliderDrag; sliderDrag = null; pointAction({ [d.ax]: d.val }); return; }
      AH.penUp(); dragAxis = null;
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => {
      if (o().rep !== 'sliders' || !rel()) return;
      e.preventDefault();
      const r = c.getBoundingClientRect(), ax = act().length === 1 ? act()[0] : look() === 'ranktrace' ? (e.clientY - r.top < r.height / 2 ? 'v' : 'a') : (e.clientX - r.left < r.width / 2 ? 'v' : 'a');
      follow.touch();
      ctrl[ax] = AH.r2(ctrl[ax] + wheelStep(e));
    }, { passive: false });
  }

  // スライダーの機器・キーの札（FullThrottle の見た目）
  const barKeys = (ax, i) => (o().input === 'gamepad' || sl.owned(slIdx(ax)) ? 'スライダー' + (slIdx(ax) + 1) : o().input === 'keyboard' ? (ax === 'v' ? 'W / S' : '↑ / ↓') : '');
  function drawSliders(t, cv) {
    const w = c.clientWidth, H = c.clientHeight; g.clearRect(0, 0, w, H);
    if (look() === 'ranktrace') {   // 軸ごとの軌跡のグラフを上下に並べる
      const n = act().length;
      act().forEach((ax, i) => drawRankTrace(g, 0, i * H / n, w, H / n, ax, t, cv[ax] ?? 0));
      return;
    }
    if (look() === 'carma') { act().forEach((ax, i) => drawCarmaBar(g, H, barX(w, i, act().length), ax, cv[ax] ?? 5)); g.textAlign = 'left'; return; }
    if (look() === 'throttle') {
      act().forEach((ax, i) => {
        const { name, hi, lo } = AH.ax(ax), [y0, y1] = barRange(H), Y = v => y1 - (v - 1) / 8 * (y1 - y0);
        drawBar(g, H, barX(w, i, act().length), { name, keys: barKeys(ax, i), ends: true, hi, lo, Y, fill: true, val: cv[ax], col: AH.css(ax === 'v' ? '--axv' : '--axa'), digits: o().values === 'int' ? 0 : 2, side: i ? 1 : -1 });
      });
      g.textAlign = 'left'; return;
    }
    const [y0, y1] = barRange(H);
    for (const [i, ax] of [[0, 'v'], [1, 'a']]) {
      if (!act().includes(ax)) continue;
      const { name, hi, lo } = AH.ax(ax), x = barX(w, i, act().length);
      let lo_ = 1, hi_ = 9;
      if (rel()) { const vs = [...S.data.points[ax].map(p => p.val), cv[ax] ?? 5]; lo_ = Math.min(...vs) - 1; hi_ = Math.max(...vs) + 1; }
      const Y = v => y1 - (v - lo_) / (hi_ - lo_) * (y1 - y0);
      // 相対尺度は両端のラベル・区切りの線・目盛り・数値を出さない
      drawBar(g, H, x, { name: name + (rel() ? '（相対）' : ''), ends: !rel(), hi, lo, Y, ticks: !rel(), val: cv[ax], col: AH.css(ax === 'v' ? '--axv' : '--axa'),
        digits: rel() ? null : o().values === 'int' ? 0 : 2, side: i ? 1 : -1 });
    }
    g.textAlign = 'left';
  }
  function drawPlaneLike(t, cv) {
    const w = c.clientWidth; let X, Y;
    const va = AH._.axesCurrent() === 'va';   // 感情語・四隅の語は VA のときだけ
    if (o().rep === 'circle' && look() === 'feeltrace') ({ X, Y } = drawFeeltraceFrame(g, w, va));
    else if (o().rep === 'circle' && look() === 'rcea') ({ X, Y } = drawRceaFrame(g, w, o().color));   // 位置の色は象限の色で示す
    else if (o().rep === 'circle') {   // 円の枠とラベルは FEELTRACE と同じ（左右のラベルは縦書き）
      ({ X, Y } = drawCircleFrame(g, w, PAD, { cross: true, gap: 12 }));
    } else if (o().rep === 'grid' && look() === 'affectgrid') {
      const s = AH.curSec(), disc = o().time === 'disc', pv = disc ? S.data.cells.v[s - 1] : null, pa = disc ? S.data.cells.a[s - 1] : null;
      drawAffectGrid(g, w, PAD, cv.v == null ? null : Math.round(cv.v), cv.a == null ? null : Math.round(cv.a), pv, pa, fx, va);
      return;
    } else if (o().rep === 'grid') {
      const s9 = (w - PAD * 2) / 9; g.clearRect(0, 0, w, w);
      for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
        if (cv.v != null && cv.a != null && Math.round(cv.v) === i + 1 && Math.round(cv.a) === 9 - j) { g.fillStyle = AH.css('--val'); g.fillRect(PAD + i * s9, PAD + j * s9, s9, s9); }
        g.strokeStyle = AH.css('--line'); g.lineWidth = (i === 4 || j === 4) ? 1.6 : 1; g.strokeRect(PAD + i * s9, PAD + j * s9, s9, s9);
      }
      if (fx) fx.draw(g, cv.v, cv.a);   // マウスが乗っているマス・押したマスの光り・数字
      g.fillStyle = AH.css('--muted'); g.font = '11px system-ui, sans-serif'; g.textAlign = 'center';
      const V = AH.ax('v'), A = AH.ax('a');
      g.fillText(A.hi, w / 2, PAD - 8); g.fillText(A.lo, w / 2, w - PAD + 32); g.textAlign = 'left'; g.fillText(V.lo, PAD, w - PAD + 32); g.textAlign = 'right'; g.fillText(V.hi, w - PAD, w - PAD + 32); g.textAlign = 'left';
      return;
    } else { const q = drawSquareFrame(g, c, PAD); X = q.X; Y = q.Y; }
    if (cv.v == null || cv.a == null) return;
    const ink = AH.isWriting() ? AH.css('--pen') : AH.css('--ink');
    const fixOther = p => ({ ...p, ...(other() ? { [other()]: 5 } : {}) });
    if (look() === 'feeltrace') {   // 縮む円の軌跡（軌跡を切ると今の位置だけ）。位置の色を切ると黒
      const tr = o().trail && o().time === 'cont' ? trail(t, 2, 8, cv).map(fixOther) : [{ ...cv, age: 0 }];
      if (o().face) { drawShrinkTrail(g, tr.slice(0, -1), X, Y, o().color ? null : AH.css('--ink')); drawFace(g, X(cv.v), Y(cv.a), cv.v, cv.a, o().color ? AH.rgba(AH.gradColor(cv.v, cv.a), 1) : ink); }
      else drawShrinkTrail(g, tr, X, Y, o().color ? null : AH.css('--ink'));
      if (AH.isWriting()) drawWritingRing(g, X(cv.v), Y(cv.a));
      return;
    }
    if (o().trail && o().time === 'cont') {
      // 軌跡の濃さは元の方式にそろえる：四角は EMuJoy（0.6）、円は FEELTRACE の縮む円の軌跡（0.5）
      drawTrailLine(g, trail(t, 1.5, 24, cv).map(p => ({ ...p, ...(other() ? { [other()]: 5 } : {}) })), X, Y, ink, o().rep === 'circle' ? 0.5 : 0.6);
    }
    const col = o().color ? posColor(cv.v, cv.a) : ink;   // 位置の色の濃さは FEELTRACE と同じ
    if (look() === 'rcea' && !o().face) { drawRceaThumb(g, X(cv.v), Y(cv.a)); return; }
    if (look() === 'darma' && !o().face) { drawDarmaMarks(g, { X, Y }, fixOther(stored(t)), joyMode() ? fixOther(stk().val()) : cv); return; }   // ○ は DARMA と同じくスティックの位置（触っていなければ中性）
    if (look() === 'emujoy' && !o().face) { drawEmujoyDot(g, X(cv.v), Y(cv.a), col); return; }
    if (o().face) drawFace(g, X(cv.v), Y(cv.a), cv.v, cv.a, o().color ? AH.rgba(AH.gradColor(cv.v, cv.a), 1) : ink);
    else { g.fillStyle = col; g.beginPath(); g.arc(X(cv.v), Y(cv.a), 8, 0, 7); g.fill(); if (AH.isWriting()) { g.strokeStyle = ink; g.lineWidth = 2; g.stroke(); } }
  }

  AH.register({
    id: 'custom', group: 'カスタム', label: 'カスタム', init: { v: 5, a: 5 }, side: 'wide', animate: true,
    options: { ...DEF },
    get model() { return rank() ? 'events' : o().time === 'disc' ? 'table' : 'series'; },
    get curve() { return curve(); },   // 区間内で変化（core/curve.js）
    curveTool, curveShape: () => curveShapeSel, curveKey, curveAxes: () => act(),
    curveTarget: () => AH.ui.cellSec(), curveSelect: s => AH.ui.setCellSec(s),   // パネルのボタンの対象の区間（グラフで示し、グラフで押して選ぶ。core/timeline.js）
    get unbounded() { return o().time === 'cont' && rel(); },
    get graphCuts() { return xl() && o().cuts === 'self'; },   // Excel で自分で区切るときだけ、評価グラフの右クリック（と C キー）で区切りを編集する
    get decimals() { return xl() ? 1 : 2; },   // Excel の小数は小数第1位まで（グラフでの編集も。区間内で変化の変化の区間は連続の方式と同じ）
    selfCuts: () => xl() && o().cuts === 'self',   // 自分で区切る：実験モードでも参加者が区切れる
    cutsMode: () => (xl() ? o().cuts : null),   // 実験モードで評価区間を当てるときに使う（core/experiment.js）
    isInteger: () => o().values === 'int',
    get help() {
      if (rank()) return `<p>${act().length === 1 ? AH.ax(act()[0]).name + 'が' : '快度・覚醒度が'}「変わった」と感じたときだけ、変化の方向をボタンから選んでクリックします（テンキーでも可：8＝覚醒、9＝覚醒・快、6＝快 …）。<kbd>Backspace</kbd> で今の時刻より前の直近の入力を削除します。</p>`;
      if (curve()) return `<p>Excel の評価シートと同じく、セルに 1〜9（発声のない区間は 0）を入力します${o().values === 'real' ? '（小数も可。小数第1位まで）' : ''}。区間の中で値が動く区間だけは、そのセルをクリックしてから「なぞって評価する」を押し、評価グラフで入れます（もう一度押すと、区間の平均を丸めた値の普通のセルに戻ります。そのセルの値を変えずにまた押せば、描いた曲線に戻ります）。変化の区間のセルに数字を打つと、その軸だけ打った値の普通のセルに戻ります（快度はなぞり、覚醒度は一定の値にするときなど）。${o().curveInput !== 'template' ? '「描く」では、評価グラフをなぞるとその範囲の動きを描きます（連続の方式のグラフでの編集と同じ。変化の区間の中だけ描きます）。' : ''}${o().curveInput !== 'draw' ? '「テンプレート」では、区間の中で始めの高さから終わりの高さへドラッグすると、選んだ形（直線・前半で変化・後半で変化）の曲線が入ります。形のボタンを押すと、今の区間の始めと終わりの値を保ったまま、その形に変えます。' : ''}「なぞって評価する」で変化の区間にすると、その区間を 1 軸ずつ評価グラフの欄の上下いっぱいに出す拡大の入力欄が開き、評価グラフより細かくなぞれます（軸はボタンで切り替え、Esc か「閉じる」で閉じます。「拡大」（<kbd>F</kbd>）でまた開きます）。「発声なし」で区間を 0 にします（もう一度押すと空欄に戻ります）。変化の区間のセルには始めの値→終わりの値と形（直＝直線、前＝前半で変化、後＝後半で変化、描＝自由に描いた）を出します。${o().cuts === 'self' ? '評価グラフを右クリックすると、区間の区切りを置く・動かす・消すことができます。' : ''}${other() ? AH.ax(other()).name + 'は入力しません。' : ''}</p>`;
      if (xl()) return `<p>Excel の評価シートと同じ並びです。評価区間の各区間のセルに 1〜9（発声のない区間は 0）を入力します${o().values === 'real' ? '（小数も可。小数第1位まで。数字を 2 つ続けて打つと小数で確定します：5、3 → 5.3）' : ''}。<kbd>Tab</kbd>・<kbd>Enter</kbd>・矢印キーでセル移動。${o().cuts === 'self' ? '評価グラフを右クリックすると、区間の区切りを置く・動かす・消すことができます。「今の時間で区切る」（<kbd>C</kbd>）で今の時刻に区切りを置き、「近くの区切りを消す」で今の時刻に最も近い区切りを消します。' : o().cuts === 'sec1' ? '区切りは評価区間の開始から 1 秒ごとで、編集できません。「発声なし」を押すと、選んでいるセル（無ければ今）の区間を 0 にします（もう一度押すと空欄に戻ります）。' : '区切りは事前に設定したもので、編集できません。'}${other() ? AH.ax(other()).name + 'は入力しません。' : ''}</p>`;
      const t = o().time === 'disc' ? '評価区間（ヘッダーの「評価区間」で設定）の各区間に値を1つずつ入力します。' : '時間連続で評価します。';
      let how;
      if (pointType()) how = o().time === 'disc' ? 'クリック（または数字キー：快度＝1〜9、覚醒度＝Shift+数字）で今の区間の値を設定します。<kbd>Backspace</kbd> で今の区間を消去。' : 'クリック（または数字キー）でその時刻に変化点を置きます。<kbd>Backspace</kbd> で直前の変化点を削除。';
      else if (writeMode() === 'hold') how = '再生中に押している間だけ記録・上書きします。一時停止中のクリックはその時刻に変化点を1つ置きます。';
      else {
        const keys = o().input === 'keyboard' ? (o().rep === 'sliders' ? '<kbd>W</kbd>/<kbd>S</kbd>＝快度、<kbd>↑</kbd>/<kbd>↓</kbd>＝覚醒度。' : '<kbd>A</kbd>/<kbd>D</kbd>＝快度、<kbd>W</kbd>/<kbd>S</kbd>＝覚醒度。')
          : o().input === 'gamepad' ? (o().rep === 'sliders' ? 'スライダーの機器（軸2・3）の位置＝値（1本目＝快度、2本目＝覚醒度。1軸のときは1本目）。' : 'ジョイスティック（軸0・1）の位置＝値（離すと中性）。')
          : rel() ? 'ホイールで上下させます（上下限なし）。' : o().rep === 'sliders' ? 'スライダーの機器（軸2・3）の位置＝値。マウスでもドラッグできます。' : 'ジョイスティック（軸0・1）の位置＝値（離すと中性）。マウスで押しても動かせます（スティックを倒している間はスティックが優先）。';
        how = `記録オン（<kbd>B</kbd> またはボタン0）の間、再生中の値を記録・上書きします。${keys}`;
      }
      const val = o().values === 'int' ? '値は1〜9の整数に揃えます。' : '';
      return `<p>${t}${how}${val}${other() ? AH.ax(other()).name + 'は5に固定します。' : ''}</p>`;
    },
    writeMode,
    graphAxes: () => act(),   // グラフで編集できる軸（1軸だけの設計は、その軸の段だけ）
    device: () => normalize(o()).input === 'gamepad',   // 機器で入力する（実験モードはグラフの編集を既定で切る）
    writeAxes() { const a = act(); return o().rep === 'sliders' && writeMode() === 'hold' ? a.filter(x => x === dragAxis) : a; },
    sample: () => qv(joyMode() ? stk().val() : writeMode() === 'hold' ? pen : { ...ctrl, ...(slDev() && act().some(ax => sl.owned(slIdx(ax))) ? { pad: 'slider' } : {}) }),
    peek: () => qv(joyMode() ? stk().val() : { ...ctrl }),
    mount({ panel, overlay, under }) {
      Object.assign(S.meta.options, normalize(S.meta.options));
      config(panel);
      rows = null; keyNow = {}; agNow = null; darmaStat = null; c = null; g = null; this._rank = null; this._now = null; strip = null; table = null; memo = null; nvSync = null; ringBox = null;
      if (rank()) { this._rank = rankPad(panel, act()); return; }
      if (xl()) {
        table = xlTable(under, act(), o().values === 'real', curve());
        if (curve()) curveBox(panel);
        if (o().cuts === 'self') cutBox(panel);
        nvSync = !curve() && o().cuts === 'sec1' ? nvBox(panel, act()) : null;   // 1秒固定：発声なしのボタン（区間内で変化のときは curveBox にある）
        memo = xlRef(panel);
        return;
      }
      const box = h('div', { class: 'planeBox' });
      if (o().rep === 'sam' || o().rep === 'buttons') {
        if (o().rep === 'sam') { const sb = h('div', { class: 'planeBox sam' }); rows = samRows(sb, (ax, i) => pointAction({ [ax]: i }), act()); panel.appendChild(sb); ringBox = sb; }
        else {
          rows = {}; keyNow = {};
          const kl = look() === 'key', keys = { v: o().input === 'keyboard' ? 'キー 1〜9' : '', a: o().input === 'keyboard' ? 'Shift+1〜9' : '' };   // テンキーの見た目：大きな数値・キーの札・中立
          for (const ax of ['v', 'a']) if (act().includes(ax)) { const r = nineRow(box, ax, i => pointAction({ [ax]: i }), kl ? { keys: keys[ax], now: true, mid: true } : {}); rows[ax] = r.keys; if (kl) keyNow[ax] = r.row.querySelector('.now'); }
        }
      } else {
        c = h('canvas', { class: o().rep === 'sliders' ? (look() === 'ranktrace' ? 'trace' : 'bars') : 'plane', 'aria-label': REPS[o().rep] });
        box.appendChild(c); bindCanvas();
        PAD = o().rep === 'grid' ? GRID_PAD : ({ feeltrace: FT_PAD, rcea: RCEA_PAD, emujoy: EMUJOY_PAD, darma: DARMA_PAD })[look()] || 26; fx = o().rep === 'grid' ? gridFx(c, () => PAD) : null;
      }
      panel.appendChild(box); ringBox = ringBox || box;
      const nr = nowRow(box); this._now = nr;
      // 数値を見せない：相対尺度、元の方式が数値の欄を持たない見た目（スライダー・テンキー）。Affect Grid の見た目は区間の値の表示に替える
      if (rel() || ['throttle', 'carma', 'ranktrace', 'key'].includes(look())) box.querySelector('.nowRow').hidden = true;
      agNow = null; darmaStat = null;
      if (look() === 'affectgrid' && o().time === 'disc') { box.querySelector('.nowRow').hidden = true; agNow = h('div', { class: 'nowRow agNow' }, ''); box.appendChild(agNow); }
      if (look() === 'darma' && o().input === 'gamepad') { darmaStat = h('div', { class: 'opts' }); box.appendChild(darmaStat); }
      strip = o().time === 'disc' ? secStrip(under) : null;
    },
    resize() { if (c) g = AH.fitCanvas(c); },
    tick(dt) {
      if (this._rank) { this._rank.tick(); return; }   // 8方向ボタン：スティックを倒した方向を入れる
      if (writeMode() !== 'armed' || joyMode()) return;
      if (follow()) { ctrl = stored(video.currentTime); sl.release(); }   // 追従に戻ったらスライダーを手放す
      const inp = o().input, circ = o().rep === 'circle', sls = o().rep === 'sliders', before = { ...ctrl };
      const clampV = x => (rel() ? x : AH.clamp(x, 1, 9));
      if (inp === 'keyboard') {
        const dv = sls ? kW.dir() : kAD.dir(), da = sls ? kUD.dir() : kW.dir();
        if (dv) sl.release(slIdx('v')); if (da) sl.release(slIdx('a'));   // キーを押したらキーが優先
        ctrl.v = AH.r2(clampV(ctrl.v + dv * HOLD_RATE * dt)); ctrl.a = AH.r2(clampV(ctrl.a + da * HOLD_RATE * dt));
      }
      if (slDev()) for (const ax of act()) { const x = armDrag === ax ? null : sl.get(slIdx(ax)); if (x != null) ctrl[ax] = x; }   // スライダーを動かしたら、その位置がそのまま値
      if (ctrl.v !== before.v || ctrl.a !== before.a || (slDev() && sl.owned())) follow.touch();
      if (circ) { const dx = (ctrl.v - 5) / 4, dy = (ctrl.a - 5) / 4, d = Math.hypot(dx, dy); if (d > 1) { ctrl.v = AH.r2(5 + dx / d * 4); ctrl.a = AH.r2(5 + dy / d * 4); } }
    },
    onKey(e) {
      if (this._rank) return this._rank.onKey(e);
      if (curveKey(e)) return true;
      if (table) return table.key(e);   // Excel：セルの外の数字キーは専用の Excel と同じ（今の区間の最後に入れていた行のセルに入れる。0 は発声なし）
      if (curve() && act().some(ax => AH.curveIsCurve(ax, AH.curSec()))) return false;   // 変化の区間はグラフだけで入れる（数字キーでセルの値にしない）
      const m = e.code.match(/^(Digit|Numpad)([1-9])$/);
      if (m && pointType()) { const ax = act().length === 1 ? act()[0] : (m[1] === 'Numpad' || e.shiftKey ? 'a' : 'v'); pointAction({ [ax]: +m[2] }); return true; }
      if (e.code === 'Backspace' && pointType()) {
        if (o().time === 'disc') { const vv = {}; for (const ax of act()) vv[ax] = null; const s = AH.inputSec(); if (s != null) AH.setCells(s, vv, 'clear'); }
        else { const p = AH.deletePointBefore(lastAxis, AH.vt()); if (p) { AH.addLog('delete', { axis: lastAxis, value: p.val, detail: 'at ' + p.t }); AH.refresh(); } }
        return true;
      }
      if (writeMode() === 'armed' && o().input === 'keyboard') {
        const hit = kW.key(e, true) || kUD.key(e, true) || kAD.key(e, true);
        return hit;
      }
      return false;
    },
    onKeyUp(e) { kW.key(e, false); kUD.key(e, false); kAD.key(e, false); },
    onBlur() { kW.clear(); kUD.clear(); kAD.clear(); },
    update(t) {
      if (this._rank) { this._rank.update(); return; }
      if (table) { table(); memo(); if (curve()) curveSync(); if (nvSync) nvSync(); return; }
      const c0 = cur(t), cv = c0.v == null || c0.a == null ? { ...c0, ...(other() ? { [other()]: 5 } : {}) } : qv(c0);   // 区間の未入力（null）は刻みを合わせず固定だけ
      if (c && g) { if (o().rep === 'sliders') drawSliders(t, cv); else drawPlaneLike(t, cv); }
      if (rows) for (const ax of Object.keys(rows)) for (const b of rows[ax].children) b.classList.toggle('on', cv[ax] != null && +b.dataset.v === Math.round(cv[ax]));
      for (const ax of Object.keys(keyNow)) { const x = cv[ax] == null ? '–' : String(cv[ax]); if (keyNow[ax].textContent !== x) keyNow[ax].textContent = x; }
      if (agNow) { const s = AH.curSec(); agNow.innerHTML = agReadout(s, S.data.cells.v[s], S.data.cells.a[s]); }
      if (darmaStat) darmaStat.textContent = darmaStatus(AH.padJoy());
      if (this._now) this._now({ v: cv.v ?? NaN, a: cv.a ?? NaN });
      // 画面枠の色：動画の枠（別ウィンドウのときは入力の欄の枠。RCEA と同じ）
      showRing(o().border && cv.v != null && cv.a != null && !rel() ? ringOf(cv.v, cv.a) : '', ringBox);
      if (strip) strip();
    },
  });
})();

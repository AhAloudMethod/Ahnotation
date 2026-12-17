// 各入力方式の共通ヘルパ。原典の仕様と改変点は README.md の対応表を参照。
// AH.ui に公開し、各方式（modes/<id>.js）は const { h, ... } = AH.ui; で受け取る。
(() => {
  const { S, pen, video } = AH;
  const opts = () => S.meta.options;
  // 記録オフの操作面（スライダー・レバー・RankTrace）：記録オフでも自由に動かせる。
  // 触っていない間は、動画の時刻が動くと記録済みの値に追従する（follow() が true＝追従すべき）。
  // 記録オフで一度操作したら（follow.touch()）その位置に留まり、シークするか記録オフに戻したときに追従を再開する
  function follower() {
    let last = NaN, touched = false, wasArmed = false;
    video.addEventListener('seeking', () => { touched = false; last = NaN; });   // 次のフレームで必ず追従させる
    const f = () => {
      if (AH.reviewing()) { last = NaN; touched = false; return AH.hasVideo(); }   // 視聴：いつも記録済みの値に追従
      if (wasArmed && !S.armed) touched = false;
      wasArmed = S.armed;
      const t = video.currentTime || 0, moved = t !== last; last = t;
      return !S.armed && AH.hasVideo() && moved && !touched;
    };
    f.touch = () => { if (!S.armed) touched = true; };
    return f;
  }

  // ---------- 小道具 ----------
  function h(tag, attrs = {}, html = '') {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    }
    if (html) e.innerHTML = html;
    return e;
  }
  const stored = t => ({ v: AH.valueAt('v', t), a: AH.valueAt('a', t) });
  // 聴いてから入力で止まっている間（AH.listenLive）は、記録済みの値ではなく今の入力（予覧）を映す
  const shown = t => (pen.down || AH.listenLive() ? { v: pen.v, a: pen.a } : stored(t));
  function nowRow(parent) {
    const r = h('div', { class: 'nowRow' }, `<span class="v">${AH.ax('v').short} <b>5.00</b></span><span class="a">${AH.ax('a').short} <b>5.00</b></span>`);
    parent.appendChild(r);
    const f = x => (x == null || isNaN(x) ? '–' : (+x).toFixed(2));
    return c => { const b = r.querySelectorAll('b'); b[0].textContent = f(c.v); b[1].textContent = f(c.a); };
  }
  function toggle(parent, key, label) {
    const l = h('label', { class: 'optCtl' }, `<input type="checkbox"> ${label}`), cb = l.querySelector('input');   // optCtl：実験モードでは隠す方式の設定
    cb.checked = !!opts()[key];
    cb.addEventListener('change', () => { AH.setOption(key, cb.checked); cb.blur(); });
    parent.appendChild(l); return cb;
  }
  function armHint(msg = '記録オフです。B キー（またはゲームパッドのボタン0）で記録を始めます') {
    AH.hint(msg);
  }
  // 平面キャンバス：座標 ↔ 値（x=快度、y=覚醒度）
  function square(c, pad) { const w = c.clientWidth; return { x0: pad, y0: pad, s: w - pad * 2, X: v => pad + (v - 1) / 8 * (w - pad * 2), Y: a => pad + (1 - (a - 1) / 8) * (w - pad * 2) }; }
  function squareVal(c, e, pad) {
    const r = c.getBoundingClientRect(), g = square(c, pad);
    const fx = AH.clamp((e.clientX - r.left - g.x0) / g.s, 0, 1), fy = AH.clamp((e.clientY - r.top - g.y0) / g.s, 0, 1);
    return { v: AH.r2(1 + fx * 8), a: AH.r2(1 + (1 - fy) * 8) };
  }
  function circleVal(c, e, pad) {   // 円の外は円周に吸着
    const r = c.getBoundingClientRect(), R = (c.clientWidth - pad * 2) / 2;
    let dx = (e.clientX - r.left - pad - R) / R, dy = -(e.clientY - r.top - pad - R) / R;
    const d = Math.hypot(dx, dy); if (d > 1) { dx /= d; dy /= d; }
    return { v: AH.r2(5 + dx * 4), a: AH.r2(5 + dy * 4) };
  }
  // 押している間の操作：down(e) で押し始め（ポインタを捕まえる）、move(e) で動かし、up() は離したときと取り消されたとき（pointercancel）
  function bindDrag(c, down, move, up) {
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); down(e); });
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', () => up());
    c.addEventListener('pointercancel', () => up());
  }
  // 押している間だけ書き込む（pen）。toVal(e) は押した位置の値
  function bindHold(c, toVal) {
    bindDrag(c, e => AH.penDown(toVal(e)), e => AH.penMove(toVal(e)), () => AH.penUp());
  }
  function planeCanvas(parent, aria) {
    const box = h('div', { class: 'planeBox' }), c = h('canvas', { class: 'plane', 'aria-label': aria });
    box.appendChild(c); parent.appendChild(box); return { box, c };
  }
  // 区切りの線（「設定」でオンのとき）：整数の境目 1.5〜8.5 に薄い線。四捨五入で同じ整数になる範囲が1マスになり、5 のマスが中心に来る。
  // X・Y は値→座標、範囲 [x0,x1]×[y0,y1]。clip（円）を渡すとその中だけに引く
  function gridLines(g, X, Y, x0, y0, x1, y1, clip) {
    g.save();
    if (clip) { g.beginPath(); g.arc(clip.cx, clip.cy, clip.R, 0, 7); g.clip(); }
    g.strokeStyle = AH.css('--line'); g.globalAlpha = 0.7; g.lineWidth = 1; g.beginPath();
    for (let k = 1.5; k <= 8.5; k++) { g.moveTo(X(k), y0); g.lineTo(X(k), y1); g.moveTo(x0, Y(k)); g.lineTo(x1, Y(k)); }
    g.stroke(); g.restore();
  }
  // 円の入力面の区切りの線（中心 cx・cy、半径 R が値 1〜9 の幅）
  function gridCircle(g, cx, cy, R) {
    if (!AH.gridShown()) return;
    gridLines(g, v => cx + (v - 5) / 4 * R, a => cy - (a - 5) / 4 * R, cx - R, cy - R, cx + R, cy + R, { cx, cy, R });
  }
  // スライダー・レバーの区切りの線（x を中心に幅 w。Y は値→座標）
  function gridBar(g, x, Y, w = 56) {
    if (!AH.gridShown()) return;
    g.save(); g.strokeStyle = AH.css('--line'); g.globalAlpha = 0.9; g.lineWidth = 1; g.beginPath();
    for (let k = 1.5; k <= 8.5; k++) { g.moveTo(x - w / 2, Y(k)); g.lineTo(x + w / 2, Y(k)); }
    g.stroke(); g.restore();
  }
  // 縦のスライダー（FullThrottle のレバー・カスタムのスライダー）。CARMA は余白もつまみも違うので使わない。
  // 溝は上端 34 から下端（高さ − 40）まで、2 本なら幅の 0.28・0.72 に、1 本なら中央に置く
  const BAR_TOP = 34, BAR_FOOT = 40;
  const barRange = H => [BAR_TOP, H - BAR_FOOT];
  const barX = (w, i, n = 2) => (n === 1 ? w / 2 : w * (i ? 0.72 : 0.28));
  // 押した高さ（e.clientY）を溝の下端 0 〜上端 1 の割合にする（溝の外は 0〜1 の外）
  const barFrac = (c, e) => { const r = c.getBoundingClientRect(), [y0, y1] = barRange(r.height); return 1 - (e.clientY - r.top - y0) / (y1 - y0); };
  // 1 本を描く。o：name（上の名前）・keys（下の操作の札）・ends（両端のラベルと区切りの線を出すか）・hi・lo・Y（値→座標）・
  // fill（中立 5 から今の値まで溝を色で塗る）・ticks（1〜9 の目盛り）・val（null ならつまみを出さない）・col（つまみの色）・digits（数値の桁。null なら数値を出さない）・side（数値を左 -1・右 1 に出す）
  function drawBar(g, H, x, o) {
    const [y0, y1] = barRange(H), Y = o.Y;
    g.fillStyle = AH.css('--muted'); g.font = '12px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(o.name, x, 14); if (o.keys) g.fillText(o.keys, x, H - 8);
    g.font = '10px system-ui, sans-serif';
    if (o.ends) { g.fillText(o.hi, x, 28); g.fillText(o.lo, x, H - 24); gridBar(g, x, Y); }
    g.strokeStyle = AH.css('--line'); g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke();
    if (o.fill && o.val != null) { g.strokeStyle = o.col; g.beginPath(); g.moveTo(x, Y(5)); g.lineTo(x, Y(o.val)); g.stroke(); }
    g.lineCap = 'butt';
    if (o.ticks) { g.strokeStyle = AH.css('--line'); g.lineWidth = 1; for (let k = 1; k <= 9; k++) { g.beginPath(); g.moveTo(x - 16, Y(k)); g.lineTo(x - 9, Y(k)); g.stroke(); } }
    if (o.val == null) return;
    g.fillStyle = AH.isWriting() ? AH.css('--pen') : o.col; g.fillRect(x - 22, Y(o.val) - 5, 44, 10);
    if (o.digits != null) { g.fillStyle = AH.css('--ink'); g.font = '600 14px system-ui, sans-serif'; g.fillText((+o.val).toFixed(o.digits), x + o.side * 50, Y(o.val) + 5); }
  }
  // 押し続けて値を動かすときの速さ（1秒あたり。FullThrottle・CARMA・カスタムのキー）
  const HOLD_RATE = 4;
  // ホイールの 1 刻みで動かす量（RankTrace・カスタムの相対尺度）：deltaY 100 で 0.5、大きく回しても 1.5 まで
  const wheelStep = e => -Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 100) * 0.5;
  // 9×9 グリッド（Affect Grid・カスタムのグリッド）の入力の手応え：マウスが乗っているマスの枠、押したマスが一瞬明るくなる、
  // 縦横の数字 1〜9（下＝快度、左＝覚醒度。今の値の数字は色付きの太字）。光るのは options.flash＝false（experiment.json）で消せる。
  // pad はグリッドの外周（関数）。マスと線を描いた後に draw を呼ぶ
  const GRID_PAD = 46;   // 9×9 グリッドの外周：数字（1〜9）と 8 つのラベルを置く（Affect Grid・カスタムのグリッド）
  function gridFx(c, pad) {
    const MS = 300;
    let hover = null, flash = null;
    const s9 = () => (c.clientWidth - pad() * 2) / 9;
    const cellAt = e => {
      const r = c.getBoundingClientRect(), s = s9(), P = pad();
      const i = Math.floor((e.clientX - r.left - P) / s), j = Math.floor((e.clientY - r.top - P) / s);
      return i < 0 || i > 8 || j < 0 || j > 8 ? null : [i, j];
    };
    const same = (a, b) => (a && a.join()) === (b && b.join());
    c.addEventListener('pointermove', e => { const ij = cellAt(e); if (!same(ij, hover)) { hover = ij; AH.refresh(); } });
    c.addEventListener('pointerleave', () => { if (hover) { hover = null; AH.refresh(); } });
    function step() {
      AH.refresh();
      if (!flash) return;
      if (performance.now() - flash.at < MS) requestAnimationFrame(step); else { flash = null; AH.refresh(); }
    }
    function hit(e) {
      if (opts().flash === false) return;
      const ij = cellAt(e); if (!ij) return;
      flash = { i: ij[0], j: ij[1], at: performance.now() }; requestAnimationFrame(step);
    }
    function draw(g, cv, ca) {
      const P = pad(), s = s9(), B = c.clientWidth - P, val = AH.css('--val');
      const rv = cv == null ? null : Math.round(cv), ra = ca == null ? null : Math.round(ca);
      if (hover) { g.strokeStyle = val; g.lineWidth = 2; g.strokeRect(P + hover[0] * s + 1, P + hover[1] * s + 1, s - 2, s - 2); }
      // 押したマスが一瞬明るくなって戻る（今の値のマスなら白く、次の区間へ移っていれば値の色で薄く）
      if (flash) {
        const k = Math.min(1, (performance.now() - flash.at) / MS), on = rv === flash.i + 1 && ra === 9 - flash.j;
        g.save(); g.globalAlpha = (on ? 0.45 : 0.35) * (1 - k); g.fillStyle = on ? '#fff' : val;
        g.fillRect(P + flash.i * s + 1, P + flash.j * s + 1, s - 2, s - 2); g.restore();
      }
      g.save(); g.textBaseline = 'middle';
      const num = (k, on, x, y) => { g.fillStyle = on ? val : AH.css('--ink'); g.font = `${on ? '700 ' : ''}13px system-ui, sans-serif`; g.fillText(String(k), x, y); };
      g.textAlign = 'center'; for (let k = 1; k <= 9; k++) num(k, rv === k, P + (k - 0.5) * s, B + 10);
      g.textAlign = 'right'; for (let k = 1; k <= 9; k++) num(k, ra === k, P - 6, P + (9 - k + 0.5) * s);
      g.restore();
    }
    return { cellAt, hit, draw };
  }
  function drawSquareFrame(g, c, pad, labels = true) {
    const w = c.clientWidth, q = square(c, pad);
    g.clearRect(0, 0, w, w);
    g.strokeStyle = AH.css('--line'); g.lineWidth = 1; g.strokeRect(q.x0, q.y0, q.s, q.s);
    g.setLineDash([3, 3]); g.beginPath();
    g.moveTo(q.X(5), q.y0); g.lineTo(q.X(5), q.y0 + q.s); g.moveTo(q.x0, q.Y(5)); g.lineTo(q.x0 + q.s, q.Y(5)); g.stroke(); g.setLineDash([]);
    if (AH.gridShown()) gridLines(g, q.X, q.Y, q.x0, q.y0, q.x0 + q.s, q.y0 + q.s);
    if (labels) {
      g.fillStyle = AH.css('--muted'); g.font = '11px system-ui, sans-serif';
      const V = AH.ax('v'), A = AH.ax('a');
      g.textAlign = 'center'; g.fillText(A.hi, q.X(5), q.y0 - 7); g.fillText(A.lo, q.X(5), q.y0 + q.s + 14);
      g.save(); g.translate(q.x0 - 8, q.Y(5)); g.rotate(-Math.PI / 2); g.fillText(V.lo, 0, 0); g.restore();
      g.save(); g.translate(q.x0 + q.s + 8, q.Y(5)); g.rotate(Math.PI / 2); g.fillText(V.hi, 0, 0); g.restore();
      g.textAlign = 'left';
    }
    return q;
  }
  // 円の入力面（FEELTRACE・RCEA・カスタムの円）：幅 w の正方形に余白 pad で円を置く。R が値 1〜9 の幅の半分
  function circleGeom(w, pad) {
    const R = (w - pad * 2) / 2, cx = pad + R, cy = pad + R;
    return { R, cx, cy, X: v => cx + (v - 5) / 4 * R, Y: a => cy - (a - 5) / 4 * R };
  }
  // 円の枠を描いて circleGeom を返す。o：under（円の線より下に塗るもの。RCEA の象限の色）・cross（破線の十字）・
  // labels（[上, 下, 左, 右]。省くと今の軸の両端）・gap（左右のラベルを円から離す距離。縦書きで置く）
  function drawCircleFrame(g, w, pad, o = {}) {
    const q = circleGeom(w, pad), { R, cx, cy } = q;
    g.clearRect(0, 0, w, w);
    if (o.under) o.under(q);
    g.strokeStyle = AH.css('--line'); g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    if (o.cross) { g.setLineDash([3, 3]); g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke(); g.setLineDash([]); }
    gridCircle(g, cx, cy, R);
    const V = AH.ax('v'), A = AH.ax('a'), [top, bottom, left, right] = o.labels || [A.hi, A.lo, V.lo, V.hi], gap = o.gap || 8;
    g.fillStyle = AH.css('--muted'); g.font = '11px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(top, cx, cy - R - 8); g.fillText(bottom, cx, cy + R + 16);
    g.save(); g.translate(cx - R - gap, cy); g.rotate(-Math.PI / 2); g.fillText(left, 0, 0); g.restore();
    g.save(); g.translate(cx + R + gap, cy); g.rotate(Math.PI / 2); g.fillText(right, 0, 0); g.restore();
    g.textAlign = 'left';
    return q;
  }
  // 色の濃さ：中性（強度 0）で 0.25、最大の強度で 1（FEELTRACE の位置の色・RCEA とカスタムの画面枠の色）
  const strength = it => 0.25 + 0.75 * it;
  // 位置の色（FEELTRACE・カスタム）：位置の色相に、強度に応じた濃さ
  const posColor = (v, a) => AH.rgba(AH.gradColor(v, a), strength(AH.intensity(v, a)));
  // 画面枠の色（RCEA・カスタム）：象限の色を強度に応じた濃さで 8px。中性の近く（強度 0.02 以下）は透明
  function ringOf(v, a) {
    const it = AH.intensity(v, a);
    return `0 0 0 8px ${it > 0.02 ? AH.rgba(AH.quadColor(v, a), strength(it)) : 'transparent'}`;
  }
  // 画面枠の色を当てる：動画の枠に。別ウィンドウ（pip）のときは入力の欄の枠 box に 6px で
  function showRing(ring, box) {
    const away = document.body.classList.contains('pip');
    document.getElementById('stage').style.boxShadow = away ? '' : ring;
    if (box) box.style.boxShadow = away ? ring.replace('8px', '6px') : '';
  }
  // 線の軌跡（EMuJoy・カスタム）：trail() の点列を、古いほど薄く線でつなぐ。k は最新の線の濃さ（EMuJoy 0.6、FEELTRACE の円の軌跡 0.5）
  function drawTrailLine(g, tr, X, Y, col, k) {
    g.strokeStyle = col; g.lineWidth = 2;
    for (let i = 1; i < tr.length; i++) { g.globalAlpha = k * (1 - tr[i].age); g.beginPath(); g.moveTo(X(tr[i - 1].v), Y(tr[i - 1].a)); g.lineTo(X(tr[i].v), Y(tr[i].a)); g.stroke(); }
    g.globalAlpha = 1;
  }
  // 過去 sec 秒の軌跡を点列で返す。実際に評価した範囲だけを使う：書き込み中はその書き始めから、
  // それ以外は最初に記録した時刻から（書き始める前の値＝初期値 5・5 などから線を引かない）
  const firstWritten = () => Math.min(...['v', 'a'].map(ax => { const p = S.data.points[ax].find(q => !q.init); return p ? p.t : Infinity; }));
  function trail(t, sec, n, cur) {
    const from = AH._.stroke ? AH._.stroke.t0 : firstWritten(), out = [];
    for (let i = n; i >= 1; i--) { const tt = Math.max(0, t - sec * i / n); if (tt >= from - 1e-6) out.push({ ...stored(tt), age: i / n }); }
    out.push({ ...cur, age: 0 }); return out;
  }

  // ---------- 元の方式の見た目（専用の方式と、カスタムの「見た目」（options.look）で同じものを描く） ----------
  // FEELTRACE：円の枠・とても〜の軸の語・感情語。va が偽（軸の組が VA でない）なら、語を出さずに今の軸の両端を書く
  const FT_PAD = 30;
  // 感情語の目印（角度: 0=快, 90=高覚醒）。原典の英語の語と配置は論文系/FEELTRACE の図で要確認
  const FT_WORDS = [[20, '喜び'], [55, '興奮'], [100, '驚き'], [125, '恐れ'], [145, '怒り'], [165, '苛立ち'],
                    [200, '悲しみ'], [225, '憂鬱'], [250, '退屈'], [295, '穏やか'], [320, 'くつろぎ'], [340, '満足']];
  function drawFeeltraceFrame(g, w, va = true) {
    const q = drawCircleFrame(g, w, FT_PAD, { cross: true, gap: 12, ...(va ? { labels: ['とても活発', 'とても不活発', 'とてもネガティブ', 'とてもポジティブ'] } : {}) });
    if (!va) return q;
    g.textAlign = 'center';
    for (const [deg, wd] of FT_WORDS) { const r = deg * Math.PI / 180; g.fillText(wd, q.cx + Math.cos(r) * q.R * 0.72, q.cy - Math.sin(r) * q.R * 0.72 + 4); }
    g.textAlign = 'left';
    return q;
  }
  // FEELTRACE の縮む円の軌跡：trail() の点列（最後が今の位置）を、古いほど小さく薄い円で描く。
  // ink を渡すと位置の色を使わず、その色で描く（濃さは古さだけで決める）
  function drawShrinkTrail(g, tr, X, Y, ink) {
    for (const p of tr) {
      if (ink) { g.fillStyle = ink; g.globalAlpha = p.age ? 0.5 * (1 - p.age) : 1; }
      else { const col = AH.gradColor(p.v, p.a), al = strength(AH.intensity(p.v, p.a)); g.fillStyle = AH.rgba(col, p.age ? 0.5 * al * (1 - p.age) : al); }
      g.beginPath(); g.arc(X(p.v), Y(p.a), p.age ? 9 * (1 - p.age) + 2 : 10, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
  // 書き込み中の印（FEELTRACE）：今の位置を囲む円
  function drawWritingRing(g, x, y) { g.strokeStyle = AH.css('--pen'); g.lineWidth = 2; g.beginPath(); g.arc(x, y, 12, 0, 7); g.stroke(); }
  // RCEA：円の枠（十字なし）と象限の色（quads が偽なら塗らない）、白いつまみ
  const RCEA_PAD = 22;
  function drawRceaFrame(g, w, quads = true) {
    return drawCircleFrame(g, w, RCEA_PAD, quads ? { under: ({ R, cx, cy }) => {   // 象限の色
      const qs = [['hh', -Math.PI / 2, 0], ['hl', Math.PI, 1.5 * Math.PI], ['ll', Math.PI / 2, Math.PI], ['lh', 0, Math.PI / 2]];
      for (const [k, a0, a1] of qs) {
        const col = AH.quadColor(k[1] === 'h' ? 9 : 1, k[0] === 'h' ? 9 : 1);
        g.fillStyle = AH.rgba(col, 0.35); g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a0, a1); g.closePath(); g.fill();
      }
    } } : {});   // 軸のラベル：上＝覚醒の高い側、下＝低い側、左＝快度の低い側、右＝高い側
  }
  function drawRceaThumb(g, x, y) {
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill();
    g.strokeStyle = AH.isWriting() ? AH.css('--pen') : 'rgba(0,0,0,.55)'; g.lineWidth = 2; g.stroke();
  }
  // EMuJoy・DARMA の四角平面の余白
  const EMUJOY_PAD = 22, DARMA_PAD = 22;
  // EMuJoy の今の位置の点
  function drawEmujoyDot(g, x, y, col) { g.fillStyle = col; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
  // DARMA：記録値（●）と入力中の位置（○）
  function drawDarmaMarks(g, q, st, ctrl) {
    g.fillStyle = AH.css('--muted'); g.beginPath(); g.arc(q.X(st.v), q.Y(st.a), 5, 0, 7); g.fill();   // 記録値
    g.strokeStyle = AH.isWriting() ? AH.css('--pen') : AH.css('--ink'); g.lineWidth = 2;               // 入力中の位置
    g.beginPath(); g.arc(q.X(ctrl.v), q.Y(ctrl.a), 9, 0, 7); g.stroke();
  }
  const darmaStatus = j => (j ? `ジョイスティック：${j.id}（● 記録値　○ スティック）` : 'ゲームパッド未接続：何かボタンを押すと認識されます');
  // CARMA の縦のスライダー：溝は上端 30 から下端（高さ − 30）まで、左に 1〜9 の目盛りと数字、右に今の値
  const carmaRange = H => [30, H - 30];
  function drawCarmaBar(g, H, x, ax, val) {
    const [y0, y1] = carmaRange(H), Y = v => y1 - (v - 1) / 8 * (y1 - y0);
    const col = AH.css(ax === 'v' ? '--axv' : '--axa');
    g.font = '11px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = AH.css('--muted');
    const L = AH.ax(ax); g.fillText(L.hi, x, 18); g.fillText(L.lo, x, H - 8);
    gridBar(g, x, Y);
    g.strokeStyle = AH.css('--line'); g.lineWidth = 6; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke();
    g.lineWidth = 1; g.textAlign = 'right';
    for (let i = 1; i <= 9; i++) { g.beginPath(); g.moveTo(x - 14, Y(i)); g.lineTo(x - 6, Y(i)); g.stroke(); g.fillText(i, x - 18, Y(i) + 4); }
    g.fillStyle = AH.isWriting() ? AH.css('--pen') : col; g.fillRect(x - 20, Y(val) - 6, 40, 12);
    g.fillStyle = AH.css('--ink'); g.textAlign = 'left'; g.font = '600 14px system-ui, sans-serif'; g.fillText(val.toFixed(2), x + 26, Y(val) + 5);
  }
  // RankTrace：(x0, y0) から幅 w・高さ H の枠に、軸 ax の時刻 t までの軌跡と今の値 val の点（上下は値の範囲に合わせて伸び縮みする）
  function drawRankTrace(g, x0, y0, w, H, ax, t, val) {
    const D = S.meta.duration || 1, P = 12;
    const ps = S.data.points[ax].filter(p => p.t <= t + 1e-9);
    const vs = [...ps.map(p => p.val), val]; const lo = Math.min(...vs) - 1, hi = Math.max(...vs) + 1;
    const X = tt => x0 + P + tt / D * (w - 2 * P), Y = v => y0 + H - P - (v - lo) / (hi - lo) * (H - 2 * P);
    g.strokeStyle = AH.css('--line'); g.strokeRect(x0 + P, y0 + P, w - 2 * P, H - 2 * P);
    g.strokeStyle = AH.css(ax === 'v' ? '--axv' : '--axa'); g.lineWidth = 2; g.beginPath();
    ps.forEach((p, i) => { const nx = i + 1 < ps.length ? ps[i + 1].t : t; if (!i) g.moveTo(X(p.t), Y(p.val)); else g.lineTo(X(p.t), Y(p.val)); g.lineTo(X(nx), Y(p.val)); });
    g.stroke();
    g.fillStyle = AH.isWriting() ? AH.css('--pen') : AH.css('--ink'); g.beginPath(); g.arc(X(t), Y(val), 5, 0, 7); g.fill();
    g.fillStyle = AH.css('--muted'); g.font = '11px system-ui, sans-serif'; g.fillText(AH.ax(ax).name + '（相対）', x0 + P + 4, y0 + P + 14);
  }
  // Affect Grid：9×9 のマス（直前の区間のマス pv・pa を薄く、今の値 cv・ca を色で）、入力の手応え fx、ラベル。
  // va が偽（軸の組が VA でない）なら、四隅の語を出さずに今の軸の両端を書く
  function drawAffectGrid(g, w, PAD, cv, ca, pv, pa, fx, va = true) {
    const s9 = (w - PAD * 2) / 9;
    g.clearRect(0, 0, w, w);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
      const x = PAD + i * s9, y = PAD + j * s9;
      if (pv === i + 1 && pa === 9 - j) { g.fillStyle = AH.css('--grid'); g.fillRect(x, y, s9, s9); }
      if (cv === i + 1 && ca === 9 - j) { g.fillStyle = AH.css('--val'); g.fillRect(x, y, s9, s9); }
      g.strokeStyle = AH.css('--line'); g.lineWidth = (i === 4 || j === 4) ? 1.6 : 1; g.strokeRect(x, y, s9, s9);
    }
    fx.draw(g, cv, ca);
    const L = PAD, R = w - PAD, T = PAD, B = w - PAD, M = w / 2, V = AH.ax('v'), A = AH.ax('a');
    g.fillStyle = AH.css('--muted'); g.font = '11px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText(va ? '覚醒' : A.hi, M, T - 8); g.fillText(va ? '眠気' : A.lo, M, B + 32);
    if (va) { g.fillText('ストレス', L + 10, T - 8); g.fillText('興奮', R - 10, T - 8); g.fillText('憂鬱', L + 10, B + 32); g.fillText('安堵', R - 10, B + 32); }
    g.save(); g.translate(L - 30, M); g.rotate(-Math.PI / 2); g.fillText(va ? '不快' : V.lo, 0, 0); g.restore();
    g.save(); g.translate(R + 12, M); g.rotate(Math.PI / 2); g.fillText(va ? '快' : V.hi, 0, 0); g.restore();
    g.textAlign = 'left';
  }
  // Affect Grid の今の区間の値の表示（s：区間の番号）。両軸 0 は発声なし
  const agReadout = (s, cv, ca) => (cv === 0 && ca === 0 ? `${AH.secLabel(s)} の区間　<b>発声なし</b>`
    : cv != null && ca != null
    ? `${AH.secLabel(s)} の区間　<span class="v">快度 <b>${cv}</b></span><span class="a">覚醒度 <b>${ca}</b></span>`
    : `${s >= 0 && s < AH.nSec() ? AH.secLabel(s) + ' の区間　' : ''}<span class="agEmpty">未入力</span>`);

  // 発声なしの事前設定の区間（実験モード。core/table.js の novoiceLocked）では、パネルの上に目印を出して全体を薄くする（Affect Grid・SAM）。
  // 返す関数を update() で呼ぶ（今の区間が固定かで切り替える）
  function lockNote(box) {
    const note = h('div', { class: 'nvNote', hidden: '' }, '発声なし（事前設定）　変更できません');
    box.insertBefore(note, box.firstChild);
    return () => { const lk = AH.novoiceLocked(AH.curSec()); note.hidden = !lk; box.classList.toggle('nvLock', lk); };
  }
  // 1秒ごとの入力状況の帯（AffectGrid・SAM）
  function secStrip(under) {
    const wrap = h('div', { class: 'strip' }); under.appendChild(wrap);
    let sig = '';
    function build() {
      sig = AH.rangeSig(); wrap.innerHTML = '';
      for (let s = 0; s < AH.nSec(); s++) {
        const c = h('button', { class: 'sc', title: '区間 ' + s + '（' + AH.secLabel(s) + '）', onclick: e => { AH.seekTo(AH.binStart(s) + 0.001); e.currentTarget.blur(); } },
          `<span class="lab">${AH.secLabel(s)}</span><span class="v">–</span><span class="a">–</span>`);
        wrap.appendChild(c);
      }
    }
    return () => {
      if (!S.meta.duration) return;
      if (sig !== AH.rangeSig()) build();
      const cur = AH.curSec();
      [...wrap.children].forEach((c, s) => {
        c.classList.toggle('cur', s === cur);
        const M = AH.mode, cv = ax => (M.graphCell ? M.graphCell(ax, s) : S.data.cells[ax][s]);   // 方式が区間の値を別に持つとき（PANAS の合計）はそれを出す
        c.querySelector('.v').textContent = cv('v') ?? '–';
        c.querySelector('.a').textContent = cv('a') ?? '–';
        c.classList.toggle('done', cv('v') != null && cv('a') != null);
      });
      const cc = wrap.children[cur];
      if (cc && !video.paused) cc.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
  }
  // Excel の評価シート（Excel 方式とカスタムの Excel）：行は軸、列は評価区間。セルに 1〜9 を入れる
  // real：小数（1〜9。小数第1位まで）。打ち途中（「5.」など）を弾かないよう、確定（Enter・Tab・移動）のときに検査する。数字を 2 つ続けて打つと小数で確定する
  // 0 は「発声なし」（声の無い区間に付ける値）。どちらの値でも入る。0.5 のような 0 台の小数は入らない。
  // 発声なしは両軸そろうので、片方に 0 を入れたらもう片方も 0 にし、0 の区間で片方に 1〜9 を入れたらもう片方の 0 を空欄に戻す（取り消しは 1 回）
  // 表の入れ物：区間が多くて表が横にはみ出すときは、ホイールの縦の回転で横に送る（表は 2〜3 行なので縦には送らない）。
  // 返す follow(cur) は今の区間の列を見える所に出す（再生中と、シーク・聴いてから入力などで区間が変わったとき）
  function xlWrap(under) {
    const grid = h('div', { class: 'xlWrap' }); under.appendChild(grid);
    grid.addEventListener('wheel', e => {
      if (grid.scrollWidth <= grid.clientWidth || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault(); grid.scrollLeft += e.deltaY;
    }, { passive: false });
    let lastCur = -1;
    const follow = cur => {
      for (const cell of grid.querySelectorAll('[data-s]')) if (cell.tagName !== 'INPUT') cell.classList.toggle('cur', +cell.dataset.s === cur);
      const th = grid.querySelector(`th[data-s="${cur}"]`);
      if (th && (!video.paused || cur !== lastCur)) th.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      lastCur = cur;
    };
    return { grid, follow };
  }
  // 直前にクリックしたセルの区間（区間内で変化のパネルのボタンの対象）。セルにフォーカスしても動画は動かないので、
  // 動画の位置がそのときのままなら、そのセルの区間を対象にする。動いていれば今の区間
  let lastCell = null;
  const cellSec = () => (lastCell && Math.abs(video.currentTime - lastCell.t) < 0.002 ? lastCell.s : AH.curSec());
  const setCellSec = s => { lastCell = { s, t: video.currentTime }; };   // グラフで押した区間を対象にする（core/timeline.js）
  // curve：区間内で変化を使う（変化にした区間のセルは始め→終わりと形を出す。クリックでその区間へ移り、数字を打つとその軸は普通のセルに戻る）
  function xlTable(under, axes = ['v', 'a'], real = false, curve = false) {
    const { grid, follow } = xlWrap(under);
    let sig = '', lastAx = axes[0];   // lastAx：最後に入れていたセルの行（セルの外で数字を押したときの入れ先）
    // セルへの移り方（cell_focus の via=）：click（押した）・key（Enter・Tab・矢印）・digit（セルの外の数字キー）・rebuild（表の作り直し）・other。
    // フォーカスを移す直前に入れ、focus の記録で読んで消す
    let via = null;
    const focusBy = (inp, how) => { via = how; inp.focus(); via = null; };
    const isCv = (ax, s) => curve && S.data.cells[ax][s] === 'curve';
    const shown = (ax, s) => (isCv(ax, s) ? '' : String(S.data.cells[ax][s] ?? ''));   // 入力欄に出す値（変化の区間の入力欄は空。表示は .cvTxt）
    const sigNow = () => AH.rangeSig() + (curve ? '|' + axes.map(ax => [...Array(AH.nSec()).keys()].map(s => (isCv(ax, s) ? 1 : 0)).join('')).join('|') : '');
    const bad = (inp, ax, s) => { inp.value = shown(ax, s); inp.classList.add('bad'); setTimeout(() => inp.classList.remove('bad'), 400); };
    const put = (ax, s, v) => {
      const others = axes.filter(o => o !== ax), c = S.data.cells;
      // 変化の区間のセルに打ったとき：その軸を打った値の普通のセルにする（0 なら両軸とも 0。core/curve.js の setConst）
      if (axes.some(o => isCv(o, s)) && (isCv(ax, s) || v === 0)) return AH.curveSetConst(s, v === 0 ? Object.fromEntries(axes.map(o => [o, 0])) : { [ax]: v });
      if (v === 0) return AH.setCells(s, Object.fromEntries(axes.map(o => [o, 0])), 'input');
      if (others.some(o => c[o][s] === 0)) return AH.setCells(s, { [ax]: v, ...Object.fromEntries(others.filter(o => c[o][s] === 0).map(o => [o, null])) }, 'input');
      return AH.setCell(ax, s, v, 'input');
    };
    const half = x => x.replace(/[０-９．]/g, c => (c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xFEE0)));   // 全角の数字と小数点を半角に
    // 打ちかけの値をグラフに出す（確定は change。1 桁で確定すると 5、3 → 5.3 が修正として数えられるため）。範囲の外は出さない
    const draft = (ax, s, x) => {
      const v = x === '' ? null : +x.replace(/\.$/, '');
      AH.setCellDraft(v === null || (/^(0|[1-9](\.\d?)?)$/.test(x) && v <= 9) ? { ax, s, v } : null);
    };
    let byDigit = null;   // セルの外の数字キーで値を入れ、まだ確定していない小数のセル
    function bindReal(inp, ax, s) {
      inp.addEventListener('input', () => {
        const x = half(inp.value); if (x !== inp.value) inp.value = x;
        if (!/^\d*\.?\d*$/.test(x)) { AH.setCellDraft(null); bad(inp, ax, s); return; }
        draft(ax, s, x);
        // 数字を 2 つ続けて打つと小数にして確定する（5、3 → 5.3）。値の範囲が 1〜9 なので、2 桁の整数にはならない
        if (/^[1-9]\d$/.test(x)) {
          const v = +(x[0] + '.' + x[1]);
          if (v > 9) { bad(inp, ax, s); return; }   // 9.1〜9.9 は範囲の外
          AH.setCellDraft(null); inp.value = v; put(ax, s, v);
        } else if (/^0\d$/.test(x)) { AH.setCellDraft(null); bad(inp, ax, s); }   // 0 は発声なしだけ（0.5 などは入らない）
      });
      const commit = () => {
        byDigit = null; AH.setCellDraft(null);
        const x = half(inp.value).trim();
        if (x === '') { AH.setCell(ax, s, null, 'clear'); return; }
        const v = +x;
        if (/^\d*\.?\d+$|^\d+\.$/.test(x) && (v === 0 || (v >= 1 && v <= 9))) { const r = Math.round(v * 10) / 10; put(ax, s, r); inp.value = r; }
        else bad(inp, ax, s);
      };
      inp.addEventListener('change', commit);
      // スクリプトで入れた値ではブラウザが change を出さないので、セルの外の数字キーで入れた値は離れるときに確定する
      inp.addEventListener('blur', () => { if (byDigit === inp) commit(); else AH.setCellDraft(null); });
    }
    function build() {
      // 区切りを変えると表を作り直す。セルに入れている途中なら、同じ軸・番号のセルにフォーカスを戻す（C キーで区切ったときなど）
      const fo = grid.contains(document.activeElement) ? document.activeElement.dataset : null, keep = fo && { ax: fo.ax, s: fo.s };
      sig = sigNow(); const n = AH.nSec(); grid.innerHTML = '';
      const tb = h('table', { class: 'xl' + (real ? ' real' : '') + (curve ? ' curve' : '') });
      let tr = h('tr', {}, '<th>秒数</th>'); for (let s = 0; s < n; s++) tr.appendChild(h('th', { 'data-s': s }, AH.secLabel(s))); tb.appendChild(tr);
      axes.forEach((ax, r) => {
        const L = AH.ax(ax), name = `${L.name}(1:${L.lo}ー9:${L.hi})`;
        tr = h('tr', {}, `<th>${name}</th>`);
        for (let s = 0; s < n; s++) {
          const td = h('td', { 'data-s': s }), inp = h('input', { type: 'text', inputmode: real ? 'decimal' : 'numeric', maxlength: real ? '3' : '1', 'data-ax': ax, 'data-s': s, 'aria-label': `${name} ${AH.secLabel(s)}` });
          // 変化の区間のセル：区間の始め→終わりと形を出し（.cvTxt）、上に重ねた入力欄で数字を打てる（打つとその軸は普通のセルになる）。押すと区間の始めへ移る
          if (isCv(ax, s)) {
            Object.assign(td, { className: 'cv', title: '区間内で変化（グラフで入れる。数字を打つと一定の値のセルに戻る）' }); td.dataset.ax = ax;
            td.appendChild(h('span', { class: 'cvTxt' })); inp.placeholder = ' ';
            inp.addEventListener('click', () => { lastCell = null; AH.seekTo(AH.binStart(s) + 0.001); });
          }
          if (real) bindReal(inp, ax, s);
          else inp.addEventListener('input', () => {
            const x = inp.value.trim();
            if (/^[0-9]$/.test(x)) put(ax, s, +x);   // 0 は発声なし
            else if (x === '') AH.setCell(ax, s, null, 'clear');
            else bad(inp, ax, s);
          });
          inp.addEventListener('keydown', e => {
            // Enter は下（最後の行の下は次の区間の最初の行）、Tab は右。Shift を押すと逆向き
            const back = e.shiftKey ? -1 : 1, last = axes.length - 1;
            const move = e.key === 'Enter' ? (r + back >= 0 && r + back <= last ? [back, 0] : [-back * last, back])
              : e.key === 'Tab' ? [0, back]
              : { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
            if (e.key === 'Escape') { inp.blur(); return; }
            // 数字は確定した値を打ち直す。maxlength まで入っていると打てないので、中身を選んでから入れる（小数の打ちかけ 7.2 などはそのまま）
            if (/^[0-9０-９]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && inp.selectionStart === inp.selectionEnd
              && inp.value.length >= inp.maxLength && inp.value === shown(ax, s)) inp.select();
            // R：入れているセルの区間を始めから終わりまで再生して止める（聴いてから入力がオフでも。セルに R は入らない）
            if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); AH._.listenPlaySec(s); return; }
            if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); AH._.frameStep(e.key === 'ArrowLeft' ? -1 : 1); return; }   // Ctrl+←→：1 フレーム移動
            if (e.code === 'KeyC' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); AH._.cutNow(); return; }   // 今の時間で区切る（区切れるときだけ）
            if (e.code === 'KeyH' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); AH._.setVoicedShown(!AH._.voicedShown(), 'key'); return; }   // 発声の区間の表示
            if (curve && AH._.M && AH._.M.curveKey && AH._.M.curveKey(e)) { e.preventDefault(); return; }   // 区間内で変化のボタンのショートカットキー（modes/custom.js）
            if (!move) return;
            e.preventDefault();
            // 次のセル。発声なしの事前設定の列（固定）は飛ばして、同じ向きに進む（変化の区間のセルにも止まる）
            let rr = r, ss = s, nx = null;
            for (let k = 0; k < axes.length * n && !nx; k++) {
              if (e.key === 'Enter') { rr += move[0] === 0 ? 0 : back; if (rr < 0 || rr > last) { rr = rr < 0 ? last : 0; ss += back; } }
              else { rr += move[0]; ss += move[1]; }
              if (rr < 0 || rr > last || ss < 0 || ss >= n) break;
              nx = grid.querySelector(`input[data-ax="${axes[rr]}"][data-s="${ss}"]`);
              if (nx && AH.novoiceLocked(ss)) nx = null;
            }
            if (nx) { focusBy(nx, 'key'); nx.select(); }
            // 聴いてから入力：聴いた区間の最後の行で Enter を押して次の列へ移ったら、次の区間を聴く
            if (nx && e.key === 'Enter' && ss > s && AH._.listenUsable() && AH._.listenWaiting() && AH.curSec() === s) AH._.listenPlayBin(ss);   // 移った先の区間（固定の列は飛ばす）
          });
          inp.addEventListener('focus', () => { lastCell = { s, t: video.currentTime }; lastAx = ax; AH.addLog('cell_focus', { axis: ax, detail: 'bin ' + s + ' via=' + (via || 'other') }); via = null; });
          inp.addEventListener('pointerdown', () => { if (document.activeElement !== inp) via = 'click'; });   // focus は pointerdown の後に起きる
          inp.addEventListener('blur', () => AH.addLog('cell_blur', { axis: ax, detail: 'bin ' + s }));   // 選んだが入れずに離れた場合を区別する
          // クリックでも中身を選ぶ。選ばないと、入っているセルは maxlength で打ち直せない（矢印・Enter の移動は select() で選ぶ）
          inp.addEventListener('mouseup', e => { if (inp.selectionStart === inp.selectionEnd) { e.preventDefault(); inp.select(); } });
          td.appendChild(inp); tr.appendChild(td);
        }
        tb.appendChild(tr);
      });
      grid.appendChild(tb);
      const back = keep && grid.querySelector(`input[data-ax="${keep.ax}"][data-s="${keep.s}"]`);
      if (back) { back.value = shown(keep.ax, +keep.s); focusBy(back, 'rebuild'); back.select(); }
    }
    const update = () => {
      if (!S.meta.duration) return;
      if (sig !== sigNow()) build();
      const cur = AH.curSec();
      for (const td of grid.querySelectorAll('td.cv')) { const x = curveText(AH.curveInfo(td.dataset.ax, +td.dataset.s)), sp = td.firstChild; if (sp.innerHTML !== x) sp.innerHTML = x; }
      const ro = AH.reviewing();   // 視聴の間はセルに打てない
      for (const inp of grid.querySelectorAll('input')) {
        const nvl = AH.novoiceLocked(+inp.dataset.s);   // 発声なしの事前設定の列は打てない
        inp.readOnly = ro || nvl; inp.classList.toggle('nvLock', nvl);
        const v = shown(inp.dataset.ax, +inp.dataset.s);
        if (document.activeElement !== inp && inp.value !== v) inp.value = v;
      }
      follow(cur);
      // 区間内で変化：パネルのボタンの対象の区間を、表の列の枠で示す
      if (curve) { const t = cellSec(); for (const cell of grid.querySelectorAll('[data-s]')) if (cell.tagName !== 'INPUT') cell.classList.toggle('tgt', +cell.dataset.s === t); }
    };
    // セルの外で数字キー：今の区間のセル（最後に入れていた行）に入れて、そのセルに移る。続けて Enter・Tab で次のセルへ進める
    update.key = e => {
      const m = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
      if (!m || e.ctrlKey || e.metaKey || e.altKey) return false;
      const s = AH.inputSec(); if (s == null) return true;   // 評価区間の外（案内を出す）
      const inp = grid.querySelector(`input[data-ax="${lastAx}"][data-s="${s}"]`);
      if (!inp || inp.readOnly) return true;   // 発声なしの固定の列
      focusBy(inp, 'digit'); inp.value = m[1]; if (real) byDigit = inp; inp.dispatchEvent(new Event('input'));
      return true;
    };
    return update;
  }
  // 区間内で変化（カスタムの Excel。core/curve.js）の変化の区間のセルの表示：区間の始めの値→終わりの値（整数に丸める）と形の印を出す。
  // 入れていない区間は空欄、発声なしは 0
  const SHAPE_MARK = { line: '直', early: '前', late: '後', free: '描' };
  const curveText = c => {
    if (!c || !c.entered) return '';
    if (c.shape === 'zero') return '0';
    const a = Math.round(c.from), b = Math.round(c.to);
    return `${a === b ? a : a + '→' + b}<small>${SHAPE_MARK[c.shape] || ''}</small>`;
  };
  // Excel の右の欄：Affect Grid の図（VA のときだけ。実験の説明で見せる図と同じもの）とメモ
  function xlRef(panel) {
    const ref = h('div', { class: 'planeBox' }, '<div class="refTitle">Affect Grid</div>');
    const fig = h('img', { class: 'xlAg', src: 'img/affectgrid_jp.png', alt: 'Affect Grid（横軸＝快度 1〜9、縦軸＝覚醒度 1〜9）' });
    fig.addEventListener('load', () => AH._.resize());   // 読み込むまで縦横比が分からないので、読み込んでから高さを合わせ直す
    ref.appendChild(fig);
    if (AH._.axesCurrent() !== 'va') fig.hidden = true;
    const memo = h('textarea', { rows: '3', placeholder: '判断に迷ったなど何かあればメモ' });
    memo.addEventListener('change', () => { S.data.memo = memo.value; AH.addLog('memo', { detail: memo.value.length + ' chars' }); });
    ref.appendChild(memo); panel.appendChild(ref);
    return () => { if (document.activeElement !== memo) memo.value = S.data.memo || ''; };
  }
  // 区切りのボタン（Excel で「自分で区切る」のとき。実験モードでも出す）
  function cutBox(panel) {
    const box = h('div', { class: 'planeBox cutBox' }, '<div class="refTitle">区間の区切り（<kbd>C</kbd> で今の時間で区切る）</div>');
    const btn = (label, fn) => box.appendChild(h('button', { type: 'button', onclick: e => { e.currentTarget.blur(); if (!AH._.reviewing()) fn(); } }, label));
    btn('今の時間で区切る', () => AH._.cutNow());   // C キーと同じ（今表示しているフレームの始まりで。区切れるとき＝cutsEditable だけ）
    box.lastChild.dataset.key = 'C';   // ショートカットキー（右下に出す）
    btn('近くの区切りを消す', () => AH._.delCut(video.currentTime || 0));
    panel.appendChild(box);
  }
  // 発声なしのボタン（Excel で「1秒固定」のとき。区間が細かく 0 を打つ列が多いため。Affect Grid ではマスに 0 が無いため）。トグル：対象の区間（cellSec）の軸をすべて 0 にする／もう 0 なら空欄に戻す。
  // 区間内で変化がオンのときは curveBox（modes/custom.js）に同じボタンがあるので出さない。onSet(s, on)：押した後に呼ぶ（on：0 にしたか）。
  // at：区間の決め方 { input: 押したときの入れ先（null なら入れない）, show: 見た目の対象 }。既定はどちらも cellSec（Excel のセル）
  function nvBox(panel, axes = ['v', 'a'], onSet = null, at = { input: cellSec, show: cellSec }) {
    const box = h('div', { class: 'planeBox nvBox' });
    const tgtL = h('div', { class: 'curveTgt' });
    const isZero = s => axes.every(ax => S.data.cells[ax][s] === 0);
    const b = h('button', { type: 'button', class: 'novoice', title: '対象の区間を 0（発声なし）にする。もう一度押すと空欄に戻す',
      onclick: e => {
        e.currentTarget.blur(); if (AH._.reviewing()) return;
        const s = at.input(); if (s == null || s < 0 || s >= AH.nSec()) return;
        const on = !isZero(s);
        AH.setCells(s, Object.fromEntries(axes.map(ax => [ax, on ? 0 : null])), 'novoice');
        sync();
        if (onSet) onSet(s, on);
      } }, '発声なし');
    box.appendChild(tgtL); box.appendChild(b); panel.appendChild(box);
    const sync = () => {
      const s = at.show(), ok = s >= 0 && s < AH.nSec();
      const tx = ok ? '対象：' + AH.secLabel(s) : '';
      if (tgtL.textContent !== tx) tgtL.textContent = tx;
      b.classList.toggle('on', ok && isZero(s));
      b.disabled = !ok || AH.novoiceLocked(s);
    };
    sync(); return sync;
  }
  // 今の時刻に変化点を置く（テンキー・カスタムの数字で入れる連続の方式）。vals は { 軸: 値 }。
  // どの軸も今の値と同じなら置かずに input_same を残す（押したが変わらなかった操作も分かるように）。置いたら true
  function placeNow(vals) {
    const before = AH.snapshot(); let ch = false;
    for (const [ax, v] of Object.entries(vals)) ch = AH.placePoint(ax, AH.vt(), v) || ch;
    const vs = Object.values(vals), log = { axis: Object.keys(vals).join(''), value: vs.length === 1 ? vs[0] : vs.join('/') };
    if (!ch) { AH.addLog('input_same', log); return false; }
    AH.pushUndo(before); AH.addLog('input', log); AH.refresh(); return true;
  }
  // 1〜9 のボタンの行（テンキー・カスタムの1〜9ボタン）。onPick(i) を呼ぶ。返り値はボタンの入れ物（.keys）と行。
  // o：keys（見出しの右の操作の札）・now（今の値の欄を出す）・mid（両端のラベルの間に「中立」）
  function nineRow(parent, ax, onPick, o = {}) {
    const { name, lo, hi } = AH.ax(ax);
    const row = h('div', { class: 'axis ' + ax }, `<h2><span>${name}</span>${o.keys ? `<span class="time">${o.keys}</span>` : ''}</h2>${o.now ? '<div class="now">5</div>' : ''}<div class="keys"></div><div class="ends"><span>${lo}</span>${o.mid ? '<span>中立</span>' : ''}<span>${hi}</span></div>`);
    const keys = row.querySelector('.keys');
    for (let i = 1; i <= 9; i++) keys.appendChild(h('button', { 'data-v': i, onclick: e => { onPick(i); e.currentTarget.blur(); } }, String(i)));
    parent.appendChild(row); return { row, keys };
  }
  const setBoth = (s, v, a, how) => AH.setCells(s, { v, a }, how);
  // 入力後に次の区間へ。聴いてから入力で止まっているときは、次の区間を始めから聴く（シークだけだと Enter で 1 区間飛ばす）
  function autoNext(s) {
    if (!opts().autoNext) return;
    let t = s + 1; while (t < AH.nSec() && AH.novoiceLocked(t)) t++;   // 発声なしの事前設定の区間は飛ばす
    if (t >= AH.nSec()) return;
    if (AH._.listenUsable() && AH._.listenWaiting()) AH._.listenPlayBin(t);
    else AH.seekTo(AH.binStart(t) + 0.001);
  }

  // SAM の絵：sam/ に原典の画像（valence_figure_1〜5.png、arousal_figure_1〜5.png）があればそれを使い、なければ簡略版を描く
  // 番号は 1＝不快・穏やか → 5＝快・興奮（ツールの1〜9と同じ向き）
  const samSrc = (ax, lv) => `sam/${ax === 'v' ? 'valence' : 'arousal'}_figure_${lv}.png`;
  const SAM_IMG = { v: false, a: false };
  for (const ax of ['v', 'a']) {
    let ok = 0;
    for (let lv = 1; lv <= 5; lv++) {
      const im = new Image();
      im.onload = () => { if (++ok === 5) { SAM_IMG[ax] = true; const m = AH.mode; if (m && (m.id === 'sam' || (m.id === 'custom' && opts().rep === 'sam'))) AH.remount(); } };
      im.src = samSrc(ax, lv);
    }
  }
  // 5体のマネキン（奇数位置）と間の4つの小円（偶数位置）
  function manikin(kind, lv) {   // lv 1..5
    const k = (lv - 3) / 2;      // -1..1
    let face = '', extra = '';
    if (kind === 'v') {          // 口角が上下（左＝不快の渋面 → 右＝快の笑顔）
      face = `<circle cx="16" cy="11" r="1.6"/><circle cx="24" cy="11" r="1.6"/><path d="M14 ${17 - k * 1.5} Q20 ${17 + k * 6} 26 ${17 - k * 1.5}" fill="none" stroke-width="1.8"/>`;
    } else {                     // 目が開き、胸の爆発が大きくなる（左＝眠気 → 右＝覚醒）
      const eh = 0.3 + (lv - 1) * 0.55;
      face = `<ellipse cx="16" cy="11" rx="1.9" ry="${eh}"/><ellipse cx="24" cy="11" rx="1.9" ry="${eh}"/><path d="M17 17.5 H23" fill="none" stroke-width="1.6"/>`;
      const r = 1.5 + (lv - 1) * 2, pts = [];
      for (let i = 0; i < 16; i++) { const rr = i % 2 ? r * 0.45 : r, an = i * Math.PI / 8; pts.push(`${(20 + Math.cos(an) * rr).toFixed(2)},${(37 + Math.sin(an) * rr).toFixed(2)}`); }
      extra = `<polygon points="${pts.join(' ')}" class="burst"/>`;
    }
    return `<svg viewBox="0 0 40 48" aria-hidden="true"><circle cx="20" cy="12" r="10" class="body"/><path d="M7 47 Q7 26 20 24 Q33 26 33 47 Z" class="body"/>${extra}${face}</svg>`;
  }
  const samFig = (ax, lv) => (SAM_IMG[ax] ? `<img src="${samSrc(ax, lv)}" alt="">` : manikin(ax, lv));
  // SAM の2行（9段階）。onPick(ax, i)。行の名前と両端は今の軸の組から引く（専用の SAM は VA だけ。カスタムは PANA・Thayer でも使う）
  function samRows(parent, onPick, axes = ['v', 'a']) {
    const rows = {};
    for (const ax of ['v', 'a']) {
      if (!axes.includes(ax)) continue;
      const { name, lo, hi } = AH.ax(ax);
      const row = h('div', { class: 'samRow ' + ax }, `<div class="samHead">${name}</div>`), btns = h('div', { class: 'samBtns' });
      for (let i = 1; i <= 9; i++) {
        btns.appendChild(h('button', { 'data-v': i, 'aria-label': `${name} ${i}`, onclick: e => { onPick(ax, i); e.currentTarget.blur(); } },
          i % 2 ? samFig(ax, (i + 1) / 2) : '<span class="dot"></span>'));
      }
      row.appendChild(btns); row.appendChild(h('div', { class: 'ends' }, `<span>${lo}</span><span>${hi}</span>`));
      parent.appendChild(row); rows[ax] = btns;
    }
    return rows;
  }

  // EMuJoy 風の顔（目＝覚醒度、口＝快度）
  function drawFace(g, x, y, v, a, col) {
    const R = 15;
    g.fillStyle = AH.css('--panel'); g.strokeStyle = col; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.stroke();
    const eh = 0.5 + (a - 1) / 8 * 4.5; g.fillStyle = col;
    for (const dx of [-5.5, 5.5]) { g.beginPath(); g.ellipse(x + dx, y - 4, 2.4, eh, 0, 0, 7); g.fill(); }
    const cv = (v - 5) / 4 * 6;
    g.beginPath(); g.moveTo(x - 7, y + 6); g.quadraticCurveTo(x, y + 6 + cv * 1.6, x + 7, y + 6); g.stroke();
  }

  // 押し続けて値を動かす操作（スロットル・CARMA・RankTrace）：記録オフの間は記録値に追従する
  function heldRate(keysUp, keysDown) {
    const held = new Set();
    return {
      key(e, down) { if (keysUp.includes(e.code) || keysDown.includes(e.code)) { down ? held.add(e.code) : held.delete(e.code); return true; } return false; },
      dir() { let d = 0; for (const k of held) d += keysUp.includes(k) ? 1 : -1; return AH.clamp(d, -1, 1); },
      any() { return held.size > 0; }, clear() { held.clear(); },
    };
  }

  // ---------- ゲームパッド（機器との約束は core/gamepad.js と README） ----------
  // ジョイスティック：位置がそのまま値（v = 5 + x*4、a = 5 + y*4。circle なら円の外は円周に吸着）。
  // 遊びの外ではスティックが優先、遊びの中ならマウス（押している間の pen）、どちらもなければ中立 5・5。
  // ジョイスティックが使える間（on()）は、押している間（hold）の方式も記録オン（armed）の間の記録にする
  function stick(circle = false) {
    const k = {
      on: () => !!AH.padJoy(),
      active: () => !!(AH.padJoy() && AH.padJoy().active),
      // 今の値。スティックで入れた値には pad: 'joy' を付ける（書き込みの source が gamepad になる）
      val() {
        const j = AH.padJoy();
        if (j && j.active) {
          let { x, y } = j;
          if (circle) { const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; } }
          else if (AH.padSquare()) {
            // 四角の平面：スティックの可動域（円）を四角に広げる。方向はそのままで、倒し切る（半径1）と四角の縁に届く（斜めでも角まで）
            const m = Math.max(Math.abs(x), Math.abs(y)), r = Math.min(1, Math.hypot(x, y));
            if (m > 0) { x = x / m * r; y = y / m * r; }
          }
          return { v: AH.r2(5 + x * 4), a: AH.r2(5 + y * 4), pad: 'joy' };
        }
        if (pen.down) return { v: pen.v, a: pen.a };
        if (AH.listenLive() && pen.listenSet) return { v: pen.v, a: pen.a };   // 聴いてから入力：止まっている間にマウスで決めた値
        return j ? { v: 5, a: 5, pad: 'joy' } : { v: 5, a: 5 };
      },
      // 画面に出す値：記録オン・スティックを倒している・マウスで押している・練習中は今の値、それ以外は記録済みの値
      shown: t => (S.armed || k.active() || pen.down || AH.listenLive() || !AH.hasVideo() ? k.val() : stored(t)),
    };
    return k;
  }
  // スライダー：位置がそのまま値（1〜9）。動かしたらその軸はスライダーのもの（own）になり、以後スライダーの位置を値にする。
  // キー・マウスで動かしたとき、記録済みの値への追従に戻ったとき（release）に手放す。get(i) は i 本目（0・1）の値か null
  function sliders() {
    const own = [false, false];
    return {
      on: () => !!AH.padSliders(),
      get(i) {
        const s = AH.padSliders();
        if (!s || s.val[i] == null) { own[i] = false; return null; }
        if (s.moved[i]) own[i] = true;
        return own[i] ? s.val[i] : null;
      },
      owned: i => (i == null ? own[0] || own[1] : own[i]),
      release(i) { if (i == null) own.fill(false); else own[i] = false; },
    };
  }

  // 1軸ずつ2回に分けて評価する方式（CARMA・RankTrace）の「評価する軸」の切り替え
  function passSelector(parent) {
    const box = h('div', { class: 'opts pass optCtl' }, '評価する軸：');
    for (const ax of ['v', 'a']) {
      const l = h('label', {}, `<input type="radio" name="pass" value="${ax}"> ${AH.ax(ax).name}`), r = l.querySelector('input');
      r.checked = opts().axis === ax;
      r.addEventListener('change', () => { AH.setArmed(false); AH.setOption('axis', ax); r.blur(); });
      box.appendChild(l);
    }
    parent.appendChild(box);
  }

  // 変化の入力のボタン（変化ボタン・8方向ボタン）を押したら 350 ms 光らせる
  const flashHit = b => { b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 350); };
  // 直近 5 件の変化の入力を新しい順に一覧にする（変化ボタン・8方向ボタン）。label(x) は 1 件の名前。
  // head は一覧の上に足す行、none は 1 件も無いときの行
  function recentEvents(list, label, head = '', none = '') {
    const ev = S.data.events.slice(-5).reverse();
    list.innerHTML = head + (ev.length ? ev.map(x => `<div>${AH.fmt(x.t)}　${label(x)}</div>`).join('') : none);
  }

  // AffectRank の8方向ボタン（AffectRank・カスタム）。axes が1軸なら、その軸だけが変わる2方向にする。
  // [ラベル, dv, da, テンキー]。返り値の onKey(e) はテンキーと Backspace（直近の入力の削除）を処理する。
  // ラベルは VA なら AffectRank の語（非覚醒など）、ほかの軸の組（カスタムの PANA・Thayer）なら軸の両端の語を「縦・横」の順につなぐ
  const RANK_DIRS = [['覚醒', 0, 1, 'Numpad8'], ['覚醒・快', 1, 1, 'Numpad9'], ['快', 1, 0, 'Numpad6'], ['非覚醒・快', 1, -1, 'Numpad3'],
                     ['非覚醒', 0, -1, 'Numpad2'], ['非覚醒・不快', -1, -1, 'Numpad1'], ['不快', -1, 0, 'Numpad4'], ['覚醒・不快', -1, 1, 'Numpad7']];
  function rankLabel([label, dv, da]) {
    if (AH._.axesCurrent() === 'va') return label;
    const V = AH.ax('v'), A = AH.ax('a');
    return [da > 0 ? A.hi : da < 0 ? A.lo : '', dv > 0 ? V.hi : dv < 0 ? V.lo : ''].filter(x => x).join('・');
  }
  function rankPad(parent, axes = ['v', 'a']) {
    const dirs = RANK_DIRS.filter(d => (axes.includes('v') || !d[1]) && (axes.includes('a') || !d[2])).map(d => [rankLabel(d), ...d.slice(1)]);
    const btns = {}, box = h('div', { class: 'planeBox' }), pl = h('div', { class: 'arPlane' });
    const fire = (d, byPad = false) => { AH.addEvent({ label: d[0], dv: d[1], da: d[2], source: byPad ? 'gamepad' : 'input' }); flashHit(btns[d[0]]); };
    // ジョイスティック：FIRE まで倒すと、いちばん近い方向を1回入れる。REARM の内側に戻すまで次は入らない（倒したままで連打にならない）
    const FIRE = 0.7, REARM = 0.3; let ready = true;
    if (axes.includes('v')) pl.appendChild(h('div', { class: 'arAxis h' }));
    if (axes.includes('a')) pl.appendChild(h('div', { class: 'arAxis v' }));
    for (const d of dirs) {
      const b = h('button', { class: 'arBtn', title: d[0], style: `left:${50 + d[1] * 38}%;top:${50 - d[2] * 38}%`, onclick: e => { fire(d); e.currentTarget.blur(); } }, `<span>${d[0]}</span>`);
      pl.appendChild(b); btns[d[0]] = b;
    }
    const list = h('div', { class: 'arList' });
    box.appendChild(pl); box.appendChild(list); parent.appendChild(box);
    return {
      tick() {
        const j = AH.padJoy(), m = j ? Math.hypot(j.x, j.y) : 0;
        if (m < REARM) { ready = true; return; }
        if (!ready || m < FIRE) return;
        ready = false;
        // 方向の向き（dv・da）との内積が最大のもの。斜めは長さ √2 なので正規化して比べる
        let best = null, bs = -Infinity;
        for (const d of dirs) { const s = (d[1] * j.x + d[2] * j.y) / Math.hypot(d[1], d[2]); if (s > bs) { bs = s; best = d; } }
        if (best) fire(best, true);
      },
      onKey(e) {
        const d = dirs.find(x => x[3] === e.code); if (d) { fire(d); return true; }
        if (e.code === 'Backspace') { AH.deleteEventBefore(AH.vt()); return true; }
        return false;
      },
      update() { recentEvents(list, x => x.label, '', '<div class="muted">まだ入力がありません</div>'); },
    };
  }

  AH.ui = {
    opts, follower, h, stored, shown, nowRow, toggle, armHint, square, squareVal, circleVal, bindDrag, bindHold, planeCanvas, drawSquareFrame, circleGeom, drawCircleFrame, strength, posColor, ringOf, showRing, drawTrailLine, gridCircle, gridBar, GRID_PAD, barRange, barX, barFrac, drawBar, HOLD_RATE, wheelStep, gridFx, trail,
    FT_PAD, drawFeeltraceFrame, drawShrinkTrail, drawWritingRing, RCEA_PAD, drawRceaFrame, drawRceaThumb, EMUJOY_PAD, DARMA_PAD, drawEmujoyDot, drawDarmaMarks, darmaStatus, carmaRange, drawCarmaBar, drawRankTrace, drawAffectGrid, agReadout,
    secStrip, lockNote, placeNow, nineRow, xlTable, cellSec, setCellSec, xlRef, cutBox, nvBox, setBoth, autoNext, samSrc, SAM_IMG, manikin, samFig, samRows, drawFace, heldRate, stick, sliders, passSelector, flashHit, recentEvents, rankPad,
  };
})();

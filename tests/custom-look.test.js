// カスタムのプリセットの見た目（options.look）：プリセットを選ぶと、元の方式と同じ入力面になる。
// 同じ値を入れて、元の方式とカスタムの入力面のキャンバスの画素を比べる（カスタムは設計の欄を隠して大きさをそろえる）。
// テンキーはキャンバスが無いので、数値・キーの札・中立の表示を比べる。見た目の選択肢と、使えない見た目を標準に戻すことも確かめる
const { chromium } = require('playwright-core');
const { URL, VID, BROWSER } = require('./_env');
const check = (name, ok, detail = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);

(async () => {
  const browser = await chromium.launch({ executablePath: BROWSER, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const errs = [];
  const open = async mode => {
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(URL); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ahann')) localStorage.removeItem(k); });
    await p.goto(URL); await p.selectOption('#mode', mode);
    await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(150);
    await p.evaluate(() => AH._.setRange({ start: 0, bin: 1, count: 12, target: 12, edges: null }));
    return p;
  };
  // 値を入れて 2.5 秒へ（変化点と区間の値）。カスタムは設計の欄を隠して入力面を元の方式と同じ幅にする
  const prepare = async p => {
    await p.evaluate(() => {
      const c = document.querySelector('#panel .cfg'); if (c) c.style.display = 'none';
      const d = AH.S.data;
      if (AH.mode.unbounded) for (const ax of ['v', 'a']) d.points[ax][0].val = 0;   // 相対の尺度：初期値の違い（RankTrace は 0、カスタムは 5）を除いて見た目だけを比べる
      d.points.v.push({ t: 1, val: 7.25 }, { t: 2, val: 3.5 }); d.points.a.push({ t: 1.5, val: 2.75 }, { t: 2.2, val: 8 });
      for (const [s, v, a] of [[0, 7, 3], [1, 2, 8], [2, 6, 6]]) { d.cells.v[s] = v; d.cells.a[s] = a; }
      AH._.resize(); AH.seekTo(2.5);
    });
    await p.waitForTimeout(300); await p.evaluate(() => AH.refresh()); await p.waitForTimeout(100);
  };
  const pixels = p => p.evaluate(() => {
    const c = [...document.querySelectorAll('#panel canvas')].find(x => x.width && x.height);
    if (!c) return null;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x = 2166136261;
    for (let i = 0; i < d.length; i++) { x ^= d[i]; x = Math.imul(x, 16777619); }
    return { w: c.width, h: c.height, hash: (x >>> 0).toString(16) };
  });
  for (const m of ['emujoy', 'feeltrace', 'rcea', 'darma', 'throttle', 'carma', 'ranktrace', 'affectgrid']) {
    const a = await open(m); await prepare(a); const pa = await pixels(a); await a.close();
    const b = await open('custom'); await b.selectOption('.cfg > select', m); await b.waitForTimeout(150); await prepare(b);
    const pb = await pixels(b), look = await b.evaluate(() => AH.S.meta.options.look); await b.close();
    check(`プリセット ${m}：見た目は ${m} で、入力面が元の方式と同じ`, look === m && !!pa && JSON.stringify(pa) === JSON.stringify(pb), JSON.stringify({ look, pa, pb }));
  }
  // テンキー：数値・キーの札・中立
  {
    const row = p => p.evaluate(() => [...document.querySelectorAll('#panel .axis')].map(r => ({ keys: (r.querySelector('h2 .time') || {}).textContent || '', now: !!r.querySelector('.now'), ends: r.querySelector('.ends').textContent })));
    const a = await open('key'); const ra = await row(a); await a.close();
    const b = await open('custom'); await b.selectOption('.cfg > select', 'key'); await b.waitForTimeout(150); const rb = await row(b);
    const shown = await b.evaluate(() => !document.querySelector('#panel .nowRow') || document.querySelector('#panel .nowRow').hidden); await b.close();
    check('プリセット key：数値・キーの札・中立が元の方式と同じで、下の数値の欄は出さない', JSON.stringify(ra) === JSON.stringify(rb) && shown, JSON.stringify({ ra, rb }));
  }
  // 見た目の選択肢：インタフェースに合うものだけ。合わない見た目は標準に戻す
  {
    const p = await open('custom');
    const opts = async () => p.$$eval('select[aria-label=見た目] option', os => os.map(o => o.value)).catch(() => []);
    const set = async patch => { await p.evaluate(x => { Object.assign(AH.S.meta.options, x); AH.remount(); }, patch); await p.waitForTimeout(100); };
    await set({ rep: 'circle', look: 'feeltrace' }); const c = await opts();
    await set({ rep: 'plane', look: 'feeltrace' }); const pl = await opts(), lk = await p.evaluate(() => AH.S.meta.options.look);
    await set({ rep: 'sliders', time: 'cont', scale: 'rel', look: 'throttle' }); const rl = await opts(), lk2 = await p.evaluate(() => AH.S.meta.options.look);
    await set({ rep: 'sam', look: 'plain' }); const sm = await opts();
    check('見た目の選択肢はインタフェースごと（円＝FEELTRACE・RCEA、四角＝EMuJoy・DARMA、相対のスライダー＝RankTrace、SAM は無し）',
      c.join() === 'plain,feeltrace,rcea' && pl.join() === 'plain,emujoy,darma' && rl.join() === 'plain,ranktrace' && !sm.length, JSON.stringify({ c, pl, rl, sm }));
    check('インタフェースに無い見た目は標準（plain）に戻す', lk === 'plain' && lk2 === 'plain', JSON.stringify({ lk, lk2 }));
    await p.close();
  }
  console.log('errors:', errs.length ? errs.join(' | ') : 'none');
  await browser.close();
})();

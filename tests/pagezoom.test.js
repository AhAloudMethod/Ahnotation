// ページ全体の拡大を止める（core/page-zoom.js）：評価グラフの外の Ctrl／Cmd＋ホイール、Ctrl＋+／-、ピンチのジェスチャでページが拡大しない。
// Ctrl＋0（元の大きさに戻す）は止めない。評価グラフの上の Ctrl＋ホイールは今までどおり時間軸を拡大する
const { chromium } = require('playwright-core');
const { URL, VID, BROWSER } = require('./_env');
const check = (name, ok, detail = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);

(async () => {
  const browser = await chromium.launch({ executablePath: BROWSER, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const errs = [];
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss());
  await p.goto(URL); await p.evaluate(() => { localStorage.clear(); localStorage.setItem('ahann_tl', '1'); localStorage.setItem('ahann_f0', '0'); }); await p.reload();
  await p.selectOption('#mode', 'feeltrace');
  await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(200);

  // イベントを投げ、既定の動作を止めたか（dispatchEvent が false）を返す
  const prevented = (sel, type, init = {}) => p.evaluate(([sel, type, init]) => {
    const el = document.querySelector(sel);
    const ev = type === 'wheel' ? new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init })
      : type === 'keydown' ? new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
      : new Event(type, { bubbles: true, cancelable: true });
    return !el.dispatchEvent(ev);
  }, [sel, type, init]);

  for (const sel of ['#stage', '.side', 'header']) check(`${sel} の上の Ctrl＋ホイールを止める`, await prevented(sel, 'wheel', { ctrlKey: true, deltaY: -100 }));
  check('Cmd＋ホイールも止める', await prevented('#stage', 'wheel', { metaKey: true, deltaY: -100 }));
  check('修飾キーなしのホイールは止めない', !(await prevented('.side', 'wheel', { deltaY: -100 })));

  const keys = [
    { ctrlKey: true, key: '+', code: 'Semicolon' }, { ctrlKey: true, key: '=', code: 'Equal' }, { ctrlKey: true, key: '-', code: 'Minus' },
    { ctrlKey: true, key: ';', code: 'Semicolon' }, { ctrlKey: true, key: '+', code: 'NumpadAdd' }, { ctrlKey: true, key: '-', code: 'NumpadSubtract' },
    { metaKey: true, key: '=', code: 'Equal' },
  ];
  for (const k of keys) check(`${k.ctrlKey ? 'Ctrl' : 'Cmd'}＋${k.key}（${k.code}）を止める`, await prevented('body', 'keydown', k));
  check('Ctrl＋0 は止めない', !(await prevented('body', 'keydown', { ctrlKey: true, key: '0', code: 'Digit0' })));
  check('Ctrl なしの - は止めない', !(await prevented('body', 'keydown', { key: '-', code: 'Minus' })));
  check('gesturestart を止める', await prevented('body', 'gesturestart'));

  // 評価グラフの上の Ctrl＋ホイールは時間軸の拡大のまま
  const D = await p.evaluate(() => AH.S.meta.duration);
  const b = await p.locator('#tl').boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 3);
  await p.keyboard.down('Control'); for (let i = 0; i < 3; i++) await p.mouse.wheel(0, -100); await p.keyboard.up('Control'); await p.waitForTimeout(100);
  const v = await p.evaluate(() => AH.tlView());
  check('評価グラフの上の Ctrl＋ホイールは時間軸を拡大する', v.t1 - v.t0 < D * 0.8, JSON.stringify(v));

  console.log('ERRORS:', errs.length ? errs.join(' | ') : 'none');
  await browser.close();
})();

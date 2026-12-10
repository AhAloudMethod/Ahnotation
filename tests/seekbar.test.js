// 動画のシークバー：評価グラフを閉じているときだけ動画の下に出し、動画の幅にそろえる。
// 評価の区間を区切って並べ、今の区間を色で示す。クリック・ドラッグでその時刻へ移り、フォーカスは取らない
const { chromium } = require('playwright-core');
const { URL, VID, BROWSER, out } = require('./_env');
const check = (name, ok, detail = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);

(async () => {
  const browser = await chromium.launch({ executablePath: BROWSER, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const errs = [];
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss());
  const load = async tl => {
    await p.goto(URL);
    await p.evaluate(tl => { localStorage.clear(); localStorage.setItem('ahann_tl', tl); }, tl);
    await p.reload(); await p.selectOption('#mode', 'emujoy');
  };
  const vis = () => p.locator('#seekBar').isVisible();
  const now = () => p.evaluate(() => AH._.video.currentTime);
  // canvas の x（CSS px）の色
  const px = x => p.evaluate(x => {
    const c = document.getElementById('seekCanvas'), d = window.devicePixelRatio || 1;
    return Array.from(c.getContext('2d').getImageData(Math.round(x * d), Math.round(c.height / 2), 1, 1).data.slice(0, 3)).join(',');
  }, x);
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(',');

  await load('0');
  await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(300);
  check('グラフを閉じているときは出す', await vis());
  const geo = await p.evaluate(() => { const s = document.getElementById('stage').getBoundingClientRect(), b = document.getElementById('seekBar').getBoundingClientRect(); return { sw: s.width, bw: b.width, sl: s.left, bl: b.left, sb: s.bottom, bt: b.top }; });
  check('動画の幅にそろう', Math.abs(geo.sw - geo.bw) <= 1 && Math.abs(geo.sl - geo.bl) <= 1, JSON.stringify(geo));
  check('動画のすぐ下にある', geo.bt >= geo.sb - 1 && geo.bt - geo.sb < 30, JSON.stringify(geo));

  // 区間が見える：今の区間（0）は --val、ほかの区間は --panel、区間の間に隙間
  const W = geo.bw, d = await p.evaluate(() => AH.S.meta.duration), n = await p.evaluate(() => AH._.nSec());
  const binX = (s, f) => p.evaluate(([s, f]) => { const a = AH._.binStart(s), b = AH._.binEnd(s); return a + (b - a) * f; }, [s, f]).then(t => t / d * W);
  const cs = await p.evaluate(() => { const c = getComputedStyle(document.body); return { val: c.getPropertyValue('--val').trim(), panel: c.getPropertyValue('--panel').trim() }; });
  check('今の区間は色を付ける', await px(await binX(0, 0.6)) === hex(cs.val), `${n} 区間 ${await px(await binX(0, 0.6))}`);
  check('ほかの区間は地の色', await px(await binX(2, 0.5)) === hex(cs.panel), await px(await binX(2, 0.5)));
  await p.screenshot({ path: out('seekbar_noTl.png'), clip: { x: geo.bl - 4, y: geo.bt - 60, width: W + 8, height: 90 } });

  // クリックでその時刻へ移り、今の区間の色も移る。フォーカスは取らない
  const b = await p.locator('#seekCanvas').boundingBox();
  await p.mouse.click(b.x + await binX(3, 0.5), b.y + b.height / 2); await p.waitForTimeout(300);
  check('クリックした区間へ移る', await p.evaluate(() => AH._.curSec()) === 3, String(await now()));
  check('今の区間の色が移る', await px(await binX(3, 0.2)) === hex(cs.val) && await px(await binX(0, 0.6)) === hex(cs.panel));
  check('フォーカスを取らない', await p.evaluate(() => document.activeElement === document.body));
  await p.keyboard.press('Space'); await p.waitForTimeout(300);
  check('クリックのあと Space で再生する', await p.evaluate(() => !AH._.video.paused));
  await p.evaluate(() => AH._.video.pause()); await p.waitForTimeout(100);

  // ドラッグで動かす
  await p.mouse.move(b.x + 4, b.y + b.height / 2); await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(400);
  check('ドラッグした位置へ移る', Math.abs(await now() / d - 0.5) < 0.05, String(await now()));

  // グラフを開くと隠し、行の隙間も残さない
  const row0Closed = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main')).gridTemplateRows));
  await p.click('#tlBtn'); await p.waitForTimeout(300);
  check('グラフを開くと隠す', !(await vis()));
  await p.click('#tlBtn'); await p.waitForTimeout(300);
  check('閉じ直すとまた出す', await vis());
  check('閉じ直しても動画の行の高さは同じ', Math.abs(await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main')).gridTemplateRows)) - row0Closed) <= 1);

  // 幅が狭いとき・別ウィンドウのとき
  await p.setViewportSize({ width: 800, height: 900 }); await p.waitForTimeout(300);
  check('幅が狭くても出す', await vis());
  await p.setViewportSize({ width: 1366, height: 900 });
  await p.evaluate(() => { document.body.classList.add('pip'); window.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(300);
  check('別ウィンドウでも出す', await vis());
  await p.screenshot({ path: out('seekbar_pip.png') });

  // グラフを開いた状態で読み込んだら出さない
  await load('1');
  await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(300);
  check('グラフを開いているときは出さない', !(await vis()));

  // グラフを開いているときは、グラフ下端の目盛り帯をシークバーに見せる：再生した所までは --head、その先は --line のトラック
  await p.evaluate(() => { AH._.video.currentTime = AH.S.meta.duration * 0.5; }); await p.waitForTimeout(400);
  const tlPx = f => p.evaluate(f => {
    const c = document.getElementById('tl'), d = window.devicePixelRatio || 1, x = 44 + (c.clientWidth - 52) * f, y = c.clientHeight - 28 + 9;
    return Array.from(c.getContext('2d').getImageData(Math.round(x * d), Math.round(y * d), 1, 1).data.slice(0, 3)).join(',');
  }, f);
  const tc = await p.evaluate(() => { const c = getComputedStyle(document.body); return { head: c.getPropertyValue('--head').trim(), line: c.getPropertyValue('--line').trim() }; });
  check('目盛り帯の再生した所は塗る', await tlPx(0.25) === hex(tc.head), await tlPx(0.25));
  check('目盛り帯のこの先はトラックの色', await tlPx(0.75) === hex(tc.line), await tlPx(0.75));
  const tb = await p.locator('#tl').boundingBox();
  await p.screenshot({ path: out('seekbar_ruler.png'), clip: { x: tb.x, y: tb.y + tb.height - 40, width: tb.width, height: 40 } });

  console.log('ERRORS:', errs.length ? errs.join(' | ') : 'none');
  await browser.close();
})();

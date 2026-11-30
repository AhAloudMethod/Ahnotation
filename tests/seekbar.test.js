// 動画のシークバー：評価グラフを閉じているときだけ動画の下に出し、動画の幅にそろえる。動かすとその時刻へ移り、再生位置に追従する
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

  await load('0');
  check('動画を開く前は動かせない', await p.evaluate(() => document.getElementById('seekRange').disabled));
  await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(300);
  check('グラフを閉じているときは出す', await vis());
  const geo = await p.evaluate(() => { const s = document.getElementById('stage').getBoundingClientRect(), b = document.getElementById('seekBar').getBoundingClientRect(); return { sw: s.width, bw: b.width, sl: s.left, bl: b.left, sb: s.bottom, bt: b.top }; });
  check('動画の幅にそろう', Math.abs(geo.sw - geo.bw) <= 1 && Math.abs(geo.sl - geo.bl) <= 1, JSON.stringify(geo));
  check('動画のすぐ下にある', geo.bt >= geo.sb - 1 && geo.bt - geo.sb < 30, JSON.stringify(geo));
  await p.screenshot({ path: out('seekbar_noTl.png') });

  // つまみを右の方へドラッグするとシークする
  const b = await p.locator('#seekRange').boundingBox();
  await p.mouse.move(b.x + 4, b.y + b.height / 2); await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(400);
  const st = await p.evaluate(() => ({ t: AH._.video.currentTime, d: AH.S.meta.duration, v: +document.getElementById('seekRange').value, focus: document.activeElement && document.activeElement.id }));
  check('ドラッグした位置へ移る', Math.abs(st.t / st.d - 0.5) < 0.1, JSON.stringify(st));
  check('離したらフォーカスを外す', st.focus !== 'seekRange', String(st.focus));

  // ← キー（ツールの操作）で戻ると、バーも追従する
  await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(400);
  const st2 = await p.evaluate(() => ({ t: AH._.video.currentTime, v: +document.getElementById('seekRange').value }));
  check('キーで動かしてもバーが追従する', st2.t < st.t && Math.abs(st2.t - st2.v) < 0.05, JSON.stringify(st2));

  // 位置が変わらないクリックでもフォーカスを外し、キーがツールに届く（Enter で次の区間に進まなかった）
  const v0 = await p.evaluate(() => +document.getElementById('seekRange').value), bb = await p.locator('#seekRange').boundingBox();
  const x0 = bb.x + 8 + (bb.width - 16) * v0 / (await p.evaluate(() => AH.S.meta.duration));
  await p.mouse.click(x0, bb.y + bb.height / 2); await p.waitForTimeout(200);
  check('クリックだけでもフォーカスを外す', await p.evaluate(() => document.activeElement.id) !== 'seekRange', await p.evaluate(() => document.activeElement.id));
  await p.evaluate(() => document.getElementById('seekRange').focus());
  await p.keyboard.press('Space'); await p.waitForTimeout(300);
  check('フォーカスが残っていても Space で再生する', await p.evaluate(() => !AH._.video.paused));
  await p.evaluate(() => AH._.video.pause()); await p.waitForTimeout(100);

  // グラフを開くと隠し、行の隙間も残さない
  const row0Closed = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main')).gridTemplateRows));
  await p.click('#tlBtn'); await p.waitForTimeout(300);
  check('グラフを開くと隠す', !(await vis()));
  check('グラフを開いたときの行は 3 つ', await p.evaluate(() => getComputedStyle(document.querySelector('main')).gridTemplateRows.split(' ').length) === 3);
  await p.click('#tlBtn'); await p.waitForTimeout(300);
  check('閉じ直すとまた出す', await vis());
  check('閉じ直しても動画の行の高さは同じ', Math.abs(await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main')).gridTemplateRows)) - row0Closed) <= 1);

  // 幅が狭いとき・別ウィンドウのとき
  await p.setViewportSize({ width: 800, height: 900 }); await p.waitForTimeout(300);
  check('幅が狭くても出す', await vis());
  await p.screenshot({ path: out('seekbar_narrow.png') });
  await p.setViewportSize({ width: 1366, height: 900 });
  await p.evaluate(() => { document.body.classList.add('pip'); window.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(300);
  check('別ウィンドウでも出す', await vis());
  await p.screenshot({ path: out('seekbar_pip.png') });

  // グラフを開いた状態で読み込んだら出さない
  await load('1');
  await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(300);
  check('グラフを開いているときは出さない', !(await vis()));

  console.log('ERRORS:', errs.length ? errs.join(' | ') : 'none');
  await browser.close();
})();

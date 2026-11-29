// 評価グラフの欄の高さ（core/tl-size.js）：上の縁のつまみを上下にドラッグして変える。高くした分は動画が縮み、下の表の高さは変わらない。
// 下限 160 px、上限は動画の行が 120 px になるまで。高さは保存し、画面が小さいときは上限まで縮めて、戻ると保存した高さに戻す
const { chromium } = require('playwright-core');
const { URL, VID, BROWSER, out } = require('./_env');
const check = (name, ok, detail = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);

(async () => {
  const browser = await chromium.launch({ executablePath: BROWSER, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const errs = [];
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss());
  const load = async (ls = {}) => {
    await p.goto(URL);
    await p.evaluate(ls => { const keep = localStorage.getItem('ahann_tlH'); localStorage.clear(); localStorage.setItem('ahann_tl', '1'); localStorage.setItem('ahann_f0', '0'); if (keep) localStorage.setItem('ahann_tlH', keep); for (const k in ls) { if (ls[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, ls[k]); } }, ls);
    await p.reload(); await p.selectOption('#mode', 'custom');
    await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(150);
    // Excel の表（下の欄）と、なぞって評価する（区間内で変化）を出す
    await p.evaluate(() => { Object.assign(AH.S.meta.options, { rep: 'excel', time: 'disc', values: 'int', curve: 'on' }); AH.remount(); AH.refresh(); }); await p.waitForTimeout(300);
  };
  const h = () => p.evaluate(() => document.getElementById('tl').clientHeight);
  const under = () => p.evaluate(() => document.getElementById('under').offsetHeight);
  const row0 = () => p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main')).gridTemplateRows));
  const saved = () => p.evaluate(() => localStorage.getItem('ahann_tlH'));
  const lastLog = () => p.evaluate(() => AH.S.log.at(-1));
  const drag = async dy => {
    const b = await p.locator('#tlGrip').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, y + dy, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(300);
  };

  await load({ ahann_tlH: null });
  const box = await p.locator('#tlGrip').boundingBox();
  check('つまみが見えている', box && box.width > 0 && box.height > 0, JSON.stringify(box));
  check('最初は 160 px', await h() === 160, String(await h()));
  const under0 = await under();
  check('下の表が出ている', under0 > 0, String(under0));

  const t0 = await p.evaluate(() => AH._.video.currentTime);
  await drag(-150);
  check('上へ 150 px で 310 px になる', Math.abs(await h() - 310) <= 2, String(await h()));
  check('高さを保存する', await saved() === String(await h()), await saved());
  let last = await lastLog();
  check('ログに残す', last.type === 'tl_height' && +last.value === await h(), JSON.stringify(last));
  check('下の表の高さは変わらない', Math.abs(await under() - under0) <= 1, `${await under()} / ${under0}`);
  check('つまみを押してもシークしない', await p.evaluate(() => AH._.video.currentTime) === t0);
  await p.screenshot({ path: out('tlsize_tall.png') });

  await drag(-2000);
  const max = await p.evaluate(() => AH._.tlHeightMax());
  check('動画の行は 120 px より小さくならない', await row0() >= 119.5, String(await row0()));
  check('上限で止まる', Math.abs(await h() - max) <= 2, `${await h()} / ${max}`);
  check('上限でも下の表の高さは変わらない', Math.abs(await under() - under0) <= 1, `${await under()} / ${under0}`);
  check('上限でも動画は動画の行に収まる', await p.evaluate(() => document.getElementById('stage').getBoundingClientRect().height) <= await row0() + 1);

  await drag(2000);
  check('下限は 160 px', await h() === 160, String(await h()));

  // 再読み込みしても残る
  await load({ ahann_tlH: '300' });
  check('再読み込みしても残る', Math.abs(await h() - 300) <= 2, String(await h()));

  // 画面を小さくすると縮め、戻すと保存した高さに戻る
  await p.setViewportSize({ width: 1366, height: 520 }); await p.waitForTimeout(400);
  check('画面を小さくすると縮める', await row0() >= 119.5 && await h() < 300, `row0 ${await row0()} h ${await h()}`);
  check('保存値は変えない', await saved() === '300', await saved());
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(400);
  check('画面を戻すと保存した高さに戻る', Math.abs(await h() - 300) <= 2, String(await h()));

  // F0 の帯があるときは 56 px 足す
  await load({ ahann_f0: '1' });
  check('F0 ありは 56 px 足す', Math.abs(await h() - 356) <= 2, String(await h()));

  // 拡大表示も高くなり、拡大表示の上でもつまみを押せる
  await load({ ahann_tlH: '300' });
  const openZoom = () => p.evaluate(() => { AH._.curveMark(0, ['v', 'a']); AH._.curveZoomOpen(0); });
  const zoomH = () => p.evaluate(() => document.getElementById('curveZoom').offsetHeight);
  await openZoom(); await p.waitForTimeout(200);
  const zTall = await zoomH();
  await p.screenshot({ path: out('tlsize_zoom.png') });
  const onGrip = await p.evaluate(() => { const r = document.getElementById('tlGrip').getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return el && el.id; });
  check('拡大表示の上でもつまみを押せる', onGrip === 'tlGrip', String(onGrip));
  await drag(2000);
  const zShort = await zoomH();
  check('拡大表示も高くなる', zTall > zShort + 100, `${zTall} / ${zShort}`);
  await p.evaluate(() => AH._.curveZoomClose());

  // ダブルクリックで元に戻す
  await drag(-100);
  await p.dblclick('#tlGrip'); await p.waitForTimeout(300);
  last = await lastLog();
  check('ダブルクリックで戻す', await h() === 160 && await saved() === null && last.value === 'reset', `${await h()} ${await saved()} ${JSON.stringify(last)}`);

  // 評価グラフを消していても、画面の大きさが変わったときにエラーを出さない
  await p.click('#tlBtn'); await p.evaluate(() => window.dispatchEvent(new Event('resize'))); await p.waitForTimeout(200);
  check('評価グラフを消したときはつまみも隠れる', !(await p.locator('#tlGrip').isVisible()));

  // 拡大表示を開いたまま高くしても、拡大表示の canvas の解像度が見た目の大きさに合う（なぞる位置と線がずれない）
  await load({ ahann_tlH: null, ahann_tl: '1' });
  await openZoom(); await p.waitForTimeout(200);
  await drag(-150);
  const czFit = await p.evaluate(() => { const c = document.querySelector('#curveZoom canvas'), d = window.devicePixelRatio || 1; return { bh: c.height, ch: Math.round(c.getBoundingClientRect().height * d) }; });
  check('拡大表示を開いたまま高くしても canvas の解像度が合う', Math.abs(czFit.bh - czFit.ch) <= 1, JSON.stringify(czFit));
  await p.evaluate(() => AH._.curveZoomClose());

  // つまみをクリックしただけ・ダブルクリックでは、保存した高さを上書きせず、余分なログも残さない
  await load({ ahann_tlH: '300' });
  await p.setViewportSize({ width: 1366, height: 520 }); await p.waitForTimeout(400);
  const nLog = () => p.evaluate(() => AH.S.log.filter(l => l.type === 'tl_height').length);
  const n0 = await nLog();
  await p.click('#tlGrip'); await p.waitForTimeout(300);
  check('クリックだけでは保存した高さを変えない', await saved() === '300', await saved());
  check('クリックだけではログを残さない', await nLog() === n0, `${await nLog()} / ${n0}`);
  await p.dblclick('#tlGrip'); await p.waitForTimeout(300);
  check('ダブルクリックのログは reset の 1 行だけ', await nLog() === n0 + 1, `${await nLog()} / ${n0}`);
  await p.setViewportSize({ width: 1366, height: 900 }); await p.waitForTimeout(300);

  // 動画を別ウィンドウに出し、幅 900 px 以下にしても、保存した高さを保つ
  await load({ ahann_tlH: '300' });
  await p.setViewportSize({ width: 800, height: 900 });
  await p.evaluate(() => { document.body.classList.add('pip'); window.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(500);
  check('別ウィンドウで幅が狭くても保存した高さを保つ', Math.abs(await h() - 300) <= 2, String(await h()));
  await drag(-50);
  check('別ウィンドウで幅が狭くても上へ動かすと高くなる', Math.abs(await h() - 350) <= 2, String(await h()));
  await p.setViewportSize({ width: 1366, height: 900 });

  // 評価グラフを消したまま拡大表示を開いても、上限が効く
  await load({ ahann_tlH: null, ahann_tl: '0' });
  await openZoom(); await p.waitForTimeout(200);
  await drag(-2000);
  check('評価グラフを消して拡大表示を開いても動画の行は 120 px より小さくならない', await row0() >= 119.5, String(await row0()));

  console.log('ERRORS:', errs.length ? errs.join(' | ') : 'none');
  await browser.close();
})();

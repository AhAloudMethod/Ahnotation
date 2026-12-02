// 1 軸ずつの回（options.passes．core/experiment.js）：CARMA の 1 試行の中で快度→覚醒度の順に評価する．
// 最初の覆いに順を出す，「次へ」で覚醒度の回の覆いへ進み動画の頭へ戻る，前の回の書き込みを Ctrl+Z で戻さない，
// 回の覆いで読み込み直しても回が続く，zip に 2 軸の値・回ごとの時間・操作ログが入る．exp-check の passes の検査
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { URL, VID, BROWSER, out } = require('./_env');
const check = (name, ok, detail = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);
const E = require('../core/exp-check.js');
const { modeList } = require('../tools/exp-check.js');

function makeFolder(name, files, videos) {
  const dir = out(name);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  for (const v of videos) fs.copyFileSync(VID, path.join(dir, v));
  for (const [f, obj] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), JSON.stringify(obj, null, 1));
  return dir;
}
const DIR = makeFolder('exp_passes', {
  'experiment.json': { name: 'passtest', participants: { P01: [{ mode: 'carma', video: 'a.mp4', options: { passes: ['v', 'a'] }, settings: { graphEdit: true }, condition: 'CARMA' }] } },
  'setup.json': { settings: { listen: false, timer: true }, videos: { 'a.mp4': { start: 0, end: 4, bin: 1, label: 'countdown' } } },
}, ['a.mp4']);

// 格納方式の zip を読む（tests/experiment.test.js と同じ）
function readZip(buf) {
  const files = {};
  const at = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const n = buf.readUInt16LE(at + 10); let c = buf.readUInt32LE(at + 16);
  for (let k = 0; k < n; k++) {
    const size = buf.readUInt32LE(c + 20), nl = buf.readUInt16LE(c + 28), el = buf.readUInt16LE(c + 30), cl = buf.readUInt16LE(c + 32), off = buf.readUInt32LE(c + 42);
    const name = buf.slice(c + 46, c + 46 + nl).toString('utf8');
    const lnl = buf.readUInt16LE(off + 26), lel = buf.readUInt16LE(off + 28);
    files[name] = buf.slice(off + 30 + lnl + lel, off + 30 + lnl + lel + size).toString('utf8').replace(/^﻿/, '');
    c += 46 + nl + el + cl;
  }
  return files;
}

(async () => {
  // ---- exp-check
  const env = { modes: modeList(), axes: ['va'], has: () => true };   // 方式の性質（passes）は Node ではソースから読む
  const run = opts => E.check({ name: 'x', participants: { P01: [{ mode: opts.mode || 'carma', video: 'a.mp4', options: opts.options }] } }, env);
  const ok = run({ options: { passes: ['v', 'a'] } }), bad1 = run({ mode: 'emujoy', options: { passes: ['v', 'a'] } }), bad2 = run({ options: { passes: ['v', 'v'] } }), bad3 = run({ options: { passes: 'va' } }), w = run({ options: { passes: ['a', 'v'], axis: 'v' } });
  check('exp-check：CARMA の passes ["v","a"] は誤りにしない', !ok.errors.length, JSON.stringify(ok.errors));
  check('exp-check：passes は CARMA・RankTrace だけ', bad1.errors.some(e => e.includes('passes は carma・ranktrace だけ')), JSON.stringify(bad1.errors));
  check('exp-check：同じ軸を重ねた passes・配列でない passes は誤り', bad2.errors.some(e => e.includes('重ねずに')) && bad3.errors.some(e => e.includes('重ねずに')), JSON.stringify([bad2.errors, bad3.errors]));
  check('exp-check：passes と axis を両方書くと警告', w.warnings.some(x => x.includes('axis は使いません')), JSON.stringify(w.warnings));

  // ---- 実験モード
  const b = await chromium.launch({ executablePath: BROWSER, headless: true });
  const errs = [];
  // 方式の性質：Node でソースから読んだもの（tools/exp-check.js）と、ブラウザで登録した定義から引いたもの（core/exp-check.js の modeTraits）が同じ
  {
    const pg = await b.newPage(); await pg.goto(URL);
    const web = await pg.evaluate(() => Object.values(AH._.modes).map(AH._.expCheck.modeTraits));
    const node = modeList().map(({ id, passes, cells }) => ({ id, passes, cells }));
    check('方式の性質（passes・cells）が Node とブラウザで同じ', JSON.stringify(web) === JSON.stringify(node) && node.filter(m => m.passes).length === 2 && node.filter(m => m.cells).length === 5, JSON.stringify({ web, node }));
    await pg.close();
  }
  const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  const dialogs = []; p.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  const downloads = []; p.on('download', d => downloads.push(d));
  await p.goto(URL);
  await p.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase('ahann_exp'); });
  await p.reload();
  const state = () => p.evaluate(() => AH._.expState());
  const open = async () => { await p.setInputFiles('#expDir', DIR); await p.waitForSelector('#expGo'); await p.click('#expGo'); };
  const info = () => p.evaluate(() => ({ st: AH._.expState(), axis: AH.S.meta.options.axis, info: document.getElementById('expInfo').textContent, cover: document.getElementById('expCover').textContent, done: document.getElementById('expDoneBtn').textContent, t: AH.video.currentTime }));
  // 記録オン（B）で再生し，↑ か ↓ を押したままにして書き込む
  const write = async key => {
    await p.keyboard.press('KeyB'); await p.keyboard.press('Space');
    await p.keyboard.down(key); await p.waitForTimeout(700); await p.keyboard.up(key);
    await p.keyboard.press('Space'); await p.keyboard.press('KeyB'); await p.waitForTimeout(150);
  };
  // グラフの快度（上）・覚醒度（下）の段を横になぞる（グラフの編集はオン）
  const drawLane = async axis => {
    const r = await p.locator('#tl').boundingBox(), y = r.y + r.height * (axis === 'v' ? 0.25 : 0.62);
    await p.mouse.move(r.x + r.width * 0.3, y); await p.mouse.down();
    await p.mouse.move(r.x + r.width * 0.5, y + 10, { steps: 5 }); await p.mouse.up();
    await p.waitForFunction(() => !AH.video.seeking); await p.waitForTimeout(100);   // 段の外はシークになるので、終わるのを待つ
  };
  const npts = () => p.evaluate(() => ({ v: AH.S.data.points.v.filter(x => !x.init).length, a: AH.S.data.points.a.filter(x => !x.init).length }));

  await open();
  await p.waitForFunction(() => AH._.expState() === 'ready');
  const r0 = await info();
  check('最初の覆いに軸の順を出し，評価する軸は快度・進行に「快度（1 / 2）」', r0.axis === 'v' && r0.cover.includes('快度、覚醒度の順に 1 軸ずつ評価します') && r0.info.endsWith('快度（1 / 2）'), JSON.stringify(r0));
  await p.click('#expStart');
  const r1 = await info();
  check('快度の回では，完了ボタンが「次へ（覚醒度）」', r1.st === 'running' && r1.done === '次へ（覚醒度）', JSON.stringify(r1));
  await write('ArrowUp');
  const n1 = await npts();
  check('快度の回は快度だけに書き込む', n1.v > 0 && n1.a === 0, JSON.stringify(n1));
  await drawLane('a');
  const n1g = await npts();
  check('快度の回は，グラフの覚醒度の段をなぞっても書き込まない（シークになる）', n1g.a === 0 && n1g.v === n1.v, JSON.stringify(n1g));

  await p.click('#expDoneBtn');
  await p.waitForFunction(() => AH._.expState() === 'pass');
  const r2 = await info();
  check('「次へ」の確認は軸の名前で尋ねる', dialogs.some(d => d.includes('快度の評価を終えて、覚醒度の評価に進みますか')), JSON.stringify(dialogs));
  check('覚醒度の回の覆いを出し，動画の頭へ戻り，評価する軸は覚醒度', r2.axis === 'a' && r2.t < 0.05 && r2.cover.includes('次は覚醒度を評価します') && r2.info.endsWith('覚醒度（2 / 2）'), JSON.stringify(r2));
  check('回の覆いでは zip を書き出さない', downloads.length === 0, downloads.map(d => d.suggestedFilename()).join());
  await p.keyboard.press('Space'); await p.waitForTimeout(200);
  check('回の覆いの間は再生できない', await p.evaluate(() => AH.video.paused));

  // 回の覆いで読み込み直す → 同じ回の覆いから続ける
  await p.reload(); await open();
  await p.waitForFunction(() => ['pass', 'running', 'ready'].includes(AH._.expState()));
  const r3 = await info(), n3 = await npts();
  check('読み込み直すと，覚醒度の回の覆いから続け，快度の値は残る', r3.st === 'pass' && r3.axis === 'a' && n3.v === n1.v, JSON.stringify({ r3, n3 }));

  await p.click('#expPassGo');
  const r4 = await info();
  check('覚醒度の回を始めると，完了ボタンは「完了」', r4.st === 'running' && r4.done === '完了', JSON.stringify(r4));
  for (let k = 0; k < 5; k++) await p.keyboard.press('Control+KeyZ');
  await p.waitForTimeout(100);
  const n5 = await npts();
  check('Ctrl+Z で前の回（快度）の書き込みは戻らない', n1.v > 0 && n5.v === n1.v, JSON.stringify(n5));
  await write('ArrowDown');
  const n4 = await npts();
  check('覚醒度の回は覚醒度だけに書き込み，快度の値は変えない', n4.a > 0 && n4.v === n1.v, JSON.stringify(n4));
  const v4 = await p.evaluate(() => JSON.stringify(AH.S.data.points.v));
  await drawLane('v');
  check('覚醒度の回は，グラフの快度の段をなぞっても前の回の値を変えない', await p.evaluate(() => JSON.stringify(AH.S.data.points.v)) === v4);
  await drawLane('a');
  check('今の回の軸（覚醒度の段）はグラフでなぞって描き換えられる', (await npts()).a !== n4.a || await p.evaluate(() => AH.S.log.some(l => l.type === 'graph_down' && l.axis === 'a')));

  await p.click('#expDoneBtn');
  await p.waitForFunction(() => AH._.expState() === 'finished');
  await p.waitForTimeout(500);
  const d = downloads.find(x => x.suggestedFilename().endsWith('.zip'));
  const z = d ? readZip(fs.readFileSync(await d.path())) : {};
  const sk = Object.keys(z).find(k => k.endsWith('_session.json'));
  const sess = sk ? JSON.parse(z[sk]) : {};
  const ex = (sess.meta || {}).experiment || {};
  check('試行の zip は 1 つ', downloads.filter(x => x.suggestedFilename().endsWith('.zip')).length === 1, downloads.map(x => x.suggestedFilename()).join());
  check('meta.experiment.passes に回ごとの軸と時間を残す', Array.isArray(ex.passes) && ex.passes.length === 2 && ex.passes[0].axis === 'v' && ex.passes[1].axis === 'a' && ex.passes.every(x => x.task_ms > 0), JSON.stringify(ex.passes));
  const types = (sess.log || []).map(l => l.type);
  check('操作ログに task_start → exp_pass → pass_start → task_end が順に残る', ['task_start', 'exp_pass', 'pass_start', 'task_end'].every((t, k, a) => k === 0 || types.indexOf(a[k - 1]) < types.indexOf(t)) && types.indexOf('task_start') >= 0, types.filter(t => /task|pass/.test(t)).join());
  const hz = (z[Object.keys(z).find(k => k.endsWith('_60hz.csv'))] || '').trim().split('\n');
  check('_60hz.csv に快度と覚醒度の両方の値が入る', hz.length > 10 && hz.slice(1).some(l => l.split(',')[2] !== '5' && l.split(',')[2] !== '') && hz.slice(1).some(l => l.split(',')[3] !== '5' && l.split(',')[3] !== ''), hz.slice(0, 2).join(' | '));
  const sum = (z[Object.keys(z).find(k => k.endsWith('_trials.csv'))] || '').trim().split('\n');
  check('要約は 1 行（試行は 1 つ）', sum.length === 2, sum.join(' | '));

  // 機器で入力する試行（DARMA・CARMA・入力がゲームパッドのカスタム）は，グラフをなぞる編集を既定で切る．試行の settings に書けばそれに従う
  {
    const dir = makeFolder('exp_device', {
      'experiment.json': { name: 'devtest', participants: { P01: [
        { mode: 'darma', video: 'a.mp4' }, { mode: 'carma', video: 'a.mp4' }, { mode: 'custom', video: 'a.mp4', options: { rep: 'sliders', input: 'gamepad' } },
        { mode: 'custom', video: 'b.mp4', options: { rep: 'sliders', input: 'mouse' } }, { mode: 'emujoy', video: 'a.mp4' }, { mode: 'rcea', video: 'a.mp4' },
        { mode: 'darma', video: 'b.mp4', settings: { graphEdit: true } }, { mode: 'custom', video: 'c.mp4', options: { rep: 'sliders', input: 'gamepad', scale: 'rel' } }] } },
      'setup.json': { settings: { graphEdit: true, listen: false } },
    }, ['a.mp4', 'b.mp4', 'c.mp4']);
    const ctx2 = await b.newContext({ viewport: { width: 1280, height: 860 } }), pg = await ctx2.newPage(); pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(URL);
    const got = [];
    for (let i = 0; i < 8; i++) {
      await pg.reload(); await pg.setInputFiles('#expDir', dir); await pg.waitForSelector('#expGo');
      await pg.selectOption('#expFrom', { index: i }); await pg.click('#expGo');
      await pg.waitForFunction(() => AH._.expState() === 'ready');
      got.push(await pg.evaluate(() => document.getElementById('graphEdit').checked));
    }
    check('機器で入力する試行（DARMA・CARMA・ゲームパッドのカスタム）はグラフの編集を切り，ほかは全体の設定のまま．試行の settings が優先し，相対の尺度（入力はマウスに戻る）は切らない',
      JSON.stringify(got) === JSON.stringify([false, false, false, true, true, true, true, true]), JSON.stringify(got));
    await ctx2.close();
  }

  console.log('errs', errs.length ? errs.join(' / ') : 'none');
  await b.close();
})();

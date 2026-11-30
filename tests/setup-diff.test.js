// setup.json の書き出しの画面（core/experiment.js の setupExport）：フォルダの setup.json の値を初めの値にしたとき，
// 今の画面の設定と違う欄に印と案内を出す．「画面の設定に合わせる」で違う欄を画面の値にし，保存した setup.json に入る
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { URL, VID, BROWSER, out } = require('./_env');
const check = (name, ok, detail = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);

const DIR = out('exp_setupdiff');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.copyFileSync(VID, path.join(DIR, 'a.mp4'));
fs.writeFileSync(path.join(DIR, 'setup.json'), JSON.stringify({ settings: { listen: false, f0: false, review: false }, videos: { 'a.mp4': { start: 0, end: 4, bin: 1, label: 'countdown' } } }));

(async () => {
  const b = await chromium.launch({ executablePath: BROWSER, headless: true });
  const errs = [];
  const ctx = await b.newContext({ acceptDownloads: true });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  const downloads = []; p.on('download', d => downloads.push(d));
  await p.goto(URL);
  // 今の画面：聴いてから入力・F0 をオン（setup.json はどちらもオフ）
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('ahann_listen', '1'); localStorage.setItem('ahann_f0', '1'); });
  await p.reload();
  await p.setInputFiles('#expSetupDir', DIR);
  await p.waitForSelector('#esSave');
  const look = () => p.evaluate(() => {
    const t = id => { const e = document.getElementById(id); return e && !e.hidden ? e.textContent : ''; };
    return { note: t('esDiffNote'), listen: t('esd_listen'), f0: t('esd_f0'), review: t('esd_review'), cbListen: document.getElementById('es_listen').checked, cbF0: document.getElementById('es_f0').checked };
  });
  const s0 = await look();
  check('欄は setup.json の値（聴いてから入力・F0 はオフ）', !s0.cbListen && !s0.cbF0, JSON.stringify(s0));
  check('今の画面と違う欄に「今の画面：オン」の印を付ける', s0.listen === '（今の画面：オン）' && s0.f0 === '（今の画面：オン）', JSON.stringify(s0));
  check('案内に違う項目の数と名前を出す', s0.note.includes('違う項目が 3 つあります') && s0.note.includes('1区間ごとに聴いてから評価する'), s0.note);
  check('setup.json だけで変えた項目（視聴をオフ）も，画面の既定（オン）と違えば印を付ける', s0.review === '（今の画面：オン）', JSON.stringify(s0));

  // 欄を画面の値に変えると，その欄の印が消える
  await p.check('#es_f0');
  const s1 = await look();
  check('欄を画面と同じ値にすると，その欄の印が消え，案内の数が減る', s1.f0 === '' && s1.listen !== '' && s1.note.includes('違う項目が 2 つあります'), JSON.stringify(s1));

  // 画面の設定に合わせる
  await p.click('#esUseScreen');
  const s2 = await look();
  check('「画面の設定に合わせる」で違う欄を画面の値にし，案内を消す', s2.cbListen && s2.cbF0 && s2.note === '' && s2.listen === '', JSON.stringify(s2));
  await p.click('#esSave'); await p.waitForTimeout(300);
  const d = downloads.find(x => x.suggestedFilename() === 'setup.json');
  const su = d ? JSON.parse(fs.readFileSync(await d.path(), 'utf8').replace(/^﻿/, '')) : {};
  check('保存した setup.json に画面の値が入る（評価区間はそのまま）', su.settings && su.settings.listen === true && su.settings.f0 === true && su.settings.review === true && su.videos['a.mp4'].end === 4, JSON.stringify(su.settings));

  console.log('errs', errs.length ? errs.join(' / ') : 'none');
  await b.close();
})();

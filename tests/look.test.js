// 入力面の見た目の回帰：各方式・カスタムの組み合わせを決まった状態で描き、キャンバスの画素と入力の欄の DOM を記録して比べる。
// 共通化のリファクタリングで見た目が変わっていないかを見るためのもの。画素はフォントや描画の環境で変わるので、基準は手元で作る：
//   node tests/look.test.js --save   … 今の版で基準を作る（tests/out/look-baseline.json）
//   node tests/look.test.js          … 基準と比べる（違った状態は FAIL。画像は tests/out/look/ に before_・after_ で出す）
// 基準が無ければ作るだけで終わる。名前を渡すとその状態だけ見る（例：node tests/look.test.js custom:feeltrace）
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { URL, VID, BROWSER, OUT } = require('./_env');
const args = process.argv.slice(2), SAVE = args.includes('--save'), only = args.filter(a => !a.startsWith('--'));
const BASE = path.join(OUT, 'look-baseline.json'), IMG = path.join(OUT, 'look');
fs.mkdirSync(IMG, { recursive: true });
const check = (name, ok, detail = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);

// 専用の方式
const MODES = ['key', 'emujoy', 'feeltrace', 'rcea', 'darma', 'throttle', 'halolight', 'carma', 'ranktrace', 'excel', 'affectgrid', 'sam', 'affectrank', 'change'];
// カスタム：プリセットと、プリセットに無い組み合わせ
const CUSTOM = {
  emujoy: { preset: 'emujoy' }, feeltrace: { preset: 'feeltrace' }, rcea: { preset: 'rcea' }, darma: { preset: 'darma' }, throttle: { preset: 'throttle' },
  carma: { preset: 'carma' }, ranktrace: { preset: 'ranktrace' }, key: { preset: 'key' }, affectgrid: { preset: 'affectgrid' }, sam: { preset: 'sam' },
  affectrank: { preset: 'affectrank' }, excel: { preset: 'excel' },
  circleTrail: { rep: 'circle', trail: true, color: false },
  circleColorBorder: { rep: 'circle', color: true, border: true, trail: true },
  planeColorBorder: { rep: 'plane', color: true, border: true, trail: true },
  planeFaceColor: { rep: 'plane', face: true, color: true },
  planeInt: { rep: 'plane', values: 'int', trail: false },
  circleDisc: { rep: 'circle', time: 'disc', trail: false },
  slidersDisc: { rep: 'sliders', time: 'disc', trail: false },
  slidersA: { rep: 'sliders', dims: 'a', trail: false },
  slidersRel: { rep: 'sliders', scale: 'rel', trail: false },
  slidersMouse: { rep: 'sliders', input: 'mouse', trail: false },
  gridV: { rep: 'grid', time: 'disc', dims: 'v' },
  samA: { rep: 'sam', time: 'disc', dims: 'a' },
  buttonsDisc: { rep: 'buttons', time: 'disc' },
  rank8V: { rep: 'rank8', dims: 'v' },
  excelReal: { rep: 'excel', values: 'real', cuts: 'self' },
  excelSec1: { rep: 'excel', cuts: 'sec1' },
};

(async () => {
  const browser = await chromium.launch({ executablePath: BROWSER, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const errs = [], got = {};
  const open = async mode => {
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(URL);
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ahann')) localStorage.removeItem(k); });   // 前の状態の自動保存（ahann4:…）も消す
    await p.goto(URL); await p.selectOption('#mode', mode);
    await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(150);
    await p.evaluate(() => { AH._.setRange({ start: 0, bin: 1, count: 12, target: 12, edges: null }); AH.seekTo(2.5); });
    await p.waitForTimeout(150);
    return p;
  };
  // 値を入れる（変化点・区間の値・変化の入力）。書き込みのログには関わらない
  const fill = p => p.evaluate(() => {
    const d = AH.S.data;
    d.points.v.push({ t: 1, val: 7.25 }, { t: 2, val: 3.5 }); d.points.a.push({ t: 1.5, val: 2.75 }, { t: 2.2, val: 8 });
    for (const [s, v, a] of [[0, 7, 3], [1, 2, 8], [2, 6, 6]]) { d.cells.v[s] = v; d.cells.a[s] = a; }
    d.events.push({ t: 1, label: '快', dv: 1, da: 0, source: 'input' }, { t: 2, label: '覚醒', dv: 0, da: 1, source: 'input' });
    AH.refresh();
  });
  // 今の画面：入力の欄（panel・overlay・under）のキャンバスの画素と DOM、動画の枠の色
  const snap = (p, name) => p.evaluate(nm => {
    const hash = data => { let x = 2166136261; for (let i = 0; i < data.length; i++) { x ^= data[i]; x = Math.imul(x, 16777619); } return (x >>> 0).toString(16); };
    const cvs = [...document.querySelectorAll('#panel canvas, #overlay canvas, #under canvas')].filter(c => c.width && c.height);
    const html = ['panel', 'overlay', 'under'].map(id => document.getElementById(id).innerHTML.replace(/ style="width: \d+(\.\d+)?px; height: \d+(\.\d+)?px;"/g, '')).join('\n');
    return { name: nm, px: cvs.map(c => hash(c.getContext('2d').getImageData(0, 0, c.width, c.height).data)), img: cvs.map(c => c.toDataURL()), html,
      ring: document.getElementById('stage').style.boxShadow, boxRing: [...document.querySelectorAll('#panel .planeBox')].map(b => b.style.boxShadow).join('|') };
  }, name);
  // 状態を変えて撮る：記録済みの値、押している間（pen）、区切りの線、記録オン、軸の組 PANA
  async function shots(p, key) {
    const out = [];
    await fill(p); await p.waitForTimeout(80); out.push(await snap(p, key + ':stored'));
    await p.evaluate(() => { Object.assign(AH._.pen, { down: true, v: 7.5, a: 2.5 }); AH.refresh(); }); out.push(await snap(p, key + ':pen'));
    await p.evaluate(() => { AH._.pen.down = false; AH.refresh(); });
    await p.evaluate(() => { const g = document.getElementById('gridShow'); g.checked = true; g.dispatchEvent(new Event('change')); }); await p.waitForTimeout(50); out.push(await snap(p, key + ':grid'));
    await p.evaluate(() => { const g = document.getElementById('gridShow'); g.checked = false; g.dispatchEvent(new Event('change')); });
    await p.evaluate(() => AH.seekTo(1.2)); await p.waitForTimeout(120); out.push(await snap(p, key + ':seek'));
    await p.evaluate(() => { AH._.setAxes('pana', true); }); await p.waitForTimeout(120);
    await p.evaluate(() => AH.refresh()); out.push(await snap(p, key + ':pana'));
    await p.evaluate(() => { AH._.setAxes('va', true); });
    return out;
  }

  const want = k => !only.length || only.some(o => k === o || k.startsWith(o + ':'));
  for (const m of MODES) {
    if (!want(m)) continue;
    const p = await open(m);
    for (const s of await shots(p, m)) got[s.name] = s;
    await p.close();
  }
  for (const [k, cfg] of Object.entries(CUSTOM)) {
    const key = 'custom:' + k; if (!want(key) && !want('custom')) continue;
    const p = await open('custom');
    if (cfg.preset) { await p.selectOption('.cfg > select', cfg.preset); await p.waitForTimeout(150); }
    else { await p.evaluate(c => { Object.assign(AH.S.meta.options, c); AH.remount(); }, cfg); await p.waitForTimeout(150); }
    await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    for (const s of await shots(p, key)) got[s.name] = s;
    await p.close();
  }
  await browser.close();

  const strip = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { px: v.px, html: v.html, ring: v.ring, boxRing: v.boxRing }]));
  const dump = (tag, s) => s.img.forEach((u, i) => fs.writeFileSync(path.join(IMG, `${tag}_${s.name.replace(/:/g, '_')}_${i}.png`), Buffer.from(u.split(',')[1], 'base64')));
  if (SAVE || !fs.existsSync(BASE)) {
    const prev = fs.existsSync(BASE) && only.length ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : {};
    fs.writeFileSync(BASE, JSON.stringify({ ...prev, ...strip(got) }, null, 1));
    for (const s of Object.values(got)) dump('before', s);
    console.log(`基準を保存しました（${Object.keys(got).length} 状態）：${BASE}`);
  } else {
    const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
    let same = 0;
    for (const [k, s] of Object.entries(got)) {
      const b = base[k];
      if (!b) { check(k, false, '基準に無い'); continue; }
      const diff = [];
      if (b.px.join() !== s.px.join()) diff.push('画素');
      if (b.html !== s.html) diff.push('DOM');
      if (b.ring !== s.ring || b.boxRing !== s.boxRing) diff.push('枠の色');
      if (diff.length) { dump('after', s); check(k, false, diff.join('・')); } else same++;
    }
    console.log(`同じ：${same} / ${Object.keys(got).length}`);
  }
  console.log('errors:', errs.length ? errs.join(' | ') : 'none');
})();

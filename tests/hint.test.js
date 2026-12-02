// 画面上部の案内（#hint）：出す文言・色（ok）・消えるまでの時間を方式・区切り・音声入力・結果の読み込みで確かめる
// 消える時間は setTimeout を差し替えて読む（2500・3000・8000 ms の呼び出しを控え、実際には待たずに消す処理を呼ぶ）
const { chromium } = require('playwright-core');
const { URL, VID, BROWSER } = require('./_env');
const check = (name, ok, detail = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);

// 案内の消える時間の setTimeout を控える。window.__fire() で控えた最後の分を呼ぶ
const PROBE = () => {
  const st = window.setTimeout;
  window.__realTimeout = () => { window.setTimeout = st; };
  window.__tm = [];
  window.setTimeout = (cb, ms, ...a) => {
    if (![2500, 3000, 8000].includes(ms)) return st(cb, ms, ...a);
    const el = document.getElementById('hint');
    window.__tm.push({ ms, cb, text: el.textContent, ok: el.classList.contains('ok'), hidden: el.hidden });
    return st(() => {}, 1e8);   // 実際には消さない（テストが __fire で消す）
  };
  window.__last = () => { const t = window.__tm[window.__tm.length - 1]; return t ? { ms: t.ms, text: t.text, ok: t.ok, hidden: t.hidden } : null; };
  window.__fire = i => { const t = window.__tm[i == null ? window.__tm.length - 1 : i]; t.cb(); const el = document.getElementById('hint'); return { hidden: el.hidden, text: el.textContent }; };
};

(async () => {
  const browser = await chromium.launch({ executablePath: BROWSER, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(PROBE);
  const errs = [];
  const open = async mode => {
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(URL); await p.fill('#pid', 'H1'); await p.selectOption('#mode', mode);
    await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(150);
    return p;
  };
  const shown = (r, text, ok, ms) => !!r && r.text === text && r.ok === ok && r.ms === ms && !r.hidden;

  // 1. 方式の案内（modes/_shared.js の armHint）：既定の文言と渡した文言。前に ok が付いていても外す
  {
    const p = await open('emujoy');
    const a = await p.evaluate(() => { document.getElementById('hint').classList.add('ok'); AH.ui.armHint(); return window.__last(); });
    const fa = await p.evaluate(() => window.__fire());
    check('armHint：既定の文言・ok なし・2500 ms で消える', shown(a, '記録オフです。B キー（またはゲームパッドのボタン0）で記録を始めます', false, 2500) && fa.hidden, JSON.stringify([a, fa]));
    const b = await p.evaluate(() => { AH.ui.armHint('ホイールで上下させます'); return window.__last(); });
    check('armHint：渡した文言', shown(b, 'ホイールで上下させます', false, 2500), JSON.stringify(b));
    await p.close();
  }
  // 2. 区切りの案内（core/range.js の addCut。すでにある区切りに置く）と評価区間外の入力（inputSec）
  {
    const p = await open('excel');
    const a = await p.evaluate(() => { document.getElementById('hint').classList.add('ok'); AH._.setRange({ edges: null, start: 0, count: 4, bin: 1, target: 4 }); AH._.addCut(1); return window.__last(); });
    const fa = await p.evaluate(() => window.__fire());
    check('区切り：文言・ok なし・2500 ms で消える', shown(a, 'すでに区切りがあります', false, 2500) && fa.hidden, JSON.stringify([a, fa]));
    const b = await p.evaluate(async () => {
      AH._.setRange({ start: 2, count: 3, bin: 1, target: 5 });
      AH.seekTo(0.5); await new Promise(r => requestAnimationFrame(r));
      document.getElementById('hint').classList.add('ok');
      return { sec: AH.inputSec(), last: window.__last() };
    });
    const fb = await p.evaluate(() => window.__fire());
    check('inputSec：区間外は null と「評価区間外です」・ok なし・2500 ms', b.sec === null && shown(b.last, '評価区間外です', false, 2500) && fb.hidden, JSON.stringify([b, fb]));
    await p.close();
  }
  // 3. 音声入力のトースト（core/voice.js の toast）：読めないときは ok なし、入れたときは ok 付き。消えると ok も外す
  {
    const p = await open('emujoy');
    const a = await p.evaluate(() => { AH._.applyVoice({}, 1, 'あいう'); return window.__last(); });
    check('toast：読めないときは ok なし・2500 ms', shown(a, '聞き取り：「あいう」（値として読めませんでした）', false, 2500), JSON.stringify(a));
    const b = await p.evaluate(() => { AH._.applyVoice({ v: 7 }, 1, 'かいど なな'); return window.__last(); });
    const fb = await p.evaluate(() => window.__fire());
    const okAfter = await p.evaluate(() => document.getElementById('hint').classList.contains('ok'));
    check('toast：入れたときは ok 付き・2500 ms・消えると ok を外す', !!b && b.ok && b.ms === 2500 && /^聞き取り：快度7（/.test(b.text) && fb.hidden && !okAfter, JSON.stringify([b, fb, okAfter]));
    await p.close();
  }
  // 4. 結果の読み込みの知らせ（core/import.js の notify）：使えたら ok 付きで 3000 ms、使わなかったファイルがあれば ok なしで 8000 ms
  {
    const p = await open('excel');
    const files = await p.evaluate(() => Object.fromEntries(AH._.buildFiles().map(f => [f.name, f.text])));
    const json = Object.keys(files).find(n => n.endsWith('_session.json'));
    const give = list => p.setInputFiles('#importFile', list.map(([name, text]) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text, 'utf8') })));
    await give([[json, files[json]]]); await p.waitForTimeout(300);
    const a = await p.evaluate(() => window.__last());
    check('notify：読み込めたら ok 付き・3000 ms', !!a && a.ok && a.ms === 3000 && /^結果を読み込みました（1ファイル）$/.test(a.text), JSON.stringify(a));
    await give([[json, files[json]], ['memo.txt', 'x']]); await p.waitForTimeout(300);
    const b = await p.evaluate(() => window.__last());
    const fb = await p.evaluate(() => window.__fire());
    check('notify：使わなかったファイルがあれば ok なし・8000 ms', !!b && !b.ok && b.ms === 8000 && b.text.includes('使わなかったもの') && fb.hidden, JSON.stringify([b, fb]));
    await p.close();
  }

  // 5. 案内を続けて出すと、前の案内の時間で後の案内を早く消さない（実際の時間で待つ）
  {
    const p = await open('excel');
    await p.evaluate(() => { window.__realTimeout(); AH.ui.armHint(); });
    await p.waitForTimeout(1500);
    await p.evaluate(() => { AH._.setRange({ edges: null, start: 0, count: 4, bin: 1, target: 4 }); AH._.addCut(1); });
    await p.waitForTimeout(1500);   // 最初の案内から 3000 ms：前の案内の時間はもう過ぎている
    const mid = await p.$eval('#hint', e => ({ hidden: e.hidden, text: e.textContent }));
    await p.waitForTimeout(1500);   // 後の案内から 3000 ms
    const end = await p.$eval('#hint', e => e.hidden);
    check('続けて出した案内は、後の案内の時間まで出ている', !mid.hidden && mid.text === 'すでに区切りがあります' && end, JSON.stringify([mid, end]));
    await p.close();
  }

  console.log('errors:', errs.length ? errs.join(' | ') : 'none');
  await browser.close();
})();

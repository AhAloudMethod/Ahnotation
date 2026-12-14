// カスタム条件の回帰：軌跡は実際に評価した範囲だけ・値の刻み（連続／離散）・1軸のときの固定・AffectRank のプリセット・Excel（セル）の区切りと小数、と変化ボタン
const { chromium } = require('playwright-core');
const { URL, VID, BROWSER } = require('./_env');
const check = (name, ok, detail = '') => console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);

(async () => {
  const browser = await chromium.launch({ executablePath: BROWSER, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const errs = [];
  const open = async mode => {
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss());
    await p.goto(URL); await p.selectOption('#mode', mode);
    await p.setInputFiles('#file', VID); await p.waitForFunction(() => AH.S.meta.duration > 0); await p.waitForTimeout(150);
    return p;
  };
  const pick = async (p, label, v) => { await p.selectOption(`select[aria-label=${label}]`, v); await p.waitForTimeout(100); await p.evaluate(() => document.activeElement.blur()); };
  // 平面の値 (v, a) の画面上の位置
  const planeAt = async p => {
    const b = await p.$eval('canvas.plane', c => { const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
    return (v, a) => [b.x + 26 + (v - 1) / 8 * (b.w - 52), b.y + 26 + (1 - (a - 1) / 8) * (b.w - 52)];
  };
  const trailNow = p => p.evaluate(() => AH.ui.trail(AH.video.currentTime, 1.5, 12, { v: AH._.pen.v, a: AH._.pen.a }).map(x => [x.v, x.a]));

  // ---- 1. 軌跡：書き始める前の値（初期値 5・5）から線を引かない ----
  {
    const p = await open('custom'), at = await planeAt(p);
    await p.evaluate(() => AH.seekTo(2)); await p.waitForTimeout(150);
    await p.evaluate(() => AH.video.play());
    await p.mouse.move(...at(8, 8)); await p.mouse.down(); await p.waitForTimeout(300);
    const first = await trailNow(p);
    await p.mouse.up(); await p.evaluate(() => AH.video.pause());
    await p.evaluate(() => AH.seekTo(6)); await p.waitForTimeout(150);   // 書いた区間の後で、別の位置から書き始める
    await p.evaluate(() => AH.video.play());
    await p.mouse.move(...at(2, 2)); await p.mouse.down(); await p.waitForTimeout(300);
    const second = await trailNow(p);
    await p.mouse.up(); await p.evaluate(() => AH.video.pause());
    check('書き始めの軌跡に 5・5 の点がない', first.length >= 2 && first.every(([v, a]) => v === 8 && a === 8), JSON.stringify(first));
    check('書き直しの軌跡は書き始めた時刻から', second.length >= 2 && second.every(([v, a]) => v === 2 && a === 2), JSON.stringify(second));
    // 再生だけのとき：最初に記録した時刻より前は描かない
    await p.evaluate(() => AH.seekTo(2.5)); await p.waitForTimeout(150);
    const replay = await p.evaluate(() => AH.ui.trail(2.5, 1.5, 12, { v: 8, a: 8 }).map(x => [x.v, x.a]));
    check('再生だけの軌跡も最初の記録より前を描かない', replay.every(([v, a]) => v === 8 && a === 8), JSON.stringify(replay));
    await p.close();
  }

  // ---- 2. 値の刻み：「インタフェース」とは別の「値」で連続・離散を選ぶ ----
  {
    const p = await open('custom');
    const labels = await p.$$eval('.cfgGrid > span', s => s.map(x => x.textContent));
    check('設定欄は「インタフェース」「値」（「表現」ではない）', labels.includes('インタフェース') && labels.includes('値') && !labels.includes('表現'), labels.join(' '));
    // 区間ごと＋四角平面：連続なら小数、離散なら整数
    await pick(p, '時間', 'disc');
    let at = await planeAt(p);
    await p.mouse.click(...at(7.3, 2.6)); await p.waitForTimeout(150);
    const real = await p.evaluate(() => [AH.S.data.cells.v[0], AH.S.data.cells.a[0]]);
    await pick(p, '値', 'int'); at = await planeAt(p);
    await p.evaluate(() => AH.seekTo(1.5)); await p.waitForTimeout(150);
    await p.mouse.click(...at(7.3, 2.6)); await p.waitForTimeout(150);
    const int = await p.evaluate(() => [AH.S.data.cells.v[1], AH.S.data.cells.a[1]]);
    check('区間ごと＋四角平面：値「連続」は小数で入る', Math.abs(real[0] - 7.3) < 0.1 && Math.abs(real[1] - 2.6) < 0.1 && !Number.isInteger(real[0]), JSON.stringify(real));
    check('区間ごと＋四角平面：値「離散」は整数で入る', int[0] === 7 && int[1] === 3, JSON.stringify(int));
    // 時間連続＋円＋離散：書き込む値が整数になる
    await pick(p, '時間', 'cont'); await pick(p, 'インタフェース', 'circle');
    const opt = await p.evaluate(() => AH.S.meta.options.values);
    at = await planeAt(p);
    await p.evaluate(() => AH.seekTo(4)); await p.waitForTimeout(150); await p.evaluate(() => AH.video.play());
    await p.mouse.move(...at(6.4, 6.4)); await p.mouse.down(); await p.mouse.move(...at(7.6, 5.2), { steps: 5 }); await p.waitForTimeout(300); await p.mouse.up();
    await p.evaluate(() => AH.video.pause());
    const vals = await p.evaluate(() => AH.S.data.strokes.flatMap(s => s.samples.flatMap(r => [r[1], r[2]])).filter(x => x !== ''));
    check('時間連続＋円＋離散：書き込みは整数', opt === 'int' && vals.length > 0 && vals.every(Number.isInteger), JSON.stringify({ opt, vals: vals.slice(0, 8) }));
    // スライダー＋区間ごと＋連続
    await pick(p, 'インタフェース', 'sliders'); await pick(p, '時間', 'disc'); await pick(p, '値', 'real');
    const bb = await p.locator('canvas.bars').boundingBox();
    await p.evaluate(() => AH.seekTo(2.5)); await p.waitForTimeout(150);
    await p.mouse.click(bb.x + bb.width * 0.28, bb.y + 34 + (bb.height - 74) * 0.37); await p.waitForTimeout(150);
    const sv = await p.evaluate(() => AH.S.data.cells.v[2]);
    check('スライダー＋区間ごと：値「連続」は小数で入る', sv > 1 && sv < 9 && !Number.isInteger(sv), String(sv));
    // 9×9グリッドは離散だけ（「値」の欄が出ない）
    await pick(p, 'インタフェース', 'grid');
    const g = await p.evaluate(() => ({ values: AH.S.meta.options.values, sel: !!document.querySelector('select[aria-label=値]') }));
    check('9×9グリッドは離散だけ', g.values === 'int' && !g.sel, JSON.stringify(g));
    await p.close();
  }

  // ---- 3. 1軸のとき、もう片方の軸は 5 に固定 ----
  {
    const p = await open('custom');
    await pick(p, '次元', 'v');
    const at = await planeAt(p);
    await p.evaluate(() => AH.seekTo(2)); await p.waitForTimeout(150); await p.evaluate(() => AH.video.play());
    await p.mouse.move(...at(8, 8.5)); await p.mouse.down(); await p.mouse.move(...at(3, 1.5), { steps: 5 }); await p.waitForTimeout(300);
    const pen = await p.evaluate(() => ({ v: AH._.pen.v, a: AH._.pen.a }));
    await p.mouse.up(); await p.evaluate(() => AH.video.pause());
    const r = await p.evaluate(() => ({ a: AH.S.data.points.a.map(x => x.val), v: AH.S.data.points.v.length, now: document.querySelector('.nowRow .a b').textContent }));
    check('快度だけ：覚醒度は 5 に固定（押した位置にかかわらず）', pen.a === 5 && r.a.every(x => x === 5) && r.v > 1 && r.now === '5.00', JSON.stringify({ pen, r }));
    await pick(p, 'インタフェース', 'sliders'); await pick(p, '次元', 'a');
    const sl = await p.evaluate(() => AH.mode.peek());
    check('覚醒度だけ（スライダー）：快度は 5', sl.v === 5, JSON.stringify(sl));
    await p.close();
  }

  // ---- 4. プリセットに AffectRank ----
  {
    const p = await open('custom');
    const has = await p.$$eval('.cfg > select option', os => os.map(o => o.value));
    await p.selectOption('.cfg > select', 'affectrank'); await p.waitForTimeout(200);
    const st = await p.evaluate(() => ({ rep: AH.S.meta.options.rep, model: AH.mode.model, note: document.querySelector('.cfgNote').textContent, btns: document.querySelectorAll('.arBtn').length }));
    await p.evaluate(() => AH.seekTo(3)); await p.waitForTimeout(150);
    await p.click('.arBtn[title="覚醒・快"]'); await p.keyboard.press('Numpad4');
    const ev = await p.evaluate(() => AH.S.data.events.map(e => [e.label, e.dv, e.da]));
    check('プリセット「AffectRank」', has.includes('affectrank') && st.rep === 'rank8' && st.model === 'events' && /AffectRank/.test(st.note) && st.btns === 8, JSON.stringify(st));
    check('8方向ボタンとテンキーで変化の方向が入る', JSON.stringify(ev) === '[["覚醒・快",1,1],["不快",-1,0]]', JSON.stringify(ev));
    await pick(p, '次元', 'v');
    const n1 = await p.evaluate(() => [...document.querySelectorAll('.arBtn')].map(b => b.title));
    check('8方向ボタン＋快度だけ：快・不快の2方向', n1.join() === '快,不快', n1.join());
    await p.close();
  }

  // ---- 4b. Excel（セル）：プリセット、セルへの入力、1軸、区切り（評価区間に従う／自分で区切る） ----
  {
    const p = await open('custom');
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ahann_range')) localStorage.removeItem(k); AH._.setRange({ start: 0, bin: 1, count: 12, target: 12, edges: null }); });
    await p.selectOption('.cfg > select', 'excel'); await p.waitForTimeout(200);
    const st = await p.evaluate(() => ({ o: AH.S.meta.options, model: AH.mode.model, note: document.querySelector('.cfgNote').textContent,
      sels: [...document.querySelectorAll('.cfgGrid select')].map(s => s.getAttribute('aria-label')), fb: !!document.querySelector('.cfg .opts'),
      rows: document.querySelectorAll('table.xl tr').length, cutBox: !!document.querySelector('.cutBox') }));
    check('プリセット「Excel」：区間ごと・整数・キーボードで、表を出し、時間・値・入力・フィードバックの欄を出さない',
      st.o.rep === 'excel' && st.o.time === 'disc' && st.o.values === 'int' && st.o.input === 'keyboard' && st.model === 'table' && /Excel/.test(st.note)
      && st.sels.join() === 'インタフェース,値,区間内で変化,次元,区切り' && !st.fb && st.rows === 3 && !st.cutBox, JSON.stringify(st));
    await p.click('input[data-ax=v][data-s="0"]'); await p.keyboard.type('7'); await p.keyboard.press('Enter'); await p.keyboard.type('3'); await p.keyboard.press('Enter'); await p.keyboard.type('x');
    await p.keyboard.press('Escape');
    const cells = await p.evaluate(() => ['v', 'a'].map(ax => [0, 1].map(i => AH.S.data.cells[ax][i] ?? null)));
    check('セルに入れた値が区間の値になり、Enter で下・次の区間へ移り、1〜9 以外は入らない', JSON.stringify(cells) === '[[7,null],[3,null]]', JSON.stringify(cells));
    // 事前設定の区切り：実験の外でも中でも、右クリックと C キーで区切れない
    await p.evaluate(() => AH._.setTimeline(true)); await p.waitForTimeout(150);
    const box = await p.evaluate(() => { const r = document.getElementById('tl').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, D: AH.S.meta.duration }; });
    const rclick = async t => { await p.mouse.click(box.x + 44 + t / box.D * (box.w - 52), box.y + box.h * 0.2, { button: 'right' }); await p.waitForTimeout(100); };
    await rclick(4.5);
    const n1 = await p.evaluate(() => AH.nSec());
    await p.evaluate(() => { AH._.__expOn = AH._.expOn; AH._.expOn = () => true; });   // 実験モードの代わり
    await rclick(6.5);
    const n2 = await p.evaluate(() => AH.nSec());
    await p.evaluate(() => { AH.seekTo(7.5); document.activeElement.blur(); }); await p.waitForTimeout(150);
    await p.keyboard.press('KeyC'); await p.waitForTimeout(100);
    check('事前設定の区切り：実験モードでは C キーでも区切れない', (await p.evaluate(() => AH.nSec())) === 12);
    check('事前設定の区切り：右クリックで区切れない（実験の外でも中でも）', n1 === 12 && n2 === 12, JSON.stringify({ n1, n2 }));
    // 自分で区切る：区切りのボタンが出て、実験モードでも右クリックとボタンで区切れる
    await pick(p, '区切り', 'self');
    const self = await p.evaluate(() => ({ note: document.querySelector('.cfgNote').textContent, btns: [...document.querySelectorAll('.cutBox button')].map(b => b.textContent) }));
    await rclick(6.5);
    const n3 = await p.evaluate(() => AH.nSec());
    await p.evaluate(() => AH.seekTo(8.5)); await p.waitForTimeout(150);
    await p.click('.cutBox button:text("今の時間で区切る")'); await p.waitForTimeout(100);
    const n4 = await p.evaluate(() => [AH.nSec(), AH.S.meta.range.edges.some(x => Math.abs(x - 8.5) < 0.05)]);
    await p.evaluate(() => AH.seekTo(8.45)); await p.waitForTimeout(150);
    await p.click('.cutBox button:text("近くの区切りを消す")'); await p.waitForTimeout(100);
    const n5 = await p.evaluate(() => [AH.nSec(), AH.S.meta.range.edges.some(x => Math.abs(x - 8.5) < 0.05)]);
    check('自分で区切る：プリセットは Excel のまま、区切りのボタンを出す', /Excel/.test(self.note) && self.btns.join() === '今の時間で区切る,近くの区切りを消す', JSON.stringify(self));
    check('自分で区切る：実験モードでも右クリックとボタンで区切りを置き、ボタンで消せる', n3 === 13 && n4[0] === 14 && n4[1] && n5[0] === 13 && !n5[1], JSON.stringify({ n3, n4, n5 }));
    await p.evaluate(() => { AH.seekTo(9.5); document.activeElement.blur(); }); await p.waitForTimeout(150);
    await p.keyboard.press('KeyC'); await p.waitForTimeout(100);
    const c1 = await p.evaluate(() => [AH.nSec(), AH.S.meta.range.edges.some(x => Math.abs(x - 9.5) < 0.05)]);
    await p.click('input[data-ax=v][data-s="0"]'); await p.evaluate(() => AH.seekTo(10.5)); await p.waitForTimeout(150);
    await p.keyboard.press('KeyC'); await p.waitForTimeout(100);
    const c2 = await p.evaluate(() => [AH.nSec(), AH.S.meta.range.edges.some(x => Math.abs(x - 10.5) < 0.05), document.activeElement.value]);
    check('自分で区切る：C キーで今の時間で区切る（セルに入れている間も効き、セルに C は入らない）', c1[0] === 14 && c1[1] && c2[0] === 15 && c2[1] && c2[2] === '7', JSON.stringify({ c1, c2 }));
    await p.keyboard.press('Escape');
    await p.evaluate(() => { AH._.expOn = AH._.__expOn; });
    // 1秒固定：発声なしのボタンを出す。選んだセルの区間を両軸 0 にし、もう一度押すと空欄に戻す（ほかの区切りでは出さない）
    await pick(p, '区切り', 'sec1');
    const nvShown = await p.evaluate(() => !!document.querySelector('.nvBox button.novoice'));
    await p.click('input[data-ax=v][data-s="2"]'); await p.click('.nvBox button.novoice'); await p.waitForTimeout(100);
    const nvOn = await p.evaluate(() => ({ c: [AH.S.data.cells.v[2], AH.S.data.cells.a[2]], on: document.querySelector('.nvBox button.novoice').classList.contains('on'), tgt: document.querySelector('.nvBox .curveTgt').textContent, log: AH.S.log.some(x => x.type === 'cell_novoice') }));
    await p.click('.nvBox button.novoice'); await p.waitForTimeout(100);
    const nvOff = await p.evaluate(() => [AH.S.data.cells.v[2] ?? null, AH.S.data.cells.a[2] ?? null]);
    await pick(p, '区切り', 'self');
    const nvGone = await p.evaluate(() => !document.querySelector('.nvBox'));
    check('カスタム（Excel）：1秒固定で「発声なし」のボタンを出し、選んだ区間を 0 にする（もう一度で空欄。ほかの区切りでは出さない）', nvShown && JSON.stringify(nvOn.c) === '[0,0]' && nvOn.on && /対象/.test(nvOn.tgt) && nvOn.log && JSON.stringify(nvOff) === '[null,null]' && nvGone, JSON.stringify({ nvShown, nvOn, nvOff, nvGone }));
    // 値「小数」：セルに小数（小数第1位まで）が入り、確定のときに 1〜9 の外を弾く。全角の数字も入る
    await pick(p, '値', 'real');
    const realTb = await p.evaluate(() => ({ values: AH.S.meta.options.values, real: !!document.querySelector('table.xl.real'), int: AH.mode.isInteger() }));
    await p.click('input[data-ax=v][data-s="0"]'); await p.keyboard.press('ControlOrMeta+a');
    await p.keyboard.type('7.25'); await p.keyboard.press('Enter');   // 3 文字（7.2）までしか入らない
    await p.keyboard.type('３．５'); await p.keyboard.press('Enter');
    await p.keyboard.type('9.5'); await p.keyboard.press('Enter');
    await p.keyboard.type('0.5'); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    const rc = await p.evaluate(() => ['v', 'a'].map(ax => [0, 1].map(i => AH.S.data.cells[ax][i] ?? null)));
    check('Excel＋小数：小数が入り（全角も可）、1〜9 の外は入らない', realTb.values === 'real' && realTb.real && !realTb.int && JSON.stringify(rc) === '[[7.2,null],[3.5,null]]', JSON.stringify({ realTb, rc }));
    // 数字を 2 つ続けて打つと小数で確定する（5、3 → 5.3）。1 つだけなら Enter で整数
    await p.click('input[data-ax=v][data-s="2"]'); await p.keyboard.type('53');
    const two = await p.evaluate(() => [AH.S.data.cells.v[2], document.activeElement.value]);
    await p.keyboard.press('Escape'); await p.click('input[data-ax=v][data-s="3"]'); await p.waitForTimeout(100);
    // 打ちかけ（1 桁）は確定しないが、グラフにはすぐ出す（評価グラフの絵が変わる）。セルを離れて確定した後の絵と同じ
    const tlImg = () => p.evaluate(() => document.getElementById('tl').toDataURL());
    const img0 = await tlImg(); await p.keyboard.type('7'); await p.waitForTimeout(50);
    const img1 = await tlImg(), draftCell = await p.evaluate(() => AH.S.data.cells.v[3] ?? null);
    await p.keyboard.press('Escape'); await p.waitForTimeout(50);
    const img2 = await tlImg(), done = await p.evaluate(() => AH.S.data.cells.v[3] ?? null);
    check('Excel＋小数：打ちかけの値は確定前でも評価グラフに出す（確定後と同じ絵）', img1 !== img0 && draftCell === null && done === 7 && img2 === img1, JSON.stringify({ changed: img1 !== img0, draftCell, done, same: img2 === img1 }));
    await p.click('input[data-ax=v][data-s="3"]'); await p.keyboard.type('7');
    await p.keyboard.press('Enter'); await p.waitForTimeout(100);
    await p.click('input[data-ax=v][data-s="4"]'); await p.keyboard.type('05'); await p.waitForTimeout(450);
    await p.keyboard.press('Escape'); await p.click('input[data-ax=a][data-s="4"]'); await p.keyboard.type('95'); await p.waitForTimeout(450);
    await p.keyboard.press('Escape'); await p.click('input[data-ax=a][data-s="5"]'); await p.keyboard.type('90');
    const one = await p.evaluate(() => [AH.S.data.cells.v[3], AH.S.data.cells.v[4] ?? null, AH.S.data.cells.a[4] ?? null, AH.S.data.cells.a[5] ?? null]);
    await p.keyboard.press('Escape');
    check('Excel＋小数：数字を 2 つ続けて打つと小数（5.3）で確定し、1 つなら整数、0 から始まる 2 桁と 9 を超える値（9.5）は入らず、9.0 は入る',
      JSON.stringify(two) === '[5.3,"5.3"]' && JSON.stringify(one) === '[7,null,null,9]', JSON.stringify({ two, one }));
    // 1軸：その軸の行だけ
    await pick(p, '次元', 'a');
    const ax1 = await p.evaluate(() => [...document.querySelectorAll('table.xl input[data-s="0"]')].map(i => i.dataset.ax));
    check('Excel＋覚醒度だけ：表は覚醒度の行だけ', ax1.join() === 'a', ax1.join());
    // ほかのインタフェースに替えると区切りの選び方は「評価区間に従う」に戻る
    await pick(p, 'インタフェース', 'grid');
    const back = await p.evaluate(() => ({ cuts: AH.S.meta.options.cuts, sel: !!document.querySelector('select[aria-label=区切り]'), graphCuts: !!AH.mode.graphCuts }));
    check('Excel 以外では区切りの欄を出さず、右クリックの区切りも無効', back.cuts === 'fixed' && !back.sel && !back.graphCuts, JSON.stringify(back));
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ahann_range')) localStorage.removeItem(k); });
    await p.close();
  }

  // ---- 4c. カスタムの Excel：セルの外の数字キーは専用の Excel と同じ（0 も入り、最後の行に入れ、Backspace では消さない） ----
  {
    const p = await open('custom');
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ahann_range')) localStorage.removeItem(k); AH._.setRange({ start: 0, bin: 1, count: 12, target: 12, edges: null }); });
    await p.selectOption('.cfg > select', 'excel'); await p.waitForTimeout(200);
    const outside = async (t, key) => { await p.evaluate(t => { document.activeElement.blur(); AH.seekTo(t); }, t); await p.waitForTimeout(150); await p.keyboard.press(key); await p.waitForTimeout(100); };
    await outside(2.5, 'Digit0');
    const zero = await p.evaluate(() => ({ v: AH.S.data.cells.v[2] ?? null, a: AH.S.data.cells.a[2] ?? null, focus: document.activeElement.dataset.s ?? null }));
    await p.keyboard.press('Escape');
    await p.click('input[data-ax=a][data-s="0"]'); await p.keyboard.type('3'); await p.keyboard.press('Escape');
    await outside(3.5, 'Digit7');
    const lastRow = await p.evaluate(() => ({ v: AH.S.data.cells.v[3] ?? null, a: AH.S.data.cells.a[3] ?? null, focus: [document.activeElement.dataset.ax, document.activeElement.dataset.s] }));
    await p.keyboard.press('Escape');
    await outside(3.5, 'Backspace');
    const bs = await p.evaluate(() => AH.S.data.cells.a[3] ?? null);
    check('カスタムの Excel：セルの外で 0 を押すと今の区間を発声なし（両軸 0）にしてセルに移る', zero.v === 0 && zero.a === 0 && zero.focus === '2', JSON.stringify(zero));
    check('カスタムの Excel：セルの外の数字は最後に入れていた行に入る', lastRow.v === null && lastRow.a === 7 && lastRow.focus.join() === 'a,3', JSON.stringify(lastRow));
    check('カスタムの Excel：セルの外の Backspace では区間を消さない（専用の Excel と同じ）', bs === 7, String(bs));
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ahann_range')) localStorage.removeItem(k); });
    await p.close();
  }

  // ---- 4d. スライダー×相対はゲームパッドを選べない（動く入力が無い） ----
  {
    const p = await open('custom');
    await pick(p, 'インタフェース', 'sliders'); await pick(p, '入力', 'gamepad'); await pick(p, '尺度', 'rel');
    const r = await p.evaluate(() => ({ input: AH.S.meta.options.input, opts: [...document.querySelector('select[aria-label=入力]').options].map(x => x.value) }));
    const n = await p.evaluate(() => { AH.S.meta.options.input = 'gamepad'; AH.remount(); return AH.S.meta.options.input; });
    check('スライダー×相対：ゲームパッドはマウスに戻し、選択肢に出さない（保存した設定から読んでも）', r.input === 'mouse' && !r.opts.includes('gamepad') && n === 'mouse', JSON.stringify({ r, n }));
    await p.close();
  }

  // ---- 4e. グリッドの外のクリックは無視する（Affect Grid と同じ） ----
  {
    const p = await open('custom');
    await pick(p, 'インタフェース', 'grid'); await pick(p, '時間', 'disc');
    await p.evaluate(() => { AH._.setRange({ start: 0, bin: 1, count: 12, target: 12, edges: null }); AH.seekTo(0.5); }); await p.waitForTimeout(150);
    // 画面の配置によっては区間の帯が重なるので、キャンバスに直接押す
    const press = (fx, fy) => p.evaluate(([fx, fy]) => { const c = document.querySelector('canvas.plane'), r = c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy })); }, [fx, fy]).then(() => p.waitForTimeout(100));
    const cell = () => p.evaluate(() => [AH.S.data.cells.v[0] ?? null, AH.S.data.cells.a[0] ?? null]);
    await press(0.02, 0.5); const out = await cell();   // 左の外周（数字の欄）
    await press(0.5, 0.5); const inn = await cell();
    check('カスタムのグリッド：外周のクリックは入れず、マスのクリックは入れる', JSON.stringify(out) === '[null,null]' && JSON.stringify(inn) === '[5,5]', JSON.stringify({ out, inn }));
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('ahann_range')) localStorage.removeItem(k); });
    await p.close();
  }

  // ---- 4f. 画面枠の色：別ウィンドウ（pip）のときは入力の欄の枠に付ける（RCEA と同じ） ----
  {
    const p = await open('custom');
    const lab = p.locator('.cfg .opts label', { hasText: '画面枠の色' });
    await lab.locator('input').check(); await p.waitForTimeout(150);
    await p.evaluate(() => { AH.S.data.points.v[0].val = 9; AH.S.data.points.a[0].val = 9; AH.refresh(); }); await p.waitForTimeout(150);
    const shadow = () => p.evaluate(() => ({ stage: document.getElementById('stage').style.boxShadow, box: document.querySelector('canvas.plane').parentNode.style.boxShadow }));
    const normal = await shadow();
    await p.evaluate(() => { document.body.classList.add('pip'); AH.refresh(); }); await p.waitForTimeout(150);
    const pip = await shadow();
    check('カスタムの画面枠の色：普段は動画の枠、別ウィンドウのときは入力の欄の枠', /rgb/.test(normal.stage) && !normal.box && !pip.stage && /rgb/.test(pip.box), JSON.stringify({ normal, pip }));
    await p.close();
  }

  // ---- 4e. 軸の組 PANA：カスタムの SAM の絵・8方向ボタンは軸の名前を出す（専用の SAM・AffectRank は VA のまま） ----
  {
    const p = await open('custom');
    await p.evaluate(() => AH._.setAxes('pana', true));
    const samOf = () => p.evaluate(() => [...document.querySelectorAll('.samRow')].map(r => [r.querySelector('.samHead').textContent, ...[...r.querySelectorAll('.ends span')].map(s => s.textContent)]));
    await p.selectOption('.cfg > select', 'sam'); await p.waitForTimeout(150);
    const sam = await samOf();
    await p.selectOption('.cfg > select', 'affectrank'); await p.waitForTimeout(150);
    const rk = await p.evaluate(() => [...document.querySelectorAll('.arBtn')].map(b => b.title));
    await p.evaluate(() => AH.seekTo(3)); await p.waitForTimeout(100);
    await p.keyboard.press('Numpad9');
    const ev = await p.evaluate(() => AH.S.data.events.map(e => [e.label, e.dv, e.da]));
    await p.selectOption('#mode', 'sam'); await p.waitForTimeout(150);
    const samVa = await samOf();
    await p.selectOption('#mode', 'affectrank'); await p.waitForTimeout(150);
    const rkVa = await p.evaluate(() => [...document.querySelectorAll('.arBtn')].map(b => b.title));
    await p.evaluate(() => AH._.setAxes('va', true));
    check('PANA：カスタムの SAM の行は軸の名前と両端', JSON.stringify(sam) === '[["ポジティブ","ポジティブ低","ポジティブ高"],["ネガティブ","ネガティブ低","ネガティブ高"]]', JSON.stringify(sam));
    check('PANA：カスタムの 8 方向ボタンは軸の両端の語（縦・横の順）で、方向は変わらない', rk[0] === 'ネガティブ高' && rk[1] === 'ネガティブ高・ポジティブ高' && rk[4] === 'ネガティブ低' && JSON.stringify(ev) === '[["ネガティブ高・ポジティブ高",1,1]]', JSON.stringify({ rk, ev }));
    check('PANA でも専用の SAM・AffectRank は VA の語のまま', JSON.stringify(samVa) === '[["快度","不快","快"],["覚醒度","眠気","覚醒"]]' && rkVa.join() === '覚醒,覚醒・快,快,非覚醒・快,非覚醒,非覚醒・不快,不快,覚醒・不快', JSON.stringify({ samVa, rkVa }));
    await p.close();
  }

  // ---- 4f. 設定の操作ログ（option）の detail は AH.setOption と同じ k=v ----
  {
    const p = await open('custom');
    await pick(p, 'インタフェース', 'circle'); await pick(p, '時間', 'disc');
    await p.check('text=入力後に次の区間へ'); await p.waitForTimeout(100);
    await p.selectOption('.cfg > select', 'key'); await p.waitForTimeout(150);
    const r = await p.evaluate(() => ({ log: AH.S.log.filter(x => x.type === 'option').map(x => x.detail), autoNext: AH.S.meta.options.autoNext }));
    check('カスタムの設定の操作ログは k=v（プリセットは k=v を空白で並べる）',
      r.log[0] === 'rep=circle' && r.log[1] === 'time=disc' && r.log[2] === 'autoNext=true' && /^time=cont rep=buttons input=keyboard /.test(r.log[3]), JSON.stringify(r));
    await p.close();
  }

  // ---- 4d. テンキーのプリセット：数字キーの変化点と操作ログ（input・input_same）が専用のテンキーと同じ ----
  {
    const run = async (mode, preset) => {
      const p = await open(mode);
      if (preset) { await p.selectOption('.cfg > select', preset); await p.waitForTimeout(150); await p.evaluate(() => document.activeElement.blur()); }
      await p.evaluate(() => { AH.seekTo(2); AH.S.log.length = 0; }); await p.waitForTimeout(150);
      await p.keyboard.press('Digit7'); await p.keyboard.press('Digit7'); await p.keyboard.press('Shift+Digit3');
      await p.click('.axis.a .keys button[data-v="3"]');
      const r = await p.evaluate(() => ({ v: AH.S.data.points.v.map(x => [x.t, x.val]), a: AH.S.data.points.a.map(x => [x.t, x.val]),
        log: AH.S.log.filter(x => /^input/.test(x.type)).map(x => [x.type, x.axis, x.value]) }));
      await p.close(); return r;
    };
    const key = await run('key'), cus = await run('custom', 'key');
    check('カスタムのテンキーのプリセット：変化点と操作ログ（同じ値は input_same）が専用のテンキーと同じ',
      JSON.stringify(key) === JSON.stringify(cus) && key.log.some(x => x[0] === 'input_same'), JSON.stringify({ key, cus }));
  }

  // ---- 5. 変化ボタン ----
  {
    const p = await open('change');
    await p.evaluate(() => AH.seekTo(2)); await p.waitForTimeout(150);
    await p.click('.chgBtn');
    await p.evaluate(() => AH.seekTo(5)); await p.waitForTimeout(150);
    await p.keyboard.press('Enter');
    await p.evaluate(() => AH.seekTo(7)); await p.waitForTimeout(150);
    await p.keyboard.press('Enter'); await p.keyboard.press('Backspace');   // 直近を取り消す
    const ev = await p.evaluate(() => AH.S.data.events.map(e => [e.t, e.label]));
    check('変化ボタン：クリック・Enter で押した時刻が入り、Backspace で直近を消す', JSON.stringify(ev) === '[[2,"change"],[5,"change"]]', JSON.stringify(ev));
    const dls = []; p.on('download', d => dls.push(d)); await p.click('#exportBtn'); await p.waitForTimeout(1200);
    const names = dls.map(d => d.suggestedFilename());
    const bins = dls.find(d => d.suggestedFilename().endsWith('_bins.csv'));
    const txt = bins ? require('fs').readFileSync(await bins.path(), 'utf8').split('\n') : [];
    check('変化ボタン：_ranks.csv と区間ごとの回数（_bins.csv）を書き出す', names.some(n => n.endsWith('_ranks.csv')) && /n_changes/.test(txt[0]) && txt.slice(1).filter(l => l).map(l => +l.split(',')[4]).reduce((a, b) => a + b, 0) === 2, JSON.stringify({ names, head: txt[0] }));
    await p.close();
  }

  console.log('ERRORS:', errs.length ? errs.join(' | ') : 'none');
  await browser.close();
})();

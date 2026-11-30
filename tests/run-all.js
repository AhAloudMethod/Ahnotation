// npm test・壼・繝・せ繝医ｒ螳溯｡後☆繧九ょ推繝・せ繝医・蜃ｺ蜉帙・ tests/out/<蜷榊燕>.log 縺ｫ繧ゆｿ晏ｭ倥☆繧九・// 繝・せ繝医・蛻･縲・・繝悶Λ繧ｦ繧ｶ縺ｧ蜍輔￥縺ｮ縺ｧ縲、H_JOBS 譛ｬ・域里螳・4・峨★縺､荳ｦ縺ｹ縺ｦ襍ｰ繧峨○繧九・H_JOBS=1 縺ｪ繧蛾・↓襍ｰ繧峨○繧九・// 蜀咲函縺ｮ繧ｿ繧､繝溘Φ繧ｰ繧定ｦ九ｋ繝・せ繝茨ｼ・ERIAL・峨・縲√⊇縺九・繝・せ繝医→驥阪↑繧九→ CPU 縺梧ｷｷ繧薙〒邨先棡縺梧昭繧後ｋ縺ｮ縺ｧ縲∽ｸｦ蛻励・蛻・′邨ゅｏ縺｣縺溷ｾ後↓ 1 譛ｬ縺壹▽襍ｰ繧峨○繧九・// 螟ｱ謨励・蛻､螳夲ｼ夂ｵゆｺ・さ繝ｼ繝峨′0莉･螟悶√∪縺溘・蜃ｺ蜉帙↓ FAIL繝ｻERR繝ｻ繧ｨ繝ｩ繝ｼ・・one 莉･螟厄ｼ峨′蜃ｺ縺溘→縺・const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { OUT, VID } = require('./_env');

if (!fs.existsSync(VID)) {
  console.log('繝・せ繝亥虚逕ｻ縺後↑縺・・縺ｧ ffmpeg 縺ｧ菴懊ｊ縺ｾ縺・', VID);
  const r = spawnSync(process.execPath, [path.join(__dirname, 'make-fixture.js')], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(1);
}

const TESTS = ['structure', 'modes', 'features', 'layout', 'restore', 'samimg', 'fixes', 'vwin', 'spec', 'controls', 'voice', 'vosk', 'f0', 'axes', 'pad', 'listen', 'review', 'display', 'frame', 'fps-estimate', 'fps-file', 'custom', 'curve', 'export', 'panas', 'platform', 'novoice', 'experiment', 'expcheck', 'refvideo', 'zoom', 'speaker', 'import', 'experiment-prep', 'collect', 'voiced-why', 'inputlog', 'metrics', 'alpha', 'labelzero', 'survey', 'gform', 'pagezoom', 'tlsize', 'passes', 'setup-diff', 'seekbar'];
const SERIAL = ['modes', 'listen', 'review', 'pad', 'controls', 'frame', 'vosk', 'custom', 'refvideo', 'speaker', 'passes'];
const only = process.argv.slice(2);
const BAD = [/\bFAIL\b/, /^\s*ERR /m, /ERRORS: (?!none)/, /errors: (?!none)/, /errs: '(?!none)/, /Error:/];
const JOBS = Math.max(1, +process.env.AH_JOBS || 4);

// 1 譛ｬ襍ｰ繧峨○縲∫ｵゅｏ縺｣縺溘ｉ蜃ｺ蜉帙ｒ縺ｾ縺ｨ繧√※譖ｸ縺擾ｼ井ｸｦ蛻励〒繧ょ・蜉帙′豺ｷ縺悶ｉ縺ｪ縺・ｼ・function run(name) {
  return new Promise(done => {
    const t0 = Date.now(), p = spawn(process.execPath, [path.join(__dirname, name + '.test.js')], { cwd: __dirname });
    let text = '';
    p.stdout.on('data', d => { text += d; }); p.stderr.on('data', d => { text += d; });
    p.on('close', code => {
      fs.writeFileSync(path.join(OUT, name + '.log'), text);
      const bad = code !== 0 || BAD.some(re => re.test(text));
      process.stdout.write(`\n##### ${name}・・{((Date.now() - t0) / 1000).toFixed(0)} 遘抵ｼ噂n${text}>>> ${name}: ${bad ? 'NG' : 'ok'}\n`);
      done(bad);
    });
  });
}
async function pool(names, jobs) {
  let failed = 0; const queue = names.slice();
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) if (await run(queue.shift())) failed++; }));
  return failed;
}

(async () => {
  const t0 = Date.now(), names = TESTS.filter(t => !only.length || only.includes(t));
  // 髟ｷ縺・ユ繧ｹ繝茨ｼ・win繝ｻfeatures繝ｻspec・峨ｒ蜈医↓蟋九ａ繧九→縲∵怙蠕後↓ 1 譛ｬ縺縺第ｮ九▲縺ｦ蠕・▽譎る俣縺梧ｸ帙ｋ
  const LONG = ['vwin', 'features', 'spec'], par = names.filter(n => !SERIAL.includes(n)).sort((a, b) => (LONG.includes(b) ? 1 : 0) - (LONG.includes(a) ? 1 : 0));
  const failed = JOBS === 1 ? await pool(names, 1)
    : (await pool(par, JOBS)) + (await pool(names.filter(n => SERIAL.includes(n)), 1));
  console.log(`\n${failed ? `${failed} 莉ｶ縺ｮ繝・せ繝医〒蝠城｡後′縺ゅｊ縺ｾ縺励◆` : '縺吶∋縺ｦ ok'}・・{((Date.now() - t0) / 1000).toFixed(0)} 遘抵ｼ荏);
  process.exit(failed ? 1 : 0);
})();

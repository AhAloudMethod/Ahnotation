// テスト用：ブラウザで動く core/・modes/ のファイルを Node の vm で読む．
// 配る ツール/ や一致度のツールが core/・modes/ の写しや決め打ちを持つので，それが本物と食い違わないかを確かめるのに使う
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
// ブラウザの部品の代わり：何を読んでも呼んでも自分を返す
const dummy = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : dummy), apply: () => dummy, set: () => true });

// core/ のファイルを，AH._ に real の値を入れて読む．real に無い名前は dummy．AH._ に足された関数は real に入る
function loadCore(files, real) {
  const _ = new Proxy(real, { get: (t, k) => (k in t ? t[k] : dummy) });
  const ctx = vm.createContext({ AH: { _ }, document: dummy, localStorage: dummy, window: dummy, console });
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, 'core', f), 'utf8'), ctx, { filename: f });
  return real;
}

// modes/*.js が AH.register に渡す方式の定義．{ 方式 id: 定義 }
function loadModes() {
  const modes = {};
  const AH = new Proxy({ register: m => { modes[m.id] = m; } }, { get: (t, k) => (k in t ? t[k] : dummy) });
  const ctx = vm.createContext({ AH, document: dummy, localStorage: dummy, window: dummy, console });
  const dir = path.join(ROOT, 'modes');
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.js') && !n.startsWith('_')).sort()) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
  return modes;
}

module.exports = { dummy, loadCore, loadModes };

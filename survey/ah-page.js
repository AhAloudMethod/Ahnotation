// URL で開く同梱のアンケート（tlx/nasatlx-ja.html・sus/sus-ja.html）の共通の処理．両ページが ../survey/ah-page.js として先に読む．
// URL の値の読み取り，結果の CSV（1 行．<pid>_t<試行2桁>_<種類>.csv）の保存，埋め込んだ版の postMessage，開いたタブを閉じる，SUS の採点．
// 両ページは GitHub Pages から URL で開くので，ここも素の JavaScript（ES5）で書き，ほかのファイルを読まない
var AHPage = (function () {
  var params = new URLSearchParams(location.search);

  // URL の ?pid=…&trial=…&cond=…&mode=…&video=…&name=…（cond は condition とも書ける）
  var info = { pid: params.get('pid') || '', trial: params.get('trial') || '', condition: params.get('cond') || params.get('condition') || '',
               mode: params.get('mode') || '', video: params.get('video') || '', name: params.get('name') || '' };

  // embed=1：アノテーションツールの画面の中（core/survey.js）に埋め込んだ版
  var embed = params.get('embed') === '1' && window.parent !== window;

  function csvCell(x) { var s = String(x == null ? '' : x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

  // 結果のファイル名：<pid>_t<試行2桁>_<kind>.csv．参加者が無ければ noid，試行が無ければ _tNN を付けない
  function fileName(kind) { return (info.pid || 'noid') + (info.trial ? '_t' + ('0' + info.trial).slice(-2) : '') + '_' + kind + '.csv'; }

  // 見出しと 1 行を BOM 付き・LF の CSV にしてダウンロードする．保存したファイル名を返す
  function save(kind, head, row) {
    var text = '﻿' + head.map(csvCell).join(',') + '\n' + row.map(csvCell).join(',') + '\n';
    var fname = fileName(kind);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = fname;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return fname;
  }

  // 埋め込んだ版：保存せずに親の画面へ渡す（親が回答の表に入れ，この画面を閉じる）．titles は SUS だけが渡す
  function post(type, head, row, titles) {
    var m = { type: type, head: head, row: row };
    if (titles) m.titles = titles;
    window.parent.postMessage(m, '*');
  }

  // アノテーションツールが開いたタブなら，保存の 2 秒後に閉じて元の画面に戻す（閉じるなら true）．
  // スクリプトで開いたタブしか閉じられないので，手で開いたときは閉じずに案内を残す
  var CLOSE_DELAY_MS = 2000;   // CSV の保存が始まるのを待つ
  function closeSoon() {
    if (!window.opener) return false;
    setTimeout(function () { window.close(); }, CLOSE_DELAY_MS);
    return true;
  }

  // SUS スコア（0〜100）：10 項目の評点 x（1〜5）について，奇数番目は x − 1，偶数番目は 5 − x の合計 × 2.5．
  // 範囲外・未回答は 3 とする（rev1 の算出法．core/survey.js の susScore と同じ）
  function susScore(answers) {
    var sum = 0;
    for (var k = 0; k < 10; k++) { var v = Number(answers[k]), x = v >= 1 && v <= 5 ? v : 3; sum += k % 2 === 0 ? x - 1 : 5 - x; }
    return sum * 2.5;
  }

  return { params: params, info: info, embed: embed, csvCell: csvCell, fileName: fileName, save: save, post: post, closeSoon: closeSoon, susScore: susScore };
})();

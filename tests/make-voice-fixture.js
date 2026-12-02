// 声の入力のテスト用音声 tests/fixtures/voice.wav と、それを灰色の映像に載せた voice.mp4（f0 のテスト用）を作る（Windows の音声合成「Haruka」を使う）
// 内容：無音 → 「快度、七」→ 無音 → 「三秒、覚醒度、二」→ 無音。ブラウザの偽のマイク入力として流す
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const OUT = path.join(__dirname, 'fixtures', 'voice.wav');
if (process.platform !== 'win32') { console.log('Windows 以外では作れません（音声合成に Windows の SAPI を使うため）'); process.exit(1); }
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="ja-JP">
<break time="1500ms"/>快度、七。<break time="2500ms"/>三秒、覚醒度、二。<break time="3000ms"/></speak>`;
const ps = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq 'ja-JP' } | Select-Object -First 1
if (-not $v) { Write-Error '日本語の音声（Haruka など）が入っていません'; exit 1 }
$s.SelectVoice($v.VoiceInfo.Name)
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile('${OUT.replace(/'/g, "''")}', $fmt)
$s.SpeakSsml(@'
${ssml}
'@)
$s.Dispose()
`;
const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'inherit' });
if (r.status !== 0 || !fs.existsSync(OUT)) process.exit(1);
console.log('作りました:', OUT, `（${(fs.statSync(OUT).size / 1024).toFixed(0)}KB）`);

// voice.mp4：テストのたびに ffmpeg で作ると、CI では並列のテストと CPU を取り合って 60 秒で終わらなかったので、ここで作ってリポジトリに入れる
// 映像を先に作ってから wav と合わせる（color と wav を 1 回でエンコードすると、ffmpeg 9.1 では途中で止まった）
const MP4 = path.join(path.dirname(OUT), 'voice.mp4'), GRAY = path.join(path.dirname(OUT), 'voice_gray.tmp.mp4');
const b = fs.readFileSync(OUT), sec = b.readUInt32LE(b.indexOf('data') + 4) / b.readUInt32LE(28);
const ffmpeg = args => spawnSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' }).status === 0;
const ok = ffmpeg(['-f', 'lavfi', '-i', `color=c=gray:s=320x180:r=15:d=${sec.toFixed(3)}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-f', 'mp4', GRAY])
  && ffmpeg(['-i', GRAY, '-i', OUT, '-c:v', 'copy', '-c:a', 'aac', MP4]);
fs.rmSync(GRAY, { force: true });
if (!ok) { console.error('ffmpeg で voice.mp4 を作れませんでした'); process.exit(1); }
console.log('作りました:', MP4, `（${(fs.statSync(MP4).size / 1024).toFixed(0)}KB）`);

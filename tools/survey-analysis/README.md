# アンケートの分析（SUS・NASA-TLX）

画面の中のアンケートで取った SUS と NASA-TLX を，条件ごとに比べる．入力は `2_全員終わったら_表にまとめる.bat` が作る `データ/全員分/survey.csv` である．URL で開いた NASA-TLX の `データ/全員分/tlx.csv` があれば，それも読む．練習の試行の回答は使わない．

## 準備

Python 3.10 以上と，次のライブラリを入れる．

```
pip install -r requirements.txt
```

## 使い方

実験フォルダを `アンケートを分析する.bat` にドラッグ＆ドロップする．コマンドで動かすときは次のとおり．

```
python analyze_surveys.py <実験フォルダか survey.csv> [--scales sus,tlx] [--group 条件名=まとめる名前 ...] [--order 名前,名前,...] [--out 出力フォルダ] [--config 設定の JSON]
```

実験フォルダに `アンケートの分析.json` を置くと，その設定を読む．引数と両方あれば引数を優先する．

```json
{
  "scales": ["sus", "tlx"],
  "groups": { "CARMA・快度": "CARMA", "CARMA・覚醒度": "CARMA" },
  "order": ["Excel", "DARMA", "CARMA"]
}
```

- `scales`：分析する尺度．`sus` と `tlx` の片方だけでもよい（既定は両方）．
- `groups`：条件名を分析の単位にまとめる．書かない条件はそのままの名前を使う．1 人の参加者が同じ単位に 2 回以上答えていれば，最後の試行の回答を使い，警告を出す．
- `order`：表と図の条件の順．

## 出力

既定は `<実験フォルダ>/データ/分析/アンケート/` で，毎回作り直す．

| ファイル | 中身 |
|---|---|
| `sus_items.csv`・`tlx_items.csv` | 1 行 1 参加者・1 条件．項目の値と得点 |
| `scores_wide.csv` | 1 行 1 参加者．列は「尺度_条件」の得点（Excel や R で使う元） |
| `descriptives.csv` | 条件ごとの n・平均・SD・中央値・四分位・最小・最大 |
| `tests.csv` | Friedman 検定（効果量 Kendall の W）と，対ごとの Wilcoxon 符号順位検定（Holm 補正，効果量 r） |
| `sus_score.png`・`raw_tlx.png`・`tlx_weighted.png` | 条件ごとの箱ひげ図に，参加者ごとの点と線を重ねた図．SUS には平均的な得点 68 点を破線で示す |
| `report.txt` | 結果の要約と警告 |

## 得点と検定

- **SUS**：日本語訳 SUS rev1 の算出法で `sus_01`〜`sus_10` から計算し直す（奇数番目は x − 1，偶数番目は 5 − x，未回答は x = 3，合計 × 2.5）．保存された `sus_score` と違えば警告する．
- **NASA-TLX**：`Raw TLX`（6 尺度の評定の平均）は全員分を出す．`NASA-TLX（重み付き）` は一対比較まで答えた回答（`variant` が weighted）だけで出す．
- **検定**：全条件に答えた参加者だけを使う．3 条件以上なら Friedman 検定と事後の Wilcoxon 符号順位検定，2 条件なら Wilcoxon 符号順位検定だけを行う．Wilcoxon の p は scipy の既定（小さい標本で同順位が無ければ正確な値）で，効果量 r は正規近似の z から |z| / √n で出す．

## テスト

```
python -m pytest tools/survey-analysis
```

"""analyze_surveys.py の確認．架空の survey.csv（aggregate.js が作る形）から得点・まとめ方・検定・出力を見る．
python -m pytest tests/test_analyze_surveys.py で動かす．"""
import csv
import sys
from pathlib import Path

import pandas as pd
import pytest
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tools' / 'collect'))
import analyze_surveys as az  # noqa: E402

HEAD = ['participant', 'trial', 'practice', 'condition', 'method', 'video', 'redo', 'survey', 'question', 'value', 'title', 'start_iso', 'end_iso']
TLX_V = {'mental': 50, 'physical': 10, 'temporal': 30, 'performance': 20, 'effort': 60, 'frustration': 40}


def sus_rows(p, trial, cond, vals, practice='0', score=None):
    rows = [[p, trial, practice, cond, 'excel', 'v.mp4', '0', 'sus', f'sus_{k + 1:02d}', '' if v is None else str(v), '', '', ''] for k, v in enumerate(vals)]
    rows.append([p, trial, practice, cond, 'excel', 'v.mp4', '0', 'sus', 'sus_score', str(score if score is not None else az.sus_score(pd.Series(dict(zip(az.SUS_ITEMS, vals))))), '', '', ''])
    return rows


def tlx_rows(p, trial, cond, shift, variant='raw'):
    rows = [[p, trial, '0', cond, 'excel', 'v.mp4', '0', 'raw-tlx', f'{k}_rating', str(v + shift), '', '', ''] for k, v in TLX_V.items()]
    rows.append([p, trial, '0', cond, 'excel', 'v.mp4', '0', 'raw-tlx', 'variant', variant, '', '', ''])
    rows.append([p, trial, '0', cond, 'excel', 'v.mp4', '0', 'raw-tlx', 'raw_tlx', str(35 + shift), '', '', ''])
    if variant == 'weighted':
        rows.append([p, trial, '0', cond, 'excel', 'v.mp4', '0', 'raw-tlx', 'overall', str(32 + shift), '', '', ''])
    return rows


def write(tmp_path, rows):
    d = tmp_path / '実験' / 'データ' / '全員分'
    d.mkdir(parents=True)
    with open(d / 'survey.csv', 'w', newline='', encoding='utf-8-sig') as f:
        csv.writer(f).writerows([HEAD] + rows)
    return tmp_path / '実験'


# 6 人 × 3 方式（CARMA は快度と覚醒度の 2 試行．SUS は覚醒度の後だけ，NASA-TLX は両方の後）
BASE = [5, 1, 4, 2, 4, 2, 4, 2, 5, 1]   # 85 点


def dataset():
    rows = []
    for i in range(6):
        p = f'P0{i + 1}'
        worse = [min(5, v + 1) if k % 2 else max(1, v - 1) for k, v in enumerate(BASE)]   # 下がる
        rows += sus_rows(p, '1', 'Excel', BASE, practice='1')            # 練習は使わない
        rows += sus_rows(p, '2', 'Excel', worse if i % 2 else BASE)
        rows += tlx_rows(p, '2', 'Excel', i)
        rows += sus_rows(p, '4', 'DARMA', BASE)
        rows += tlx_rows(p, '4', 'DARMA', 10 + i, variant='weighted')
        rows += tlx_rows(p, '6', 'CARMA・快度', 20 + i)
        rows += sus_rows(p, '8', 'CARMA・覚醒度', worse)
        rows += tlx_rows(p, '8', 'CARMA・覚醒度', 30 + i)
    return rows


GROUPS = {'CARMA・快度': 'CARMA', 'CARMA・覚醒度': 'CARMA'}


def test_sus_score_rev1():
    s = pd.Series(dict(zip(az.SUS_ITEMS, BASE)))
    assert az.sus_score(s) == 85
    s = pd.Series(dict(zip(az.SUS_ITEMS, [5] + [float('nan')] * 9)))
    assert az.sus_score(s) == 55   # 未回答は 3


def test_holm():
    assert az.holm([0.01, 0.04, 0.03]) == pytest.approx([0.03, 0.06, 0.06])


def test_full_run(tmp_path):
    exp = write(tmp_path, dataset())
    out, notes = az.run(exp, ['sus', 'tlx'], GROUPS, ['Excel', 'DARMA', 'CARMA'], None)
    assert out == exp / 'データ' / '分析' / 'アンケート'
    sus = pd.read_csv(out / 'sus_items.csv', encoding='utf-8-sig')
    assert len(sus) == 18 and set(sus['group']) == {'Excel', 'DARMA', 'CARMA'}
    assert (sus[sus['group'] == 'DARMA']['sus_score'] == 85).all()
    assert (sus[sus['group'] == 'Excel']['trial'] == 2).all()   # 練習は除く
    wide = pd.read_csv(out / 'scores_wide.csv', encoding='utf-8-sig')
    assert list(wide.columns[:4]) == ['participant', 'SUS スコア_Excel', 'SUS スコア_DARMA', 'SUS スコア_CARMA']
    # NASA-TLX は CARMA の 2 試行に答えたので，後の試行（覚醒度）を使い，警告を出す
    tlx = pd.read_csv(out / 'tlx_items.csv', encoding='utf-8-sig')
    assert (tlx[tlx['group'] == 'CARMA']['condition'] == 'CARMA・覚醒度').all()
    assert sum('「CARMA」に回答が 2 つ' in n for n in notes.items) == 6
    assert tlx[tlx['group'] == 'DARMA']['tlx_weighted'].notna().all() and tlx[tlx['group'] == 'Excel']['tlx_weighted'].isna().all()
    # 検定：scipy で直接計算した値と合う
    tests = pd.read_csv(out / 'tests.csv', encoding='utf-8-sig')
    w = wide.set_index('participant')
    fr = tests[(tests['measure'] == 'Raw TLX') & (tests['test'] == 'Friedman')].iloc[0]
    chi2, p = stats.friedmanchisquare(w['Raw TLX_Excel'], w['Raw TLX_DARMA'], w['Raw TLX_CARMA'])
    assert fr['statistic'] == pytest.approx(chi2, rel=1e-3) and fr['p'] == pytest.approx(p, rel=1e-3) and fr['effect'] == pytest.approx(1.0)
    wx = tests[(tests['measure'] == 'SUS スコア') & (tests['pair'] == 'DARMA vs CARMA')].iloc[0]
    assert wx['p'] == pytest.approx(stats.wilcoxon(w['SUS スコア_DARMA'], w['SUS スコア_CARMA']).pvalue, rel=1e-3)
    assert 0 < wx['effect'] <= 1 and wx['p_holm'] >= wx['p']
    # 重み付きは DARMA だけなので，1 条件では検定しない
    assert 'NASA-TLX（重み付き）' not in set(tests['measure'])
    for f in ['sus_score.png', 'raw_tlx.png', 'descriptives.csv', 'report.txt']:
        assert (out / f).exists()
    rep = (out / 'report.txt').read_text(encoding='utf-8-sig')
    assert 'Friedman 検定' in rep and '平均的な得点は 68 点' in rep


def test_scales_independent(tmp_path):
    exp = write(tmp_path, [r for r in dataset() if r[7] == 'raw-tlx'])   # SUS の無い実験
    out, notes = az.run(exp, ['tlx'], GROUPS, None, tmp_path / 'tlxonly')
    assert (out / 'tlx_items.csv').exists() and not (out / 'sus_items.csv').exists()
    assert not any('SUS' in n for n in notes.items)
    out2, notes2 = az.run(exp, ['sus'], GROUPS, None, tmp_path / 'susonly')
    assert 'SUS の回答がありません' in notes2.items and not (out2 / 'tests.csv').exists()


def test_incomplete_and_mismatch(tmp_path):
    rows = dataset()
    rows = [r for r in rows if not (r[0] == 'P06' and r[3] == 'DARMA' and r[7] == 'sus')]   # P06 は DARMA の SUS が無い
    rows = [r[:9] + ['2'] + r[10:] if (r[0] == 'P01' and r[3] == 'DARMA' and r[8] == 'sus_score') else r for r in rows]   # 保存された得点が違う
    exp = write(tmp_path, rows)
    out, notes = az.run(exp, ['sus'], GROUPS, None, None)
    assert any('P06' in n and '検定から除きました' in n for n in notes.items)
    assert any('P01' in n and 'sus_score（2.0）' in n for n in notes.items)
    tests = pd.read_csv(out / 'tests.csv', encoding='utf-8-sig')
    assert (tests['n'] == 5).all()


def test_cli_rejects_bad_scale(tmp_path):
    with pytest.raises(SystemExit):
        az.main([str(tmp_path), '--scales', 'sus,pss'])


def test_config_file(tmp_path):
    exp = write(tmp_path, dataset())
    (exp / az.CONFIG_NAME).write_text('{"scales": ["sus"], "groups": {"CARMA・快度": "CARMA", "CARMA・覚醒度": "CARMA"}, "order": ["CARMA", "Excel"]}', encoding='utf-8')
    az.main([str(exp)])
    out = exp / 'データ' / '分析' / 'アンケート'
    wide = pd.read_csv(out / 'scores_wide.csv', encoding='utf-8-sig')
    assert list(wide.columns) == ['participant', 'SUS スコア_CARMA', 'SUS スコア_Excel', 'SUS スコア_DARMA']
    assert not (out / 'tlx_items.csv').exists()
    az.main([str(exp), '--scales', 'tlx'])   # 引数が優先
    assert (out / 'tlx_items.csv').exists() and not (out / 'sus_items.csv').exists()


def test_sus_from_url_csv(tmp_path):
    """URL で開いた SUS（全員分/sus.csv．1 行 1 回答）も画面の中の SUS と同じに分析する．"""
    exp = write(tmp_path, [r for r in dataset() if r[7] == 'raw-tlx'])   # 画面の中の SUS は無い
    head = ['participant', 'pid', 'trial', 'condition', 'mode', 'video', 'name', 'start_iso', 'end_iso'] + az.SUS_ITEMS + ['sus_score']
    rows = []
    for i in range(6):
        p = f'P0{i + 1}'
        rows.append([p, p, '2', 'Excel', 'excel', 'v.mp4', 'x', '', ''] + [str(v) for v in BASE] + ['85'])
        rows.append([p, p, '4', 'DARMA', 'darma', 'v.mp4', 'x', '', ''] + [str(v) for v in BASE] + ['99'])   # 保存された得点が違う
    with open(exp / 'データ' / '全員分' / 'sus.csv', 'w', newline='', encoding='utf-8-sig') as f:
        csv.writer(f).writerows([head] + rows)
    out, notes = az.run(exp, ['sus'], GROUPS, None, None)
    sus = pd.read_csv(out / 'sus_items.csv', encoding='utf-8-sig')
    assert len(sus) == 12 and (sus['sus_score'] == 85).all() and (sus['survey'] == 'sus（URL）').all()
    assert sum('sus_score（99' in n for n in notes.items) == 6
    assert 'sus.csv' in (out / 'report.txt').read_text(encoding='utf-8-sig')


def test_final_survey_kept_apart(tmp_path):
    """finalSurvey（実験の後の 1 回）の回答は最後の試行の行に入るが，条件ごとの比較から外し，実験全体の回答として別に出す．"""
    rows = dataset()
    for i in range(6):
        fin = tlx_rows(f'P0{i + 1}', '8', 'CARMA・覚醒度', 50 + i, variant='weighted')   # 最後の試行の行に入る
        rows += [r[:7] + ['tlx_final'] + r[8:] for r in fin]
    exp = write(tmp_path, rows)
    (exp / 'experiment.json').write_text('{"name": "x", "survey": [{"builtin": "raw-tlx"}], "finalSurvey": [{"builtin": "nasa-tlx", "id": "tlx_final"}], "participants": {}}', encoding='utf-8-sig')
    out, notes = az.run(exp, ['tlx'], GROUPS, ['Excel', 'DARMA', 'CARMA'], None)
    tlx = pd.read_csv(out / 'tlx_items.csv', encoding='utf-8-sig')
    assert 'tlx_final' not in set(tlx['survey'])
    carma = tlx[tlx['group'] == 'CARMA'].sort_values('participant')
    assert list(carma['raw_tlx']) == [35 + 30 + i for i in range(6)]   # 条件の回答のまま（実験後の TLX に置き換わらない）
    assert not any('tlx_final' in n for n in notes.items if '回答が' in n)
    fin = pd.read_csv(out / 'tlx_final.csv', encoding='utf-8-sig')
    assert len(fin) == 6 and list(fin['raw_tlx']) == [35 + 50 + i for i in range(6)] and 'condition' not in fin.columns
    rep = (out / 'report.txt').read_text(encoding='utf-8-sig')
    assert '実験全体' in rep and 'tlx_final' in rep

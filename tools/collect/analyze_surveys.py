"""画面の中のアンケート（SUS・NASA-TLX）を条件ごとに比べる．

入力は 2_全員終わったら_表にまとめる.bat が作る データ/全員分/survey.csv（1 行 1 設問）と，
URL で開いた NASA-TLX・SUS の データ/全員分/tlx.csv・sus.csv（あれば）である．練習の試行の回答は使わない．
SUS と NASA-TLX は --scales で片方だけを分析できる．

出力（既定は <実験フォルダ>/データ/分析/アンケート/．毎回作り直す）：
  sus_items.csv・tlx_items.csv  1 行 1 参加者・1 条件．項目の値と得点
  scores_wide.csv               1 行 1 参加者．列は「尺度_条件」の得点（Excel や R で使う元）
  descriptives.csv              条件ごとの記述統計
  tests.csv                     Friedman 検定（Kendall の W）と，事後の Wilcoxon 符号順位検定（Holm 補正，効果量 r）
  <尺度>.png                    条件ごとの箱ひげ図に参加者ごとの点と線を重ねた図
  report.txt                    結果の要約と警告
  sus_final.csv・tlx_final.csv  実験の後に 1 回だけ答えたアンケート（experiment.json の finalSurvey）の回答．1 行 1 参加者．
                                最後の試行の行に入っているが，条件の回答ではないので条件ごとの比較から外す

5_アンケートを分析する.bat は，表をまとめ直してから，実験フォルダを渡してこれを動かし，結果のフォルダを開く（--open）．

使い方：
  python analyze_surveys.py <実験フォルダか survey.csv> [--scales sus,tlx]
      [--group 条件名=まとめる名前 ...] [--order 名前,名前,...] [--out 出力フォルダ] [--config 設定の JSON] [--open]
設定の JSON（実験フォルダに アンケートの分析.json があれば自動で読む．引数が優先）：
  { "scales": ["sus", "tlx"], "groups": { "条件名": "まとめる名前" }, "order": ["名前", ...] }
"""
from __future__ import annotations

import argparse
import json
import itertools
import math
import os
import re
import shutil
import sys
import warnings
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

SUS_ITEMS = [f'sus_{k:02d}' for k in range(1, 11)]
TLX_SCALES = ['mental', 'physical', 'temporal', 'performance', 'effort', 'frustration']
JP_FONTS = ['Yu Gothic', 'Meiryo', 'MS Gothic', 'Hiragino Sans', 'Noto Sans CJK JP', 'IPAexGothic']  # 図の日本語．最初に見つかったものを使う
SUS_MEAN_REF = 68  # SUS の平均的な得点（Sauro & Lewis の目安）．図に破線で示す


@dataclass
class Measure:
    """分析する得点 1 つ．scale は sus か tlx，column は items の表の列．"""
    scale: str
    column: str
    label: str
    ylim: tuple[float, float]
    ref: float | None = None


MEASURES = [
    Measure('sus', 'sus_score', 'SUS スコア', (0, 100), SUS_MEAN_REF),
    Measure('tlx', 'tlx_weighted', 'NASA-TLX（重み付き）', (0, 100)),
    Measure('tlx', 'raw_tlx', 'Raw TLX', (0, 100)),
]


@dataclass
class Notes:
    """結果に添える警告．report.txt と画面に出す．"""
    items: list[str] = field(default_factory=list)

    def add(self, msg: str) -> None:
        self.items.append(msg)


# ---------- 読み込み ----------

def find_inputs(target: Path) -> tuple[Path | None, Path | None, Path | None, Path]:
    """実験フォルダか survey.csv から，survey.csv・tlx.csv・sus.csv と既定の出力先を決める．"""
    def have(p: Path) -> Path | None:
        return p if p.exists() else None
    if target.is_file():
        return target, have(target.with_name('tlx.csv')), have(target.with_name('sus.csv')), target.parent / 'アンケートの分析'
    base = target / 'データ' / '全員分'
    return have(base / 'survey.csv'), have(base / 'tlx.csv'), have(base / 'sus.csv'), target / 'データ' / '分析' / 'アンケート'


def read_csv(path: Path) -> pd.DataFrame:
    return pd.read_csv(path, dtype=str, keep_default_na=False, encoding='utf-8-sig')


def not_practice(df: pd.DataFrame) -> pd.DataFrame:
    return df[df['practice'] != '1'] if 'practice' in df.columns else df


def to_num(s: pd.Series) -> pd.Series:
    return pd.to_numeric(s, errors='coerce')


def wide_answers(survey: pd.DataFrame, questions: list[str]) -> pd.DataFrame:
    """survey.csv の縦長の回答から，指定の設問を 1 行 1 回答（参加者・試行・アンケート）に広げる．"""
    keys = ['participant', 'trial', 'condition', 'survey']
    part = survey[survey['question'].isin(questions)]
    if part.empty:
        return pd.DataFrame(columns=keys + questions)
    wide = part.pivot_table(index=keys, columns='question', values='value', aggfunc='last').reset_index()
    for q in questions:
        if q not in wide.columns:
            wide[q] = ''
    return wide[keys + questions]


def sus_score(row: pd.Series) -> float:
    """日本語訳 SUS rev1 の算出法：奇数番目は x − 1，偶数番目は 5 − x，未回答は x = 3，合計 × 2.5．"""
    total = 0.0
    for k, q in enumerate(SUS_ITEMS):
        x = pd.to_numeric(row[q], errors='coerce')
        x = float(x) if pd.notna(x) and 1 <= x <= 5 else 3
        total += (x - 1) if k % 2 == 0 else (5 - x)
    return total * 2.5


def load_sus(survey: pd.DataFrame | None, sus_csv: pd.DataFrame | None, notes: Notes) -> pd.DataFrame:
    """画面の中の SUS（survey.csv）と URL で開いた SUS（sus.csv）を同じ形にする．"""
    cols = SUS_ITEMS + ['sus_score']
    parts = []
    if survey is not None:
        w = wide_answers(survey, cols)
        if not w.empty:
            parts.append(w)
    if sus_csv is not None and not sus_csv.empty:
        t = not_practice(sus_csv).copy()
        for c in cols:
            if c not in t.columns:
                t[c] = ''
        t['survey'] = 'sus（URL）'
        parts.append(t[['participant', 'trial', 'condition', 'survey'] + cols])
    if not parts:
        return pd.DataFrame()
    wide = pd.concat(parts, ignore_index=True)
    for q in SUS_ITEMS + ['sus_score']:
        wide[q] = to_num(wide[q])
    recomputed = wide.apply(sus_score, axis=1)
    missing = wide[SUS_ITEMS].isna().sum(axis=1)
    for _, r in wide[missing > 0].iterrows():
        notes.add(f'SUS：{r.participant} の試行 {r.trial}（{r.condition}）に未回答が {int(missing[_])} 項目あります．rev1 の算出法どおり 3 として数えました')
    diff = wide['sus_score'].notna() & ((wide['sus_score'] - recomputed).abs() > 1e-9)
    for _, r in wide[diff].iterrows():
        notes.add(f'SUS：{r.participant} の試行 {r.trial} の sus_score（{r.sus_score}）が項目から計算した値（{recomputed[_]}）と違います．項目からの値を使います')
    wide['sus_score'] = recomputed
    return wide


def load_tlx(survey: pd.DataFrame | None, tlx_csv: pd.DataFrame | None) -> pd.DataFrame:
    """画面の中の NASA-TLX（survey.csv）と URL で開いた NASA-TLX（tlx.csv）を同じ形にする．"""
    cols = [f'{s}_rating' for s in TLX_SCALES] + ['overall', 'raw_tlx', 'variant']
    parts = []
    if survey is not None:
        w = wide_answers(survey, cols)
        if not w.empty:
            parts.append(w)
    if tlx_csv is not None and not tlx_csv.empty:
        t = not_practice(tlx_csv).copy()
        for c in cols:
            if c not in t.columns:
                t[c] = ''
        t['survey'] = 'tlx（URL）'
        parts.append(t[['participant', 'trial', 'condition', 'survey'] + cols])
    if not parts:
        return pd.DataFrame()
    df = pd.concat(parts, ignore_index=True)
    for c in cols[:-1]:
        df[c] = to_num(df[c])
    # 重み付きの総合点は一対比較まで答えたときだけ意味を持つ．Raw TLX では空にする
    df['tlx_weighted'] = df['overall'].where(df['variant'] == 'weighted')
    df.loc[df['raw_tlx'].isna(), 'raw_tlx'] = df[[f'{s}_rating' for s in TLX_SCALES]].mean(axis=1)
    return df.drop(columns=['overall'])


# ---------- finalSurvey を分ける ----------

def survey_ids(items) -> list[str]:
    """experiment.json の survey・finalSurvey の要素から，回答の survey 列に入る id を出す（core/experiment.js の surveys と同じ決め方）．
    URL のアンケートは survey.csv に入らないので除く．"""
    ids = []
    for it in items if isinstance(items, list) else [items]:
        if not isinstance(it, dict):
            continue
        if it.get('form') is not None:
            ids.append(it.get('id') or re.sub(r'\.json$', '', str(it['form']).split('/')[-1], flags=re.I))
        elif it.get('builtin') is not None:
            ids.append(it.get('id') or it['builtin'])
    return ids


def final_ids(target: Path, notes: Notes) -> set[str]:
    """実験フォルダの experiment.json から，finalSurvey の回答の survey 列の id を出す．試行のアンケートと同じ id は区別できないので警告して除く．"""
    root = target if target.is_dir() else target.parent.parent.parent   # survey.csv は <実験フォルダ>/データ/全員分/ にある
    path = root / 'experiment.json'
    if not path.is_file():
        return set()
    try:
        cfg = json.loads(path.read_text(encoding='utf-8-sig'))
    except json.JSONDecodeError:
        return set()
    if not isinstance(cfg, dict):
        return set()
    final = set(survey_ids(cfg.get('finalSurvey')))
    trial = set(survey_ids(cfg.get('survey')))
    for ts in (cfg.get('participants') or {}).values() if isinstance(cfg.get('participants'), dict) else []:
        for t in ts if isinstance(ts, list) else []:
            if isinstance(t, dict) and t.get('survey') not in (None, False):
                trial |= set(survey_ids(t['survey']))
    for i in sorted(final & trial):
        notes.add(f'finalSurvey と試行のアンケートが同じ id（{i}）なので，実験の後の回答を区別できません．条件の回答として扱います（finalSurvey に別の id を付けてください）')
    return final - trial


def split_final(df: pd.DataFrame, ids: set[str]) -> tuple[pd.DataFrame, pd.DataFrame]:
    """finalSurvey の回答（survey 列が ids のもの）を分ける．(条件の回答, 実験全体の回答)．"""
    if df.empty or not ids:
        return df, pd.DataFrame()
    is_final = df['survey'].isin(ids)
    return df[~is_final], df[is_final].drop(columns=['trial', 'condition'])


# ---------- 条件をまとめる ----------

def apply_groups(df: pd.DataFrame, groups: dict[str, str], scale: str, notes: Notes) -> pd.DataFrame:
    """条件名を分析の単位（group）にまとめ，参加者×group で 1 つの回答にする．重複は後の試行を採る．"""
    if df.empty:
        return df
    df = df.copy()
    df['group'] = df['condition'].map(lambda c: groups.get(c, c))
    df['trial_n'] = to_num(df['trial'])
    df = df.sort_values(['participant', 'group', 'trial_n'])
    dup = df.duplicated(['participant', 'group'], keep='last')
    for (p, g), sub in df[df.duplicated(['participant', 'group'], keep=False)].groupby(['participant', 'group']):
        trials = '・'.join(f'{t}（{s}）' for t, s in zip(sub['trial'], sub['survey']))
        notes.add(f'{scale.upper()}：{p} の「{g}」に回答が {len(sub)} つあります（試行 {trials}）．最後の試行の回答を使います')
    df = df[~dup].drop(columns=['trial_n'])
    return df


def group_order(present: list[str], order: list[str] | None) -> list[str]:
    if not order:
        return sorted(present)
    return [g for g in order if g in present] + sorted(g for g in present if g not in order)


# ---------- 統計 ----------

def describe(values: pd.Series) -> dict:
    v = values.dropna().to_numpy(dtype=float)
    if not len(v):
        return {'n': 0}
    q1, med, q3 = np.percentile(v, [25, 50, 75])
    return {'n': len(v), 'mean': v.mean(), 'sd': v.std(ddof=1) if len(v) > 1 else np.nan,
            'median': med, 'q1': q1, 'q3': q3, 'min': v.min(), 'max': v.max()}


def holm(ps: list[float]) -> list[float]:
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    adj, run = [0.0] * len(ps), 0.0
    for rank, i in enumerate(order):
        run = max(run, min(1.0, (len(ps) - rank) * ps[i]))
        adj[i] = run
    return adj


def wilcoxon(a: np.ndarray, b: np.ndarray) -> dict:
    """Wilcoxon 符号順位検定．p は scipy の既定（小さい標本で同順位が無ければ正確な値），r は正規近似の z から |z| / √n．"""
    d = a - b
    if np.all(d == 0):
        return {'W': np.nan, 'p': 1.0, 'z': 0.0, 'r': 0.0}
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        res = stats.wilcoxon(a, b)
        z = stats.wilcoxon(a, b, method='approx').zstatistic
    return {'W': res.statistic, 'p': res.pvalue, 'z': z, 'r': abs(z) / math.sqrt(len(d))}


def compare(wide: pd.DataFrame, groups: list[str], label: str, notes: Notes) -> list[dict]:
    """全条件に答えた参加者で，Friedman 検定（3 条件以上）と対ごとの Wilcoxon 符号順位検定（Holm 補正）を行う．"""
    rows: list[dict] = []
    full = wide[groups].dropna()
    n, k = len(full), len(groups)
    if len(wide) > n:
        lack = ', '.join(wide.index[wide[groups].isna().any(axis=1)])
        notes.add(f'{label}：全条件に答えていない参加者（{lack}）は検定から除きました')
    if k < 2 or n < 2:
        notes.add(f'{label}：条件が 2 つ以上，参加者が 2 人以上そろわないので検定しません（条件 {k}，参加者 {n}）')
        return rows
    if n < 6:
        notes.add(f'{label}：検定に使える参加者が {n} 人と少なく，結果は参考程度です')
    if k >= 3:
        chi2, p = stats.friedmanchisquare(*[full[g].to_numpy(dtype=float) for g in groups])
        rows.append({'measure': label, 'test': 'Friedman', 'pair': ' / '.join(groups), 'n': n, 'statistic': chi2, 'df': k - 1,
                     'p': p, 'p_holm': np.nan, 'effect': chi2 / (n * (k - 1)), 'effect_name': "Kendall's W"})
    pairs = list(itertools.combinations(groups, 2))
    res = [wilcoxon(full[a].to_numpy(dtype=float), full[b].to_numpy(dtype=float)) for a, b in pairs]
    adj = holm([r['p'] for r in res])
    for (a, b), r, pa in zip(pairs, res, adj):
        rows.append({'measure': label, 'test': 'Wilcoxon', 'pair': f'{a} vs {b}', 'n': n, 'statistic': r['W'], 'df': np.nan,
                     'p': r['p'], 'p_holm': pa if len(pairs) > 1 else np.nan, 'effect': r['r'], 'effect_name': 'r'})
    return rows


# ---------- 図 ----------

def plot(wide: pd.DataFrame, groups: list[str], m: Measure, path: Path) -> None:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    from matplotlib import font_manager
    have = {f.name for f in font_manager.fontManager.ttflist}
    jp = [f for f in JP_FONTS if f in have]
    plt.rcParams['font.family'] = jp[:1] + ['sans-serif']
    fig, ax = plt.subplots(figsize=(1.6 + 1.5 * len(groups), 4.2), dpi=150)
    x = np.arange(len(groups))
    data = [wide[g].dropna().to_numpy(dtype=float) for g in groups]
    ax.boxplot(data, positions=x, widths=0.45, showfliers=False, patch_artist=True,
               boxprops={'facecolor': '#E8F1F3', 'edgecolor': '#1F6F80'}, medianprops={'color': '#1F6F80', 'linewidth': 2},
               whiskerprops={'color': '#1F6F80'}, capprops={'color': '#1F6F80'})
    for _, row in wide[groups].iterrows():
        ax.plot(x, row.to_numpy(dtype=float), color='#6A737D', alpha=0.35, linewidth=0.8, marker='o', markersize=3.5)
    if m.ref is not None:
        ax.axhline(m.ref, color='#B07A1A', linestyle='--', linewidth=1)
        ax.text(len(groups) - 0.42, m.ref + 1, str(m.ref), color='#B07A1A', ha='right', va='bottom', fontsize=9)
    ax.set_xticks(x, groups)
    ax.set_xlim(-0.6, len(groups) - 0.4)
    ax.set_ylim(*m.ylim)
    ax.set_ylabel(m.label)
    ax.spines[['top', 'right']].set_visible(False)
    fig.tight_layout()
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')  # 無いフォントの警告
        fig.savefig(path)
    plt.close(fig)


# ---------- 全体 ----------

def fmt(x) -> str:
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return ''
    if isinstance(x, (float, np.floating)):
        return f'{x:.4g}' if abs(x) < 1e-3 and x != 0 else f'{x:.3f}'.rstrip('0').rstrip('.')
    return str(x)


def write_csv(df: pd.DataFrame, path: Path) -> None:
    df.to_csv(path, index=False, encoding='utf-8-sig', float_format='%.4g')


def run(target: Path, scales: list[str], groups: dict[str, str], order: list[str] | None, out: Path | None) -> tuple[Path, Notes]:
    notes = Notes()
    target = target.resolve()
    survey_path, tlx_path, sus_path, default_out = find_inputs(target)
    out = out or default_out
    if survey_path is None and tlx_path is None and sus_path is None:
        raise SystemExit(f'回答の表がありません．先に 2_全員終わったら_表にまとめる.bat で データ/全員分/survey.csv を作ってください（{target}）')
    survey = not_practice(read_csv(survey_path)) if survey_path else None
    tlx_csv = read_csv(tlx_path) if tlx_path else None
    sus_csv = read_csv(sus_path) if sus_path else None

    fids = final_ids(target, notes)
    tables: dict[str, pd.DataFrame] = {}
    finals: dict[str, pd.DataFrame] = {}   # finalSurvey（実験全体）の回答
    loaded = {}
    if 'sus' in scales:
        loaded['sus'] = load_sus(survey, sus_csv, notes)
    if 'tlx' in scales:
        loaded['tlx'] = load_tlx(survey, tlx_csv)
    for s, df in loaded.items():
        df, fin = split_final(df, fids)
        if not fin.empty:
            finals[s] = fin
            notes.add(f'{s.upper()}：finalSurvey（{"・".join(sorted(set(fin["survey"])))}）の回答は実験全体の回答なので，条件ごとの比較から外し {s}_final.csv に出しました')
        tables[s] = apply_groups(df, groups, s, notes)
    for s, t in tables.items():
        if t.empty and s not in finals:
            notes.add(f'{s.upper()} の回答がありません')

    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    present = sorted({g for t in tables.values() if not t.empty for g in t['group']})
    gorder = group_order(present, order)
    desc_rows, test_rows, wide_all, final_rows = [], [], [], []
    for s, f in finals.items():
        lead = ['participant', 'survey']
        write_csv(f[lead + [c for c in f.columns if c not in lead]].sort_values(lead), out / f'{s}_final.csv')
        for m in [m for m in MEASURES if m.scale == s]:
            for sid, sub in f.groupby('survey'):
                if sub[m.column].notna().any():
                    final_rows.append({'measure': m.label, 'survey': sid, **describe(sub[m.column])})
    for s, t in tables.items():
        if t.empty:
            continue
        lead = ['participant', 'group', 'condition', 'trial', 'survey']
        write_csv(t[lead + [c for c in t.columns if c not in lead]].sort_values(['participant', 'group']), out / f'{s}_items.csv')
        for m in [m for m in MEASURES if m.scale == s]:
            if t[m.column].isna().all():
                continue
            wide = t.pivot(index='participant', columns='group', values=m.column).dropna(axis=1, how='all')   # 値の無い条件は除く
            gs = [g for g in gorder if g in wide.columns]
            wide = wide[gs]
            wide_all.append(wide.add_prefix(f'{m.label}_'))
            for g in gs:
                desc_rows.append({'measure': m.label, 'group': g, **describe(wide[g])})
            test_rows += compare(wide, gs, m.label, notes)
            plot(wide, gs, m, out / f'{m.column}.png')

    if wide_all:
        write_csv(pd.concat(wide_all, axis=1).reset_index(), out / 'scores_wide.csv')
    desc = pd.DataFrame(desc_rows)
    tests = pd.DataFrame(test_rows)
    if not desc.empty:
        write_csv(desc, out / 'descriptives.csv')
    if not tests.empty:
        write_csv(tests, out / 'tests.csv')
    (out / 'report.txt').write_text(report(desc, tests, notes, survey_path, *(p for p in (tlx_path, sus_path) if p), finals=pd.DataFrame(final_rows)), encoding='utf-8-sig')
    return out, notes


def report(desc: pd.DataFrame, tests: pd.DataFrame, notes: Notes, survey_path, *more_paths, finals: pd.DataFrame | None = None) -> str:
    lines = ['アンケートの分析', f'入力：{survey_path or "（survey.csv なし）"}' + ''.join(f'，{p}' for p in more_paths), '']
    for m in (desc['measure'].unique() if not desc.empty else []):
        lines.append(f'■ {m}')
        for _, r in desc[desc['measure'] == m].iterrows():
            lines.append(f'  {r.group}：n = {r.n}，平均 {fmt(r.get("mean"))}（SD {fmt(r.get("sd"))}），中央値 {fmt(r.get("median"))}（四分位 {fmt(r.get("q1"))}〜{fmt(r.get("q3"))}）')
        if m == 'SUS スコア':
            lines.append(f'  （参考：SUS の平均的な得点は {SUS_MEAN_REF} 点）')
        for _, r in (tests[tests['measure'] == m].iterrows() if not tests.empty else []):
            if r.test == 'Friedman':
                lines.append(f'  Friedman 検定：χ2({int(r.df)}) = {fmt(r.statistic)}，p = {fmt(r.p)}，W = {fmt(r.effect)}（n = {r.n}）')
            else:
                ph = f'，Holm 補正後 p = {fmt(r.p_holm)}' if not pd.isna(r.p_holm) else ''
                lines.append(f'  Wilcoxon {r.pair}：W = {fmt(r.statistic)}，p = {fmt(r.p)}{ph}，r = {fmt(r.effect)}')
        lines.append('')
    if finals is not None and not finals.empty:
        lines.append('■ 実験全体のアンケート（finalSurvey．条件ごとの比較には含めない）')
        for _, r in finals.iterrows():
            lines.append(f'  {r.measure}（{r.survey}）：n = {r.n}，平均 {fmt(r.get("mean"))}（SD {fmt(r.get("sd"))}），中央値 {fmt(r.get("median"))}（四分位 {fmt(r.get("q1"))}〜{fmt(r.get("q3"))}）')
        lines.append('')
    if notes.items:
        lines.append('■ 警告')
        lines += [f'  - {n}' for n in notes.items]
    return '\n'.join(lines) + '\n'


CONFIG_NAME = 'アンケートの分析.json'


def load_config(path: Path, required: bool) -> dict:
    if not path.is_file():
        if required:
            raise SystemExit(f'設定の JSON がありません（{path}）')
        return {}
    try:
        cfg = json.loads(path.read_text(encoding='utf-8-sig'))
    except json.JSONDecodeError as e:
        raise SystemExit(f'{path.name} を JSON として読めません（{e}）')
    if not isinstance(cfg, dict) or not isinstance(cfg.get('groups', {}), dict) or not isinstance(cfg.get('order', []), list)             or not isinstance(cfg.get('scales', []), list):
        raise SystemExit(f'{path.name} は {{ "scales": [...], "groups": {{ 条件名: まとめる名前 }}, "order": [...] }} の形です')
    return cfg


def parse_groups(items: list[str]) -> dict[str, str]:
    groups = {}
    for it in items or []:
        if '=' not in it:
            raise SystemExit(f'--group は「条件名=まとめる名前」です（{it}）')
        k, v = it.split('=', 1)
        groups[k.strip()] = v.strip()
    return groups


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description='SUS と NASA-TLX を条件ごとに比べる')
    ap.add_argument('target', help='実験フォルダか survey.csv')
    ap.add_argument('--scales', default=None, help='分析する尺度（sus・tlx をカンマ区切り．既定は両方）')
    ap.add_argument('--group', action='append', default=[], help='条件名=まとめる名前（複数回書ける）')
    ap.add_argument('--order', default='', help='図と表の条件の順（カンマ区切り）')
    ap.add_argument('--out', default=None, help='出力フォルダ')
    ap.add_argument('--open', action='store_true', help='終わったら結果のフォルダを開く（Windows）')
    ap.add_argument('--config', default=None, help=f'設定の JSON（無ければ実験フォルダの {CONFIG_NAME}）')
    a = ap.parse_args(argv)
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(errors='replace')   # Windows のコンソール（cp932）で出せない文字があっても止めない
    cfg = load_config(Path(a.config) if a.config else Path(a.target) / CONFIG_NAME, required=bool(a.config))
    scales = [s.strip().lower() for s in a.scales.split(',') if s.strip()] if a.scales else cfg.get('scales', ['sus', 'tlx'])
    bad = [s for s in scales if s not in ('sus', 'tlx')]
    if bad or not scales:
        raise SystemExit(f'scales は sus・tlx のどちらか，または両方です（{scales}）')
    order = [s.strip() for s in re.split('[,，]', a.order) if s.strip()] or cfg.get('order') or None
    groups = {**cfg.get('groups', {}), **parse_groups(a.group)}
    out, notes = run(Path(a.target), scales, groups, order, Path(a.out) if a.out else None)
    print((out / 'report.txt').read_text(encoding='utf-8-sig'))
    print(f'結果：{out}')
    if a.open and hasattr(os, 'startfile'):
        os.startfile(out)
    return 0


if __name__ == '__main__':
    sys.exit(main())

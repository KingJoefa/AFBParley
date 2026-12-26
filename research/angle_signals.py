"""Which free stats are worth an angle? Backs docs/ANGLE_ENGINE.md.

Research only: nothing in the app, the data job or the tests runs this.

    pip install duckdb pandas numpy
    python research/angle_signals.py <cache dir>      # first run downloads about 300 MB

Seasons 2015 to 2026, regular season. Every "prior" uses only earlier weeks of the
same season. Cutoffs (top ten, bottom ten) were fixed before any result was seen.
"""
import sys
import urllib.error
import urllib.request
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd

RELEASES = 'https://github.com/nflverse/nflverse-data/releases/download'
GAMES = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv'
YEARS = range(2015, 2027)
CURRENT = 2026
SETS = {  # local prefix: (release path, first season, last season)
    'pbp': ('pbp/play_by_play', 2015, 2026),
    'sp': ('stats_player/stats_player_week', 2015, 2026),
    'ftn': ('ftn_charting/ftn_charting', 2022, 2026),
    # Published only after a season ends, so there is no 2026 file.
    'part': ('pbp_participation/pbp_participation', 2018, 2025),
}


def download(cache: Path):
    cache.mkdir(parents=True, exist_ok=True)
    wanted = [(GAMES, cache / 'games.csv')] + [
        (f'{RELEASES}/{path}_{y}.parquet', cache / f'{key}_{y}.parquet')
        for key, (path, first, last) in SETS.items() for y in range(first, last + 1)]
    for url, target in wanted:
        if target.exists():
            continue
        try:
            urllib.request.urlretrieve(url, target)
        except urllib.error.HTTPError as error:
            sys.exit(f'{url} answered {error.code}')


def show(title, frame):
    print(f'\n## {title}\n')
    print(frame.to_string() if hasattr(frame, 'to_string') else frame)


def load(cache: Path):
    con = duckdb.connect()

    def files(key):
        _, first, last = SETS[key]
        return str([str(cache / f'{key}_{y}.parquet') for y in range(first, last + 1)])

    con.execute(f"""create table g as
      with p as (select season, week, game_id, play_id, posteam off, defteam def, epa, success, qb_dropback db,
          pass_oe, sack, qb_hit, yards_gained yg, air_yards, interception, fumble_lost, down, wp, fixed_drive,
          fixed_drive_result fdr, yardline_100 yl, first_down, pass_location, passer_player_id pid,
          rusher_player_id rid, wp between .05 and .95 live
        from read_parquet({files('pbp')}, union_by_name=true)
        where (pass=1 or rush=1) and epa is not null and posteam is not null and season_type='REG'),
      f as (select nflverse_game_id game_id, nflverse_play_id play_id, is_play_action::int pa, is_motion::int mo,
          is_screen_pass::int scr, n_blitzers blz from read_parquet({files('ftn')}, union_by_name=true)),
      c as (select nflverse_game_id game_id, play_id, defense_man_zone_type mz, defense_coverage_type cov
        from read_parquet({files('part')}, union_by_name=true))
      select * from p left join f using (game_id, play_id) left join c using (game_id, play_id)""")
    players = con.execute(f"""select season, "week", team, opponent_team opp, player_id pid,
        player_display_name name, position pos, attempts att, passing_yards py, carries car, rushing_yards ry,
        targets tg, receptions rc, receiving_yards rey, receiving_tds retd, rushing_tds rtd, fantasy_points fp
      from read_parquet({files('sp')}, union_by_name=true) where season_type='REG'""").df().sort_values(['season', 'week'])
    games = con.execute(f"""select game_id, season::int season, "week"::int as "week", home_team, away_team,
        home_score::int hs, away_score::int aws, spread_line::double sl, total_line::double tl, referee
      from read_csv('{cache / 'games.csv'}', all_varchar=true, nullstr=['NA',''])
      where game_type='REG' and season::int between {YEARS[0]} and {CURRENT}""").df()
    return con, players, games


# name: (sum, count) per game, so season rates and game results come from one definition
HIGH = "cov in ('COVER_0','COVER_1','COVER_3')"
COVER = "cov in ('COVER_0','COVER_1','COVER_3','COVER_2','COVER_4','COVER_6','COVER_9','2_MAN')"
METRICS = {
    'EPA per dropback': ('sum(epa) filter(live and db=1)', 'count(*) filter(live and db=1)'),
    'EPA per rush': ('sum(epa) filter(live and db=0)', 'count(*) filter(live and db=0)'),
    'Success rate': ('sum(success) filter(live)', 'count(*) filter(live)'),
    'Pass rate over expected, neutral': ('sum(pass_oe) filter(wp between .2 and .8)', 'count(pass_oe) filter(wp between .2 and .8)'),
    'Hit-or-sack rate': ('sum((sack=1 or qb_hit=1)::int) filter(db=1)', 'count(*) filter(db=1)'),
    'Pass of 20+ yards': ('sum((yg>=20)::int) filter(db=1)', 'count(*) filter(db=1)'),
    'Run of 15+ yards': ('sum((yg>=15)::int) filter(db=0)', 'count(*) filter(db=0)'),
    'Depth of target': ('sum(air_yards) filter(db=1)', 'count(air_yards) filter(db=1)'),
    'Throws over the middle': ("sum((pass_location='middle')::int)", 'count(pass_location)'),
    'Drives ending in a TD': ("count(distinct case when fdr='Touchdown' then fixed_drive end)", 'count(distinct fixed_drive)'),
    'Red-zone drives ending in a TD': ("count(distinct case when yl<=20 and fdr='Touchdown' then fixed_drive end)", 'count(distinct case when yl<=20 then fixed_drive end)'),
    'Third/fourth-down conversion': ('sum(first_down) filter(down>=3)', 'count(*) filter(down>=3)'),
    'Turnovers per play': ('sum((interception=1 or fumble_lost=1)::int)', 'count(*)'),
    'Blitz rate [FTN]': ('sum((blz>0)::int) filter(db=1)', 'count(blz) filter(db=1)'),
    'Motion rate [FTN]': ('sum(mo)', 'count(mo)'),
    'Play-action rate [FTN]': ('sum(pa) filter(db=1)', 'count(pa) filter(db=1)'),
    'Screen rate [FTN]': ('sum(scr) filter(db=1)', 'count(scr) filter(db=1)'),
    'Man coverage rate [after season]': ("sum((mz='MAN_COVERAGE')::int)", "count(*) filter(mz in ('MAN_COVERAGE','ZONE_COVERAGE'))"),
    'One-high coverage rate [after season]': (f'sum(({HIGH})::int) filter({COVER})', f'count(*) filter({COVER})'),
}


def game_table(con):
    cols = ','.join(f'{a} a{i}, {b} b{i}' for i, (a, b) in enumerate(METRICS.values()))
    return con.execute(f'select season, week, game_id, off, def, {cols} from g group by all').df().sort_values(['season', 'week'])


def stability(gm):
    """Do weeks 1-9 look like the rest of the season, and one season like the next?"""
    rows = []
    for i, name in enumerate(METRICS):
        row = {'metric': name}
        for side in ('off', 'def'):
            d = gm[gm[f'b{i}'].fillna(0) > 0].assign(late=gm.week > 9)

            def rate(keys):
                s = d.groupby(keys)[[f'a{i}', f'b{i}']].sum()
                return (s[f'a{i}'] / s[f'b{i}']).astype(float)
            half = rate(['season', side, 'late']).unstack().dropna()
            half = half - half.groupby(level=0).transform('mean')
            year = rate(['season', side])
            year = (year - year.groupby(level=0).transform('mean')).reset_index(name='v')
            pair = year.merge(year.assign(season=year.season - 1), on=['season', side])
            row[f'{side} in-season'] = half.corr().iloc[0, 1]
            row[f'{side} next year'] = pair.v_x.corr(pair.v_y)
        rows.append(row)
    show('How repeatable is each team stat (correlation)', pd.DataFrame(rows).set_index('metric').round(2))


def matchup(gm):
    """Does the opponent's season to date move the football result, beyond the offense's own?"""
    rows = []
    for i, name in enumerate(METRICS):
        if 'after season' in name or 'Motion' in name:
            continue
        d = gm[['season', 'week', 'off', 'def', f'a{i}', f'b{i}']].copy()
        d.columns = ['season', 'week', 'off', 'def', 'a', 'b']
        d = d[d.season >= 2022] if 'FTN' in name else d
        d = d.astype({'a': float, 'b': float}).fillna(0)
        for side, col in (('off', 'o'), ('def', 'd')):
            s = d.groupby(['season', side])
            d[col] = (s.a.cumsum() - d.a) / (s.b.cumsum() - d.b).replace(0, np.nan)
        d['y'] = d.a / d.b.replace(0, np.nan)
        d = d[d.week >= 5].dropna().copy()
        z = d.copy()
        for v in ('o', 'd', 'y'):
            s = z.groupby('season')[v]
            z[v] = (z[v] - s.transform('mean')) / s.transform('std')
        fit = lambda q: np.linalg.lstsq(q[['o', 'd']].values, q.y.values, rcond=None)[0]
        own, opp = fit(z)
        signs = [fit(q)[1] > 0 for _, q in z.groupby('season')]
        cut = 22 / 32
        rank = lambda v: d.groupby(['season', 'week'])[v].rank(pct=True) > cut
        both = rank('o') & rank('d')
        above = d.y > d.groupby('season').y.transform('median')
        old = d.season <= 2024
        rows.append({'metric': name, 'own': own, 'opponent': opp, 'seasons opp > 0': f'{sum(signs)}/{len(signs)}',
                     'usual': d.y[~both].mean(), 'both top ten': d.y[both].mean(), 'fires': both.mean(),
                     'above median to 2024': above[both & old].mean(), 'base to 2024': above[old].mean(),
                     'above median 2025-26': above[both & ~old].mean(), 'base 2025-26': above[~old].mean(),
                     'n 2025-26': (both & ~old).sum()})
    show('Offense tendency against a defense that allows it, Week 5 on', pd.DataFrame(rows).set_index('metric').round(3))


def window(gm):
    """Season to date or the last six games: which one tracks the next game better?"""
    rows = []
    for i, name in enumerate(METRICS):
        if 'after season' in name:
            continue
        for side in ('off', 'def'):
            d = gm[['season', 'week', side, f'a{i}', f'b{i}']].copy()
            d.columns = ['season', 'week', 't', 'a', 'b']
            d = d[d.season >= 2022] if 'FTN' in name else d
            d = d.astype({'a': float, 'b': float}).fillna(0)
            s = d.groupby(['season', 't'])
            d['all'] = (s.a.cumsum() - d.a) / (s.b.cumsum() - d.b).replace(0, np.nan)
            last = lambda v: s[v].transform(lambda x: x.shift().rolling(6).sum())
            d['six'] = last('a') / last('b').replace(0, np.nan)
            d['y'] = d.a / d.b.replace(0, np.nan)
            d = d[d.week >= 9].dropna()
            c = d[['all', 'six', 'y']] - d.groupby('season')[['all', 'six', 'y']].transform('mean')
            rows.append((name, side, c['all'].corr(c.y), c.six.corr(c.y)))
    show('Season to date against the last six games, Week 9 on', pd.DataFrame(rows, columns=['metric', 'side', 'season', 'last six'])
         .pivot(index='metric', columns='side').round(2))


def splits(con):
    """Quarterback splits: odd weeks against even weeks, 100+ dropbacks in each."""
    tests = {
        'EPA per dropback': ('avg(epa)', 2015),
        'Hit-or-sack rate': ('avg((sack=1 or qb_hit=1)::int)', 2015),
        'Depth of target': ('avg(air_yards)', 2015),
        'Blitz minus no blitz': ('avg(epa) filter(blz>0)-avg(epa) filter(blz=0)', 2022),
        'Play action minus not': ('avg(epa) filter(pa=1)-avg(epa) filter(pa=0)', 2022),
        'Man minus zone': ("avg(epa) filter(mz='MAN_COVERAGE')-avg(epa) filter(mz='ZONE_COVERAGE')", 2018),
        'One-high minus two-high': ("avg(epa) filter(cov in ('COVER_1','COVER_3'))-avg(epa) filter(cov in ('COVER_2','COVER_4','COVER_6','2_MAN'))", 2018),
    }
    rows = []
    for name, (expr, first) in tests.items():
        d = con.execute(f"""select season, pid, week%2 odd, {expr} m from g where db=1 and pid is not null
            and season>={first} group by all having count(*)>=100""").df().pivot(index=['season', 'pid'], columns='odd', values='m').dropna()
        d = d - d.groupby(level=0).transform('mean')
        rows.append((name, len(d), d.corr().iloc[0, 1]))
    show('Quarterback splits, same season', pd.DataFrame(rows, columns=['split', 'n', 'r']).set_index('split').round(2))


def priors(players):
    p = players.copy()
    by = p.groupby(['season', 'pid'])
    p['n'] = by.cumcount()
    for v in ('att', 'py', 'car', 'ry', 'rey', 'fp'):
        p[f'p_{v}'] = (by[v].cumsum() - p[v]) / p.n.replace(0, np.nan)
    return p


def roles(players):
    p = players.copy()
    team = p.groupby(['season', 'week', 'team'])
    p['Target share'] = p.tg / team.tg.transform('sum')
    p['Carry share'] = p.car / team.car.transform('sum')
    p = p.rename(columns={'rey': 'Receiving yards', 'ry': 'Rushing yards', 'retd': 'Receiving TDs', 'rtd': 'Rushing TDs'})
    rows = []
    for v, pos in (('Target share', ('WR', 'TE')), ('Receiving yards', ('WR', 'TE')), ('Receiving TDs', ('WR', 'TE')),
                   ('Carry share', ('RB',)), ('Rushing yards', ('RB',)), ('Rushing TDs', ('RB',))):
        q = p[p.pos.isin(pos) & ((p.tg > 0) | (p.car > 0))]
        a = q.groupby(['season', 'pid', q.week % 2])[v].agg(['mean', 'count'])
        a = a[a['count'] >= 3]['mean'].unstack().dropna()
        a = a[a.mean(axis=1) > a.mean(axis=1).median()]  # regulars only
        rows.append((v, len(a), a.corr().iloc[0, 1]))
    show('Player roles, odd weeks against even weeks', pd.DataFrame(rows, columns=['stat', 'n', 'r']).set_index('stat').round(2))

    rows = []
    for (season, _), q in p.groupby(['season', 'team']):
        share = q.pivot_table(index='week', columns='pid', values='Target share')
        pos = dict(zip(q.pid, q.pos))
        for i in range(4, len(share)):
            past, now = share.iloc[:i], share.iloc[i]
            avg = past.mean()[past.notna().sum() >= 4].sort_values(ascending=False)
            if avg.empty or avg.iloc[0] < .2 or pd.isna(past.iloc[-1].get(avg.index[0])):
                continue  # only the first game after the leader was last seen
            row = {'leader absent': pd.isna(now.get(avg.index[0]))}
            for label, position, nth in (('next WR', 'WR', 0), ('second WR', 'WR', 1), ('TE', 'TE', 0), ('RB', 'RB', 0)):
                ids = [x for x in avg.index[1:] if pos.get(x) == position]
                if len(ids) > nth and pd.notna(now.get(ids[nth])):
                    row[label] = now[ids[nth]] - avg[ids[nth]]
            rows.append(row)
    show('Target share gained when the target leader is absent', pd.DataFrame(rows).groupby('leader absent').agg(['mean', 'count']).round(3))


def allowed_to_position(p):
    rows = []
    for name, pos, v in (('QB fantasy points', 'QB', 'fp'), ('RB1 rushing yards', 'RB', 'ry'),
                         ('WR1 receiving yards', 'WR', 'rey'), ('TE1 receiving yards', 'TE', 'rey')):
        q = p[(p.pos == pos) & (p.n >= 3)].sort_values(f'p_{v}', ascending=False).drop_duplicates(['season', 'week', 'team'])
        q = q.assign(r=q[v] - q[f'p_{v}']).sort_values(['season', 'week'])
        s = q.groupby(['season', 'opp']).r
        n = s.cumcount()
        q['d'] = (s.cumsum() - q.r) / n.replace(0, np.nan)
        z = q[n >= 4].dropna(subset=['d'])
        rows.append((name, len(z), np.corrcoef(z.d, z.r - z.groupby('season').r.transform('mean'))[0, 1]))
    show('"This defense gives up big days to ..." against the next game', pd.DataFrame(rows, columns=['position', 'n', 'r']).set_index('position').round(2))


def referees(games):
    g = games[games.hs.notna()].copy()
    g['over'] = np.where(g.hs + g.aws == g.tl, np.nan, (g.hs + g.aws > g.tl) * 1.)
    a = g.groupby(['season', 'referee']).over.agg(['mean', 'count'])
    a = a[a['count'] >= 8]['mean']
    a = (a - a.groupby(level=0).transform('mean')).reset_index()
    j = a.merge(a.assign(season=a.season - 1), on=['season', 'referee'])
    show('Referee over rate, one season to the next', f"n={len(j)} r={j.mean_x.corr(j.mean_y):.2f}")


def together(p, games):
    """What moves together. Each event is a player beating their own average to date, or a game result."""
    key = ['season', 'week', 'team']
    s = p[p.n >= 4]

    def top(q, by):
        return q.sort_values(by, ascending=False).groupby(key)
    qb = top(s[(s.pos == 'QB') & (s.att >= 10)], 'p_att').head(1)
    rb = top(s[(s.pos == 'RB') & (s.car > 0)], 'p_car').head(1)
    wr = top(s[(s.pos == 'WR') & (s.tg > 0)], 'p_rey')
    te = top(s[(s.pos == 'TE') & (s.tg > 0)], 'p_rey').head(1)
    beat = lambda q, v, name: q[key].assign(**{name: (q[v] > q[f'p_{v}']) * 1.})
    t = qb[key + ['opp']].assign(**{'QB yards': (qb.py > qb.p_py) * 1., 'QB attempts': (qb.att > qb.p_att) * 1.})
    for frame in (beat(rb, 'car', 'RB1 carries'), beat(rb, 'ry', 'RB1 yards'), beat(wr.nth(0), 'rey', 'WR1 yards'),
                  beat(wr.nth(1), 'rey', 'WR2 yards'), beat(te, 'rey', 'TE1 yards')):
        t = t.merge(frame, on=key, how='left')
    other = t[key + ['QB yards']].rename(columns={'team': 'opp', 'QB yards': 'Other QB yards'})
    t = t.merge(other, on=['season', 'week', 'opp'], how='left')
    g = games[games.hs.notna()]
    sides = pd.concat([g.assign(team=g.home_team, m=g.hs - g.aws), g.assign(team=g.away_team, m=g.aws - g.hs)])
    t = t.merge(sides[key + ['m', 'hs', 'aws', 'tl']], on=key)
    total = t.hs + t.aws
    t['Team wins'] = np.where(t.m == 0, np.nan, (t.m > 0) * 1.)
    t['Over'] = np.where(total == t.tl, np.nan, (total > t.tl) * 1.)
    old = t.season <= 2024
    rows = []
    for a, b in (('QB yards', 'WR1 yards'), ('QB yards', 'WR2 yards'), ('QB yards', 'TE1 yards'), ('WR1 yards', 'WR2 yards'),
                 ('QB yards', 'Other QB yards'), ('Team wins', 'RB1 carries'), ('Team wins', 'RB1 yards'),
                 ('Team wins', 'QB yards'), ('Team wins', 'QB attempts'), ('Over', 'QB yards'), ('Over', 'WR1 yards'), ('Over', 'RB1 yards')):
        row = {'pair': f'{a} + {b}'}
        for label, mask in (('to 2024', old), ('2025-26', ~old)):
            d = t[mask][[a, b]].dropna()
            row |= {f'if unrelated {label}': d[a].mean() * d[b].mean(), f'actual {label}': (d[a] * d[b]).mean(),
                    f'ratio {label}': (d[a] * d[b]).mean() / (d[a].mean() * d[b].mean()), f'n {label}': len(d)}
        rows.append(row)
    show('Pairs in the same game', pd.DataFrame(rows).set_index('pair').round(3))
    shapes = {'All games': t.m == t.m, 'Win by 14+': t.m >= 14, 'Win by 1-8': t.m.between(1, 8), 'Lose by 1-8': t.m.between(-8, -1),
              'Lose by 14+': t.m <= -14, 'Win, over': (t.m > 0) & (total > t.tl), 'Win, under': (t.m > 0) & (total < t.tl),
              'Lose, over': (t.m < 0) & (total > t.tl), 'Lose, under': (t.m < 0) & (total < t.tl)}
    cols = ['QB attempts', 'QB yards', 'RB1 carries', 'RB1 yards', 'WR1 yards', 'WR2 yards', 'TE1 yards']
    for label, mask in (('2015-26', old | ~old), ('2025-26 only', ~old)):
        show(f'Share beating their own average, by how the game ended, {label}',
             pd.DataFrame({k: t[v & mask][cols].mean().round(2).to_dict() | {'n': int((v & mask).sum())} for k, v in shapes.items()}).T)


def this_week(gm, games, week):
    """Season to date for one week's games: every pairing where both sides rank in the top ten."""
    names = [n for n in METRICS if n in ('Pass rate over expected, neutral', 'Hit-or-sack rate', 'Run of 15+ yards', 'Pass of 20+ yards',
                                         'Throws over the middle', 'Depth of target', 'Drives ending in a TD', 'Play-action rate [FTN]', 'Screen rate [FTN]')]
    d = gm[(gm.season == CURRENT) & (gm.week < week)]
    slate = games[(games.season == CURRENT) & (games.week == week)]
    rows = []
    for i, name in enumerate(METRICS):
        if name not in names and not name.startswith('Blitz'):
            continue
        rate = {}
        for side in ('off', 'def'):
            s = d.groupby(side)[[f'a{i}', f'b{i}']].sum().astype(float)
            rate[side] = s[f'a{i}'] / s[f'b{i}']
        r = {side: v.rank(ascending=False, method='min').astype(int) for side, v in rate.items()}
        for x in slate.itertuples():
            for o, dd in ((x.home_team, x.away_team), (x.away_team, x.home_team)):
                if not name.startswith('Blitz') and r['off'][o] <= 10 and r['def'][dd] <= 10:
                    rows.append((f'{x.away_team} at {x.home_team}', name, o, r['off'][o], rate['off'][o], dd, r['def'][dd], rate['def'][dd], rate['off'].mean()))
                if name.startswith('Blitz') and r['def'][dd] <= 5:
                    rows.append((f'{x.away_team} at {x.home_team}', 'Blitz rate (defense only)', o, r['off'][o], rate['off'][o], dd, r['def'][dd], rate['def'][dd], rate['off'].mean()))
    show(f'{CURRENT} Week {week}: both sides in the top ten', pd.DataFrame(rows, columns=['game', 'metric', 'offense', 'rank', 'rate', 'defense', 'rank allowed', 'rate allowed', 'league']).sort_values('game').round(3).to_string(index=False))


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    cache = Path(sys.argv[1])
    download(cache)
    con, players, games = load(cache)
    gm = game_table(con)
    stability(gm)
    matchup(gm)
    window(gm)
    splits(con)
    roles(players)
    p = priors(players)
    allowed_to_position(p)
    referees(games)
    together(p, games)
    upcoming = games[(games.season == CURRENT) & games.hs.isna()].week.min()
    this_week(gm, games, upcoming)


if __name__ == '__main__':
    main()

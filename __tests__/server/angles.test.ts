import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createElement } from 'react'
// @ts-expect-error -- the app has no @types/react-dom, and only this test needs it
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AngleList } from '@/components/OutsideAngles'
import { WeekFileSchema, type WeekGame } from '@/engine/contracts'
import sample from '@/engine/sample-week.json'
import { AngleFileSchema, AnglesResponseSchema } from '@/lib/angles'
import { loadAngles } from '@/lib/server/angles'

const HOUR = 3_600_000
const FILES = path.resolve('angles/2026-wk16')
const week = WeekFileSchema.parse(sample)

// A scheduled game with no injury report, so each test turns on only what it checks.
function gameOf(home: string): WeekGame {
  const item = structuredClone(week.games.find(entry => entry.game.home_team === home)!)
  item.game.status = 'scheduled'
  for (const side of [item.home, item.away]) {
    side.injuries = []
    side.injury_report = false
    if (side.quarterback) side.quarterback.report_status = 'none'
  }
  return item
}
const before = (item: WeekGame) => Date.parse(item.game.kickoff) - HOUR

const angle = {
  claim: 'Patrick Mahomes will see more single-high coverage.',
  type: 'opinion', mechanism: 'It changes the looks he faces.', condition: null,
  side: 'home', total: 'none', style: 'none', predicted_score: null,
  line_at_recording: { spread: null, total: null }, stats_cited: [], timestamp: null,
}
const file = {
  season: 2026, week: 16, away: 'SF', home: 'KC', show: 'Test Source', published: '2026-12-23', angles: [angle],
}

let root: string
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'angles-'))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.restoreAllMocks()
  await rm(root, { recursive: true, force: true })
})
const write = (content: unknown, name = 'a.json') =>
  writeFile(path.join(root, name), typeof content === 'string' ? content : JSON.stringify(content))
const load = (item: WeekGame, now = before(item)) => loadAngles(item, now, () => root)

describe('the committed Week 16 files', () => {
  it('are all valid and each matches a game', async () => {
    const names = await readdir(FILES)
    expect(names).toHaveLength(42)
    let count = 0
    const perGame = new Map<string, number>()
    for (const name of names) {
      const parsed = AngleFileSchema.parse(JSON.parse(await readFile(path.join(FILES, name), 'utf8')))
      const [game, source] = name.replace('2026-wk16_', '').split('_')
      expect(game).toBe(`${parsed.away}-at-${parsed.home}`)
      expect(['koalatystats.json', 'etr-establish-the-show.json', 'covers-jasonlogan.json', 'predictionnewsnetwork.json', 'dallascowboys-gutfeeling.json', 'etr-establish-the-million.json', 'etr-silva-matchups-main.json']).toContain(source)
      expect(gameOf(parsed.home).game.away_team).toBe(parsed.away)
      perGame.set(parsed.home, (perGame.get(parsed.home) ?? 0) + parsed.angles.length)
      count += parsed.angles.length
    }
    for (const [home, expected] of perGame) {
      const item = gameOf(home)
      expect(await loadAngles(item, before(item))).toHaveLength(expected)
    }
    expect(count).toBe(118)
  })
})

describe('AngleFileSchema', () => {
  it.each([
    ['an unknown team', { ...file, home: 'XYZ' }],
    ['one team twice', { ...file, home: 'SF' }],
    ['an impossible date', { ...file, published: '2026-02-31' }],
    ['a list instead of an object', [file]],
    ['no angles', { ...file, angles: [] }],
    ['a blank source', { ...file, show: '  ' }],
    ['an unknown type', { ...file, angles: [{ ...angle, type: 'fact' }] }],
    ['an unknown side', { ...file, angles: [{ ...angle, side: 'KC' }] }],
    ['a claim that is too long', { ...file, angles: [{ ...angle, claim: 'x'.repeat(5000) }] }],
    ['a missing mechanism', { ...file, angles: [{ ...angle, mechanism: undefined }] }],
  ])('rejects %s', (_name, content) => {
    expect(AngleFileSchema.safeParse(content).success).toBe(false)
  })

  it('drops unknown fields', () => {
    const parsed = AngleFileSchema.parse({ ...file, url: 'https://x.test', angles: [{ ...angle, html: '<b>' }] })
    expect(parsed).toEqual(file)
  })
})

describe('loadAngles', () => {
  it('returns display-ready opinions with source and date', async () => {
    await write({ ...file, angles: [{ ...angle, condition: 'He plays' }] })
    const angles = await load(gameOf('KC'))
    expect(angles).toEqual([{
      label: 'Opinion: Test Source, Dec 23, 2026',
      claim: angle.claim, mechanism: angle.mechanism, condition: 'He plays', injury_flag: null,
    }])
    expect(AnglesResponseSchema.parse({ angles }).angles).toEqual(angles)
  })

  it.each([
    ['another matchup', { ...file, away: 'BUF' }],
    ['the teams the other way round', { ...file, away: 'KC', home: 'SF' }],
    ['another week', { ...file, week: 15 }],
    ['another season', { ...file, season: 2025 }],
  ])('ignores a file for %s', async (_name, content) => {
    await write(content)
    expect(await load(gameOf('KC'))).toEqual([])
  })

  it('shows none for a game without a file, or a week without a folder', async () => {
    const item = gameOf('PHI')
    expect(await loadAngles(item, before(item))).toEqual([])
    expect(await loadAngles(gameOf('KC'), before(gameOf('KC')), () => path.join(root, 'none'))).toEqual([])
    expect(console.error).not.toHaveBeenCalled()
  })

  it('skips a broken file and keeps the good one', async () => {
    await write('{ not json', 'a.json')
    await write({ ...file, week: 'sixteen' }, 'b.json')
    await write(file, 'c.json')
    expect(await load(gameOf('KC'))).toHaveLength(1)
    expect(console.error).toHaveBeenCalledTimes(2)
  })

  it('drops angles at kickoff even if the week file still says scheduled', async () => {
    await write(file)
    const item = gameOf('KC')
    const kickoff = Date.parse(item.game.kickoff)
    expect(await load(item, kickoff - 1)).toHaveLength(1)
    expect(await load(item, kickoff)).toEqual([])
  })

  it.each(['live', 'final', 'postponed', 'canceled'] as const)('shows none for a %s game', async status => {
    await write(file)
    const item = gameOf('KC')
    item.game.status = status
    expect(await load(item)).toEqual([])
  })
})

describe('the injury flag', () => {
  const flag = async (item: WeekGame) => (await load(item))[0].injury_flag
  const injury = { position: 'QB', unit: 'offense', status: 'questionable', injury: null, snap_share: 1 } as const
  const WARNING = 'May be outdated: check injuries.'

  it('is off before any report is filed', async () => {
    await write(file)
    expect(await flag(gameOf('KC'))).toBeNull()
  })

  it.each(['home', 'away'] as const)('is on once the %s report is filed', async side => {
    await write(file)
    const item = gameOf('KC')
    item[side].injury_report = true
    expect(await flag(item)).toBe(WARNING)
  })

  it('names a listed player the angle mentions, and only that player', async () => {
    await write(file)
    const item = gameOf('KC')
    item.home.injury_report = true
    item.home.injuries = [{ ...injury, player: 'Patrick Mahomes' }, { ...injury, player: 'Pat Mahome' }]
    expect(await flag(item)).toBe(`${WARNING} Patrick Mahomes is now listed questionable.`)
  })

  it('uses the quarterback status even when the report is missing', async () => {
    await write(file)
    const item = gameOf('KC')
    item.home.quarterback = { ...item.home.quarterback!, name: 'Patrick Mahomes', report_status: 'out' }
    expect(await flag(item)).toBe(`${WARNING} Patrick Mahomes is now listed out.`)
  })

  it.each([
    ['Amon-Ra St. Brown', 'Amon Ra St Brown is hurt.'],
    ['Joe Milton III', 'Joe Milton starts.'],
    ["Ja'Marr Chase", 'Ja’Marr Chase is open.'],
  ])('matches %s whatever the punctuation or suffix', async (player, claim) => {
    await write({ ...file, angles: [{ ...angle, claim }] })
    const item = gameOf('KC')
    item.away.injuries = [{ ...injury, player, status: 'doubtful' }]
    expect(await flag(item)).toBe(`${WARNING} ${player} is now listed doubtful.`)
  })
})

describe('AngleList', () => {
  const shown = { label: 'Opinion: Test Source, Dec 23, 2026', claim: 'A claim.', mechanism: 'Why.', condition: null, injury_flag: null }
  const render = (angles: Parameters<typeof AngleList>[0]['angles']) => renderToStaticMarkup(createElement(AngleList, { angles }))

  it('labels every angle, with its condition and flag', () => {
    const html = render([shown, { ...shown, claim: 'Two.', condition: 'He plays', injury_flag: 'May be outdated: check injuries.' }])
    expect(html).toContain('Outside angles (opinion)')
    expect(html.match(/Opinion: Test Source, Dec 23, 2026/g)).toHaveLength(2)
    expect(html).toContain('He plays')
    expect(html).toContain('May be outdated: check injuries.')
  })

  it('renders file text as plain text', () => {
    const html = render([{ ...shown, claim: '<img src=x onerror=alert(1)> https://x.test' }])
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<a ')
  })

  it('renders nothing without angles', () => {
    expect(render([])).toBe('')
  })
})

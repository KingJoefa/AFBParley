'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import GameSheet, { type Picks } from '@/components/GameSheet'
import { ageText, day, nickname, spreadText, stamp, statusText } from '@/components/format'
import { LENS_LABELS, WeekResponseSchema, type LensId, type WeekGame, type WeekResponse } from '@/engine/contracts'
import { standouts } from '@/engine/standouts'
import { TEAM_COLORS } from '@/lib/nfl/colors'

function useHash(): string {
  const [hash, setHash] = useState('')
  useEffect(() => {
    // Game ids need no decoding, and a broken escape in a hand-typed link must not crash the page.
    const read = () => setHash(window.location.hash.slice(1))
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  return hash
}

function GameLink({ item, found, active }: { item: WeekGame; found: LensId[]; active: boolean }) {
  const { game } = item
  return (
    <a href={`#${game.game_id}`} aria-current={active ? 'true' : undefined} className="game-link">
      <span className="flex w-1.5 shrink-0 flex-col self-stretch" aria-hidden>
        <span className="flex-1" style={{ background: TEAM_COLORS[game.away_team] }} />
        <span className="flex-1" style={{ background: TEAM_COLORS[game.home_team] }} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-lg font-semibold leading-tight">
          {nickname(game.away_team)} {game.neutral_site ? 'vs' : 'at'} {nickname(game.home_team)}
        </span>
        <span className="block text-sm text-soft">
          {statusText(item)}
          {item.line && <span className="tabular-nums">, {spreadText(item)}, total {item.line.total}</span>}
        </span>
        {found.length > 0 && (
          <span className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1 text-sm font-medium">
            <span className="sr-only">Stands out:</span>
            {found.map(id => <mark key={id}>{LENS_LABELS[id]}</mark>)}
          </span>
        )}
      </span>
    </a>
  )
}

function Sources({ data }: { data: WeekResponse }) {
  return (
    <footer className="mt-10 border-t border-rule pt-5 text-sm text-soft">
      <h2 className="font-display text-base font-semibold text-ink">Where the numbers come from</h2>
      <ul className="mt-2 grid gap-x-8 gap-y-1 sm:grid-cols-2">
        {data.week.sources.map(source => (
          <li key={source.id}>
            <a className="underline underline-offset-2 hover:text-ink" href={source.url}>{source.name}</a>
            {`: ${source.covers}`}
            {source.state !== 'ok' && <strong className="text-warn">{source.state === 'stale' ? ' (out of date)' : ' (unavailable)'}</strong>}
          </li>
        ))}
        <li>
          <a className="underline underline-offset-2 hover:text-ink" href="https://www.weather.gov/documentation/services-web-api">National Weather Service</a>
          : kickoff forecasts, checked hourly
        </li>
      </ul>
      <p className="mt-3 max-w-prose">
        A free project for friends and family. It describes matchups and tells stories. It does not
        predict results or recommend bets.
      </p>
    </footer>
  )
}

export default function Swantail() {
  const [data, setData] = useState<WeekResponse | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const hash = useHash()

  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    fetch('/api/week', { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('week')
        setData(WeekResponseSchema.parse(await response.json()))
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [attempt])

  const days = useMemo(() => {
    const groups = new Map<string, WeekGame[]>()
    // Games still to be played come first.
    const finished = (item: WeekGame) => Number(item.game.status === 'final')
    for (const item of [...(data?.week.games ?? [])].sort((a, b) => finished(a) - finished(b))) {
      const key = day(item.game.kickoff)
      groups.set(key, [...(groups.get(key) ?? []), item])
    }
    return [...groups]
  }, [data])

  const found = useMemo(
    () => new Map((data?.week.games ?? []).map(item => [item.game.game_id, standouts(item)])),
    [data],
  )

  const games = data?.week.games ?? []
  const chosen = games.find(item => item.game.game_id === hash) ?? null
  // On a wide screen the sheet is always open, starting with the next game to be played.
  const shown = chosen ?? games.find(item => item.game.status === 'scheduled') ?? games[0] ?? null

  // Choices for each game, kept while the reader looks at others.
  const picks = useRef(new Map<string, Picks>())

  // On a phone the sheet replaces the list, so start at its top. The browser restores the list's place on Back.
  const sheet = useRef<HTMLElement>(null)
  const chosenId = chosen?.game.game_id
  useEffect(() => {
    if (!chosenId || window.matchMedia('(min-width: 1024px)').matches) return
    window.scrollTo(0, 0)
    sheet.current?.focus({ preventScroll: true })
  }, [chosenId])

  // Names the game in the tab, the history and a bookmark.
  const title = chosen && `${nickname(chosen.game.away_team)} ${chosen.game.neutral_site ? 'vs' : 'at'} ${nickname(chosen.game.home_team)} | Swantail`
  useEffect(() => {
    if (!title) return
    const usual = document.title
    document.title = title
    return () => { document.title = usual }
  }, [title])

  return (
    <div className="mx-auto max-w-6xl px-4 pb-12 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 border-b-4 border-ink pb-3 pt-6">
        <div>
          <h1 className="font-display text-4xl font-bold leading-none tracking-tight">Swantail</h1>
          <p className="mt-2">
            See what stands out in every NFL game this week.
            {data && (data.scripts
              ? ' Then pick an ending to see what usually comes with it, and get a written script of how it could happen.'
              : ' Then pick an ending to see what usually comes with it.')}
          </p>
        </div>
        {data && (
          <p className="text-sm text-soft">
            <span className="font-semibold text-ink">{data.week.round}</span>, updated {stamp(data.week.generated_at)}
          </p>
        )}
      </header>

      {data?.stale && (
        <p role="status" className="mt-4 border-l-4 border-warn bg-white px-4 py-3">
          This data is {ageText(data.age_hours).replace(' ago', '')} old. Starters, injuries and lines may have changed since.
        </p>
      )}

      {!data && !failed && <p role="status" className="py-16 text-soft">Loading this week’s games…</p>}
      {failed && !data && (
        <div role="alert" className="py-16">
          <p className="text-lg">This week’s games did not load.</p>
          <button type="button" className="button mt-4" onClick={() => setAttempt(count => count + 1)}>Try again</button>
        </div>
      )}

      {data && (
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[19rem_minmax(0,1fr)]">
          <nav aria-label="Games" className={chosen ? 'hidden lg:block' : ''}>
            <p className="mb-4 text-sm text-soft">
              <mark className="text-ink">Highlighted</mark> is what stands out in a game. Weather is checked when you open it.
            </p>
            {days.map(([label, items]) => (
              <section key={label} className="mb-5">
                <h2 className="mb-1 text-sm font-semibold text-soft">{label}</h2>
                <ul className="divide-y divide-rule border-y border-rule bg-white">
                  {items.map(item => (
                    <li key={item.game.game_id}>
                      <GameLink item={item} found={found.get(item.game.game_id) ?? []} active={item === shown} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </nav>
          <main ref={sheet} tabIndex={-1} className={`outline-none ${chosen ? '' : 'hidden lg:block'}`}>
            {shown && (
              <GameSheet
                key={shown.game.game_id}
                item={shown}
                scripts={data.scripts}
                saved={picks.current.get(shown.game.game_id)}
                onChange={next => picks.current.set(shown.game.game_id, next)}
              />
            )}
          </main>
        </div>
      )}
      {data && <Sources data={data} />}
    </div>
  )
}

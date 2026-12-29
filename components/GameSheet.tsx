'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import FitCheck from '@/components/FitCheck'
import OutsideAngles from '@/components/OutsideAngles'
import Ripples from '@/components/Ripples'
import { city, day, kickoffTime, nickname, outcomeText, spreadText, stamp, statusText } from '@/components/format'
import {
  GameResponseSchema,
  LENS_IDS,
  LENS_LABELS,
  OUTCOME_GROUP,
  OUTCOME_IDS,
  ScriptResponseSchema,
  type Fact,
  type Finding,
  type LensId,
  type OutcomeId,
  type ScriptResponse,
  type Side,
  type WeekGame,
} from '@/engine/contracts'
import type { Idea } from '@/engine/fit'
import { quarterbackNotes } from '@/engine/lenses/shared'
import { chosenLenses, sheetOrder, weekFindings, type LensChoices } from '@/engine/standouts'
import { TEAM_COLORS } from '@/lib/nfl/colors'
import type { TeamCode } from '@/lib/nfl/teams'

function TeamHeading({ team, side }: { team: TeamCode; side: Side }) {
  const quarterback = side.quarterback
  const doubt = quarterback && quarterback.report_status !== 'none'
  return (
    <div className="border-t-[6px] pt-3" style={{ borderColor: TEAM_COLORS[team] }}>
      <p className="text-sm text-soft">{city(team)}</p>
      <h2 className="font-display text-3xl font-bold leading-none sm:text-5xl">{nickname(team)}</h2>
      <p className="mt-2 text-sm">
        {quarterback ? quarterback.name : 'Quarterback not listed'}
        {doubt && <strong className="block text-warn sm:inline sm:before:content-['_']">Listed {quarterback.report_status}</strong>}
      </p>
    </div>
  )
}

function Numbers({ facts }: { facts: Fact[] }) {
  return (
    <dl className="mt-1 divide-y divide-rule border-y border-rule">
      {facts.map(fact => (
        <div key={fact.id} className="flex justify-between gap-4 py-1.5">
          <dt className="text-soft">{fact.label}</dt>
          <dd className="text-right font-medium tabular-nums">
            {fact.text}{fact.value && <span className="font-normal text-soft">, {fact.value}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

// Also used for Injuries, without the highlight: who is out should never need a tap.
function OpenRow({ finding }: { finding: Finding }) {
  const label = LENS_LABELS[finding.lens_id]
  return (
    <li className="grid gap-x-5 gap-y-2 px-4 py-4 sm:grid-cols-[7rem_minmax(0,1fr)] sm:px-5">
      <h4 className="font-display text-lg font-semibold leading-tight">{label}</h4>
      <div className="min-w-0">
        <p className="font-medium">{finding.state === 'material' ? <mark>{finding.headline}</mark> : finding.headline}</p>
        <p className="mt-1 max-w-prose text-[0.95rem] text-soft">{finding.detail}</p>
        {finding.caveats.map(caveat => (
          <p key={caveat} className="mt-1 max-w-prose text-[0.95rem]">{caveat}</p>
        ))}
        {finding.track_record && (
          <p className="mt-1 max-w-prose text-[0.95rem] text-soft"><strong className="font-semibold">Track record:</strong> {finding.track_record}</p>
        )}
        {finding.facts.length > 0 && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer py-1 text-soft underline underline-offset-2 hover:text-ink">The numbers</summary>
            <Numbers facts={finding.facts} />
          </details>
        )}
      </div>
    </li>
  )
}

// One line until opened. A caveat stays in view, because the line above it may be an estimate.
function QuietRow({ finding }: { finding: Finding }) {
  const label = LENS_LABELS[finding.lens_id]
  return (
    <li className="px-4 py-1 sm:px-5">
      <details>
        <summary className="min-h-[2.75rem] cursor-pointer py-2.5 text-[0.95rem] text-soft hover:text-ink">
          <h4 className="inline font-semibold text-ink">{label}</h4> {finding.headline}
        </summary>
        <div className="pb-3 text-sm">
          <p className="mb-2 max-w-prose text-[0.95rem] text-soft">{finding.detail}</p>
          {finding.facts.length > 0 && <Numbers facts={finding.facts} />}
        </div>
      </details>
      {finding.caveats.map(caveat => (
        <p key={caveat} className="mb-2 max-w-prose text-sm">{caveat}</p>
      ))}
    </li>
  )
}

// Marks the sourced values inside the finished text.
function Marked({ text, facts }: { text: string; facts: Fact[] }) {
  const values = [...new Set(facts.map(fact => fact.text))].sort((a, b) => b.length - a.length)
  if (!values.length) return <>{text}</>
  const pattern = new RegExp(`(${values.map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`)
  return <>{text.split(pattern).map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part))}</>
}

function StoryView({ result }: { result: ScriptResponse }) {
  if (!result.story) {
    return <p role="status" className="border-l-4 border-ink bg-white px-4 py-3">{result.no_story?.message}</p>
  }
  const { story } = result
  const cited = result.findings.flatMap(finding => finding.facts).filter(fact => story.fact_ids.includes(fact.id))
  return (
    <article className="bg-white px-4 py-6 sm:px-8 sm:py-8">
      <h3 className="font-display text-3xl font-bold leading-tight">{story.title}</h3>
      <p className="mt-3 max-w-prose text-lg leading-relaxed"><Marked text={story.summary} facts={cited} /></p>
      <ol className="mt-6 max-w-prose list-decimal space-y-3 pl-5 marker:font-display marker:font-semibold">
        {story.steps.map((step, index) => (
          <li key={index} className="pl-1 leading-relaxed"><Marked text={step.text} facts={cited} /></li>
        ))}
      </ol>
      {story.breaks_if.length > 0 && (
        <>
          <h4 className="mt-6 font-display text-lg font-semibold">What would break this script</h4>
          <ul className="mt-2 max-w-prose list-disc space-y-1 pl-5">
            {story.breaks_if.map((text, index) => <li key={index} className="pl-1"><Marked text={text} facts={cited} /></li>)}
          </ul>
        </>
      )}
      <p className="mt-6 text-sm text-soft">
        Written by AI from the findings above. Highlighted values come from the data. The story around them is one way
        the game could go, not a prediction.
      </p>
    </article>
  )
}

// The server gives up after 60 seconds. This covers a connection that drops without saying so.
const SCRIPT_TIMEOUT_MS = 70_000

// The server cannot say which step it is on, so this says what happens and how long it has been.
function Writing({ onCancel }: { onCancel: () => void }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="border-l-4 border-ink bg-white px-4 py-3">
      <p className="font-medium">
        Writing your script<span className="tabular-nums" aria-hidden>, {seconds} {seconds === 1 ? 'second' : 'seconds'} so far</span>
      </p>
      <p className="mt-1 max-w-prose text-[0.95rem] text-soft">
        AI writes a draft, then we check its facts against the findings. If the draft fails, it gets one more try. This
        can take up to a minute. Changing a choice above or leaving this game stops it.
      </p>
      <button type="button" className="min-h-[2.75rem] font-semibold underline underline-offset-4" onClick={onCancel}>Cancel</button>
    </div>
  )
}

// One question per group, because only one answer in each can be picked.
const ENDING_QUESTIONS: [group: (typeof OUTCOME_GROUP)[OutcomeId], question: string][] = [
  ['winner', 'Who wins'],
  ['margin', 'How close'],
  ['spread', 'Who covers'],
  ['total', 'Total points'],
]

export type Picks = { lenses: LensChoices; outcomes: OutcomeId[]; ideas: Idea[]; result: ScriptResponse | null }

export default function GameSheet({ item, scripts, saved, onChange }: {
  item: WeekGame
  scripts: boolean
  saved: Picks | undefined
  onChange: (picks: Picks) => void
}) {
  const { game, line } = item
  // Everything but the weather is worked out here at once. The server's answer then
  // replaces it: the same findings, plus the forecast.
  const instant = useMemo(() => weekFindings(item), [item])
  const [loaded, setLoaded] = useState<Finding[] | null>(null)
  const findings = loaded ?? instant
  const [failed, setFailed] = useState(false)
  const [choices, setChoices] = useState<LensChoices>(saved?.lenses ?? {})
  const lenses = chosenLenses(findings, choices)
  const [outcomes, setOutcomes] = useState<OutcomeId[]>(saved?.outcomes ?? [])
  const [ideas, setIdeas] = useState<Idea[]>(saved?.ideas ?? [])
  const [result, setResult] = useState<ScriptResponse | null>(saved?.result ?? null)
  const [writing, setWriting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const keep = useRef(onChange)
  useEffect(() => { keep.current = onChange })
  useEffect(() => { keep.current({ lenses: choices, outcomes, ideas, result }) }, [choices, outcomes, ideas, result])

  const load = useCallback(async (signal?: AbortSignal) => {
    setFailed(false)
    try {
      const response = await fetch(`/api/game?id=${encodeURIComponent(game.game_id)}`, { signal })
      if (!response.ok) throw new Error('game')
      setLoaded(GameResponseSchema.parse(await response.json()).findings)
    } catch {
      if (!signal?.aborted) setFailed(true)
    }
  }, [game.game_id])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  // A script for choices the reader has since changed must never appear.
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const discard = () => {
    request.current?.abort()
    request.current = null
    setWriting(false)
    setError(null)
    setResult(null)
  }

  const toggleLens = (id: LensId) => {
    discard()
    setChoices(current => ({ ...current, [id]: !lenses.includes(id) }))
  }
  const toggleOutcome = (id: OutcomeId) => {
    discard()
    setOutcomes(current => (current.includes(id)
      ? current.filter(outcome => outcome !== id)
      : [...current.filter(outcome => OUTCOME_GROUP[outcome] !== OUTCOME_GROUP[id]), id]))
  }

  const write = async () => {
    discard()
    const controller = new AbortController()
    request.current = controller
    setWriting(true)
    // Settle every tick, so a forecast that arrives later cannot change what this script was asked for.
    setChoices(Object.fromEntries(LENS_IDS.map(id => [id, lenses.includes(id)])))
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, SCRIPT_TIMEOUT_MS)
    const dropped = () => controller.signal.aborted && !timedOut
    try {
      const response = await fetch('/api/script', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game_id: game.game_id, lens_ids: lenses, outcome_ids: outcomes }),
      })
      if (!response.ok) throw new Error('script')
      const next = ScriptResponseSchema.parse(await response.json())
      if (!dropped()) setResult(next)
    } catch {
      if (!dropped()) setError('The script did not load. Check your connection and try again.')
    } finally {
      clearTimeout(timer)
      if (!dropped()) setWriting(false)
    }
  }

  const writeButton = useRef<HTMLButtonElement>(null)
  const cancel = () => {
    discard()
    // The Cancel button is about to go, so hand the keyboard back once this one can take it.
    requestAnimationFrame(() => writeButton.current?.focus())
  }

  const questions = ENDING_QUESTIONS.filter(([group]) => line || !['spread', 'total'].includes(group))

  const { material, quiet, missing } = sheetOrder(findings)
  // The Injuries line below says this too, and says when to expect them.
  const notes = [...quarterbackNotes(item), ...item.notes.filter(note => !note.includes('filed injury statuses'))]
  const section = useRef<HTMLElement>(null)
  const tick = ({ lens_id: id, state }: Finding) => (
    <label key={id} className="flex min-h-[2.75rem] cursor-pointer items-center gap-2">
      <input type="checkbox" className="check shrink-0" checked={lenses.includes(id)} onChange={() => toggleLens(id)} />
      {state === 'material' ? <mark>{LENS_LABELS[id]}</mark> : LENS_LABELS[id]}
    </label>
  )

  return (
    <div>
      <div className="sticky top-0 z-10 -mx-4 mb-4 flex items-center justify-between border-b border-rule bg-field px-4 sm:-mx-6 sm:px-6 lg:hidden">
        <a href="#" className="flex min-h-[2.75rem] items-center font-semibold underline underline-offset-4">All games</a>
        <button
          type="button"
          className="min-h-[2.75rem] font-semibold underline underline-offset-4"
          onClick={() => section.current?.scrollIntoView()}
        >
          Pick an ending
        </button>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <TeamHeading team={game.away_team} side={item.away} />
        <TeamHeading team={game.home_team} side={item.home} />
      </div>
      <p className="mt-4 text-soft">
        {day(game.kickoff)}, {kickoffTime(item)}{game.venue && `, ${game.venue}`}{game.neutral_site && ' (neutral site)'}
        {['postponed', 'canceled'].includes(game.status) && <strong className="text-warn"> {statusText(item)}</strong>}
      </p>
      {line ? (
        <p className="mt-1">
          <strong className="font-semibold">{spreadText(item)}, total {line.total}</strong>
          <span className="text-sm text-soft"> {game.status === 'scheduled' ? 'latest line from' : 'from'} {line.source}, read {stamp(line.as_of)}</span>
        </p>
      ) : <p className="mt-1 text-soft">No spread or total yet.</p>}
      {notes.length > 0 && (
        <ul className="mt-3 max-w-prose space-y-0.5 text-sm text-soft">
          {notes.map(note => <li key={note}>{note}</li>)}
        </ul>
      )}

      <section className="mt-7" aria-labelledby="findings">
        <h3 id="findings" className="font-display text-2xl font-bold">What stands out</h3>
        <p className="mb-3 mt-1 text-sm text-soft">Highlighted findings are unusual for this season. Open any other line for the detail.</p>
        <ul className="divide-y divide-rule bg-white">
          {!material.length && (
            <li className="px-4 py-4 font-medium sm:px-5">
              {loaded || failed ? 'Nothing we checked stands out in this game.' : 'Nothing stands out so far.'}
            </li>
          )}
          {material.map(finding => <OpenRow key={finding.lens_id} finding={finding} />)}
          {!loaded && (
            <li className="flex min-h-[3.25rem] flex-wrap items-center gap-x-4 px-4 py-1 text-[0.95rem] text-soft sm:px-5">
              <p role={failed ? 'alert' : 'status'}>
                <strong className="font-semibold text-ink">{LENS_LABELS.weather}</strong>{' '}
                {failed ? 'The forecast did not load.' : 'Checking the forecast…'}
              </p>
              {failed && (
                <button type="button" className="min-h-[2.75rem] font-semibold text-ink underline underline-offset-4" onClick={() => void load()}>
                  Try again
                </button>
              )}
            </li>
          )}
          {quiet.map(finding => (finding.lens_id === 'injuries'
            ? <OpenRow key={finding.lens_id} finding={finding} />
            : <QuietRow key={finding.lens_id} finding={finding} />))}
          {missing.length > 0 && (
            <li className="space-y-1 px-4 py-4 text-[0.95rem] text-soft sm:px-5">
              {missing.map(finding => (
                <p key={finding.lens_id}><strong className="font-semibold">{LENS_LABELS[finding.lens_id]}:</strong> {finding.detail}</p>
              ))}
            </li>
          )}
        </ul>
      </section>

      <section ref={section} className="mt-8 scroll-mt-16" aria-labelledby="script">
        <h3 id="script" className="font-display text-2xl font-bold">Pick an ending</h3>
        <fieldset className="mt-1">
          <legend className="text-sm text-soft">Choose how the game ends to see what usually comes with it, or leave it open.</legend>
          <div className="mt-3 grid max-w-3xl gap-x-6 gap-y-3 sm:grid-cols-2">
            {questions.map(([group, question]) => (
              <div key={group} role="group" aria-labelledby={`ending-${group}`}>
                <p id={`ending-${group}`} className="mb-1 text-sm font-semibold">{question}</p>
                <div className="grid grid-cols-2 gap-2">
                  {OUTCOME_IDS.filter(id => OUTCOME_GROUP[id] === group).map(id => (
                    <button key={id} type="button" className="chip" aria-pressed={outcomes.includes(id)} onClick={() => toggleOutcome(id)}>
                      {outcomeText(id, item)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
        <Ripples item={item} outcomes={outcomes} />
        {scripts ? (
          <>
            <fieldset className="mt-6">
              <legend className="text-sm font-semibold">Build the script from</legend>
              <div className="mt-1 grid max-w-3xl grid-cols-2 gap-x-4 sm:grid-cols-3">
                {material.map(tick)}
                {!loaded && !failed && (
                  <label className="flex min-h-[2.75rem] items-center gap-2 text-soft">
                    <input type="checkbox" className="check" disabled />
                    {LENS_LABELS.weather}, checking…
                  </label>
                )}
                {quiet.map(tick)}
              </div>
            </fieldset>
            <button ref={writeButton} type="button" className="button mt-4" disabled={writing || !lenses.length} onClick={() => void write()}>
              {writing ? 'Writing the script…' : 'Write the script'}
            </button>
            {!lenses.length && <p className="mt-2 text-sm text-soft">Tick at least one finding.</p>}
            <div className="mt-6" aria-live="polite">
              {writing && <Writing onCancel={cancel} />}
              {error && <p className="border-l-4 border-warn bg-white px-4 py-3">{error}</p>}
              {result && <StoryView result={result} />}
            </div>
          </>
        ) : (
          <p className="mt-6 border-l-4 border-rule pl-4 text-soft">
            Written scripts are not switched on yet. When they are, you will get a story built from these findings here.
          </p>
        )}
      </section>

      <FitCheck
        item={item}
        ideas={ideas}
        outcomes={outcomes}
        onToggle={idea => setIdeas(current => (current.includes(idea) ? current.filter(other => other !== idea) : [...current, idea]))}
      />

      <OutsideAngles gameId={game.game_id} kickoff={game.kickoff} />
    </div>
  )
}

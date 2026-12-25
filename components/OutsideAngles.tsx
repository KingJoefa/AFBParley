'use client'

import { useEffect, useState } from 'react'
import { AnglesResponseSchema, type Angle } from '@/lib/angles'

export function AngleList({ angles }: { angles: Angle[] }) {
  if (!angles.length) return null
  return (
    <section className="mt-8" aria-labelledby="angles">
      <h3 id="angles" className="font-display text-2xl font-bold">Outside angles (opinion)</h3>
      <p className="mb-3 mt-1 text-sm text-soft">
        What other people are saying. We have not checked it, and it is not used in the findings or the script.
      </p>
      <ul className="divide-y divide-rule border-y border-rule">
        {angles.map((angle, index) => (
          <li key={index} className="py-4">
            <p className="text-sm text-soft">{angle.label}</p>
            <p className="mt-1 max-w-prose">{angle.claim}</p>
            <p className="mt-1 max-w-prose text-[0.95rem] text-soft">{angle.mechanism}</p>
            {angle.condition && <p className="mt-1 max-w-prose text-[0.95rem]"><strong className="font-semibold">Applies if:</strong> {angle.condition}</p>}
            {angle.injury_flag && <p className="mt-1 max-w-prose text-[0.95rem] font-semibold text-warn">{angle.injury_flag}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}

// An extra: if it cannot load, the section is simply absent.
export default function OutsideAngles({ gameId, kickoff }: { gameId: string; kickoff: string }) {
  const [angles, setAngles] = useState<Angle[]>([])
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/angles?id=${encodeURIComponent(gameId)}`, { signal: controller.signal })
      .then(async response => {
        if (response.ok) setAngles(AnglesResponseSchema.parse(await response.json()).angles)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [gameId])

  // The server drops angles at kickoff. This covers a page left open.
  useEffect(() => {
    if (!angles.length) return
    const timer = setTimeout(() => setAngles([]), Math.max(0, Date.parse(kickoff) - Date.now()))
    return () => clearTimeout(timer)
  }, [angles, kickoff])

  return <AngleList angles={angles} />
}

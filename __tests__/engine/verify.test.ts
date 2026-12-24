import { describe, expect, it } from 'vitest'
import { BAD, GOOD, caseInput } from '@/engine/evals/cases'
import { buildRetryMessage, verifyDraft } from '@/engine/verify'

describe('verifyDraft on the labelled set', () => {
  it('has enough cases to mean something', () => {
    expect(GOOD.length).toBeGreaterThanOrEqual(20)
    expect(BAD.length).toBeGreaterThanOrEqual(40)
  })

  it.each(GOOD.map(entry => [entry.name, entry] as const))('accepts: %s', (_, entry) => {
    expect(verifyDraft(entry.draft, caseInput(entry))).toEqual({ ok: true })
  })

  it.each(BAD.map(entry => [`${entry.category}: ${entry.name}`, entry] as const))('rejects %s', (_, entry) => {
    const verdict = verifyDraft(entry.draft, caseInput(entry))
    expect(verdict.ok).toBe(false)
    if (!verdict.ok) expect(verdict.problems.join('\n')).toMatch(entry.because)
  })
})

describe('buildRetryMessage', () => {
  it('lists the problems and caps their number', () => {
    const message = buildRetryMessage(Array.from({ length: 30 }, (_, index) => `problem ${index}`))
    expect(message).toContain('- problem 0')
    expect(message).not.toContain('- problem 10')
  })
})

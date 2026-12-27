// Prints the scripts from compare-writers under random numbers, so they can be judged
// without knowing the writer. The key to the numbers comes last, in base64.
import { readFileSync, readdirSync } from 'node:fs'

const folder = `${process.argv[2]}/out`
const all = readdirSync(folder).map(name => JSON.parse(readFileSync(`${folder}/${name}`, 'utf8')))
const shuffled = all.map(item => [Math.random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item)
const ordered = shuffled.sort((a, b) => a.matchup.localeCompare(b.matchup)) // by game, random within one
console.log('BLIND-START')
ordered.forEach(({ matchup, outcomeIds, story }, index) => {
  const text = story ? { title: story.title, summary: story.summary, steps: story.steps, breaks_if: story.breaks_if } : null
  console.log(`BLIND ${JSON.stringify({ n: index + 1, matchup, outcomeIds, story: text })}`)
})
console.log('BLIND-END')
const key = ordered.map(({ story, matchup, outcomeIds, ...rest }, index) => ({ n: index + 1, matchup, wrote: Boolean(story), ...rest }))
console.log(`KEY ${Buffer.from(JSON.stringify(key)).toString('base64')}`)

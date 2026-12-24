---
name: verify
description: Use before calling any Swantail change done, or to check that a fresh local or cloud checkout works. Runs the tests, types, build and an end-to-end check of the built app.
---

# Verify Swantail

1. Install if needed: `npm ci`
2. Run the tests and types: `npm run test:run` and `npm run type-check`
3. Build: `npm run build`
4. Start the built app on a free port with scripts off, so nothing is spent on the model:
   `SWANTAIL_MONTHLY_BUDGET_USD=0 npx next start -p 3187`
5. In another shell: `npm run smoke -- http://localhost:3187`. This also covers the failure cases: an unknown game, a malformed body and an oversized body must be refused.
6. For a screen change, open the page, pick a game, and look at it at phone and desktop widths.
7. Stop the server you started.

Report the output of each step. A failed step means the work is not done.

## What this does not check

- Written scripts. They need `ANTHROPIC_API_KEY` and cost money, so ask first.
- Whether a story's reasoning is sound. The checker only covers facts; read the story.
- The live site. After a merge, the "Production smoke test" workflow does that.
- The data job, if `Current week` says `bundled`: the app could not reach the published file.

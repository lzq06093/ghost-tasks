# Ghost Tasks - Roadmap Steering

## Purpose
- Entry for the Kiroween 2026 hackathon
- Judging, 20% each: potential impact, implementation (how well Kiro is used), design, creativity, presentation
- Kiro features to show over the project: specs for every backlog item, steering, at least one agent hook, MCP if a natural use appears
- Propose a hook or MCP use when it would really help
- Never add one just for show

## Dates
- Feature freeze: 2026-11-28
  - After that only bug fixes, docs and the demo video
- Submission target: 2026-12-03
- Hard deadline: 2026-12-04 14:00 Pacific time
- Deployed app stays reachable, free and without limits, until 2027-01-29

## Backlog
Developer tracks status outside the repo.

### P0 - must ship, in this order
- GT-03 Domain core and property tests. Done.
- GT-04 Local storage
  - Load and save under "ghost-tasks:v1", validation, backup of unreadable data
  - Tests: normal data, no data, corrupt data, wrong schema version
- GT-05 State and clock
  - One reducer plus Context
  - useClock ticks once a minute and accepts fake time
  - Settle energy once on start; save after every change
  - Every now and dueAt passed to the domain carries the user's local UTC offset (e.g. +09:00), never the "Z" from toISOString()
  - Hidden debug control moves time forward for demos; documented in README
- GT-06 Task list and forms
  - Create, edit, delete with confirmation, complete
  - List sorted by due time; empty state; validation messages
  - Due time in the past allowed, so demos can create a ghost at once
- GT-07 Graveyard and ghosts
  - One ghost per overdue task, appearing without a page reload; three tiers
  - Completing a task plays the dissolve and removes the ghost
  - Stays smooth with more than 12 ghosts
- GT-08 Soul Energy and streak display
  - Meter, streak badge, scene brightness follows energy
  - Visible feedback when energy changes
- GT-09 Mobile and accessibility
  - Everything works at 360 px width and with the keyboard only
  - prefers-reduced-motion, contrast, a Lighthouse accessibility run
  - Storage notices: show a one-line notice when loading reports 'recovered' (name the backup key) or 'unavailable', and when a save fails; without it, data loss looks silent to the user
- GT-10 Visual polish
  - Fonts, colours, fog, transitions, first-run hint, empty-state art
  - Stops on 2026-11-28 whatever its state
- GT-11 Deployment: GitHub Actions builds and publishes to GitHub Pages
- GT-12 README and submission
  - English README; MIT licence visible in the GitHub About box
  - How Kiro was used; submission text
  - Demo video plan (under 3 minutes)

### P1 - in this order
Only after the developer has verified every P0 item, and before 2026-11-28.
- Ghost bestiary, completion history view, progress per subject
- Daily challenge, sound effects (off by default)

### Never
- See "Never add" in product.md

## Cutting scope
When time runs short, cut in this order:
1. All P1
2. First-run hint and empty-state art
3. Three ghost tiers down to one
4. Streak (keep Soul Energy)

Never cut:
- Task add, edit, delete and complete
- Ghosts that appear when overdue and leave when completed
- Saved data, working on a phone, deployment, the .kiro folder

## Decision rights
### Kiro decides
- Records each decision in the spec as "D<n>: decision, reason"
- Module and file layout inside a layer, internal names, type shapes no approved spec fixes
- Result and error types, test organisation, extra properties beyond the required ones
- Component structure and techniques within ui-style.md
- Edge-case behaviour the brief leaves open
- Brief marks something as a suggestion: Kiro may choose differently and records why
- Lists decisions a reviewer should check under "Notes for review"

### Ask the developer first
- Any new dependency (see tech.md)
- Changing behaviour approved in an earlier spec
  - Includes domain rules and numbers such as +10, +4, -5 and 70
- Changing acceptance criteria, scope or the cut order
- Anything judges will see that departs from product.md or ui-style.md
- Anything that sends data off the device

### Developer only
- git push, making the repository public, deploying, submitting
- Approving each spec document, creating accounts, paid services

## Working agreement
- Every backlog item starts as a spec: requirements, design, tasks; stop after each document for review
- Checkpoints run before the commit
- Each item ends with one local commit "GT-xx: <summary>"; never push
- Show real command output; never report a check as passed without running it

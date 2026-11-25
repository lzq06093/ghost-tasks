# Ghost Tasks

A Halloween study task tracker: tasks you miss turn into cute ghosts, and finishing them sets the ghosts free.

**Live app:** https://lzq06093.github.io/ghost-tasks/

Built for the Kiroween 2026 hackathon.

## Try it in a minute

1. Open the live app and press the round **+** button. Add a task due in a couple of hours. Fog gathers over the graveyard, because a task is now due within a day.
2. Add `?debug=1` to the URL (or press Alt+Shift+T) and press **+1 day**. The task is now overdue and turns into a ghost.
3. Complete the task in the list. The ghost dissolves and Soul Energy goes up by 4, the reward for a late completion.
4. Press **Back to real time** in the panel. The app returns to your saved tasks, so the task is open again: changes made in demo time aren't saved.

## How it works

- **Tasks.** Each task has a title, an optional subject and a due date and time. You can add, edit, delete (with confirmation) and complete tasks. The list is sorted by due time.
- **Ghosts.** A task that is not completed and whose due time has passed becomes one ghost in the graveyard. Ghosts are never stored; they are worked out from the tasks and the current time. Completing the task plays a dissolve and removes its ghost.
- **Tiers.** How long a task has been overdue sets its ghost's tier:
  - Wisp: under 24 hours. Small, mint, smiling.
  - Phantom: 24 to 72 hours. Medium, blue-violet, frowning.
  - Wraith: 72 hours or more. Large, pink-purple, grumpy, with the most and tallest flames.
- **Soul Energy.** Starts at 70 and stays between 0 and 100.
  - Completing a task on time gives +10. Completing it late gives +4.
  - An open task loses 5 energy for every full 24 hours it stays overdue (at 24 h past its due time, at 48 h, and so on). This is also counted for the time the app was closed.
- **Streak.** A good day is a day with at least one task completed on time and no new ghost. The streak counts good days in a row. Every third day of a streak gives a +5 bonus.
- **Scene brightness.** The graveyard gets brighter as Soul Energy rises and dimmer as it falls.
- **Fog.** The fog level is the number of open tasks due within the next 24 hours, capped at 3. The fog gets thicker at each level.
- **Fog hint.** The first time fog appears for a new user, the line "Fog gathers when a task is due within a day." condenses out of it. It disperses after about 8 seconds or when tapped, and never shows again. It shows only while no ghost is on screen, and only before the first ghost or late completion.

There is also a small easter egg in the graveyard. It never changes your data.

### Every spooky element carries information

The rule comes from [product.md](.kiro/steering/product.md): "Every spooky element must carry information".

| Element | What it tells you |
|---|---|
| A ghost | One overdue task |
| Ghost size, colour and flames | How long the task has been overdue (tier) |
| Ghost dissolve | You completed that task |
| Scene brightness | Your Soul Energy |
| Soul Energy bar | Your Soul Energy as a number from 0 to 100 |
| Streak badge | Good days in a row |
| Fog | How many tasks are due within the next 24 hours (up to 3) |

## Accessibility

- Reduced motion is respected: animations become still frames and dissolves become simple fades.
- Busy mode calms the scene when more than 12 ghosts are on screen.
- How long a task is overdue is also written as text on its card, so colour and size are never the only signal.
- Every ghost has an accessible name made of its task title and how long it is overdue.
- A polite live region announces tasks that turn overdue.
- Storage notices say when tasks can't be saved or when saved data couldn't be read.
- The layout works at 360 px width with no horizontal scroll, and every action works with the keyboard.
- During review on 2026-11-23, Lighthouse 13.6 scored accessibility 100 at 360 px, with the fog hint and the demo notice on screen.

## Your data stays in your browser

- Tasks live only in this browser's localStorage, under keys that start with `ghost-tasks:`.
- There are no accounts, no backend and no analytics.
- Fonts are self-hosted, so the app makes no third-party requests.
- If saved data can't be read, a copy is kept under a `ghost-tasks:corrupt:…` key and a fresh list starts. A notice names the key.
- Clearing this site's data in your browser deletes your tasks.

## Run it locally

You need Node.js (CI uses the current LTS; development used Node 24).

```sh
npm ci           # install the exact versions from package-lock.json
npm run dev      # start the dev server
npm test         # run all tests once (Vitest)
npm run lint     # lint with oxlint
npm run build    # type-check and build into dist/
npm run preview  # serve the built dist/ locally
```

The dev server also serves a dev-only page, [ghost-preview.html](ghost-preview.html) with [src/preview.tsx](src/preview.tsx), that shows the ghosts on their own for screenshots. It is never built or deployed.

Every push to `main` builds the app and publishes it to GitHub Pages through [.github/workflows/deploy.yml](.github/workflows/deploy.yml).

## Demo time control

Ghost Tasks has a hidden control that moves the app clock forward, so a demo can show tasks turning into ghosts without waiting.

- **Open it:** add `?debug=1` to the URL, or press Alt+Shift+T anywhere in the app. Press Alt+Shift+T again, press Escape or press **Close** to hide it.
- **+1 hour, +1 day, +3 days:** each button moves the app clock forward by that amount. The steps add up, and the panel shows the current app time.
- **Back to real time:** returns the app clock to real time and reloads the last saved tasks, so changes made during demo time are dropped.
- **Replay fog hint:** clears the "seen" flag, so the hint can show again. The same conditions apply: fog, no ghost on screen, and no ghost or late completion so far. If a ghost appeared in demo time, press **Back to real time** and the hint shows there.
- **Close:** hides the panel. Demo time stays on.
- **Demo time badge:** while the app clock is ahead of real time, a "Demo time" badge shows next to the "Ghost Tasks" heading, also when the panel is closed.
- **Not saved:** while demo time is on, a line below the heading says changes aren't saved. **Back to real time** or a page reload returns to the saved tasks.
- On narrow screens the open panel covers the top of the page. Press **Close** to see the heading, the badge and the notice.

## Project structure

- [src/domain/](src/domain/): pure rules (tasks, ghosts, energy, streak). Time comes in as a `now` parameter; no browser access. Imports nothing outside itself.
- [src/storage/](src/storage/): reads, validates and writes localStorage. Imports the domain only through `src/domain/index.ts`.
- [src/state/](src/state/): one reducer plus React Context and the clock. May import the domain and storage barrels.
- [src/ui/](src/ui/): React components that show state and send user intent. May import `src/state/` and the domain barrel.

## How Kiro was used

| Kiro feature | How this project used it | Where to look |
|---|---|---|
| Kiro Crew (chat) | GT-01 set up Tailwind CSS v4, Vitest with jsdom, the first fast-check property and the MIT licence. GT-02 wrote the first four steering files. | [.kiro/steering/](.kiro/steering/), [LICENSE](LICENSE) |
| Specs in Kiro IDE | Eight specs. Each has EARS requirements, then a design, then tasks, with a human review between the stages. Implementation used Run All Tasks. | See the list below |
| Spec change notes | Later small changes went in as dated change notes in the existing specs, not as new specs: the fog hint redesign and the demo-time notice. | [visual-polish](.kiro/specs/visual-polish/requirements.md), [mobile-accessibility](.kiro/specs/mobile-accessibility/requirements.md) |
| Roadmap-driven work | For GT-05 to GT-07 the developer let Kiro work from the roadmap on its own. Kiro opened each spec itself, kept one commit per task and never pushed. The developer approved each document. When a change would have broken an approved rule (GT-06, decision D1), Kiro stopped and asked. | [roadmap.md](.kiro/steering/roadmap.md), [task-list requirements](.kiro/specs/task-list/requirements.md) |
| Steering | Five files, listed below. `roadmap.md` was added later, together with the explicit import rules in `structure.md`. | [.kiro/steering/](.kiro/steering/) |
| Agent hook | After the agent saves a TypeScript file in `src/domain/` or `src/storage/`, the hook runs the tests of both core layers. | [core-tests-on-save.json](.kiro/hooks/core-tests-on-save.json) |
| Property-based testing | fast-check, in 22 of the 60 test files: 21 property test files plus the first example property from GT-01. Examples are listed below. | [src/domain/](src/domain/) |
| Command policy | Kiro ran under an allow / ask / deny command policy. `git push`, `git config` and `npm install` were denied to the agent, so the human kept those steps. | Not in the repository |

### Specs

| Spec | What it built |
|---|---|
| [domain-core](.kiro/specs/domain-core/) (GT-03) | Pure domain rules, Soul Energy settlement, streak and property tests |
| [local-storage](.kiro/specs/local-storage/) (GT-04) | Load and save with validation, schema version and backup of unreadable data |
| [state-clock](.kiro/specs/state-clock/) (GT-05) | Reducer, Context, the once-a-minute clock and the demo time control |
| [task-list](.kiro/specs/task-list/) (GT-06) | Task list, forms, validation messages and delete confirmation |
| [graveyard-ghosts](.kiro/specs/graveyard-ghosts/) (GT-07) | Graveyard scene, the three ghost tiers, flames and dissolves |
| [soul-energy-display](.kiro/specs/soul-energy-display/) (GT-08) | Soul Energy bar, streak badge, scene brightness and change feedback |
| [mobile-accessibility](.kiro/specs/mobile-accessibility/) (GT-09) | 360 px layout, keyboard use, reduced motion, busy mode and storage notices |
| [visual-polish](.kiro/specs/visual-polish/) (GT-10) | Fonts, fog, fog hint, transitions and empty state |

### Steering files

- [product.md](.kiro/steering/product.md): what the app is, features in scope, what never to add, visual and tone principles.
- [roadmap.md](.kiro/steering/roadmap.md): hackathon dates, the backlog, the cut order, decision rights and the working agreement.
- [structure.md](.kiro/steering/structure.md): the four layers, their import rules and the core rules for ghosts, clock and storage.
- [tech.md](.kiro/steering/tech.md): the stack, storage keys, dependency, security and testing rules.
- [ui-style.md](.kiro/steering/ui-style.md): layout, colours, fonts, the ghost character, tiers, animations and accessibility.

### Property examples

From the domain property tests:

- Settling Soul Energy twice with the same `now` equals settling once ([settlement.property.test.ts](src/domain/settlement.property.test.ts)).
- Exactly one ghost is derived per task that is not completed and already due, and never one for a completed task ([status.property.test.ts](src/domain/status.property.test.ts)).
- Soul Energy stays an integer from 0 to 100 after every step of a random sequence of actions ([tasks.property.test.ts](src/domain/tasks.property.test.ts)).

### One lesson

In GT-01 the first report said the work was done, but no test file existed yet. An independent re-run caught it. Since then [tech.md](.kiro/steering/tech.md) says: "Never report test passing unless actually run. Show output." [roadmap.md](.kiro/steering/roadmap.md) adds: "Show real command output; never report a check as passed without running it".

### Not used

This project did not use MCP servers, custom agents, Powers, Kiro CLI or Kiro Web.

## AI assistance and outside help

All code, tests, specs, steering files and the hook in this repository were written by Kiro (Kiro IDE and Kiro Crew). The developer also used Claude (Anthropic) outside this repository as a planning partner and reviewer. Claude wrote most of the task briefs that were pasted into Kiro and checked the results independently: tests on a clean copy, browser checks at 360 px and Lighthouse accessibility audits. From GT-05 to GT-07, Kiro worked from the roadmap instead, and the developer approved its specs directly. Claude did not write or change any file in this repository. The visual reference drafts for the ghosts and the graveyard scene were designed with Claude's help; they are not part of this repository, and `.kiro/steering/ui-style.md` and the visual-polish spec describe what was taken from them. The project started from the official Vite React + TypeScript template.

## Stack

React 19, TypeScript, Vite 8, Tailwind CSS v4, Vitest with jsdom, fast-check and oxlint.

## Fonts and licences

Both fonts come from Google Fonts, packaged by Fontsource, and ship with the build, so the app loads them from its own site.

| Font | Used for | Package | Licence | Licence file in the built site |
|---|---|---|---|---|
| Fredoka | headings | `@fontsource-variable/fredoka` 5.3.0 | SIL Open Font License 1.1 | `licenses/fredoka-OFL.txt` |
| Nunito | all other text | `@fontsource-variable/nunito` 5.3.0 | SIL Open Font License 1.1 | `licenses/nunito-OFL.txt` |

The code is under the MIT licence ([LICENSE](LICENSE)).

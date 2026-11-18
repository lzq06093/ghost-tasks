# Requirements Document

## Introduction

This spec (backlog item GT-07) fills the empty scene slot of `App.tsx` with the Graveyard_Scene: a night graveyard where every overdue task floats as one glowing flame-spirit ghost of its Tier. Ghosts appear without a page reload, change Tier in place when time passes, play their Tier's Dissolve when their task is completed, and react to taps with an easter egg that never changes data. Overdue Task_Cards also show a small still ghost of their Tier.

The look follows `.kiro/steering/ui-style.md` and the visual design document `docs/visual-design.md` (Kiro's English restatement of the developer's final visual direction, which replaces the local design notes). Kiro draws everything itself from that text and the developer's reference screenshots kept outside the repository; the reference HTML drafts are not project code and are not opened, copied or paraphrased (D1).

In scope: components in `src/ui/`, one pure helper module in `src/ui/`, a small change to `TaskCard.tsx`, and a dev-only Preview_Page. Out of scope: the Soul Energy meter, status row and scene brightness (GT-08), Fredoka/Nunito fonts and fog (GT-10), any change to `src/domain/`, `src/storage/` or `src/state/`, and new dependencies.

## Glossary

- **Graveyard_Scene**: the scene element at the top of the Task_Screen: sky, stars, moon, hills, tombstones and Scene_Ghosts.
- **Ghost**: a value from `deriveGhosts(state.tasks, now)` in the State_Context: `{ taskId, kind, overdueMs }`.
- **Tier**: the Ghost `kind`: Wisp (under 24 h overdue), Phantom (24 to 72 h) or Wraith (72 h or more).
- **Ghost_Figure**: the drawn flame-spirit character of one Tier: Body_Layers, Head_Flame, hands, face and Aura.
- **Scene_Ghost**: one Ghost_Figure in the Graveyard_Scene, linked to one Ghost.
- **Card_Ghost**: the small still Ghost_Figure on the right of an overdue Task_Card.
- **Base_Width**: the body width of a Wraith Scene_Ghost: 64 px while the Graveyard_Scene is under 480 px wide, 80 px otherwise (D4).
- **Body_Layers**: three copies of the body shape stacked outer to inner: outer (Tier main gradient), middle (Tier inner gradient), inner (white).
- **Head_Flame**: the fire on top of the head, made of many Flame_Tongues.
- **Flame_Tongue**: one short-lived elongated flame piece that is born at the head top, rises and goes out.
- **Aura**: the soft glow, four twinkling four-point stars, rising sparks and the white orbit arc around a Ghost_Figure.
- **Expression**: one face of the Ghost_Figure: shy, pout, angry, oh, huff, happy, calm or panic (Requirement 4).
- **Leaving_Ghost**: a Scene_Ghost whose task is no longer `haunted`, kept on screen only while it plays its exit.
- **Dissolve**: the Tier-specific exit of a Leaving_Ghost whose task was completed (Requirement 7).
- **Easter_Egg**: the tap reactions of a Scene_Ghost (Requirement 8).
- **Busy_Mode**: the state while more than 12 Scene_Ghosts (Leaving_Ghosts included) are on screen.
- **Reduced_Motion**: the state while the browser reports `prefers-reduced-motion: reduce`.
- **Ghost_Helpers**: the pure module `src/ui/ghost-model.ts`: Tier parameters, Seeded_Random, slot layout and Ghost_Name (D3).
- **Seeded_Random**: a deterministic pseudo-random sequence seeded from a task id.
- **Ghost_Name**: the accessible name of a Scene_Ghost: the task title, a comma and the overdue duration, for example "Essay draft, 4 days overdue".
- **Preview_Page**: the dev-only page `ghost-preview.html` that shows fixed Ghost_Figures and frozen animation frames for screenshot review (D10).
- **Task_Screen**, **Task_Card**, **App_Now**, **State_Context**, **Demo_Time_Control**: as defined in the task-list (GT-06) and state-clock (GT-05) specs.

## Requirements

### Requirement 1: Graveyard scene

**User Story:** As a student, I want a calm night graveyard at the top of my screen, so that my overdue tasks have a place to haunt.

#### Acceptance Criteria

1. THE Task_Screen SHALL render the Graveyard_Scene in the existing scene slot between the "Ghost Tasks" heading and the empty status row slot.
2. THE Graveyard_Scene SHALL span the content width with 24 px rounded corners and a height between 220 px and 360 px at a 360 px viewport, without horizontal scrolling.
3. THE Graveyard_Scene SHALL draw a vertical sky gradient from #171230 at the top through #241C4A to #3A2E73 at the horizon.
4. THE Graveyard_Scene SHALL draw 8 to 14 small twinkling stars in the upper sky and a cream #FFF6E6 moon in the upper right with a soft cream glow and two or three faint lavender craters.
5. THE Graveyard_Scene SHALL draw two rolling hill layers, the back one lighter than the front one, and three rounded-top tombstones in #3A2E73 standing on the hills.
6. THE Graveyard_Scene SHALL be drawn with SVG and CSS only, with no bitmap images and no canvas.
7. THE Graveyard_Scene SHALL expose the accessible group name "Graveyard, N ghosts", "Graveyard, 1 ghost" or "Graveyard, no ghosts", where N counts the Ghosts at App_Now.

### Requirement 2: One ghost per overdue task

**User Story:** As a student, I want one ghost for each overdue task, so that the scene tells me how much I owe.

#### Acceptance Criteria

1. THE Graveyard_Scene SHALL show exactly one Scene_Ghost for each Ghost in the State_Context, plus any Leaving_Ghosts.
2. WHEN a task becomes `haunted` at a new App_Now (minute tick or Demo_Time_Control), THE Graveyard_Scene SHALL add its Scene_Ghost without a page reload, fading in and rising 12 px over 600 ms.
3. WHILE a Scene_Ghost stays linked to the same Ghost, THE Graveyard_Scene SHALL keep it in the same slot when other Scene_Ghosts appear or leave (D5).
4. WHEN the Graveyard_Scene mounts, THE Ghost_Helpers SHALL assign slots as a pure function of the Ghost task ids, so the same tasks give the same layout after a reload.
5. WHILE 12 or fewer Scene_Ghosts are shown, THE Graveyard_Scene SHALL keep every Scene_Ghost's eyes and mouth uncovered by other Scene_Ghosts and every Head_Flame inside the scene.
6. THE Graveyard_Scene SHALL draw Scene_Ghosts placed lower in front of Scene_Ghosts placed higher.
7. THE Scene_Ghost SHALL float up and down by 4 to 8 px with a period of 3 to 5 s, with phase taken from its Seeded_Random so neighbours are out of step.
8. WHEN App_Now moves a Ghost into another Tier, THE Scene_Ghost SHALL change size, colours, Head_Flame and Expression in place over 400 ms without leaving its slot.

### Requirement 3: Ghost body

**User Story:** As a judge, I want each ghost to look like the approved round flame spirit, so that the design matches the reference.

#### Acceptance Criteria

1. THE Ghost_Figure SHALL have a round face whose outline narrows into one small pointed tail curving to the lower left, with smooth curves everywhere and the tail tip as the only sharp point.
2. THE Ghost_Figure SHALL draw the Body_Layers at 100%, 80% and 58% of the body size, all scaled from the same point in the lower body, so the ghost looks translucent and lit from inside.
3. THE outer and middle Body_Layers SHALL use the Tier gradients from bottom to top: Wisp #B6FFD0 → #6FE8E0 → #3C9CF2 and #E2FFE9 → #8FDCFF; Phantom #B9E4FF → #9FA6FF → #6A55E6 and #E6F2FF → #B7B0FF; Wraith #FFB4E4 → #C084FF → #5B33C8 and #FFE0F4 → #C9A2FF.
4. THE Ghost_Figure SHALL have a blurred glow around the outer layer and a radial glow spot of the Tier colour behind the body.
5. THE Ghost_Figure SHALL have two small oval hands at the lower sides of the body, tilted outward.
6. THE Ghost_Figure SHALL set its body width to Base_Width times the Tier scale: Wisp 0.6, Phantom 0.8, Wraith 1.0.
7. THE Aura SHALL show four twinkling four-point cream stars around the body, two or three sparks drifting upward and fading, and one thin white arc orbiting the lower body.
8. THE Ghost_Figure SHALL use only SVG and CSS, with gradient and filter ids unique per Ghost_Figure so several figures on one page do not share or break each other's gradients.

### Requirement 4: Faces and expressions

**User Story:** As a student, I want each tier's face to show how upset the ghost is, so that I feel the overdue time without numbers.

#### Acceptance Criteria

1. THE Ghost_Figure SHALL place the face in the lower middle of the round face: two tall oval eyes with a vertical dark-blue-to-light-blue gradient, one large highlight top left and one small highlight bottom right, and a pink blush oval below and outside each eye.
2. WHILE no reaction or Dissolve plays, THE Ghost_Figure SHALL show the Tier's default Expression: Wisp shy (small open smile), Phantom pout (brows slanting down toward the centre, small mouth turned down), Wraith angry (thick brows slanting down to the centre, wavy mouth, red anger mark at the upper right of the head).
3. THE Ghost_Figure SHALL also support the Expressions oh (bigger eyes, small round mouth), huff (puffed cheeks, closed pressed mouth), happy (eyes curved into arcs, wide open laugh), calm (closed-eye arcs, small gentle smile) and panic (bigger eyes, raised worried brows, wavy open mouth, two sweat drops) (D7).
4. THE Ghost_Figure SHALL blink by closing both eyes for about 150 ms at a Seeded_Random interval of 3 to 6 s.

### Requirement 5: Living head flame

**User Story:** As a judge, I want the flame on the head to burn like real fire, so that the ghosts feel alive.

#### Acceptance Criteria

1. THE Head_Flame SHALL keep spawning Flame_Tongues at the head top, each at a Seeded_Random position along the head arc and a Seeded_Random peak height.
2. THE Flame_Tongue SHALL rise, drift to the right as if pushed by wind, thin out and go out, then respawn at the head top.
3. THE Flame_Tongue SHALL be elongated and lean along its direction of travel, not round.
4. THE Head_Flame SHALL merge neighbouring Flame_Tongues into one connected shape and let Flame_Tongues that rise far break off into small separate flames before they vanish (D6).
5. THE Head_Flame SHALL be tallest in the middle of the head and shorter at the sides, so the whole fire leans up and to the right.
6. THE Head_Flame SHALL show a different outline in two frames 500 ms apart, with visible gaps between pieces in at least one of them.
7. THE outer, middle and inner Body_Layers SHALL each carry their own Head_Flame in their own colour: outer largest, middle one size smaller, inner a small white core.
8. THE Head_Flame SHALL increase from Wisp to Phantom to Wraith in tongue count and rise speed, with the Wraith flame height, relative to body width, 1.7 times the Wisp flame height.
9. THE Ghost_Figure SHALL pulse between 0.92 and 1.08 of its size around the lower body over a period of 2.5 to 3.5 s, with the Head_Flame rising highest at the pulse peak.
10. THE Ghost_Figure SHALL sway its tail tip left and right in step with the pulse.
11. THE Head_Flame and Aura SHALL take every random value from the Seeded_Random of the task id, with no `Math.random` call during render.

### Requirement 6: Ghost on the task card

**User Story:** As a student, I want an overdue card to show its ghost, so that I can match a card to a ghost in the scene.

#### Acceptance Criteria

1. WHILE a task is `haunted`, THE Task_Card SHALL show a Card_Ghost of the task's Tier at its right side, 32 to 40 px tall, vertically centred.
2. THE Card_Ghost SHALL be one still frame with no animation, hidden from assistive technology, because the Status_Text already says "N <unit> overdue" in words (D8).
3. THE Task_Card SHALL keep the title, Status_Text and buttons fully readable at 360 px with the Card_Ghost present.

### Requirement 7: Leaving and dissolves

**User Story:** As a student, I want completing a task to send its ghost away with a little show, so that finishing work feels rewarding.

#### Acceptance Criteria

1. WHEN a Ghost disappears because its task became `done` or `exorcised`, THE Graveyard_Scene SHALL keep a Leaving_Ghost in its slot that plays the Dissolve of its last Tier and then removes the Leaving_Ghost (D9).
2. WHEN a Ghost disappears because its task was deleted or App_Now moved back before its due time, THE Graveyard_Scene SHALL fade the Leaving_Ghost out over 300 ms with no Dissolve (D9).
3. THE Leaving_Ghost SHALL ignore taps, take no keyboard focus and be hidden from assistive technology.
4. WHEN several tasks complete close together, THE Graveyard_Scene SHALL play each Dissolve independently.
5. THE Wisp Dissolve SHALL last about 1.5 s: switch to happy, hop once, fly up past the scene top while fading out, and scatter about seven small cream stars that fade.
6. THE Phantom Dissolve SHALL last about 2.2 s: a cream #FFF6E6 to pale gold beam shines down from the scene top onto the ghost; the ghost pauses, its pout turns calm, a small halo (gold #FFE38A ring with a soft #FFF3B8 glow) appears above the head, the body brightens toward white, the ghost rises along the beam and breaks into drifting sparkles, and the beam narrows to nothing.
7. THE Wraith Dissolve SHALL open, in about the first 0.6 s, a crack in the ground below the ghost with rounded edges and a warm orange #FF8A2B to soft gold glow.
8. WHEN the Wraith crack is open, THE Wraith Dissolve SHALL shoot four chains out of the crack one link after another, staggered in time, each along a straight diagonal: chains from the left half of the crack toward the right side of the body and chains from the right half toward the left side, crossing below the body.
9. WHEN the chains reach the body, THE Wraith Dissolve SHALL wrap them diagonally around it, left-born chains running up and to the right and right-born chains up and to the left, forming one cross below the chin and one cross above the eyes, with the eyes and mouth uncovered.
10. WHILE chains are wrapped, THE Wraith Dissolve SHALL keep every wrapped chain segment inside the body outline, bent along its curve, with chain ends inside the body edge and no chain reaching the Head_Flame.
11. WHEN the chains tighten, THE Wraith Dissolve SHALL squash the ghost once, switch angry to panic, shake it once, pull it down into the crack together with the chains, close the crack and release two or three round smoke puffs, for a total of about 4.5 s.
12. THE Wraith Dissolve SHALL stay comical: round chain links with no spikes, only warm light in the crack, no red blood, no skulls and a panic face rather than a face in pain.

### Requirement 8: Tap easter egg

**User Story:** As a student, I want to poke a ghost and see it react, so that the graveyard is fun to play with.

#### Acceptance Criteria

1. WHEN a Scene_Ghost is clicked, tapped, or focused and Enter or Space is pressed, THE Easter_Egg SHALL count one tap.
2. WHEN tap 1 is counted, THE Scene_Ghost SHALL show oh and squash and spring back like jelly, returning to its default Expression after about 0.85 s.
3. WHEN tap 2 is counted, THE Scene_Ghost SHALL show huff and wobble left and right, returning to its default Expression after about 0.85 s.
4. WHEN tap 3 is counted, THE Scene_Ghost SHALL burst into a ring of about 14 small blobs of its Tier colour that fly back together, then show angry at 1.15 times its size for 2 s, then return to normal and reset the count.
5. WHILE the burst, the merge or the 2 s angry period plays, THE Easter_Egg SHALL ignore taps (D11).
6. WHEN 3 s pass without a tap, THE Easter_Egg SHALL reset the count to 0.
7. WHEN a tap is counted, THE Task_Screen SHALL highlight the linked Task_Card with a lavender #C9B6FF glow for 1.2 s, without scrolling and without opening any dialog (D12).
8. THE Easter_Egg SHALL change no AppState, call no State_Context action and trigger no save.
9. THE Easter_Egg SHALL show no visible tap counter or progress dots.

### Requirement 9: Busy mode and reduced motion

**User Story:** As a student with an old phone or motion sensitivity, I want the scene to stay smooth and calm, so that the app is comfortable to use.

#### Acceptance Criteria

1. WHILE Busy_Mode is on, THE Graveyard_Scene SHALL keep only the up-and-down float, show each Head_Flame as one still frame, stop blinking and the Aura, and draw every Scene_Ghost at 0.7 of its normal size.
2. WHILE Busy_Mode is on, THE Graveyard_Scene SHALL still play Dissolves and tap reactions, with still Head_Flames (D13).
3. WHILE Busy_Mode is on, THE Graveyard_Scene SHALL do no per-frame script work for Head_Flames, and the float SHALL use CSS transforms only.
4. WHILE Reduced_Motion is on, THE Graveyard_Scene SHALL show one still frame: no flame animation, float, pulse, sway, twinkle, sparks, orbit or blinking.
5. WHILE Reduced_Motion is on, THE Easter_Egg SHALL change only the Expression for each tap, with no squash, wobble or burst.
6. WHILE Reduced_Motion is on, THE Graveyard_Scene SHALL replace every appear, Tier change, Dissolve and fade with a 300 ms opacity fade.
7. WHEN Busy_Mode or Reduced_Motion changes, THE Graveyard_Scene SHALL switch mode without a page reload.

### Requirement 10: Accessibility

**User Story:** As a keyboard or screen-reader user, I want to reach every ghost and know which task it belongs to, so that the scene does not shut me out.

#### Acceptance Criteria

1. THE Scene_Ghost SHALL be a focusable button whose accessible name is its Ghost_Name, built from the task title and the same duration words as the Task_Card Status_Text.
2. THE Graveyard_Scene SHALL put Scene_Ghosts in the tab order in the order of the Ghosts in the State_Context, after the heading and before the Task_List.
3. WHILE a Scene_Ghost has keyboard focus, THE Scene_Ghost SHALL show a visible lavender #C9B6FF focus ring around its body and flame.
4. THE Scene_Ghost SHALL have a tap target of at least 44 by 44 px outside Busy_Mode and at least 24 by 24 px in Busy_Mode.
5. THE Graveyard_Scene SHALL render task titles only as React text, with no `dangerouslySetInnerHTML`.
6. THE Task_Card SHALL keep the written overdue Status_Text, so overdue information never depends on ghost colour or size alone.

### Requirement 11: Helpers, tests and delivery

**User Story:** As a developer, I want the ghost rules tested and the visuals checked by screenshot, so that GT-08 builds on a verified scene.

#### Acceptance Criteria

1. THE Ghost_Helpers SHALL import only from `src/domain/index.ts` and `src/ui/format.ts` and touch no `window`, `document`, clock or `Math.random`.
2. THE property tests SHALL show that Seeded_Random gives the same sequence for the same task id and values in [0, 1); that slot assignment is deterministic, keeps existing slots when ghosts are added or removed, and gives distinct slots to up to 12 Ghosts; and that Tier parameters (scale, tongue count, flame height, speed) increase from Wisp to Phantom to Wraith.
3. THE component tests SHALL cover: Scene_Ghost count follows the overdue tasks after a demo time advance; Ghost_Names; completing a task keeps a Leaving_Ghost and removes it after the Dissolve; deleting a task removes its ghost with no Dissolve; Busy_Mode above 12 ghosts; Reduced_Motion; three taps change no AppState and highlight the Task_Card.
4. THE Preview_Page SHALL show each Tier, a three-Tier main screen, 13 ghosts and frozen mid-frames of each Dissolve, and SHALL be left out of `npm run build` output.
5. THE delivery SHALL take headless Edge screenshots at 360 px of each Tier, the main screen with three Tiers, 13 ghosts and the mid-frames of each Dissolve, and place them beside the reference screenshots for the reviewer.
6. THE source, tests and build SHALL contain no reference to the `design/` folder, and the delivery SHALL stage no file from it.
7. THE delivery SHALL run `npm test`, `npm run build`, `npm run lint` and `npm run dev` (start, HTTP 200, headless Edge render, stop) and show their output.
8. THE delivery SHALL make one local commit "GT-07: add graveyard scene, ghosts and dissolves" with files staged by name, including `.gitignore` (the `/design/` line), `docs/visual-design.md`, `.kiro/specs/task-list/tasks.md`, `.kiro/specs/task-list/tasks.meta.json` and this spec's files, and no push.

## Decisions

- D1: the reference HTML pages in `design/` are never opened; Kiro works only from `ui-style.md`, `docs/visual-design.md` and the two reference screenshots, as the developer requires (decided by Kiro).
- D2: Kiro's proposed shape from the GT-07 brief is adopted: `src/ui/` only, SVG + CSS, gooey flame, seeded randomness, no canvas, no new dependency (decided by Kiro).
- D3: Ghost_Helpers live in `src/ui/`, not `src/domain/`, because slot layout and flame parameters are presentation, not task rules (decided by Kiro).
- D4: Base_Width 64 px, so at 360 px a Wraith body matches the reference phone proportion (about a fifth of the scene width) and four ghosts fit across (decided by Kiro).
- D5: slots persist while a ghost lives, because ghosts jumping around when another task becomes overdue would break the link between card and ghost (decided by Kiro).
- D6: the merge-and-break-off flame is made with many small ellipses under a shared blur-and-threshold ("gooey") SVG filter; the design picks requestAnimationFrame or CSS keyframes (decided by Kiro).
- D7: wink and sleep from the visual spec's expression list are not built, because no GT-07 behaviour uses them (decided by Kiro).
- D8: the Card_Ghost is still and hidden from assistive technology, because the card already states the overdue time in text and a second animated ghost per card would cost frames (decided by Kiro).
- D9: the exit is chosen from the task's state after the change: `done`/`exorcised` gives the Dissolve; a missing task or an `active` task (time moved back) gives a quick fade, because only completion earns the reward (decided by Kiro).
- D10: a dev-only `ghost-preview.html` gives repeatable screenshots without seeding localStorage; Vite builds only `index.html`, so it never ships (decided by Kiro).
- D11: taps are also ignored during the 2 s angry period, so the third tap's payoff is never cut short (decided by Kiro).
- D12: the card highlight does not scroll, because scrolling would move the ghost being tapped out of view (decided by Kiro).
- D13: in Busy_Mode Dissolves still play, because they are the completion feedback named in product.md; only their flames stay still (decided by Kiro).

## Notes for review

- Where this document and `docs/visual-design.md` differ on a visual detail, `docs/visual-design.md` wins (it restates the developer-approved direction).

- D12: on a long list the highlighted card may be off screen; say if you prefer scrolling it into view.
- D10: the Preview_Page is a second HTML entry in the repository root; it is not routing and is not deployed. Check that it fits product.md.
- Requirement 2.5 with Requirement 1.2: fitting 12 ghosts with uncovered faces may need the scene near its 360 px maximum; the design will fix the slot grid.
- The Wraith Dissolve (Requirement 7.7 to 7.12) is the scene judges will remember; please check the tone on the mid-frame screenshots.
- No new announcement is made when a ghost appears; the Status_Text and the Graveyard_Scene name carry it. A live region could fit GT-09.
- GT-12: the README must credit the visual reference to Claude-assisted design and state that the repository code is implemented by Kiro.

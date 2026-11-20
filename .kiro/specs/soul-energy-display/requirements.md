# Requirements Document

## Introduction

This spec (backlog item GT-08) fills the empty status-row slot of `App.tsx` with the Status_Row: a Soul Energy meter and a streak badge. It also makes the Graveyard_Scene backdrop brighter or darker with Soul_Energy and shows the net change each time Soul_Energy changes.

The feature only displays values. The energy, settlement and streak rules already live in `src/domain/` and `src/state/` (GT-03 to GT-05). The State_Context already provides `state.soulEnergy` and `streak`. This spec reads and shows them and changes no rule or number (D1).

In scope: components and one pure helper module in `src/ui/`, small changes to `App.tsx`, `GraveyardScene.tsx`, `SceneBackdrop.tsx` and the dev-only Preview_Page. Out of scope: any change to `src/domain/`, `src/storage/` or `src/state/`, fonts and fog (GT-10), the Lighthouse run (GT-09), and new dependencies.

## Glossary

- **Status_Row**: the row between the Graveyard_Scene and the Task_List that holds the Energy_Meter and the Streak_Badge.
- **Soul_Energy**: `state.soulEnergy` in the State_Context, an integer from 0 to 100.
- **Streak**: `streak` in the State_Context, the count of consecutive good days.
- **Energy_Meter**: the Soul Energy bar with its label and value text.
- **Streak_Badge**: the pill in the Status_Row that states the Streak in words.
- **Energy_Feedback**: the short signed number, for example "+10" or "-15", shown beside the Energy_Meter after Soul_Energy changes.
- **Backdrop**: the sky, stars, moon, hills and tombstones drawn by `SceneBackdrop.tsx`.
- **Scene_Brightness**: the brightness factor applied to the Backdrop, from 0.5 to 1.
- **Energy_Display_Helpers**: the pure module `src/ui/energy-display.ts` (D7).
- **Graveyard_Scene**, **Scene_Ghost**, **Busy_Mode**, **Reduced_Motion**, **Preview_Page**: as defined in the graveyard-ghosts (GT-07) spec.
- **Task_Screen**, **Task_Card**, **Task_List**, **State_Context**, **Demo_Time_Control**: as defined in the task-list (GT-06) and state-clock (GT-05) specs.

## Requirements

### Requirement 1: Status row

**User Story:** As a student, I want my Soul Energy and streak under the graveyard, so that I see how I am doing at a glance.

#### Acceptance Criteria

1. THE Task_Screen SHALL replace the empty status-row slot between the Graveyard_Scene and the Task_List, including its `aria-hidden="true"`, with the Status_Row, which holds the Energy_Meter on the left and the Streak_Badge on the right and has no element inside an `aria-hidden` subtree, so screen readers reach the Energy_Meter and the live region.
2. THE Status_Row SHALL fit in one row at a 360 px viewport width, with no horizontal scrolling and no clipped or ellipsis-truncated text, for every Soul_Energy value from 0 to 100 and every Streak value from 0 to 999, including while an Energy_Feedback is visible (worst case "+100" beside "100 / 100" with a "999-day streak").
3. THE Status_Row SHALL use the card background #2B2257 and give every Status_Row text a contrast ratio of at least 4.5:1 against the colour directly behind that text, including any Energy_Meter fill, for every Soul_Energy value from 0 to 100.
4. THE Status_Row SHALL read Soul_Energy and Streak from the State_Context and compute neither (D1).

### Requirement 2: Energy meter

**User Story:** As a student, I want a clear energy bar, so that I know how much Soul Energy I have.

#### Acceptance Criteria

1. THE Energy_Meter SHALL have role "meter", the accessible name "Soul Energy", `aria-valuemin` 0, `aria-valuemax` 100 and `aria-valuenow` equal to Soul_Energy (D2).
2. THE Energy_Meter SHALL show the visible text label "Soul Energy" and the visible value text "N / 100", where N is Soul_Energy written as a whole number without padding (for example "0 / 100", "7 / 100", "100 / 100").
3. THE Energy_Meter SHALL fill a rounded #43377F track from its left edge to Soul_Energy percent of the track width (no fill at 0, full width at 100), and the filled part SHALL use a left-to-right gradient that is mint #9FF0D0 at its left end and lavender #C9B6FF at its right end.

### Requirement 3: Streak badge

**User Story:** As a student, I want to see my streak, so that I keep finishing tasks on time.

#### Acceptance Criteria

1. WHILE Streak is 1 or more, THE Streak_Badge SHALL show the text "N-day streak", where N is the Streak value written in base-10 digits without separators (e.g. Streak 1 shows "1-day streak", Streak 12 shows "12-day streak").
2. WHILE Streak is 0, THE Streak_Badge SHALL show the text "No streak yet".

### Requirement 4: Scene brightness

**User Story:** As a student, I want the graveyard to grow darker as my energy drops, so that the scene tells me my state.

#### Acceptance Criteria

1. THE Graveyard_Scene SHALL draw the Backdrop at Scene_Brightness = 0.5 + 0.5 × Soul_Energy / 100, giving 0.5 at 0, 0.75 at 50 and 1 at 100 (D3).
2. THE Task_Screen SHALL apply Scene_Brightness to the Backdrop only, so that Scene_Ghosts, focus rings, the Status_Row, Task_Cards (including their text) and buttons show the same colours at Soul_Energy 0 as at Soul_Energy 100.
3. WHEN Soul_Energy changes, THE Graveyard_Scene SHALL transition the Backdrop to the new Scene_Brightness over 600 ms, including while Reduced_Motion is active (D3).

### Requirement 5: Energy feedback

**User Story:** As a student, I want to see how much energy I just gained or lost, so that each action has a visible result.

#### Acceptance Criteria

1. WHEN Soul_Energy changes while the Energy_Feedback is hidden, other than in the cases of criterion 4, THE Energy_Feedback SHALL take the value before the change as its baseline and show the change beside the Energy_Meter value for 1.6 s, as "+N" in mint #9FF0D0 or "-N" in blush #FF9EB5, where N is the change in the clamped 0..100 value (95 with a +10 gain shows "+5"), so the sign is written and never shown by colour alone.
2. WHEN Soul_Energy changes again while the Energy_Feedback is visible, THE Energy_Feedback SHALL replace its number with the net change from its baseline and restart its 1.6 s, so one demo time jump that settles several days shows one number (D4).
3. IF the net change from the baseline becomes 0 while the Energy_Feedback is visible, THEN THE Energy_Feedback SHALL hide.
4. WHEN the Status_Row first renders (including any Soul_Energy change from the start-up settlement) or the State_Context gets a new load result (Back to real time), THE Energy_Feedback SHALL show nothing for that change and hide if visible (D5).
5. WHEN the Energy_Feedback shows or updates its number, THE Status_Row SHALL replace the text of a polite live region with "Soul Energy up N, now M" or "Soul Energy down N, now M", where N is the shown number and M is the new Soul_Energy, so one demo jump leaves one message.
6. WHILE neither Reduced_Motion nor Busy_Mode is on, THE Energy_Feedback SHALL rise 12 px while fading out, reaching zero opacity at the end of its 1.6 s, and THE Energy_Meter fill SHALL move to its new width over 600 ms.
7. WHILE Reduced_Motion or Busy_Mode is on, THE Energy_Feedback SHALL appear and fade by opacity only, reaching zero opacity at the end of its 1.6 s, and THE Energy_Meter fill SHALL take its new width at once (D6).
8. WHILE the State_Context holds more than 12 ghosts, THE Status_Row SHALL treat Busy_Mode as on, without reading the Graveyard_Scene's own mode (D8).

### Requirement 6: Helpers, tests and delivery

**User Story:** As a developer, I want the display rules tested and checked by screenshot, so that GT-09 builds on a verified status row.

#### Acceptance Criteria

1. THE Energy_Display_Helpers SHALL hold Scene_Brightness, the feedback text, the announcement text, the streak text and the net-change bookkeeping as pure functions that import only from `src/domain/index.ts`.
2. THE property tests SHALL show that, for every Soul_Energy from 0 to 100, Scene_Brightness stays in [0.5, 1] and never falls as Soul_Energy rises; that, for every non-zero change from -100 to +100, the feedback text carries the sign of the change and digits equal to its absolute value; and that, for any sequence of Soul_Energy values from 0 to 100 within one Energy_Feedback, the shown number equals the last value minus the value held just before that Energy_Feedback appeared.
3. THE component tests SHALL cover: Energy_Meter role and values; Streak_Badge text for 0, 1 and 5; "+10" after completing a task on time from a starting Soul_Energy of 90 or less; exactly one Energy_Feedback, showing the net change, after a "+3 days" Demo_Time_Control jump that settles more than one day and changes Soul_Energy; no Energy_Feedback on first render or after Back to real time; Scene_Brightness on the Backdrop only; Reduced_Motion.
4. THE Preview_Page SHALL show the Status_Row at Soul_Energy 100, 50 and 0, each directly below the Backdrop drawn at that Soul_Energy's Scene_Brightness, so those three views also check Scene_Brightness, and a "+10" Energy_Feedback that stays visible without animating or timing out.
5. THE delivery SHALL take headless Edge screenshots in a 360 px wide viewport of only these five views: the Backdrop above the Status_Row at Soul_Energy 100, 50 and 0; the "+10" Energy_Feedback; the Task_Screen.
6. IF any screenshot still does not match this spec or ui-style.md after two rounds of fixes, THEN THE delivery SHALL stop before the commit and ask the developer.
7. THE delivery SHALL change no file in `src/domain/`, `src/storage/` or `src/state/`, add no dependency, and show the output of `npm test`, `npm run build` and `npm run lint` each exiting with code 0, and of `npm run dev` answering HTTP 200 before it is stopped.
8. WHEN the five screenshots match this spec and ui-style.md and every check in criterion 7 passes, THE delivery SHALL make one local commit "GT-08: add Soul Energy meter, streak badge and scene brightness" with files staged by name, including this spec's files, and no push.

## Decisions

- D1: display only; the UI reads `state.soulEnergy` and `streak` and changes nothing in the domain, storage or state layers, because their rules and numbers (+10, +4, -5, 70) were approved in GT-03 to GT-05 (decided by Kiro).
- D2: role "meter" instead of "progressbar", because Soul Energy is a level, not progress toward an end; the visible "N / 100" text covers screen readers without meter support (decided by Kiro).
- D3: brightness is linear from 0.5 to 1 and applies to the Backdrop only, so ghosts and text keep their contrast at energy 0; the 600 ms transition stays under Reduced_Motion because it changes light, not position (decided by Kiro).
- D4: changes are merged for as long as the Energy_Feedback is visible instead of over a fixed time window, because the provider may commit one demo jump or one backdated add in more than one render (decided by Kiro).
- D5: no Energy_Feedback at start or after Back to real time, because start settlement happens before the first paint and a reload drops demo changes rather than earning or losing energy (decided by Kiro).
- D6: Busy_Mode is treated like Reduced_Motion in the Status_Row, so with more than 12 ghosts an energy change costs only an opacity fade (decided by Kiro).
- D7: the helpers live in `src/ui/`, not `src/domain/`, because brightness and display text are presentation, not task rules (decided by Kiro).
- D8: the Status_Row treats Busy_Mode as on while the State_Context holds more than 12 ghosts instead of receiving the mode from the Graveyard_Scene, because this keeps the Graveyard_Scene's interface unchanged; the two may differ briefly while a ghost is dissolving, which is acceptable (chosen by the developer).

## Notes for review

- Resolved by the developer: no Energy_Feedback at Soul_Energy 100 is accepted; the brightness floor of 0.5 stays and will be judged from the energy-0 screenshot (D3); "+20" for two quick completions is wanted (D4); "No streak yet" is accepted (Requirement 3.2); Busy_Mode follows D8.

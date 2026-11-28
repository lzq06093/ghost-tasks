# Requirements Document

## Introduction

This spec (backlog item GT-10) polishes the Task_Screen before the feature freeze. It fixes the GT-07 stacking bug that lets Scene_Ghosts paint over the Demo_Panel, keeps the moon inside scenes taller than one row, ships the Fredoka and Nunito fonts with the build, adds hover and press feedback to the Pumpkin_Buttons and a fade-in to the dialogs, sets the page title, favicon and theme colour, and adds Fog that shows upcoming deadlines, with a Fog_Hint that explains the Fog in words until the student's first ghost appears. Two Should have items follow: a first-run hint with empty-state art (Requirement 6) and lighter Phantom and Wraith flames (Requirement 7). Requirement 8 records how the Add_Button relates to the first card's Delete button.

GT-10 is display only (D1). Requirements 6 and 7 are Should have and are cut first; roadmap "Cutting scope" item 2 covers Requirement 6. GT-10 stops on 2026-11-28 whatever its state. Requirement 7 was cut on 2026-11-22 by the developer at the group A stop (task 5.3) under 9.15; it stays below for the record, and criterion 9.12 does not count its criteria as rules of this spec (9.15).

Out of scope: deployment (GT-11), the README beyond the font record (GT-12), and any dependency other than the two Font_Packages.

## Glossary

- **Task_Screen**, **Task_Card**, **Task_List**, **Task_Form**, **Delete_Dialog**, **Add_Button**, **Backdated_Add**: as defined in the task-list spec (GT-06).
- **State_Context**, **App_Now**, **Demo_Time_Control**: as defined in the state-clock spec (GT-05).
- **Graveyard_Scene**, **Scene_Ghost**, **Ghost_Figure**, **Body_Layers**, **Head_Flame**, **Flame_Tongue**, **Tier**, **Busy_Mode**, **Reduced_Motion**, **Preview_Page**: as defined in the graveyard-ghosts spec (GT-07).
- **Status_Row**, **Energy_Meter**, **Streak_Badge**, **Energy_Feedback**, **Backdrop**, **Scene_Brightness**, **Soul_Energy**, **Streak**: as defined in the soul-energy-display spec (GT-08).
- **Storage_Notice**, **Load_Result**, **Demo_Pill**: as defined in the mobile-accessibility spec (GT-09).
- **Demo_Panel**: the open panel of the Demo_Time_Control, fixed at the top right, with the buttons "+1 hour", "+1 day", "+3 days", "Back to real time" and "Close".
- **Sample_Points**: for one button, three points at half the button's height: at one quarter, one half and three quarters of its width.
- **Pumpkin_Button**: every button with the pumpkin #FF8A2B background: the Add_Button, the buttons with the shared `PILL` style (Task_Card Edit and Delete, Task_Form Cancel and Save, Delete_Dialog Cancel and Delete) and the Demo_Panel buttons.
  - **Change 2026-11-28 (developer).** GT-10d moves the Task_Card's Edit and Delete, the Task_Form's Cancel and the Delete_Dialog's Cancel to the secondary outline pill. The Pumpkin_Buttons are now the Add_Button, the Task_Form's Save, the Delete_Dialog's Delete and the Demo_Panel buttons.
- **Font_Packages**: the npm packages `@fontsource-variable/fredoka` and `@fontsource-variable/nunito` at version 5.3.0 (see "Dependency request").
- **Heading_Font**: Fredoka from `@fontsource-variable/fredoka`.
- **Body_Font**: Nunito from `@fontsource-variable/nunito`.
- **Status_Worst_View**: the Preview_Page view `status-worst` (Soul_Energy 100, Streak 999, Energy_Feedback "+100"), used only for the width measurement of GT-08 D14 and D19.
- **Upcoming_Task**: a task whose `taskStatus` at App_Now is `active` and whose `dueAt` is at most 24 hours after App_Now.
- **Fog**: the ground mist drawn in the Graveyard_Scene.
- **Fog_Level**: the number of Upcoming_Tasks, capped at 3, so a value from 0 to 3.
- **No_Scene_Ghost**: the state in which the derived `ghosts` list of the State_Context (`deriveGhosts(state.tasks, App_Now)`) is empty; read from the State_Context, not from the DOM, so a Scene_Ghost that is still playing its dissolve animation does not count.
- **Fog_Hint_Conditions**: three conditions, all read at App_Now: the Fog_Level is above 0; No_Scene_Ghost holds; and no `DayRecord` in `state.history` has `newGhosts` above 0 or `late` above 0. Together they show the Fog_Hint until the student's first ghost appears and keep it hidden after that ghost is completed late (D21 lists the two accepted exceptions).
- **Fog_Hint**: the text `Fog gathers when a task is due within a day.` on a card-coloured panel centred vertically in the Graveyard_Scene, above the Fog, shown while the Fog_Hint_Conditions hold (Requirement 5).
- **First_Run**: the state in which `state.tasks` and `state.history` in the State_Context are both empty.
- **First_Run_Hint**: the text that explains ghosts during First_Run (Requirement 6).
- **Empty_State**: what the Task_Screen shows while `state.tasks` is empty: the Empty_State_Art, the GT-06 texts "No tasks yet. The graveyard is quiet tonight." and "Press + to add your first study task.", and, during First_Run, the First_Run_Hint.
- **Empty_State_Art**: the still SVG drawing that marks the empty graveyard (D12).
- **Main_Colours**: the three colours of a Tier's main gradient, bottom to top, in docs/visual-design.md section 5, written main[0], main[1] and main[2].
- **Outer_Paint**: the gradient of the outer Body_Layer, which paints the layer's body and its Head_Flame together (GT-07 D67).
- **Flame_Tip_Y**: for one Tier, the y in figure units (y grows downwards, head top at y 64) of the highest point the outer-layer Flame_Tongues reach, fixed in design.md from the flame model.
- **Flame_Mid_Y**: the midpoint between y 64 and the Flame_Tip_Y of the same Tier.
- **Polish_Helpers**: the pure modules `src/ui/fog-level.ts`, which holds the Fog_Level and the Fog_Hint rule (D20), and `src/ui/first-run.ts` (D17).
- **Check_Script**: `%TEMP%\gt10-check.ps1`, a PowerShell script outside the repository that drives headless Edge over the DevTools protocol with the GT-09 seed (D16).
- **GT09_Script**: `%TEMP%\gt09-check.ps1` from GT-09.
- **One-row scene**, **two-row scene**, **empty scene**: the Graveyard_Scene while `state.tasks` is not empty and every ghost slot is below 6 (240 px high at 328 px width), while a ghost slot is 6 or more (300 px high at 328 px width), and while `state.tasks` is empty (the one-row height without Requirement 6, the empty-scene height of design.md with it).
- **Moon circle**: the cream moon disc in the Backdrop's sky, without its glow and craters.
- **Moon-glow circle**: the larger circle centred on the Moon circle that paints its soft glow (radius 46 in viewBox units against the disc's 24).

## Requirements

### Requirement 1: Scene stacking and sky stay inside the scene

**User Story:** As a student using demo time on a phone, I want every Demo_Panel button to receive my tap and the whole moon to stay in view, so that a ghost never catches a tap meant for a control and the scene never looks cut off.

#### Acceptance Criteria

1. THE Graveyard_Scene SHALL keep the stacking order of its Scene_Ghosts inside the Graveyard_Scene, so that a Scene_Ghost's z-index orders the Scene_Ghost only against other parts of the same Graveyard_Scene (D2).
2. WHILE the Demo_Panel is open and the viewport is 360 x 640 or 360 x 800, THE Task_Screen SHALL return, from `document.elementFromPoint` at each Sample_Point of each Demo_Panel button, that button or one of its descendants, at every vertical scroll offset from 0 to the maximum in steps of 8 px and at the maximum.
3. WHILE the Demo_Panel is open and the viewport is 360 x 640 or 360 x 800, THE Task_Screen SHALL return, from `document.elementFromPoint` at each Sample_Point of the Add_Button, the Add_Button or one of its descendants, at the scroll offsets of criterion 2 (D2).
4. WHILE the Demo_Panel is closed and the vertical scroll offset is 0, THE Task_Screen SHALL return, from `document.elementFromPoint` at the head centre of each Scene_Ghost, a Scene_Ghost button or one of its descendants.
5. WHILE the viewport is 360 x 800, THE Graveyard_Scene SHALL keep the bounding rect of the moon circle inside its own bounding rect in the one-row scene, the two-row scene and the empty scene, and, in the two-row scene, the bounding rect of the moon-glow circle inside its own bounding rect (D40).

### Requirement 2: Fonts shipped with the build

**User Story:** As a student, I want the app to use its own rounded fonts, so that the screen looks as designed without contacting any other server.

#### Acceptance Criteria

1. THE Task_Screen SHALL draw the text of every `h1` and `h2` element in the Heading_Font at weight 500, 600 or 700.
2. THE Task_Screen SHALL draw all other text, including the text of buttons, labels, inputs and dialogs, in the Body_Font at weight 400, 600 or 700.
3. THE built CSS SHALL write every font `url()` reference with no scheme and no host, so that the built site loads every font file from the site's own origin (D3).
4. THE built site SHALL include, for each Font_Package, a text file under `licenses/` whose content is identical to that package's `LICENSE` file (D4).
5. THE README SHALL record, for each font, the family name, the source (Google Fonts, packaged by Fontsource), the package name and version, the licence (SIL Open Font License 1.1) and the path of the licence file in the built site.
6. THE delivery SHALL install the Font_Packages at exactly version 5.3.0 in the task that adds the fonts, as described under "Dependency request", which the developer approved with this requirements document (D3).
7. WHILE the Preview_Page shows the Status_Worst_View at 360 px width with the Heading_Font and the Body_Font loaded, THE Status_Row SHALL keep `document.documentElement.scrollWidth` at 360 or less, keep `scrollWidth <= clientWidth` for every element inside the Status_Row with a non-zero `clientWidth` except `.sr-only` elements (GT-08 D21), and keep the text of the Energy_Meter label, the Energy_Feedback, the Energy_Meter value and the Streak_Badge each on one line, where one line means that all client rects of that text share one top within 1 px.

### Requirement 3: Press, hover and dialog feedback

**User Story:** As a student, I want buttons and dialogs to respond visibly, so that I know my tap or click was received.

#### Acceptance Criteria

1. WHILE a mouse pointer hovers a Pumpkin_Button, THE Pumpkin_Button SHALL show the background colour #FF9C4B with its text in #3A2028 (D6).
2. WHILE a Pumpkin_Button is pressed, THE Pumpkin_Button SHALL show the background colour #FF9C4B.
3. WHILE Reduced_Motion is off, WHEN a Pumpkin_Button is pressed, THE Pumpkin_Button SHALL shrink to 0.95 of its size about its centre within 100 ms.
4. WHILE Reduced_Motion is off, WHEN a pressed Pumpkin_Button is released, THE Pumpkin_Button SHALL return to its full size within 100 ms.
5. WHILE Reduced_Motion is on, WHEN a Pumpkin_Button is pressed, THE Pumpkin_Button SHALL keep the computed `transform`, `scale` and `translate` values that the Pumpkin_Button has when not pressed.
6. WHEN a Task_Form or a Delete_Dialog opens, THE Task_Form or Delete_Dialog and its backdrop SHALL fade in from opacity 0 to full opacity over 200 ms, animating only opacity, in every motion mode (D7).

**Change 2026-11-28 (developer).** Criteria 1 to 5 also apply to the secondary outline pills (Task_Card Edit and Delete, Task_Form Cancel, Delete_Dialog Cancel), except that their hover and pressed background is #43377F with their text in #EDE7FF, in place of #FF9C4B and #3A2028. The shrink of criteria 3 to 5 is the same.

### Requirement 4: Page identity

**User Story:** As a student, I want the browser tab to show the app's name and a ghost icon, so that I can find the app among my tabs.

#### Acceptance Criteria

1. THE Task_Screen page SHALL have the document title "Ghost Tasks".
2. THE Task_Screen page SHALL declare `<meta name="theme-color" content="#171230">`.
3. THE favicon SHALL be an SVG file at `public/favicon.svg`, in place of Vite's default logo, that draws a Wisp-style flame spirit (a round head narrowing into a tail that curves to the lower left, a small flame on top and two eyes) filled with the Wisp Main_Colours #B6FFD0, #6FE8E0 and #3C9CF2.
4. THE favicon SHALL contain only SVG shapes, gradients and filters, with no `<image>`, `<script>` or `<foreignObject>` element and no reference to a file or URL other than the SVG namespace.

### Requirement 5: Fog shows upcoming deadlines

**User Story:** As a student, I want the graveyard to grow foggy as deadlines get close, so that I see trouble coming before a ghost appears.

#### Acceptance Criteria

1. THE Graveyard_Scene SHALL derive the Fog_Level on every render from `state.tasks` and App_Now, with no stored value (D8).
2. WHILE the Fog_Level is 0, THE Fog SHALL have opacity 0.
3. THE Fog SHALL have a higher opacity at each Fog_Level from 1 to 3 than at the level below, and an opacity of at most 0.6 at Fog_Level 3.
4. WHEN the Fog_Level changes, THE Fog SHALL move to the opacity of the new Fog_Level over 600 ms, as the Backdrop brightness does in GT-08.
5. THE Fog SHALL paint inside the Graveyard_Scene box and below every Scene_Ghost and every text, so that the Fog covers no Ghost_Figure face and changes no text contrast (D9).
6. WHILE Reduced_Motion is off and Busy_Mode is off, THE Fog SHALL drift sideways in a seamless loop that lasts 30 s or more.
7. WHILE Reduced_Motion is on or Busy_Mode is on, THE Fog SHALL keep its position and shape still, with only its opacity changing when the Fog_Level changes.
8. THE Fog SHALL be hidden from assistive technology, because each Task_Card already states its due time as text.
9. THE Fog_Hint SHALL consist of the text `Fog gathers when a task is due within a day.`
10. WHILE the Fog_Hint_Conditions hold, THE Graveyard_Scene SHALL show the Fog_Hint. **(Replaced 2026-11-23 by the one-time Fog_Hint below.)**
11. WHILE at least one of the Fog_Hint_Conditions does not hold, THE Graveyard_Scene SHALL show no Fog_Hint. **(Replaced 2026-11-23.)**
12. THE Graveyard_Scene SHALL derive the Fog_Hint_Conditions on every render, in the Polish_Helper `src/ui/fog-level.ts`, from `state.tasks`, the `newGhosts` and `late` counts of `state.history`, `ghosts` and App_Now of the State_Context, with no new storage key and no new AppState field (D20, D21). **(The "no new storage key" part is replaced 2026-11-23; "no new AppState field" stays.)**
13. WHILE the Fog_Hint is shown, THE Graveyard_Scene SHALL draw the Fog_Hint on a panel in the card colour #2B2257 centred vertically in the Graveyard_Scene, with the panel's vertical centre within 1 px of the Graveyard_Scene's vertical centre, the panel's bounding rect inside the Graveyard_Scene's bounding rect and the panel's bottom edge above the top edge of the Fog's bounding rect, so that the Fog_Hint covers none of the Fog it explains, and with the panel painted above the Backdrop (D9), so that Scene_Brightness leaves the Fog_Hint undimmed (GT-08 criterion 4.2).
14. THE Fog_Hint text SHALL have a contrast of at least 4.5:1 against the Fog_Hint panel.
15. WHILE the Fog_Hint is shown and the viewport is 360 px wide, THE Fog_Hint SHALL cause no horizontal scrolling (`document.documentElement.scrollWidth` at 360 or less) and no clipped text.
16. THE Fog_Hint SHALL be exposed to assistive technology as ordinary text, with no element from the Fog_Hint up to the document root carrying `aria-hidden="true"`, an `aria-live` attribute or a live region role (`alert`, `log`, `marquee`, `status` or `timer`).
17. WHILE the First_Run_Hint is shown, THE Task_Screen SHALL show no Fog_Hint (D20).

**Change 2026-11-23 (developer).** The Fog_Hint is a one-time hint. This replaces criteria 10 and 11 and the "no new storage key" part of criterion 12. Criteria 13 to 17 still apply, except where the Look below changes the panel.

**Fix 2026-11-23 (Claude review).** (1) A Replay during the disperse mounts a fresh Fog_Hint that condenses from the start; no hint element stays mounted after its disperse ended. (2) The misty panel gradient is closest-side and fully transparent at every edge. (3) The calm fade classes keep letter-spacing 0.04em, so Reduced_Motion and Busy_Mode show no spacing jump.

Behaviour
18. THE Graveyard_Scene SHALL show the Fog_Hint only WHILE showFogHint returns true, the First_Run_Hint is not shown (criterion 17) and the hint was never dismissed in this browser.
19. WHEN the Fog_Hint appears, THE Fog_Hint SHALL condense over 1.2 s: opacity 0 to 1, filter blur(8px) to blur(0), letter-spacing 0.2em to 0.04em and translateY 6px to 0.
20. WHEN the condense ends, THE Fog_Hint SHALL stay for 8 s of real time (setTimeout, not App_Now, so the demo time buttons do not dismiss it); WHILE the pointer is over the hint or the hint has keyboard focus, THE timer SHALL pause and SHALL resume when both end.
21. WHEN the 8 s end, or the user clicks, taps or presses Enter or Space on the Fog_Hint, or the Fog_Hint_Conditions stop holding while it is on screen, THE Fog_Hint SHALL disperse over 1.6 s: opacity 1 to 0, filter blur(0) to blur(10px), letter-spacing 0.04em to 0.3em and translateX 0 to 16px, and THEN the element SHALL be removed.
22. WHEN the disperse starts, for any reason, THE app SHALL record the hint as seen, and THE Fog_Hint SHALL NOT show again in this browser, including after a reload; only the "Replay fog hint" demo button or clearing the site data brings it back.
23. WHILE Reduced_Motion or Busy_Mode applies, THE Fog_Hint SHALL change only its opacity (200 ms in, 200 ms out), with no blur, no letter-spacing change and no movement; the 8 s timer, the tap and the once-only rule SHALL stay unchanged.
24. WHILE the scene is frozen (`gt-frozen`), THE Fog_Hint SHALL be fully visible and still, with no timers.

Look
25. THE Fog_Hint SHALL use the current font, text colour #EDE7FF, text-shadow `0 0 6px rgba(237,231,255,0.6), 0 0 16px rgba(196,181,253,0.35)` and a lighter weight (400, the lightest Nunito weight shipped), on a misty panel: a radial gradient from #2B2257 at about 90 % opacity in the middle to transparent at the edges, with no hard border.
26. THE Fog_Hint SHALL keep its position (criterion 13), its 4.5:1 contrast against #2B2257 (criterion 14), a height of at least 44 px, FOCUS_RING on keyboard focus, and no horizontal scrolling or clipped text at 360 px (criterion 15).

Accessibility
27. THE Fog_Hint SHALL be a `<button type="button">` whose visible text is FOG_HINT_TEXT and whose accessible name is that text followed by "Dismiss" (a `.sr-only` " Dismiss"); criterion 16 stays.

Storage and demo
28. THE app SHALL keep the flag under the separate key `ghost-tasks:fog-hint-seen` with the value '1', and SHALL NOT change AppState, the `ghost-tasks:v1` data, validateStoredState or the backup logic.
29. THE storage layer SHALL export readFogHintSeen (true only for exactly '1'), writeFogHintSeen and clearFogHintSeen; none SHALL throw, and each SHALL return false when storage is unavailable or throws. A failed read or write SHALL show no storage notice, and writing is not paused in demo time.
30. THE Demo_Panel SHALL have a DEMO-ONLY button "Replay fog hint" that clears the flag in memory and the key, so the Fog_Hint can show again.
### Requirement 6: First-run hint and empty state (Should have)

**User Story:** As a new student, I want the empty screen to explain what ghosts mean, so that I understand the app before I add a task.

#### Acceptance Criteria

1. THE Task_Screen SHALL derive First_Run on every render from the State_Context, with no new storage key and no new AppState field (D13).
2. WHILE `state.tasks` is empty, THE Task_Screen SHALL show the Empty_State inside the Graveyard_Scene, with the GT-06 texts unchanged (D11).
3. WHILE `state.tasks` is empty, THE Task_List SHALL show its "Tasks" heading and no empty-state text (D11).
4. WHILE First_Run holds, THE Empty_State SHALL include the First_Run_Hint `If a task passes its due time, it rises here as a ghost. Complete the task to set its ghost free.`
5. THE Empty_State_Art SHALL be a still SVG drawing in the colours of ui-style.md, hidden from assistive technology, with no animation in any motion mode and no Ghost_Figure (D12).
6. WHILE `state.tasks` is empty and the viewport is 360 x 640 or 360 x 800, with or without the recovered Storage_Notice, THE Task_Screen SHALL keep the bounding rects of the Empty_State texts and of the Empty_State_Art free of any intersection with an area above 0 px² with the Add_Button's bounding rect, at scroll offset 0 and at the maximum scroll offset.
7. THE Empty_State text SHALL have a contrast of at least 4.5:1 against its background and, at 360 px width, cause no horizontal scrolling and no clipped text.
8. WHILE `state.tasks` is not empty, THE Task_Screen SHALL show no Empty_State_Art and no First_Run_Hint.
9. WHILE `state.tasks` is empty and the viewport is 360 px wide, so that the Graveyard_Scene is 328 px wide, THE Graveyard_Scene SHALL contain the whole Empty_State, with the bounding rect of every Empty_State text and of the Empty_State_Art inside the Graveyard_Scene's bounding rect and no clipped text or art, at the empty-scene height fixed in design.md (D11).

### Requirement 7: Lighter Phantom and Wraith flames (Should have)

**User Story:** As a student, I want the Phantom and Wraith flames to glow like the approved drawings, so that the bigger ghosts look lit, not heavy.

#### Acceptance Criteria

1. THE Outer_Paint of the Phantom and of the Wraith SHALL give, at every y from 66 to 145, the same colour as the GT-07 Outer_Paint, so the body is unchanged.
2. THE Outer_Paint of the Phantom and of the Wraith SHALL give, at the Flame_Mid_Y, a colour whose relative luminance is at least 1.5 times that of main[2] and at most that of main[1] (D14).
3. THE Outer_Paint of the Phantom and of the Wraith SHALL give main[2] at the Flame_Tip_Y and at every y above the Flame_Tip_Y.
4. THE Ghost_Figure SHALL keep the Wisp paints, the middle-layer paints and the white inner layer of every Tier unchanged.

### Requirement 8: Add_Button and the first card

**User Story:** As a keyboard user, I want the focused control to be fully visible, so that the fixed "+" button never hides what I am about to press.

#### Acceptance Criteria

1. WHILE neither the Task_Form nor the Delete_Dialog is open, WHEN keyboard focus moves by Tab or Shift+Tab to a focusable element other than the Add_Button, at a viewport of 360 x 640 or 360 x 800, THE Task_Screen SHALL scroll so that the focused element's bounding rect intersects the Add_Button's bounding rect with an area of 0 px² (D15).
2. THE Add_Button SHALL keep its GT-09 size and position, so that at scroll offset 0 the Add_Button may still cover part of the first Task_Card's Delete button until the student scrolls (D15).

### Requirement 9: Verification and delivery

**User Story:** As a developer, I want every rule tested and the page checked in a real browser, so that GT-11 deploys a verified screen.

#### Acceptance Criteria

1. THE Polish_Helpers SHALL be pure functions (no clock, storage, window or document access) whose only imports are `../domain/index.ts` and `./format.ts`, listed in PURE_MODULES and KNOWN_PRODUCTION_MODULES in `src/ui/ui-scan.test.ts`, with every other new file in `src/ui/` listed in KNOWN_PRODUCTION_MODULES, as GT-08 and GT-09 did.
2. THE property tests SHALL show that the Fog_Level is always from 0 to 3, equals min(3, number of Upcoming_Tasks) by a plain counting model, and keeps its value when a completed task, an overdue task or a task due more than 24 hours after App_Now is added, that First_Run holds exactly when both the task count and the history count are 0, and that the Fog_Hint shows exactly when the Fog_Hint_Conditions hold, checked against a plain model that tests the three conditions one by one, the third as "no `DayRecord` has `newGhosts` above 0 or `late` above 0", over generated histories that include records with only `newGhosts` above 0, records with only `late` above 0 and records with both at 0.
3. THE unit tests SHALL check the document title, the theme-color tag and the favicon rules of Requirement 4, and the Outer_Paint rules of Requirement 7.
4. THE component tests SHALL cover the Fog_Level for 0, 1 and 4 Upcoming_Tasks, the still Fog under Reduced_Motion and in Busy_Mode, the Empty_State with and without the First_Run_Hint, no Empty_State once a task exists, the Fog_Hint shown with one Upcoming_Task and no history, the Fog_Hint hidden once `ghosts` is not empty, the Fog_Hint hidden when a `DayRecord` has `newGhosts` above 0, a ghost created with the demo-only past due time (Backdated_Add) and then completed late keeping the Fog_Hint hidden afterwards, including while it dissolves, the Fog_Hint never shown together with the First_Run_Hint, the sky viewport's `preserveAspectRatio` of `xMaxYMin slice` with the hills viewport keeping `xMidYMax slice` (criterion 1.5), and the scene root that keeps its Scene_Ghosts' stacking inside (criterion 1.1).
5. THE delivery SHALL run the Check_Script and show the output of the modes `stack` (1.2 to 1.5, the moon check of 1.5 in the one-row, two-row and empty scenes and the moon-glow check of 1.5 in the two-row scene), `fonts` (2.1 and 2.2 on the Task_Screen with the Task_Form open, 2.7 on the Status_Worst_View), `press` (3.1 to 3.6, once with and once without emulated `prefers-reduced-motion: reduce`), `fog` (5.13 to 5.16, including the Fog_Hint's vertical centre against the Graveyard_Scene's and its bottom edge against the top edge of the Fog, on the Task_Screen at 360 px width with one Upcoming_Task, so Fog_Level 1, no ghost and no history), `empty` (6.6, 6.7 and 6.9) and `focus` (8.1), each printing what it measured and exiting with code 0 only if its criteria hold.
6. THE delivery SHALL show one `stack` run of the Check_Script made before the fix of Requirement 1, in which at least one Sample_Point returns an element inside a Scene_Ghost and the moon-glow circle's bounding rect in the two-row scene extends past the Graveyard_Scene's bounding rect, which proves that the check sees both the stacking bug and the sky crop.
7. THE delivery SHALL re-run the GT09_Script modes `tab`, `motion`, `motion -Full` and `boxes` and show their output, each exiting with code 0.
8. THE delivery SHALL, after `npm run build`, search every file in `dist` for "http" and list every hit with its file, position, surrounding text and class: XML namespace name, licence text, message text or attribute name (D5), and list every font `url()` reference in the built CSS.
9. IF a hit of the `dist` search falls outside the four classes of criterion 8, or sits in a `url()`, `src`, `href` or import that the page loads, or a listed font `url()` reference has a scheme or a host (criterion 2.3), THEN THE delivery SHALL count the search as failed.
10. THE delivery SHALL show that each file in `dist/licenses/` has the same SHA-256 hash as the matching Font_Package `LICENSE` file.
11. THE delivery SHALL take headless Edge screenshots, at 360 x 800 unless stated, of only these six views: the main screen with one Scene_Ghost of each Tier, the First_Run Empty_State, the Empty_State with the recovered Storage_Notice at 360 x 640, the Fog_Hint with Fog_Level 1 and no Scene_Ghost, the Demo_Panel open after scrolling 200 px, and the Status_Worst_View.
12. IF, after two rounds of fixes (one round is one set of edits followed by a re-run of the checks and screenshots of criteria 5 to 11), any check still fails or any screenshot still contradicts a rule in this spec, ui-style.md or docs/visual-design.md, THEN THE delivery SHALL stop before the commit, list each failure and ask the developer.
13. THE delivery SHALL change no file in `src/domain/`, `src/storage/` or `src/state/` and add no package other than the Font_Packages, as shown by the list of changed files and the `package.json` diff, and SHALL show the output of `npm test`, `npm run build` and `npm run lint` each exiting with code 0, and of `npm run dev` answering HTTP 200 at its root URL before it is stopped.
14. WHEN every check in criteria 5 to 11 and 13 passes, THE delivery SHALL make one local commit "GT-10: <summary>" with every file staged by its path, including this spec's files with `tasks.meta.json` and the GT-09 files `.kiro/specs/mobile-accessibility/tasks.md` and `.kiro/specs/mobile-accessibility/tasks.meta.json`, with no `git add .` or `git add -A`, and with no push.
15. IF the developer confirms that Requirement 6, Requirement 7 or both are cut under D18 and D19, THEN THE delivery SHALL drop only the parts of Requirement 9 that verify each cut requirement, record in tasks.md each cut requirement, the date of the cut and each dropped part, before the commit remove every production or test file written only for a cut requirement and revert every partial edit made for a cut requirement to a shared file, so that the commit contains no code of a cut requirement and no untested code ships, count no criterion of a cut requirement as a rule of this spec under criterion 12, and make the commit of criterion 14 when every remaining check of criteria 5 to 11 and 13 passes, where the parts that verify Requirement 6 are `src/ui/first-run.ts` in criterion 1, the First_Run property in criterion 2, the Empty_State tests in criterion 4 (with and without the First_Run_Hint, and no Empty_State once a task exists) and its test that the Fog_Hint is never shown together with the First_Run_Hint, the whole `empty` mode in criterion 5 (6.6, 6.7 and 6.9) and the screenshots of the First_Run Empty_State and of the Empty_State with the recovered Storage_Notice in criterion 11, and the part that verifies Requirement 7 is the Outer_Paint unit test in criterion 3; the Fog_Hint rule in `src/ui/fog-level.ts`, the Fog_Hint property, the other Fog_Hint component tests, the `fog` mode and the Fog_Hint screenshot verify Requirement 5 and stay.

## Dependency request

tech.md asks for the package name, its purpose and why the existing tools are not enough. The developer approved this request with this requirements document; the delivery installs both packages at exactly 5.3.0 when the tasks reach the font step.

| Package | Version | Licence | Purpose |
|---|---|---|---|
| `@fontsource-variable/fredoka` | 5.3.0, exact | OFL-1.1 | Fredoka as a variable woff2 font whose weight axis covers 500, 600 and 700, with `@font-face` CSS that references the package's own font files, which Vite copies into the build; Heading_Font |
| `@fontsource-variable/nunito` | 5.3.0, exact | OFL-1.1 | Nunito packaged the same way, weight axis covering 400, 600 and 700; Body_Font |

Facts from the npm registry, checked for this spec: both 5.3.0 releases declare the licence OFL-1.1, list no dependencies of their own, export their `LICENSE` file, and unpack to about 251 kB (Fredoka) and 311 kB (Nunito) ([fredoka 5.3.0](https://registry.npmjs.org/@fontsource-variable/fredoka/5.3.0), [nunito 5.3.0](https://registry.npmjs.org/@fontsource-variable/nunito/5.3.0)).

Why the existing tools are not enough:

- Tailwind CSS sets `font-family` names but ships no font files.
- Vite bundles the files that a stylesheet imports, but the project has no font files to import.
- System fonts: Fredoka and Nunito are not system fonts on Windows, macOS, Android or iOS, so the browser would draw a fallback font and the font rule of ui-style.md would not hold.
- A Google Fonts `<link>` requests fonts.googleapis.com and fonts.gstatic.com at runtime, which tech.md forbids.
- Hand-copied woff2 files would work without a dependency, but the files, their version and their licence text would be copied by hand with no integrity hash in `package-lock.json`, and the `@font-face` rules and unicode ranges would be written by hand. The packages pin the files to 5.3.0 with an integrity hash and ship the `@font-face` CSS and the `LICENSE` file.

## Decisions

- D1: display only; the Fog_Level, the Fog_Hint and First_Run are derived in `src/ui/` from State_Context values on every render, and no file in `src/domain/`, `src/storage/` or `src/state/` changes, because all three are display rules and structure.md lets `src/ui/` read the state and the domain (decided by Kiro).
- D2: the Graveyard_Scene root becomes its own stacking context (CSS `isolation: isolate`), because the Scene_Ghost z-indexes (such as 174) then order ghosts only among themselves; the check also covers the Add_Button, which is fixed with no z-index and has the same bug when the page scrolls the scene behind it, and samples three points per button instead of the centre only, because the reported tap landed on the left half of "+1 day" (decided with the developer).
- D3: the Font_Packages go into `dependencies` with an exact version (`--save-exact`), because their files ship in the built site and the Status_Worst_View measurement depends on the exact font metrics; the font files load from the site's own origin like the JavaScript bundle, through URLs with no scheme and no host that Vite writes from its `base` setting (GT-11 sets `base` for GitHub Pages, so the URLs need not be relative), so no request leaves the site (decided with the developer).
- D4: each package's `LICENSE` is copied unchanged to `public/licenses/fredoka-OFL.txt` and `public/licenses/nunito-OFL.txt`, which Vite copies into `dist/licenses/` as they are, and the README records the fonts, because the OFL requires its text and the copyright notice to travel with every copy of the fonts and `dist` is what GitHub Pages serves; a SHA-256 comparison after the build catches a copy that drifts from the installed version (decided by Kiro).
- D5: a `dist` hit for "http" is allowed only as an XML namespace name (for example the SVG namespace in the favicon and in React DOM), licence text (inside `dist/licenses/` or a legal comment), message text (a URL inside an error string, such as React's error links) or attribute name, where attribute name covers only the exact strings `http-equiv` and `httpEquiv` (React DOM's attribute-name map and its `<meta http-equiv>` lookup) and no other attribute name, because none of these is fetched; any hit outside these four classes fails the search (decided with the developer at the group A stop; the attribute-name class added on 2026-11-22).
- D6: the hover and pressed colour is #FF9C4B (pumpkin mixed 15% towards white; #3A2028 on it is about 7.1:1, up from 6.3:1 on #FF8A2B) and the press shrinks to 0.95; the colour also shows while pressed, because Tailwind v4 applies `hover:` only on devices that can hover, so touch users and Reduced_Motion users still get press feedback (decided with the developer).
- D7: dialogs fade in only; closing stays instant, because GT-06 restores focus on the dialog's `close` event and an exit animation of a top-layer dialog would delay that event or split the close in two (decided with the developer).
- D8: the Fog shows Upcoming_Tasks (due within the next 24 hours), capped at 3, because the Scene_Brightness already shows Soul_Energy and the Scene_Ghosts already show how many tasks are overdue and for how long, while nothing in the scene shows deadlines that are about to pass; a task leaves the Fog when the task turns into a ghost, so the Fog reads as ghosts gathering, and 24 hours matches the Wisp window; the Fog_Hint (criteria 5.9 to 5.17, D20) explains the Fog in words until the student's first ghost appears (decided with the developer).
- D9: the Fog is part of the Backdrop, under the GT-08 dim rect, so every Scene_Ghost paints over the Fog and the Scene_Brightness dims the Fog with the rest of the sky (decided by Kiro).
- D10: the Fog drifts by a CSS animation that the existing `gt-mode-busy` and `gt-mode-reduced` scene classes and the `prefers-reduced-motion` rule switch off, as the sky stars are switched off in GT-07 (decided by Kiro).
- D11: while `state.tasks` is empty, the Empty_State sits inside the empty Graveyard_Scene on a card-coloured panel, and the Task_List keeps only its heading; reason: with the three-line recovered Storage_Notice at 360 x 640, the Task_List's empty texts start about 536 px from the top and the first text wraps to two lines at 328 px (both estimated from the current classes), and the Add_Button's top edge is at 560 px, so text below the Status_Row cannot stay clear of the Add_Button at scroll offset 0, while the empty scene has 240 px free; GT-06 Requirement 4.1 still holds because it names the Task_Screen, not the Task_List, but the GT-06 design and its Task_List tests place the texts in the list; the Empty_State fits inside the empty Graveyard_Scene at its 328 px width with no clipped text or art (Requirement 6.9), and if the current empty-scene height is not enough, the empty Graveyard_Scene grows to a taller fixed height while `state.tasks` is empty, a height that design.md fixes and records (decided with the developer).
- D12: the Empty_State_Art is a "sleeping graveyard": a few lavender "z" shapes drawn as SVG paths rising from a tombstone, still in every motion mode and without a Ghost_Figure, because a ghost means one overdue task and the art must mean "no tasks" (decided by Kiro).
- D13: First_Run uses `state.tasks` and `state.history` only; settlement adds a history record only on a day with a new ghost or a completion, so a student who adds and deletes tasks before any task is completed or haunted sees the First_Run_Hint again (decided by Kiro).
- D14: the Phantom and Wraith Outer_Paint keeps its stops up to y 66 and adds two above: a 50% mix of main[1] and main[2] at the Flame_Mid_Y and main[2] at the Flame_Tip_Y; the flame base continues the head-top colour main[2], because ui-style.md requires no visible edge where the head meets the flame and the approved body gradient ends in main[2] at the head top (decided with the developer).
- D15: the cheap fix is a bottom `scroll-padding` on the page scroller as tall as the Add_Button plus its bottom offset and a small margin, so Tab focus scrolls each control clear of the Add_Button; the pointer layout at scroll offset 0 stays as GT-09 verified, because the Delete button is only partly covered (about 21 x 18 px), its visible part still takes taps, one scroll reveals it, and removing the cover needs a layout change that GT-06 and GT-09 approved; Requirement 8.1 applies only while neither the Task_Form nor the Delete_Dialog is open, because a modal dialog sits in the top layer above the Add_Button, so a dialog control that overlaps the Add_Button's rect is not covered by it (decided with the developer).
- D16: the GT-10 checks live in a new Check_Script that copies the GT09_Script's seed and helpers, and the GT09_Script stays unchanged, so GT-09's verified modes run exactly as before (decided by Kiro).
- D17: two helper modules, `src/ui/fog-level.ts` and `src/ui/first-run.ts`, one per concern as GT-09 D8 did, so each gets its own tests (decided by Kiro).
- D18: Requirements 6 and 7 are Should have and are cut first, Requirement 6 under roadmap "Cutting scope" item 2 (decided with the developer).
- D19: the tasks document puts Requirements 1 to 5 and their checks first, followed by a checkpoint, then Requirements 6 and 7 in separate tasks after that checkpoint, so that Requirements 6 and 7 can be cut without losing the GT-10 commit; Requirement 9.15 names the checks each cut drops; after the group A checkpoint passes, the delivery stops and reports the results to the developer before starting Requirements 6 and 7, and the developer then decides whether to continue or to cut them under 9.15, so the GT-10 commit comes only after that decision (decided with the developer).
- D20: the Fog_Hint rule lives in `src/ui/fog-level.ts`, next to the Fog_Level, because the rule reads the Fog_Level and belongs to the Fog of Requirement 5 (Must have): a separate module would have to import `./fog-level.ts`, which criterion 9.1 does not allow, or count the Upcoming_Tasks a second time, and `src/ui/first-run.ts` would tie a Must have rule to the Should have Requirement 6 that criterion 9.15 may remove; the Fog_Hint and the First_Run_Hint exclude each other by derivation, because First_Run needs an empty `state.tasks`, which gives Fog_Level 0, so criterion 5.17 and its component test check a fact that already follows from the rules (decided with the developer).
- D21: the third Fog_Hint_Condition reads both `newGhosts` and `late`, because a late completion means the task was overdue and therefore a ghost. A ghost that appears as time passes, by a demo time jump or while the app was closed is recorded in `newGhosts` by the next settlement. A ghost made by the Backdated_Add with a due time before `energyUpdatedAt` gets no `newGhosts` record, because the provider adds the task with `now` equal to its past `dueAt` and `settleEnergy` records `newGhosts` only for due times from `energyUpdatedAt` to `now` (GT-06 D1). The `late` condition closes that gap when the student completes such a ghost: `completeTask` files `late` + 1 in the `DayRecord` of `localDate(now)` in the same reducer step that sets `completedAt`, whatever the task's `createdAt`. The App's complete handler dispatches at once and the dissolve plays afterwards, so the Fog_Hint stays hidden while that ghost dissolves and after it. Two exceptions remain and are accepted: a Backdated_Add ghost that is deleted rather than completed leaves no `DayRecord`, so the Fog_Hint may return once an Upcoming_Task exists; and the 365-record history limit may drop every `DayRecord` with `newGhosts` or `late` above 0, so the Fog_Hint may return after a year. Neither exception changes data (decided with the developer).
- D40: only the sky viewport of the Backdrop (moon, craters and stars) changes its `preserveAspectRatio` from `xMidYMin slice` to `xMaxYMin slice`, and the hills viewport keeps `xMidYMax slice`; reason: in scenes taller than one row the slice scales the 400 × 300 viewBox by the height and crops both sides, which pushes the moon and its glow past the right edge (at 328 px width: moon right edge at 336.8 px and glow at 360.3 px in the 320 px empty scene, glow at 348 px in the 300 px two-row scene), while anchoring the sky to the right keeps both inside (moon 287.5 px and glow 310.9 px in the empty scene, moon 290 px and glow 312 px in the two-row scene); at one-row height the width sets the scale at every scene width of 328 px or more, so no horizontal crop happens and the one-row scene is unchanged; the left edge is cropped instead, which at 328 px width moves the two leftmost stars out of the two-row scene, and those two plus the edge of a third out of the 320 px empty scene (decided with the developer).

## Notes for review

Decisions the developer should check: none open. The developer agreed D2, D3, D6, D7, D8, D11, D14, D15, D19, D20, D21 and D40 and approved the dependency request with this requirements document.

What judges will see that departs from ui-style.md or docs/visual-design.md:

- The Fog is a new scene element that docs/visual-design.md section 10 does not list, and product.md's visual principles list no mapping for it (D8).
- #FF9C4B, the hover and pressed colour, is not in the ui-style.md palette (D6).
- The Empty_State and its "sleeping graveyard" art sit inside the scene along its bottom edge, below the moon, which docs/visual-design.md section 10 does not show (D11, D12).
- The Fog_Hint is new on-screen text centred vertically in the scene, between the moon and the Fog, which docs/visual-design.md section 10 does not show (criteria 5.9 to 5.17, D20).
- The favicon shows a Wisp that stands for the app, not for one overdue task; it appears only in the browser tab, outside the scene.
- The Phantom and Wraith flame middle uses a mix of main[1] and main[2] that the tier table in docs/visual-design.md section 5 does not list (D14).
- In taller scenes (the two-row scene and the empty scene) the sky shifts so its left edge is cropped instead of both sides; the moon stays whole in the upper right, and the two leftmost stars fall outside the scene (D40).

Other notes:

- The checks need `%TEMP%\gt09-check.ps1` from GT-09. If that file is gone, the delivery stops and asks the developer before rebuilding it from the GT-09 design table.
- With the real fonts the Status_Worst_View may overflow the GT-08 width budget, which used estimated font metrics. A fix stays inside the two-round limit of Requirement 9.12.

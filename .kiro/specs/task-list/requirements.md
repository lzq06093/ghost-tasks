# Requirements Document

## Introduction

This spec (backlog item GT-06) covers the task list screen of Ghost Tasks: the `App.tsx` layout, task cards sorted by due time, an empty state, add and edit forms with validation messages, delete with confirmation, and complete. It also covers one demo-only state action that adds a task with a past due time (D1). Components live in `src/ui/` and use only `src/state/index.ts` and `src/domain/index.ts`.

Out of scope: the graveyard and ghosts (GT-07), the Soul Energy meter and streak badge (GT-08), font downloads, fog and art (GT-10), storage or save-failure notices, any change to `src/domain/` or `src/storage/`, and new dependencies.

## Glossary

- **Task_Screen**: the page rendered by `App.tsx`: the "Ghost Tasks" heading, a Scene_Area and a Status_Row (empty placeholders kept for GT-07 and GT-08), the Task_List and the Add_Button.
- **Task_List**: the list of Task_Cards on the Task_Screen.
- **Task_Card**: one rounded card that shows one task.
- **Open_Task**: a task whose `taskStatus` at App_Now is `active` or `haunted`.
- **Completed_Task**: a task whose `taskStatus` at App_Now is `done` or `exorcised`.
- **Done_Group**: a native `<details>` element titled "Done (n)" that holds the Task_Cards of Completed_Tasks.
- **Add_Button**: the round "+" button centred at the bottom of the Task_Screen.
- **Task_Form**: a native modal `<dialog>` with the fields Title, Subject (optional) and Due (`datetime-local`), in add mode or edit mode.
- **Delete_Dialog**: a native modal `<dialog>` that asks to confirm a delete.
- **Status_Text**: the written status on a Task_Card (Requirement 3).
- **App_Now**, **Local_Instant**, **Datetime_Local_Value**, **Demo_Time_Control**, **State_Context**: as defined in the state-clock spec (GT-05).
- **Demo_Mode**: a State_Context flag, true from the moment the Demo_Time_Control opens (by `?debug=1` or Alt+Shift+T) until the page reloads (D3).
- **Backdated_Add**: the demo-only State_Context action `addTaskBackdated` of Requirement 9.

## Requirements

### Requirement 1: Screen layout

**User Story:** As a student on a phone, I want one clear dark screen with my tasks, so that I see what is due at a glance.

#### Acceptance Criteria

1. THE Task_Screen SHALL show, from top to bottom, the "Ghost Tasks" heading, the Scene_Area, the Status_Row, the Task_List and the Add_Button (D2).
2. THE Task_Screen SHALL use the night-sky dark background #171230, body text #EDE7FF, secondary text #A99FCB, card background #2B2257 and a system font stack (D2).
3. WHILE the viewport is 360 px wide, THE Task_Screen SHALL show all content without horizontal scrolling.
4. THE Add_Button SHALL be a round pumpkin #FF8A2B button of at least 56 px with a dark brown #3A2028 "+" and the accessible name "Add task", fixed at the bottom centre without covering the last Task_Card.

### Requirement 2: List and order

**User Story:** As a student, I want my tasks ordered by due time, so that the next deadline is on top.

#### Acceptance Criteria

1. THE Task_List SHALL show every Open_Task, sorted by the moment of `dueAt` ascending, with ties ordered by `createdAt` and then by id (D4).
2. THE Task_Screen SHALL show Completed_Tasks inside the Done_Group below the Open_Tasks, sorted by the same rule, closed by default (D5).

### Requirement 3: Task card

**User Story:** As a student, I want each card to say in words how my task stands, so that I need not read colours.

#### Acceptance Criteria

1. THE Task_Card SHALL show the title, the subject when not empty, the due date and time in English in the browser's time zone (for example "Mon, Nov 16, 3:00 PM"), and the Status_Text, all rendered as text.
2. WHILE a task is `active`, THE Task_Card SHALL show "Due now" when `dueAt` is less than one minute after App_Now, and otherwise "Due in N <unit>" (D6).
3. WHILE a task is `haunted`, THE Task_Card SHALL show "N <unit> overdue" in blush #FF9EB5, with N at least 1 (D6).
4. THE Task_Card SHALL show "Done on time" for a `done` task and "Done late (exorcised)" for an `exorcised` task (D6).
5. WHILE a task is an Open_Task, THE Task_Card SHALL show the pill buttons Complete, Edit and Delete.
6. WHILE a task is a Completed_Task, THE Task_Card SHALL show only the Delete button (domain D6).
7. THE Task_Card buttons SHALL have accessible names that include the task title, for example "Complete Essay draft".

### Requirement 4: Empty state

**User Story:** As a new student, I want a friendly hint when there is nothing to show, so that I know how to start.

#### Acceptance Criteria

1. WHILE the AppState holds no task, THE Task_Screen SHALL show the text "No tasks yet. The graveyard is quiet tonight." and the hint "Press + to add your first study task."
2. WHILE every task is a Completed_Task, THE Task_Screen SHALL show "All clear! No open tasks." above the Done_Group.

### Requirement 5: Add a task

**User Story:** As a student, I want to add a study task with a due time, so that the app can watch the deadline for me.

#### Acceptance Criteria

1. WHEN the Add_Button is pressed, THE Task_Form SHALL open in add mode with empty Title and Subject and Due set to the next full hour after App_Now (D7).
2. WHEN the add Task_Form is submitted, THE Task_Form SHALL convert Due with `localInputToInstant` and run `validateTaskInput` with App_Now.
3. IF validation returns errors or Due converts to null, THEN THE Task_Form SHALL stay open and show the message of Requirement 7 next to each failing field.
4. WHEN validation passes, THE Task_Form SHALL call `addTask` and close only if the action returns true.
5. IF an action returns false after validation passed, THEN THE Task_Form SHALL stay open and show "Could not save. Please check the fields and try again." (D8).

### Requirement 6: Edit a task

**User Story:** As a student, I want to fix a task's title, subject or due time, so that my list stays right.

#### Acceptance Criteria

1. WHEN Edit is pressed on a Task_Card, THE Task_Form SHALL open in edit mode prefilled with the task's title, subject and due time as a Datetime_Local_Value.
2. WHEN the edit Task_Form is submitted, THE Task_Form SHALL build a TaskPatch with only the fields whose normalised value differs from the task, validate it with `validateTaskPatch` at App_Now, and call `updateTask` only if the patch is valid.
3. WHEN the edit Task_Form is submitted with no changed field, THE Task_Form SHALL close without calling an action (D9).
4. WHILE the edited task is `haunted` at App_Now, THE Task_Form SHALL disable Due, show "Overdue tasks keep their due time.", and leave `dueAt` out of the TaskPatch (domain D13).
5. WHEN `updateTask` returns true, THE Task_Form SHALL close; otherwise Requirement 5.5 applies.

### Requirement 7: Validation messages

**User Story:** As a student, I want plain English messages, so that I know how to fix a field.

#### Acceptance Criteria

1. THE Task_Form SHALL map `title-empty` to "Give your task a title.", `title-too-long` to "Keep the title to 80 characters or fewer.", `subject-too-long` to "Keep the subject to 40 characters or fewer.", `due-invalid` to "Pick a valid due date and time." and `due-in-past` to "Pick a due time that is not in the past.", with the numbers taken from TITLE_MAX_LENGTH and SUBJECT_MAX_LENGTH.
2. WHEN the Task_Form shows a message, THE Task_Form SHALL link the message to its field with `aria-describedby`, set `aria-invalid` on the field, and announce the messages in an `aria-live="polite"` region.
3. THE Task_Form SHALL accept titles of any length into the input and leave length checks to the domain validation, so length counts code points (D10).

### Requirement 8: Delete and complete

**User Story:** As a student, I want to finish or remove a task, with a safety check on delete, so that I do not lose a task by mistake.

#### Acceptance Criteria

1. WHEN Delete is pressed on a Task_Card, THE Delete_Dialog SHALL open with the text "Delete “<title>”? This cannot be undone." and the buttons Cancel and Delete, with focus on Cancel.
2. WHEN Cancel or Escape is pressed in the Delete_Dialog or Escape in the Task_Form, THE Task_Screen SHALL close that dialog without changing data.
3. WHEN Delete is pressed in the Delete_Dialog, THE Task_Screen SHALL call `deleteTask` and close the Delete_Dialog.
4. WHEN Complete is pressed on a Task_Card, THE Task_Screen SHALL call `completeTask` once, with no confirmation and no undo.
5. WHEN a Task_Card leaves the Task_List after delete or complete, THE Task_Screen SHALL move focus to the Task_List heading (D11).

### Requirement 9: Demo-only past due time (D1)

**User Story:** As a demo presenter, I want to add a task that is already overdue, so that a ghost appears at once in the video.

#### Acceptance Criteria

1. WHILE Demo_Mode is true, THE add Task_Form SHALL show an unchecked checkbox "Allow past due time (demo)".
2. IF Demo_Mode is false or the Task_Form is in edit mode, THEN THE Task_Form SHALL not render the checkbox.
3. WHILE the checkbox is checked, THE add Task_Form SHALL skip the `due-in-past` message and submit through Backdated_Add.
4. WHEN Backdated_Add is called with a `dueAt` earlier than App_Now, THE State_Provider SHALL apply the reducer action `addTask` with `now` equal to that `dueAt`, then the action `tick` with App_Now, and return whether the add was accepted (D12).
5. WHEN Backdated_Add is called with a `dueAt` not earlier than App_Now, THE State_Provider SHALL behave as the normal add action.
6. THE Backdated_Add action, the Demo_Mode flag, the checkbox and the Backdated_Add test SHALL each carry the comment marker `DEMO-ONLY (GT-06 D1)`, so that removal deletes only the marked code.

### Requirement 10: Keyboard and accessibility

**User Story:** As a keyboard or screen-reader user, I want to do everything without a mouse, so that the app works for me.

#### Acceptance Criteria

1. THE Task_Screen SHALL make every action reachable and usable with the keyboard, with a visible lavender #C9B6FF focus ring on every focusable element.
2. WHEN a Task_Form or Delete_Dialog opens, THE Task_Screen SHALL open the dialog with `showModal()` and move focus to its first field or to Cancel.
3. WHEN a Task_Form or Delete_Dialog closes, THE Task_Screen SHALL return focus to the element that opened the dialog, unless Requirement 8.5 applies.
4. THE Task_Form SHALL give every input a visible `<label>`.
5. THE Task_Screen SHALL keep text contrast at WCAG AA (4.5:1 for body text) against its background colour.
6. THE `src/ui/` code SHALL render user text only as React text and use no `dangerouslySetInnerHTML`.

### Requirement 11: Tests and delivery

**User Story:** As a developer, I want a few focused tests and a checked commit, so that GT-07 starts on a working screen.

#### Acceptance Criteria

1. THE UI tests SHALL cover: list order by due moment with Completed_Tasks in the Done_Group; Status_Text for each status; add form messages and a valid add; edit of a haunted task sends no `dueAt`; Delete_Dialog Cancel keeps the task and Delete removes it; Complete marks the task done; Backdated_Add creates a ghost and the checkbox is absent outside Demo_Mode; component tests use `React.createElement` and `mount` from `src/state/test-support.ts`, with no new dependency.
2. THE delivery SHALL run `npm test`, `npm run build`, `npm run lint` and `npm run dev` (start, HTTP 200, headless Edge render of the list with one task, stop) and show their output.
3. THE delivery SHALL make one local commit "GT-06: add task list, forms and demo past-due option" with files staged by name, including `.kiro/specs/state-clock/tasks.md`, `.kiro/specs/state-clock/tasks.meta.json` and this spec's files, and no push.

## Decisions

- D1 (developer-decided, 2026-11-16): domain rule D5 stays; past due times exist only as the demo-only Backdated_Add, offered while Demo_Mode is true, isolated for later removal. Known side effects: `createdAt` equals the backdated `dueAt`, and no `newGhosts` is recorded for that ghost.
- D2: the Scene_Area and Status_Row are empty placeholders and fonts stay system fonts until GT-10, because GT-07, GT-08 and GT-10 own them (decided by Kiro).
- D3: Demo_Mode lives in the State_Context and stays true until reload once the Demo_Time_Control opens, because the panel's open state is local to that component and Escape in a dialog would also close the panel (decided by Kiro).
- D4: sort by the parsed moment with `createdAt` and id as tie-breakers, because strings with different offsets do not sort by time and the order must be stable (decided by Kiro).
- D5: Completed_Tasks go into a closed native `<details>` group, because open tasks stay in focus and `<details>` is keyboard-ready with no code (decided by Kiro).
- D6: Status_Text uses whole units rounded down: minutes under 1 hour, hours under 24 hours, days from 24 hours, singular for 1; "exorcised" gets "Done late" so judges understand it (decided by Kiro).
- D7: Due defaults to the next full hour after App_Now, because an empty `datetime-local` is slow to fill on phones (decided by Kiro).
- D8: a rejected action after passing validation (for example, the clock passed the due time while the form was open) keeps the form open with a general message (decided by Kiro).
- D9: an unchanged edit closes without an action, because `updateTask` rejects an empty patch (decided by Kiro).
- D10: no `maxLength` attribute, because it counts UTF-16 units and would cut emoji titles before the domain's 80 code points (decided by Kiro).
- D11: focus goes to the Task_List heading after delete or complete, because the card that held focus is gone (decided by Kiro).
- D12: Backdated_Add reuses the existing reducer actions `addTask` and `tick`, so the GT-05 reducer action list stays unchanged and settlement happens at once (decided by Kiro).

## Notes for review

- D1 and Requirement 9: while Demo_Offset is 0, saving is on, so a backdated task is saved to real data. Delete it after the demo, or add it during demo time.
- D3 changes the GT-05 State_Context shape (adds Demo_Mode and Backdated_Add); behaviour approved in GT-05 is unchanged.
- jsdom may not implement `HTMLDialogElement.showModal`; the design will add a small test-only stub, not a dependency.
- Load and save failures (`recovered`, `unavailable`, a failed save) are still not shown to the user; a one-line notice may fit GT-09. The wording in Requirements 3 and 4 is visible to judges; check the tone.

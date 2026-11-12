# Ghost Tasks - Product Steering

## What it is
Halloween-themed study task tracker for students.
Single-page web app with no backend.

## Core mechanic
Study task passes due time without completion → becomes a ghost.
Complete task → ghost disappears.
Finish tasks on time → raises Soul Energy.
Leave ghosts around → drains Soul Energy.

## Features in scope
- Add, edit, delete and complete study tasks
- Task fields: title, optional subject, due date and time
- Graveyard scene where overdue tasks float as ghosts
- Three ghost tiers by overdue duration:
  - Wisp: under 24 hours
  - Phantom: 24 to 72 hours
  - Wraith: 72 hours or more
- Soul Energy meter, 0 to 100
- Streak of consecutive good days
- Data saved in browser only (localStorage)

## Never add
- Accounts, login, backend
- Sync, analytics, ads, payments
- AI features, notifications
- Routing

## Principles
### Technical principles
- Small and solid beats large and fragile
- All UI text in English

### Visual principles
- Every spooky element must carry information
- No decoration that means nothing
- Ghost = one overdue task
- Ghost size, colour, flame intensity = how long overdue
- Scene brightness = Soul Energy
- Ghost dissolve animation = feedback for completing task

### Tone principles
- Cute and glowing, not scary
- No gore, no blood, no skulls
- Nothing that would frighten a child
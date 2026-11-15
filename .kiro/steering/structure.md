# Ghost Tasks - Architecture Steering

## Four layers
Import rules:
- src/domain/ imports nothing outside src/domain/.
- src/storage/ imports the domain only through src/domain/index.ts.
- src/state/ may import src/domain/index.ts and src/storage/index.ts.
- src/ui/ may import src/state/ and src/domain/index.ts.
- Test files may also import src/domain/test-arbitraries.ts.

1. **src/ui/** - React components
   - Display state and emit user intent
   - No business rules

2. **src/state/** - One reducer plus Context
   - Owns AppState
   - Provides the clock

3. **src/domain/** - Pure functions only
   - Domain layer is pure
   - No Date.now(), no "new Date()" without argument
   - Never touch localStorage, window or document
   - Current time passed as parameter named "now"
   - This makes rules testable with property-based tests
   - Lets UI demo ghosts with fake clock

4. **src/storage/** - Reads and writes localStorage
   - With validation and schema version

## Core rules
### Ghost calculation
- Ghosts are never stored
- Derived from tasks and "now"
- Task is ghost when: not completed AND due time before "now"

### Task status
- Status (active, haunted, done, exorcised) is derived
- Never stored as field

### Clock
- Lives in src/state/
- Hook emits current time once a minute
- Can be replaced with fake time for demos and tests

### Testing
- Test files sit next to code they test
- Pattern: "*.test.ts" and "*.property.test.ts"

### Storage
- Never silently discard user data
- Data failing validation backed up under "ghost-tasks:corrupt:<timestamp>"
- App falls back to initial state after backup

### Code safety
- No file-system paths in source files
- No personal names or emails in source files
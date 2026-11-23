# Ghost Tasks - Technical Steering

## Stack (installed, do not replace)
- Vite, React, TypeScript
- Tailwind CSS v4 through @tailwindcss/vite plugin
- Vitest with jsdom environment
- fast-check for property-based tests
- oxlint for linting

## Storage
- localStorage only, key: "ghost-tasks:v1"
- Other keys: "ghost-tasks:fog-hint-seen" (one-time Fog_Hint flag, value "1") and the "ghost-tasks:corrupt:*" backup keys
- No IndexedDB

## Deployment
- GitHub Pages (static files only)

## Animation
- SVG and CSS first
- Motion library may be proposed if CSS not enough
- Adding Motion needs developer approval

## Dependency rules
- Do not add dependency without asking
- Must state: package name, purpose, why existing tools not enough

## Security rules
- No backend, no network requests
- No API keys, no environment secrets
- No third-party scripts
- Render user input as text only
- Never use dangerouslySetInnerHTML

## TypeScript rules
- Strict mode
- No "any" unless written reason next to it

## Language rules
- Code comments, commit messages and all files in the repository are written in English.

## Command rules
Commands must all pass before task reported done:
- `npm run dev`
- `npm test` (vitest run)
- `npm run build`
- `npm run lint`

## Testing rules
Never report test passing unless actually run. Show output.

### Domain logic
- Unit tests plus property-based tests
- Every spec invariant gets at least one property test

### Storage
- Normal data tests
- No data tests
- Corrupt data tests
- Wrong schema version tests

### State
- One test per reducer action

### UI
- Small number of component tests
- Forms and key interactions only
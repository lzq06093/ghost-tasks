# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Demo time control

Ghost Tasks has a hidden control that moves the app clock forward, so a demo
can show tasks turning into ghosts without waiting.

- **Open it:** add `?debug=1` to the URL, or press Alt+Shift+T anywhere in the
  app. Press Alt+Shift+T again, press Escape or click "Close" to hide it.
- **+1 hour, +1 day, +3 days:** each button moves the app clock forward by that
  amount. The steps add up, and the panel shows the current app time.
- **Demo time badge:** while the app clock is ahead of real time, a "Demo time"
  badge shows in the top right corner, also when the panel is closed. Nothing
  is saved while demo time is on.
- **Back to real time:** returns the app clock to real time and reloads the
  last saved data, so changes made during demo time are dropped.

## Fonts

Both fonts come from Google Fonts, packaged by Fontsource, and ship with the
build, so the app loads them from its own site.

| Font | Used for | Package | Licence | Licence file in the built site |
|---|---|---|---|---|
| Fredoka | headings | `@fontsource-variable/fredoka` 5.3.0 | SIL Open Font License 1.1 | `licenses/fredoka-OFL.txt` |
| Nunito | all other text | `@fontsource-variable/nunito` 5.3.0 | SIL Open Font License 1.1 | `licenses/nunito-OFL.txt` |

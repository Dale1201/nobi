# Nobi

A Notion-like note app for macOS where each page is a Markdown file in the user's folder.
Notion is the yardstick for look and behaviour, and the Markdown files are the source of truth.
Design specs are in `docs/superpowers/specs/`.

- Node comes from nvm: run `source ~/.nvm/nvm.sh && nvm use` before any `pnpm` command.
- Before adding an e2e test, look for one with the same setup to extend, and leave logic a unit test can check to vitest.
- To check a state shown while a fake Anthropic answer streams, pause it with `hold: true` and `anthropic.release()`, since a busy renderer can skip any in-between frame.
- Before pushing, merge main and run `pnpm verify`.
  CI tests the merge on slow 3-core runners, so treat any failure as a flake to fix, even one that only shows under load.

## Rules and what enforces them

When you are corrected for a repeat mistake, add its rule here with a check that fails on it, at the highest level that works: architecture, then types, then a lint or fixture check, then a test.
A rule with nothing in the second column is a judgment call.
Silence a check only on the offending line, with the reason after `--`.

| Rule | Enforced by |
| --- | --- |
| Use Node 24. | `engines` in `package.json` with `engineStrict` in `pnpm-workspace.yaml`: pnpm refuses any other version |
| Reinstall when dependencies change, such as after merging main. | `verifyDepsBeforeRun: install` in `pnpm-workspace.yaml` |
| Build `out/` after changing `src/`, since e2e runs the built app. | `e2e/globalSetup.ts` fails the run while `out/` is older than `src/` |
| Seed pages with `nbWith({ files })`; don't write workspace files and then `relaunch()`, which launches twice and waits out the one-second settle. Keep `relaunch()` for what survives a restart. | `nobi/seed-before-launch` in `scripts/eslint/e2e-rules.mjs` (`pnpm lint`) |
| Wait for a real signal, never a fixed time. | `no-restricted-syntax` on `waitForTimeout` and `setTimeout` in `e2e/` (`pnpm lint`) |
| Key presses never reach native menus; trigger the app's own menu items with `menu(app, label)`. | `guard()` in `e2e/guards.ts` fails a press of a custom menu accelerator |
| Tag any test that touches the macOS clipboard `@clipboard`, so those tests take turns. | `guard()` and `closeGuarded()` in `e2e/guards.ts` fail copy, cut and paste keys, those menu roles, and Electron `clipboard` calls in untagged tests |
| Launch the app only through `launchElectron` in `e2e/launch.ts`, so it runs hidden. | `no-restricted-imports` of `_electron` (`pnpm lint`) |

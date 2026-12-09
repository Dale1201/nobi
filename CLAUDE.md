# Nobi

A Notion-like note app for macOS where each page is a Markdown file in the user's folder.
Notion is the yardstick for look and behaviour, and the Markdown files are the source of truth.
Design specs are in `docs/superpowers/specs/`.

- Node comes from nvm: run `source ~/.nvm/nvm.sh && nvm use` before any `pnpm` command.
- Before adding an e2e test, look for one with the same setup to extend, and leave logic a unit test can check to vitest.
- To check a state shown while a fake Anthropic answer streams, pause it with `hold: true` and `anthropic.release()`, since a busy renderer can skip any in-between frame.
- Key presses never reach native menus; use `menu()` or `clickMenuItem()` from `e2e/helpers.ts`.
- Before pushing, merge main and run `pnpm verify`.
  CI tests the merge on slow 3-core runners, so treat any failure as a flake to fix, even one that only shows under load.

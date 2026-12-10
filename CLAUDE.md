# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Electron, React and strict TypeScript, built with electron-vite. There is no linter.

```sh
npm install        # postinstall downloads the Electron binary
npm run dev        # the app with hot reload
npm run typecheck
npm run build      # into out/
npm run dist       # Windows installer into dist/ (unsigned, per user)
npm test           # unit tests (Vitest, tests/unit)
npm run test:e2e   # builds, then Playwright (tests/e2e)
```

A single unit test file, and one test in it by name:

```sh
npx vitest run tests/unit/fit.test.ts
npx vitest run tests/unit/fit.test.ts -t "part of the test name"
```

A single end-to-end test needs a build first. Set `VITE_SAMPLE=1` for that build if the test uses the sample songs.

```sh
npm run build
npx playwright test tests/e2e/<file> -g "part of the test name"
```

## Architecture

- `src/core/` is all the music logic as plain functions with no UI or Node imports. The flow is `midi` (parse) → `fit` (transpose to the box's notes) → `checks` and `layout`; `edit`, `project` and `playback` work on the fitted holes. `types.ts` is the contract between the logic, the UI and the PDF.
- Positions are in **beats**, lengths in millimetres. A hole is `leadIn + beat × mmPerBeat` along the strip, so changing the spacing moves nothing in the song.
- `computeLayout` positions everything once for the whole strip, in true millimetres on A4 landscape, then cuts it into sections. The printer correction (`printScaleX/Y`) is applied only when drawing (`src/print/drawSheet.ts`); the layout merely leaves room for it.
- **A box-settings change must never refit a song that has hand edits**; they would be lost. Holes refer to a line index (0 = lowest pitch), not a pitch.
- The renderer is sandboxed: no Node. Files go through `window.musicBox` (types in `src/core/api.ts`, handlers in `src/main/`). Dialogs run in the main process, so the renderer never passes a path.
- `limits.ts` holds the accepted ranges, shared by layout, project loading and editing. Anything that builds output in proportion to song length must check `lengthProblem` first.
- MIDI is read with `midi-file`, not `@tonejs/midi` (tests only). The library accepts truncated data silently, so `midi.ts` validates the structure itself.
- `src/audio/` plays the holes as edited. The timing logic (`player.ts`) takes a `Synth` interface, so it is tested without Web Audio.
- `electron-builder.yml` lists the licence files shipped with the app by hand: add a line for every new bundled dependency.

## Purpose

An application that transcribes an uploaded MIDI file onto the paper strip of a 15-note music box. The result is exported and printed, then used as a guide for where to punch holes.

## Domain constraints

- **The printout is a physical template.** Output must print at true scale (millimetres, 100%, no "fit to page"), and songs longer than one page must be split so the pieces can be joined without shifting hole positions.
- **Only 15 pitches exist.** The common 15-note mechanism is diatonic C major over two octaves (C to C), with no sharps or flats. Most MIDI files will not fit as is, so transposition, octave folding, and notes that cannot be played need explicit handling, and the user should see what was changed or dropped.
- **Holes have no duration.** Only a note's start time and pitch matter; MIDI note length and velocity do not carry over.
- **Fast repeats of one note fail.** A tine needs a minimum gap between consecutive holes on the same line, so repeats closer than that must be detected.

Strip dimensions (paper width, line spacing, margins, minimum repeat gap) and the exact pitch range vary by manufacturer and have not been confirmed for the user's music box. Keep them configurable, and confirm against the actual box or paper before treating any values as final.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

# Graph Report - 15-note-music-box  (2026-12-11)

## Corpus Check
- 66 files · ~40,326 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: (none) 1, .css 1)

## Summary
- 563 nodes · 1266 edges · 22 communities (19 shown, 3 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 24 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `6d80cccd`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- orchestrator agent (team lead)
- types.ts
- types.ts
- devDependencies
- midi.test.ts
- compilerOptions
- ipc.ts
- drawSheet.test.ts
- player.ts
- project.ts
- App.tsx
- drawSheet.ts
- StripPreview.tsx
- electron-builder.yml
- package.json
- dependencies
- scripts
- react
- @playwright/test
- electron-builder@^26.18.0
- typescript@^7.0.2
- StripPreview.tsx

## God Nodes (most connected - your core abstractions)
1. `App()` - 32 edges
2. `BoxProfile` - 29 edges
3. `Hole` - 19 edges
4. `computeLayout()` - 19 edges
5. `drawSection()` - 15 edges
6. `drawSheet()` - 14 edges
7. `hole()` - 13 edges
8. `MusicBoxPlayer` - 12 edges
9. `Synth` - 12 edges
10. `createPlayer()` - 12 edges

## Surprising Connections (you probably didn't know these)
- `fillQueue()` --indirect_call--> `holes()`  [INFERRED]
  src/audio/player.ts → tests/unit/fit.test.ts
- `Sheet` --calls--> `drawSheet()`  [EXTRACTED]
  tests/unit/drawSheet.test.ts → src/print/drawSheet.ts
- `sheet()` --calls--> `drawSheet()`  [EXTRACTED]
  tests/unit/drawSheet.test.ts → src/print/drawSheet.ts
- `Sheet` --calls--> `computeLayout()`  [EXTRACTED]
  tests/unit/drawSheet.test.ts → src/core/layout.ts
- `Sheet` --references--> `BoxProfile`  [EXTRACTED]
  tests/unit/drawSheet.test.ts → src/core/types.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Orchestrator-led agent team** — claude_agents_orchestrator_orchestrator, claude_agents_coder_coder, claude_agents_designer_designer, claude_agents_tester_tester [EXTRACTED 1.00]
- **Music box domain constraints** — claude_true_scale_template, claude_fifteen_pitches, claude_holes_no_duration, claude_repeat_gap [EXTRACTED 1.00]
- **Teammates sharing the reporting protocol** — claude_agents_coder_coder, claude_agents_designer_designer, claude_agents_tester_tester [EXTRACTED 1.00]

## Communities (22 total, 3 thin omitted)

### Community 0 - "orchestrator agent (team lead)"
Cohesion: 0.13
Nodes (17): coder agent, Teammate reporting protocol (status, changes, evidence, open points), Accessible UI (keyboard, contrast, labels), On-screen visibility of changed or dropped notes and UI states, designer agent, Use active teammate sessions before spawning agents, orchestrator agent (team lead), User confirmation for destructive or external actions and commits (+9 more)

### Community 1 - "types.ts"
Cohesion: 0.14
Nodes (26): computeLayout(), sectionEnds(), usableRange(), blankEnds(), DIMENSIONS, isDimension(), isValidBeat(), lengthProblem() (+18 more)

### Community 2 - "types.ts"
Cohesion: 0.06
Nodes (47): vitest, DEFAULT_BOX_PROFILE, checkGaps(), chooseTransposition(), closestLine(), fitSong(), mergeSameSpot(), pitchClass() (+39 more)

### Community 3 - "devDependencies"
Cohesion: 0.16
Nodes (13): contentSecurityPolicy, devDependencies, electron-vite@^6.0.0, @types/node@^26.6.12, @types/react@^19.3.3, vite@^8.4.2, @vitejs/plugin-react@^6.3.1, vitest@^5.1.2 (+5 more)

### Community 4 - "midi.test.ts"
Cohesion: 0.19
Nodes (14): chunkId(), completeChunks(), damaged(), decodeText(), MidiParseError, parseMidi(), readEvents(), readTrack() (+6 more)

### Community 5 - "compilerOptions"
Cohesion: 0.08
Nodes (22): compilerOptions, esModuleInterop, isolatedModules, module, moduleResolution, noEmit, noUncheckedIndexedAccess, resolveJsonModule (+14 more)

### Community 6 - "ipc.ts"
Cohesion: 0.06
Nodes (31): commandLine(), input, roleOf(), electron@^45.7.0, electron, IPC, IpcReply, MusicBoxApi (+23 more)

### Community 7 - "drawSheet.test.ts"
Cohesion: 0.07
Nodes (31): PageLayout, pair(), cache, CASES, circles(), clustered, dense, edges() (+23 more)

### Community 8 - "player.ts"
Cohesion: 0.06
Nodes (24): createMusicBoxPlayer(), createPlayer(), change(), fillQueue(), halt(), start(), tick(), MusicBoxPlayer (+16 more)

### Community 9 - "project.ts"
Cohesion: 0.15
Nodes (28): beat(), fitResult(), flag(), integer(), invalid(), list(), measure, midiPitch (+20 more)

### Community 10 - "App.tsx"
Cohesion: 0.08
Nodes (48): addHole(), commit(), createHistory(), deleteHole(), EditError, EditHistory, EditResult, EditState (+40 more)

### Community 11 - "drawSheet.ts"
Cohesion: 0.16
Nodes (31): alignmentMarks(), Area, Box, Circle, drawAlignmentMark(), drawArrow(), drawCalibrationPage(), drawHole() (+23 more)

### Community 12 - "StripPreview.tsx"
Cohesion: 0.15
Nodes (20): SongTrack, FitSummary(), BOX_FIELDS, Field, LengthInput(), LengthKey, LengthProps, parse() (+12 more)

### Community 13 - "electron-builder.yml"
Cohesion: 0.10
Nodes (20): appId, directories, buildResources, output, extraResources, from, to, files (+12 more)

### Community 14 - "package.json"
Cohesion: 0.18
Nodes (10): description, @tonejs/midi@^2.0.28, @types/react-dom@^19.3.0, main, name, private, productName, version (+2 more)

### Community 15 - "dependencies"
Cohesion: 0.25
Nodes (8): dependencies, jspdf@^4.2.1, midi-file@^1.2.4, react@^19.3.1, react-dom@^19.3.1, jspdf, midi-file, react-dom

### Community 16 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, build, dev, dist, postinstall, test, test:e2e, typecheck

### Community 17 - "react"
Cohesion: 0.32
Nodes (3): react, ErrorBoundary, root

### Community 21 - "StripPreview.tsx"
Cohesion: 0.21
Nodes (15): Spot, HoleOrigin, HoleMark(), MarkHandlers, MarkKind, MarkShape(), Props, Editing (+7 more)

## Knowledge Gaps
- **6 isolated node(s):** `Accessible UI (keyboard, contrast, labels)`, `Use active teammate sessions before spawning agents`, `User confirmation for destructive or external actions and commits`, `Understand, plan, assign, review, verify, report workflow`, `graphify skill (/graphify trigger)` (+1 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 186 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `types.ts` to `types.ts`, `devDependencies`, `midi.test.ts`, `drawSheet.test.ts`, `player.ts`, `project.ts`, `package.json`?**
  _High betweenness centrality (0.140) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `App()` (e.g. with `redo()` and `undo()`) actually correct?**
  _`App()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Accessible UI (keyboard, contrast, labels)`, `Use active teammate sessions before spawning agents`, `User confirmation for destructive or external actions and commits` to the rest of the system?**
  _6 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `orchestrator agent (team lead)` be split into smaller, more focused modules?**
  _Cohesion score 0.12615384615384614 - nodes in this community are weakly interconnected._
- **Why does `electron` connect `ipc.ts` to `package.json`?**
  _High betweenness centrality (0.124) - this node is a cross-community bridge._
- **Should `types.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.135632183908046 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `App.tsx`, `StripPreview.tsx`, `package.json`, `dependencies`, `StripPreview.tsx`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
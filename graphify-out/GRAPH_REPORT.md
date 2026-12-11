# Graph Report - 15-note-music-box  (2026-12-11)

## Corpus Check
- 70 files · ~46,993 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .css 1)

## Summary
- 611 nodes · 1456 edges · 20 communities
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 26 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `46932f5d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- orchestrator agent (team lead)
- project.ts
- support.ts
- devDependencies
- midi.ts
- compilerOptions
- ipc.ts
- drawSheet.test.ts
- player.test.ts
- package.json
- App.tsx
- drawSheet.ts
- StripPreview.tsx
- electron-builder.yml
- types.ts
- dependencies
- scripts
- react
- devDependencies
- use-active-teammates.mjs

## God Nodes (most connected - your core abstractions)
1. `App()` - 32 edges
2. `BoxProfile` - 30 edges
3. `computeLayout()` - 22 edges
4. `Hole` - 20 edges
5. `drawSection()` - 15 edges
6. `drawSheet()` - 14 edges
7. `lengthProblem()` - 13 edges
8. `hole()` - 13 edges
9. `MusicBoxPlayer` - 12 edges
10. `Synth` - 12 edges

## Surprising Connections (you probably didn't know these)
- `expectRefused()` --calls--> `computeLayout()`  [EXTRACTED]
  tests/unit/layout.test.ts → src/core/layout.ts
- `expectRejected()` --calls--> `computeLayout()`  [EXTRACTED]
  tests/unit/layout.test.ts → src/core/layout.ts
- `fillQueue()` --indirect_call--> `holes()`  [INFERRED]
  src/audio/player.ts → tests/unit/fit.test.ts
- `Sheet` --calls--> `computeLayout()`  [EXTRACTED]
  tests/unit/drawSheet.test.ts → src/core/layout.ts
- `Sheet` --calls--> `drawSheet()`  [EXTRACTED]
  tests/unit/drawSheet.test.ts → src/print/drawSheet.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Orchestrator-led agent team** — claude_agents_orchestrator_orchestrator, claude_agents_coder_coder, claude_agents_designer_designer, claude_agents_tester_tester [EXTRACTED 1.00]
- **Music box domain constraints** — claude_true_scale_template, claude_fifteen_pitches, claude_holes_no_duration, claude_repeat_gap [EXTRACTED 1.00]
- **Teammates sharing the reporting protocol** — claude_agents_coder_coder, claude_agents_designer_designer, claude_agents_tester_tester [EXTRACTED 1.00]

## Communities (20 total, 0 thin omitted)

### Community 0 - "orchestrator agent (team lead)"
Cohesion: 0.13
Nodes (17): coder agent, Teammate reporting protocol (status, changes, evidence, open points), Accessible UI (keyboard, contrast, labels), On-screen visibility of changed or dropped notes and UI states, designer agent, Use active teammate sessions before spawning agents, orchestrator agent (team lead), User confirmation for destructive or external actions and commits (+9 more)

### Community 1 - "project.ts"
Cohesion: 0.10
Nodes (44): computeLayout(), sectionEnds(), usableRange(), blankEnds(), DIMENSIONS, isDimension(), isValidBeat(), lengthProblem() (+36 more)

### Community 2 - "support.ts"
Cohesion: 0.08
Nodes (52): @playwright/test, DEFAULT_BOX_PROFILE, breakDrawing(), button(), setSetting(), ticks(), button(), setSetting() (+44 more)

### Community 3 - "devDependencies"
Cohesion: 0.25
Nodes (7): contentSecurityPolicy, electron-vite@^6.0.0, vite@^8.4.2, @vitejs/plugin-react@^6.3.1, electron-vite, vite, @vitejs/plugin-react

### Community 4 - "midi.ts"
Cohesion: 0.35
Nodes (11): chunkId(), completeChunks(), damaged(), decodeText(), MidiParseError, parseMidi(), readEvents(), readTrack() (+3 more)

### Community 5 - "compilerOptions"
Cohesion: 0.08
Nodes (22): compilerOptions, esModuleInterop, isolatedModules, module, moduleResolution, noEmit, noUncheckedIndexedAccess, resolveJsonModule (+14 more)

### Community 6 - "ipc.ts"
Cohesion: 0.08
Nodes (27): electron@^45.7.0, electron, IPC, IpcReply, MusicBoxApi, OpenedMidiFile, OpenedProject, SavedFile (+19 more)

### Community 7 - "drawSheet.test.ts"
Cohesion: 0.06
Nodes (42): pair(), cache, CASES, circles(), clustered, dense, edges(), few (+34 more)

### Community 8 - "player.test.ts"
Cohesion: 0.06
Nodes (22): createMusicBoxPlayer(), createPlayer(), change(), fillQueue(), halt(), start(), tick(), MusicBoxPlayer (+14 more)

### Community 9 - "package.json"
Cohesion: 0.18
Nodes (10): description, electron-builder@^26.18.0, @tonejs/midi@^2.0.28, main, name, private, productName, version (+2 more)

### Community 10 - "App.tsx"
Cohesion: 0.07
Nodes (50): addHole(), commit(), createHistory(), deleteHole(), EditError, EditHistory, EditResult, EditState (+42 more)

### Community 11 - "drawSheet.ts"
Cohesion: 0.14
Nodes (33): LayoutHole, StripSection, alignmentMarks(), Area, Box, Circle, drawAlignmentMark(), drawArrow() (+25 more)

### Community 12 - "StripPreview.tsx"
Cohesion: 0.08
Nodes (40): Spot, HoleOrigin, SongTrack, FitSummary(), HoleMark(), MarkHandlers, MarkKind, MarkShape() (+32 more)

### Community 13 - "electron-builder.yml"
Cohesion: 0.10
Nodes (20): appId, directories, buildResources, output, extraResources, from, to, files (+12 more)

### Community 14 - "types.ts"
Cohesion: 0.10
Nodes (33): checkGaps(), BEAT_TOLERANCE, chooseTransposition(), closestLine(), fitSong(), MERGE_TOLERANCE, mergeSameSpot(), pitchClass() (+25 more)

### Community 15 - "dependencies"
Cohesion: 0.25
Nodes (8): dependencies, jspdf@^4.2.1, midi-file@^1.2.4, react@^19.3.1, react-dom@^19.3.1, jspdf, midi-file, react-dom

### Community 16 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, build, dev, dist, postinstall, test, test:e2e, typecheck

### Community 17 - "react"
Cohesion: 0.32
Nodes (3): react, ErrorBoundary, root

### Community 20 - "devDependencies"
Cohesion: 0.15
Nodes (12): devDependencies, @playwright/test@^1.66.0, @types/node@^26.6.12, @types/react@^19.3.3, @types/react-dom@^19.3.0, typescript@^7.0.2, vitest@^5.1.2, @types/node (+4 more)

### Community 24 - "use-active-teammates.mjs"
Cohesion: 0.40
Nodes (3): commandLine(), input, roleOf()

## Knowledge Gaps
- **6 isolated node(s):** `Accessible UI (keyboard, contrast, labels)`, `Use active teammate sessions before spawning agents`, `User confirmation for destructive or external actions and commits`, `Understand, plan, assign, review, verify, report workflow`, `graphify skill (/graphify trigger)` (+1 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 188 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `BoxProfile` connect `types.ts` to `project.ts`, `support.ts`, `drawSheet.test.ts`, `player.test.ts`, `App.tsx`, `drawSheet.ts`, `StripPreview.tsx`?**
  _High betweenness centrality (0.073) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `App()` (e.g. with `redo()` and `undo()`) actually correct?**
  _`App()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Accessible UI (keyboard, contrast, labels)`, `Use active teammate sessions before spawning agents`, `User confirmation for destructive or external actions and commits` to the rest of the system?**
  _6 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `orchestrator agent (team lead)` be split into smaller, more focused modules?**
  _Cohesion score 0.12615384615384614 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `devDependencies` to `project.ts`, `support.ts`, `drawSheet.test.ts`, `player.test.ts`, `package.json`, `App.tsx`, `types.ts`?**
  _High betweenness centrality (0.066) - this node is a cross-community bridge._
- **Should `project.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09523809523809523 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `player.test.ts`, `package.json`, `App.tsx`, `StripPreview.tsx`, `dependencies`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
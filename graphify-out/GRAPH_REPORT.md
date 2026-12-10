# Graph Report - 15-note-music-box  (2026-12-11)

## Corpus Check
- 57 files · ~26,782 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: (none) 1, .css 1)

## Summary
- 437 nodes · 959 edges · 13 communities
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 21 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d7a6b4b1`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- orchestrator agent (team lead)
- types.ts
- helpers.ts
- package.json
- App.tsx
- compilerOptions
- ipc.ts
- midi.ts
- player.ts
- project.ts
- edit.ts
- drawSheet.ts
- SettingsPanel.tsx

## God Nodes (most connected - your core abstractions)
1. `BoxProfile` - 24 edges
2. `drawSection()` - 15 edges
3. `App()` - 15 edges
4. `Hole` - 14 edges
5. `computeLayout()` - 14 edges
6. `readProject()` - 12 edges
7. `MusicBoxPlayer` - 11 edges
8. `createPlayer()` - 11 edges
9. `invalid()` - 11 edges
10. `compilerOptions` - 11 edges

## Surprising Connections (you probably didn't know these)
- `fillQueue()` --indirect_call--> `holes()`  [INFERRED]
  src/audio/player.ts → tests/unit/fit.test.ts
- `expectRejected()` --calls--> `computeLayout()`  [EXTRACTED]
  tests/unit/layout.test.ts → src/core/layout.ts
- `expectGoodSuggestion()` --calls--> `checkGaps()`  [EXTRACTED]
  tests/unit/checks.test.ts → src/core/checks.ts
- `fit()` --calls--> `fitSong()`  [EXTRACTED]
  tests/unit/fit.test.ts → src/core/fit.ts
- `On-screen visibility of changed or dropped notes and UI states` --references--> `Only 15 diatonic C major pitches`  [INFERRED]
  .claude/agents/designer.md → CLAUDE.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Orchestrator-led agent team** — claude_agents_orchestrator_orchestrator, claude_agents_coder_coder, claude_agents_designer_designer, claude_agents_tester_tester [EXTRACTED 1.00]
- **Music box domain constraints** — claude_true_scale_template, claude_fifteen_pitches, claude_holes_no_duration, claude_repeat_gap [EXTRACTED 1.00]
- **Teammates sharing the reporting protocol** — claude_agents_coder_coder, claude_agents_designer_designer, claude_agents_tester_tester [EXTRACTED 1.00]

## Communities (13 total, 0 thin omitted)

### Community 0 - "orchestrator agent (team lead)"
Cohesion: 0.13
Nodes (17): coder agent, Teammate reporting protocol (status, changes, evidence, open points), Accessible UI (keyboard, contrast, labels), On-screen visibility of changed or dropped notes and UI states, designer agent, Use active teammate sessions before spawning agents, orchestrator agent (team lead), User confirmation for destructive or external actions and commits (+9 more)

### Community 1 - "types.ts"
Cohesion: 0.17
Nodes (22): computeLayout(), sectionEnds(), usableRange(), blankEnds(), DIMENSIONS, isDimension(), isValidBeat(), lengthProblem() (+14 more)

### Community 2 - "helpers.ts"
Cohesion: 0.09
Nodes (29): vitest@^5.1.2, vitest, DEFAULT_BOX_PROFILE, checkGaps(), BOX, expectGoodSuggestion(), pair(), early() (+21 more)

### Community 3 - "package.json"
Cohesion: 0.05
Nodes (44): contentSecurityPolicy, dependencies, jspdf@^4.2.1, midi-file@^1.2.4, react@^19.3.1, react-dom@^19.3.1, description, devDependencies (+36 more)

### Community 4 - "App.tsx"
Cohesion: 0.11
Nodes (32): EditState, BEAT_TOLERANCE, chooseTransposition(), closestLine(), fitSong(), mergeSameSpot(), pitchClass(), Placed (+24 more)

### Community 5 - "compilerOptions"
Cohesion: 0.08
Nodes (22): compilerOptions, esModuleInterop, isolatedModules, module, moduleResolution, noEmit, noUncheckedIndexedAccess, resolveJsonModule (+14 more)

### Community 6 - "ipc.ts"
Cohesion: 0.07
Nodes (28): commandLine(), input, roleOf(), electron, IPC, IpcReply, MusicBoxApi, OpenedMidiFile (+20 more)

### Community 7 - "midi.ts"
Cohesion: 0.10
Nodes (31): chunkId(), completeChunks(), damaged(), decodeText(), defaultTrackSelection(), MidiParseError, parseMidi(), readEvents() (+23 more)

### Community 8 - "player.ts"
Cohesion: 0.09
Nodes (16): createMusicBoxPlayer(), createPlayer(), change(), fillQueue(), halt(), start(), tick(), MusicBoxPlayer (+8 more)

### Community 9 - "project.ts"
Cohesion: 0.15
Nodes (28): beat(), fitResult(), flag(), integer(), invalid(), list(), measure, midiPitch (+20 more)

### Community 10 - "edit.ts"
Cohesion: 0.21
Nodes (13): addHole(), commit(), deleteHole(), EditError, EditHistory, EditResult, fail(), MESSAGES (+5 more)

### Community 11 - "drawSheet.ts"
Cohesion: 0.16
Nodes (30): LayoutHole, Area, Box, Circle, drawAlignmentMark(), drawArrow(), drawCalibrationPage(), drawHole() (+22 more)

### Community 12 - "SettingsPanel.tsx"
Cohesion: 0.16
Nodes (21): SongTrack, FitSummary(), BOX_FIELDS, Field, LengthInput(), LengthKey, LengthProps, parse() (+13 more)

## Knowledge Gaps
- **6 isolated node(s):** `Accessible UI (keyboard, contrast, labels)`, `Use active teammate sessions before spawning agents`, `User confirmation for destructive or external actions and commits`, `Understand, plan, assign, review, verify, report workflow`, `graphify skill (/graphify trigger)` (+1 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 133 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `electron` connect `ipc.ts` to `package.json`?**
  _High betweenness centrality (0.176) - this node is a cross-community bridge._
- **What connects `Accessible UI (keyboard, contrast, labels)`, `Use active teammate sessions before spawning agents`, `User confirmation for destructive or external actions and commits` to the rest of the system?**
  _6 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `orchestrator agent (team lead)` be split into smaller, more focused modules?**
  _Cohesion score 0.12615384615384614 - nodes in this community are weakly interconnected._
- **Why does `vitest` connect `helpers.ts` to `types.ts`, `package.json`, `project.ts`?**
  _High betweenness centrality (0.136) - this node is a cross-community bridge._
- **Should `helpers.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08826945412311266 - nodes in this community are weakly interconnected._
- **Why does `react` connect `package.json` to `App.tsx`, `SettingsPanel.tsx`, `midi.ts`?**
  _High betweenness centrality (0.099) - this node is a cross-community bridge._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.05203619909502263 - nodes in this community are weakly interconnected._
# Graph Report - 15-note-music-box  (2026-12-11)

## Corpus Check
- 29 files · ~4,175 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 165 nodes · 215 edges · 8 communities
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 6 edges (avg confidence: 0.93)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- orchestrator agent (team lead)
- types.ts
- Teammate Spawn Hook
- package.json
- scripts
- compilerOptions
- MusicBoxApi
- tsconfig.web.json

## God Nodes (most connected - your core abstractions)
1. `compilerOptions` - 11 edges
2. `orchestrator agent (team lead)` - 9 edges
3. `Domain constraints` - 9 edges
4. `MusicBoxApi` - 8 edges
5. `scripts` - 7 edges
6. `BoxProfile` - 6 edges
7. `MIDI to 15-note music box strip application` - 6 edges
8. `designer agent` - 6 edges
9. `tester agent` - 5 edges
10. `Project guidance (CLAUDE.md)` - 5 edges

## Surprising Connections (you probably didn't know these)
- `Edge case checklist (out-of-range notes, rapid repeats, chords, tempo, tracks, corrupt MIDI, multi-page)` --references--> `Only 15 diatonic C major pitches`  [INFERRED]
  .claude/agents/tester.md → CLAUDE.md
- `Edge case checklist (out-of-range notes, rapid repeats, chords, tempo, tracks, corrupt MIDI, multi-page)` --references--> `Minimum repeat gap for one tine`  [INFERRED]
  .claude/agents/tester.md → CLAUDE.md
- `Edge case checklist (out-of-range notes, rapid repeats, chords, tempo, tracks, corrupt MIDI, multi-page)` --references--> `Printout is a true-scale physical template`  [INFERRED]
  .claude/agents/tester.md → CLAUDE.md
- `On-screen visibility of changed or dropped notes and UI states` --references--> `Only 15 diatonic C major pitches`  [INFERRED]
  .claude/agents/designer.md → CLAUDE.md
- `Printed sheet accuracy before decoration` --references--> `Printout is a true-scale physical template`  [INFERRED]
  .claude/agents/designer.md → CLAUDE.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Orchestrator-led agent team** — claude_agents_orchestrator_orchestrator, claude_agents_coder_coder, claude_agents_designer_designer, claude_agents_tester_tester [EXTRACTED 1.00]
- **Music box domain constraints** — claude_true_scale_template, claude_fifteen_pitches, claude_holes_no_duration, claude_repeat_gap [EXTRACTED 1.00]
- **Teammates sharing the reporting protocol** — claude_agents_coder_coder, claude_agents_designer_designer, claude_agents_tester_tester [EXTRACTED 1.00]

## Communities (8 total, 0 thin omitted)

### Community 0 - "orchestrator agent (team lead)"
Cohesion: 0.13
Nodes (17): coder agent, Teammate reporting protocol (status, changes, evidence, open points), Accessible UI (keyboard, contrast, labels), On-screen visibility of changed or dropped notes and UI states, designer agent, Use active teammate sessions before spawning agents, orchestrator agent (team lead), User confirmation for destructive or external actions and commits (+9 more)

### Community 1 - "types.ts"
Cohesion: 0.07
Nodes (23): DEFAULT_BOX_PROFILE, MidiParseError, ProjectParseError, BoxProfile, DropReason, FitCounts, FitOptions, FitResult (+15 more)

### Community 2 - "Teammate Spawn Hook"
Cohesion: 0.22
Nodes (3): commandLine(), input, roleOf()

### Community 3 - "package.json"
Cohesion: 0.09
Nodes (27): contentSecurityPolicy, description, devDependencies, electron@^45.7.0, electron-vite@^6.0.0, @playwright/test@^1.66.0, @types/node@^26.6.12, @types/react@^19.3.3 (+19 more)

### Community 4 - "scripts"
Cohesion: 0.11
Nodes (18): dependencies, jspdf@^4.2.1, react@^19.3.1, react-dom@^19.3.1, @tonejs/midi@^2.0.28, scripts, build, dev (+10 more)

### Community 5 - "compilerOptions"
Cohesion: 0.11
Nodes (16): compilerOptions, esModuleInterop, isolatedModules, module, moduleResolution, noEmit, noUncheckedIndexedAccess, resolveJsonModule (+8 more)

### Community 6 - "MusicBoxApi"
Cohesion: 0.18
Nodes (6): MusicBoxApi, OpenedMidiFile, OpenedProject, SavedFile, Window, api

### Community 7 - "tsconfig.web.json"
Cohesion: 0.29
Nodes (6): compilerOptions, jsx, lib, types, extends, include

## Knowledge Gaps
- **6 isolated node(s):** `Use active teammate sessions before spawning agents`, `User confirmation for destructive or external actions and commits`, `Understand, plan, assign, review, verify, report workflow`, `Accessible UI (keyboard, contrast, labels)`, `graphify skill (/graphify trigger)` (+1 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 79 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `electron` connect `package.json` to `Teammate Spawn Hook`, `MusicBoxApi`?**
  _High betweenness centrality (0.102) - this node is a cross-community bridge._
- **What connects `Use active teammate sessions before spawning agents`, `User confirmation for destructive or external actions and commits`, `Understand, plan, assign, review, verify, report workflow` to the rest of the system?**
  _6 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `orchestrator agent (team lead)` be split into smaller, more focused modules?**
  _Cohesion score 0.12615384615384614 - nodes in this community are weakly interconnected._
- **Why does `scripts` connect `scripts` to `package.json`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Should `types.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0728744939271255 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.09032258064516129 - nodes in this community are weakly interconnected._
- **Should `scripts` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
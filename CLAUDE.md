# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Status

The repository is empty: no tech stack has been chosen and there are no build, lint, or test commands yet. Once the project is scaffolded, replace this section with the real commands (including how to run a single test) and the architecture.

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

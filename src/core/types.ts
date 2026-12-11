// Shared contract between the music logic, the UI and the PDF drawing.
// Lengths are millimetres, positions in a song are beats, pitches are MIDI note numbers.

// ---------------------------------------------------------------- Box profile

export interface BoxProfile {
  /** Paper width, edge to edge. */
  paperWidthMm: number
  /** Distance from the first note line to the last. */
  lineSpanMm: number
  /** Distance from each paper edge to its nearest note line. */
  edgeMarginMm: number
  holeDiameterMm: number
  /** Smallest centre-to-centre distance at which one line plays twice reliably. */
  minRepeatGapMm: number
  /** One MIDI pitch per line, ascending. The array index is the line index. */
  pitches: readonly number[]
  /**
   * Edge where line 0 (the lowest pitch) sits when the strip is drawn flat
   * with its leading end, the one fed in first, on the left.
   */
  lowNoteEdge: 'top' | 'bottom'
  /** Paper length per beat. */
  mmPerBeat: number
  /** Printer correction: multiply every drawn horizontal length on the page by this. 1 = none. */
  printScaleX: number
  /** The same for vertical lengths on the page. */
  printScaleY: number
  /** False while the dimensions are placeholders nobody has measured. */
  confirmed: boolean
}

// ---------------------------------------------------------------- Parsed song

export interface SongNote {
  pitch: number
  /** Start time. Length and velocity are not kept: a hole has neither. */
  beat: number
}

export interface SongTrack {
  /** Position in ParsedSong.tracks, used to select tracks. */
  index: number
  name: string
  /** 0-15. Drums are channel 9 (shown to users as channel 10). */
  channel: number
  isDrums: boolean
  /** False when the track has no notes, so selecting it would do nothing. */
  selectable: boolean
  /** Sorted by beat. */
  notes: SongNote[]
}

export interface ParsedSong {
  name: string
  tracks: SongTrack[]
  /** First tempo in the file, the starting value for playback. */
  tempoBpm: number
  /** True when later tempo changes exist. They do not affect hole positions. */
  hasTempoChanges: boolean
}

// ---------------------------------------------------------------- Fitting

/** Why a hole is where it is. */
export type HoleOrigin = 'kept' | 'octave-shifted' | 'user'

export interface Hole {
  /** Stable across edits, saving and reopening. */
  id: string
  /** Index into BoxProfile.pitches, 0-14. */
  line: number
  beat: number
  origin: HoleOrigin
  /** Pitch in the MIDI file, before transposition. Null for holes the user added. */
  originalPitch: number | null
}

/** 'no-line': no line carries this note in any octave (a sharp or flat on a C major box). */
export type DropReason = 'no-line'

/** A note that could not be punched, shown so the user can place it by hand. */
export interface GhostNote {
  id: string
  beat: number
  originalPitch: number
  /** originalPitch plus the transposition: the pitch that had no line. */
  transposedPitch: number
  /** Line closest in pitch, for drawing the ghost. Ties go to the lower line. */
  nearestLine: number
  reason: DropReason
}

export interface FitCounts {
  /** Holes at their own octave. */
  kept: number
  /** Holes moved by one or more octaves. */
  shifted: number
  /** Notes turned into ghost notes. */
  dropped: number
  /** Notes removed because another on their line was at most MERGE_TOLERANCE beats away. */
  merged: number
}

export interface FitOptions {
  /** SongTrack.index values to include. */
  trackIndexes: readonly number[]
}

export interface FitResult {
  /** Semitones added to every note before choosing a line. */
  transposition: number
  /** Sorted by beat, then line. */
  holes: Hole[]
  ghosts: GhostNote[]
  /** Describes the automatic fit; hand edits do not change it. */
  counts: FitCounts
}

// ---------------------------------------------------------------- Checks

/** Two neighbouring holes on one line that are closer than the minimum gap. */
export interface GapWarning {
  line: number
  /** Earlier hole first. */
  holeIds: [string, string]
  /** Centre-to-centre distance at the current mmPerBeat. */
  gapMm: number
}

export interface GapReport {
  warnings: GapWarning[]
  /**
   * Smallest mmPerBeat that clears every warning. Null when there are no
   * warnings, or when no spacing can fix them (two holes at the same spot).
   */
  suggestedMmPerBeat: number | null
}

// ---------------------------------------------------------------- Page layout

// Page coordinates: millimetres from the top-left corner of the page, x to the
// right (along the strip), y down (across it). These are true sizes on paper;
// the drawing code applies printScaleX and printScaleY.

export interface LayoutHole {
  holeId: string
  line: number
  /** Centre of the hole on the page. */
  xMm: number
  yMm: number
}

/** One printed piece of the strip. */
export interface StripSection {
  /** 1-based, counted through the whole song. */
  number: number
  /** Top-left corner of the paper outline on the page, excluding any glue tab. */
  xMm: number
  yMm: number
  /** Extent along the whole strip, measured from its leading end. */
  startMm: number
  endMm: number
  /** Page y of each note line; index = line index. */
  lineYsMm: number[]
  /** Joined to the previous section along the left edge: draw alignment marks. */
  joinsPrevious: boolean
  /** Joined to the next: draw alignment marks and the glue tab past the right edge. */
  joinsNext: boolean
  holes: LayoutHole[]
}

export interface StripPage {
  /** 1-based. The calibration page is not part of the layout. */
  number: number
  sections: StripSection[]
}

export interface PageLayout {
  /** A4 landscape. */
  pageWidthMm: number
  pageHeightMm: number
  pageMarginMm: number
  glueTabMm: number
  /** Blank paper between the leading end of the strip and beat 0. */
  leadInMm: number
  /** Length of the whole strip. */
  totalLengthMm: number
  pages: StripPage[]
}

// ---------------------------------------------------------------- Project file

export const PROJECT_FILE_VERSION = 1

export interface ProjectFile {
  version: typeof PROJECT_FILE_VERSION
  /** The whole song, so the track selection can change after reopening. */
  song: ParsedSong
  trackIndexes: number[]
  profile: BoxProfile
  tempoBpm: number
  /** Including the user's edits to the holes. */
  fit: FitResult
}

// ---------------------------------------------------------------- Playback

export interface ScheduledNote {
  /** Seconds after playback starts. */
  timeSec: number
  pitch: number
  holeId: string
  line: number
}

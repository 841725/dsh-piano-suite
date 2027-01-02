/**
 * Pure, zero-dependency domain logic for DSH Piano Shortcut.
 * Directly importable in Node (`node:test`) without DOM or Web Audio.
 */

export const DEFAULT_TRIGGER_WINDOW_MS = 1500;
export const DEFAULT_MAX_NOTE_GAP_MS = 400;
export const MAX_MAPPINGS = 64;
export const MAX_NOTES = 8;

export const WHITE_NOTES = Object.freeze([0, 2, 4, 5, 7, 9, 11]);

export const NOTE_FREQUENCIES = Object.freeze([
  261.63, 277.18, 293.66, 311.13, 329.63, 349.23,
  369.99, 392.0, 415.3, 440.0, 466.16, 493.88,
]);

export function noteFrequency(noteIndex) {
  const clamped = Math.max(0, Math.min(NOTE_FREQUENCIES.length - 1, Number(noteIndex) || 0));
  return NOTE_FREQUENCIES[clamped];
}

export function normalizeNotes(value) {
  if (Array.isArray(value)) value = value.join('');
  if (typeof value !== 'string') return '';
  return value.replace(/[^1-7]/g, '').slice(0, MAX_NOTES);
}

export function notesAreValid(notes) {
  return typeof notes === 'string' && notes.length >= 2 && notes.length <= MAX_NOTES && /^[1-7]+$/.test(notes);
}

/**
 * Dual-threshold combination matcher.
 *
 * Rules:
 * 1. Gap limit (`maxNoteGapMs`, default 400ms) takes precedence over the total window.
 *    If `now - prev.at > maxNoteGapMs`, the previous buffer is discarded and the new
 *    note starts a fresh sequence.
 * 2. Total window (`triggerWindowMs`, default 1500ms) caps the maximum age of buffered notes.
 * 3. Overlapping combinations: longest exact suffix match wins and clears the buffer.
 * 4. Repeated digits (e.g. `1155`) are valid sequence items.
 * 5. External interruptions call `reset()` to clear the buffer.
 */
export function createComboMatcher(options = {}) {
  const triggerWindowMs = typeof options.triggerWindowMs === 'number' && options.triggerWindowMs > 0
    ? options.triggerWindowMs
    : DEFAULT_TRIGGER_WINDOW_MS;
  const maxNoteGapMs = typeof options.maxNoteGapMs === 'number' && options.maxNoteGapMs > 0
    ? options.maxNoteGapMs
    : DEFAULT_MAX_NOTE_GAP_MS;

  let buffer = [];

  function reset() {
    buffer = [];
  }

  function push(digit, now, mappings) {
    const text = String(digit);
    if (!/^[1-7]$/.test(text)) {
      reset();
      return null;
    }
    if (buffer.length > 0) {
      const last = buffer[buffer.length - 1];
      if (now - last.at > maxNoteGapMs) {
        buffer = [];
      }
    }
    buffer.push({ digit: text, at: now });
    buffer = buffer.filter((entry) => now - entry.at <= triggerWindowMs);

    let matched = null;
    const list = Array.isArray(mappings) ? mappings : [];
    for (const mapping of list) {
      if (!mapping || typeof mapping.notes !== 'string') continue;
      if (mapping.notes.length > buffer.length) continue;
      if (matched !== null && mapping.notes.length <= matched.notes.length) continue;
      const start = buffer.length - mapping.notes.length;
      let equal = true;
      for (let index = 0; index < mapping.notes.length; index += 1) {
        if (buffer[start + index].digit !== mapping.notes[index]) {
          equal = false;
          break;
        }
      }
      if (equal) matched = mapping;
    }

    if (matched === null) return null;
    buffer = [];
    return matched;
  }

  function snapshot() {
    return buffer.map((entry) => ({ ...entry }));
  }

  return { push, reset, snapshot, triggerWindowMs, maxNoteGapMs };
}

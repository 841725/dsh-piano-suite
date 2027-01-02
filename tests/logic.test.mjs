import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_MAX_NOTE_GAP_MS,
  DEFAULT_TRIGGER_WINDOW_MS,
  createComboMatcher,
  noteFrequency,
  normalizeNotes,
  notesAreValid,
} from '../packages/shortcut/logic.js';

test('noteFrequency clamps out-of-range indices and matches C4–B4', () => {
  assert.equal(noteFrequency(0), 261.63);
  assert.equal(noteFrequency(11), 493.88);
  assert.equal(noteFrequency(-5), 261.63);
  assert.equal(noteFrequency(99), 493.88);
});

test('normalizeNotes and notesAreValid enforce 2–8 digits in 1–7', () => {
  assert.equal(normalizeNotes('1a2b3-8-9'), '123');
  assert.equal(normalizeNotes([1, 2, 3, 4, 5, 6, 7, 1, 2]), '12345671');
  assert.equal(notesAreValid('1234'), true);
  assert.equal(notesAreValid('1'), false);
  assert.equal(notesAreValid('123456789'), false);
  assert.equal(notesAreValid('128'), false);
});

test('combo matcher triggers exact match within gap and window limits', () => {
  const matcher = createComboMatcher();
  assert.equal(matcher.triggerWindowMs, DEFAULT_TRIGGER_WINDOW_MS);
  assert.equal(matcher.maxNoteGapMs, DEFAULT_MAX_NOTE_GAP_MS);
  const mappings = [{ id: 'a', notes: '1234', command: 'session.new' }];
  assert.equal(matcher.push(1, 0, mappings), null);
  assert.equal(matcher.push(2, 200, mappings), null);
  assert.equal(matcher.push(3, 450, mappings), null);
  assert.equal(matcher.push(4, 700, mappings).id, 'a');
  assert.equal(matcher.snapshot().length, 0);
});

test('combo matcher drops prior buffer when adjacent note gap exceeds maxNoteGapMs', () => {
  const matcher = createComboMatcher({ maxNoteGapMs: 400, triggerWindowMs: 1500 });
  const mappings = [{ id: 'a', notes: '1234', command: 'session.new' }];
  assert.equal(matcher.push(1, 0, mappings), null);
  assert.equal(matcher.push(2, 200, mappings), null);
  assert.equal(matcher.push(3, 650, mappings), null); // gap 450ms > 400ms
  assert.equal(matcher.push(4, 800, mappings), null);
  assert.equal(matcher.snapshot().length, 2);
});

test('combo matcher supports repeated digits and longest overlapping match', () => {
  const matcher = createComboMatcher({ maxNoteGapMs: 400, triggerWindowMs: 1500 });
  const mappings = [
    { id: 'short', notes: '55', command: 'short' },
    { id: 'long', notes: '1155', command: 'model.picker' },
  ];
  assert.equal(matcher.push(1, 0, mappings), null);
  assert.equal(matcher.push(1, 100, mappings), null);
  assert.equal(matcher.push(5, 200, mappings), null);
  assert.equal(matcher.push(5, 300, mappings).id, 'long');
});

test('combo matcher clears buffer on interruption', () => {
  const matcher = createComboMatcher();
  const mappings = [{ id: 'a', notes: '1234', command: 'session.new' }];
  assert.equal(matcher.push(1, 0, mappings), null);
  assert.equal(matcher.push(2, 100, mappings), null);
  matcher.reset();
  assert.equal(matcher.push(3, 200, mappings), null);
  assert.equal(matcher.push(4, 300, mappings), null);
});

test('combo matcher respects total triggerWindowMs fallback', () => {
  const matcher = createComboMatcher({ maxNoteGapMs: 400, triggerWindowMs: 1000 });
  const mappings = [{ id: 'a', notes: '1234', command: 'session.new' }];
  assert.equal(matcher.push(1, 0, mappings), null);
  assert.equal(matcher.push(2, 350, mappings), null);
  assert.equal(matcher.push(3, 700, mappings), null);
  assert.equal(matcher.push(4, 1050, mappings), null); // total span 1050ms > 1000ms
});

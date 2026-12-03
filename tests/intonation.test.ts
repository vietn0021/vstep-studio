import assert from 'node:assert/strict';
import test from 'node:test';
import { measureIntonation } from '../src/intonation';

const rate = 16_000;

function clip(seconds: number, pitchAt: (time: number) => number, level = 0.3) {
  const audio = new Float32Array(seconds * rate);
  let phase = 0;
  for (let index = 0; index < audio.length; index++) {
    const pitch = pitchAt(index / rate);
    if (!pitch) continue;
    phase += 2 * Math.PI * pitch / rate;
    audio[index] = level * (0.72 * Math.sin(phase) + 0.2 * Math.sin(2 * phase) + 0.08 * Math.sin(3 * phase));
  }
  return audio;
}

test('leaves the indicator unavailable for silence, noise and short voicing', () => {
  assert.equal(measureIntonation(new Float32Array(5 * rate)), undefined);
  assert.equal(measureIntonation(clip(8, (time) => time > 4 && time < 4.3 ? 150 : 0)), undefined);
  let random = 12;
  const noise = Float32Array.from({ length: 5 * rate }, () => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return (random / 2 ** 32 - 0.5) * 0.4;
  });
  assert.equal(measureIntonation(noise), undefined);
});

test('a flat sustained pitch records little movement at either voice register', () => {
  for (const pitch of [95, 315]) {
    const measured = measureIntonation(clip(4, () => pitch));
    assert.ok(measured);
    assert.ok(measured.range < 0.3, measured.range.toString());
    assert.ok(measured.score < 0.6, measured.score.toString());
    assert.ok(measured.moments.length > 0);
  }
});

test('changing pitch has a comparable semitone range at different baseline pitches', () => {
  const pitchCurve = (time: number) => Math.round((Math.sin(time * Math.PI) + 1) * 3);
  const low = measureIntonation(clip(6, (time) => 112 * 2 ** (pitchCurve(time) / 12)));
  const high = measureIntonation(clip(6, (time) => 224 * 2 ** (pitchCurve(time) / 12)));
  assert.ok(low && high);
  assert.ok(low.range >= 5 && low.range <= 6.2, low.range.toString());
  assert.ok(Math.abs(low.range - high.range) < 0.4);
  assert.ok(low.score > 6 && low.score < 9);
  assert.ok(low.moments.some(({ start, end }) => end > start && end <= 6));
});

test('repeated isolated octave excursions do not inflate the measured spread', () => {
  const measured = measureIntonation(clip(8, (time) => time % 0.64 >= 0.24 && time % 0.64 < 0.315 ? 300 : 150));
  assert.ok(measured);
  assert.ok(measured.range < 0.3, measured.range.toString());
});

test('retains real pitch changes when they persist across multiple frames', () => {
  const measured = measureIntonation(clip(6, (time) => time < 3 ? 120 : 240));
  assert.ok(measured);
  assert.ok(measured.range > 11.7 && measured.range < 12.3);
});

test('ignores quiet gaps when measuring spread and locates a voiced practice region', () => {
  const measured = measureIntonation(clip(9, (time) => time < 2.5 || time >= 6.9 ? 0 : 185));
  assert.ok(measured);
  assert.ok(measured.range < 0.3);
  assert.ok(measured.moments.length > 0);
  assert.ok(measured.moments.every(({ start, end }) => start >= 2.4 && end <= 7));
});

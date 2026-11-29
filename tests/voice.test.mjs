// Eliezer's lines: the table is well formed, every line has one name, and the
// lines listed for the rules are still what the rules say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { BARKS, RULE_LINES, VOICE_CANDIDATES, VOICE_NAME, line, levelLines, voiceId } from '../src/defs/voice.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('every occasion has lines, and its numbers make sense', () => {
  for (const [name, B] of Object.entries(BARKS)) {
    assert.ok(B.lines.length >= 2, `${name}: needs at least two lines, or he repeats himself`);
    assert.ok([1, 2, 3].includes(B.pri), `${name}: pri`);
    assert.ok(B.gap >= 0 && B.chance > 0 && B.chance <= 1, `${name}: gap and chance`);
    for (const e of B.lines) {
      const l = line(e);
      assert.ok(l.text.length > 2 && l.text.length < 60, `${name}: "${l.text}" is too long to say between orders`);
      assert.ok(!/[()]/.test(l.say), `${name}: "${l.say}" has brackets in what is spoken`);
    }
  }
  assert.ok(VOICE_CANDIDATES.includes(VOICE_NAME));
});

test('a line has one name whatever it is, and different lines have different names', () => {
  const seen = new Map();
  const all = [...Object.values(BARKS).flatMap((b) => b.lines.map((e) => line(e).text)), ...RULE_LINES];
  for (const id of JSON.parse(read('levels/index.json')).levels.map((l) => l.id)) all.push(...levelLines(JSON.parse(read(`levels/${id}.json`))));
  for (const text of all) {
    const id = voiceId(text);
    assert.match(id, /^[a-z0-9-]+$/, 'a name that is safe as a file name');
    assert.ok(!seen.has(id) || seen.get(id) === text, `"${text}" and "${seen.get(id)}" share the name ${id}`);
    seen.set(id, text);
  }
  assert.equal(voiceId('Fine.'), voiceId('Fine.'));
});

test('the lines listed for the rules are worded as the rules word them', () => {
  const src = read('src/sim/world.js');
  for (const t of RULE_LINES) assert.ok(src.includes(`'${t}'`), `the rules no longer say "${t}"`);
  // And nothing the rules make him say by name is left without a recording to be made.
  const said = [...src.matchAll(/say\(w, '([^']+)'\)/g)].map((m) => m[1]);
  for (const t of said) assert.ok(RULE_LINES.includes(t), `"${t}" is said by the rules but is not in RULE_LINES`);
});

test('every recording listed exists, and belongs to a line that is still spoken', () => {
  const file = new URL('../assets/voice/manifest.json', import.meta.url);
  if (!existsSync(file)) return; // no recordings made: the game shows the lines as text
  const m = JSON.parse(readFileSync(file, 'utf8'));
  const all = new Set([...Object.values(BARKS).flatMap((b) => b.lines.map((e) => line(e).id)), ...RULE_LINES.map(voiceId)]);
  for (const id of JSON.parse(read('levels/index.json')).levels.map((l) => l.id)) for (const t of levelLines(JSON.parse(read(`levels/${id}.json`)))) all.add(voiceId(t));
  for (const [id, c] of Object.entries(m.lines)) {
    assert.ok(existsSync(new URL(`../assets/voice/${c.src}`, import.meta.url)), `${c.src} is listed but missing`);
    assert.ok(all.has(id), `${c.src} is a recording of a line nobody says any more: run node tools/voice.mjs`);
    assert.ok(c.dur > 0.2 && c.dur < 30, `${c.src}: ${c.dur}s`);
  }
});

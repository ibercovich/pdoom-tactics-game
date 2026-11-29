// What the characters say: the tables are well formed, every line has one
// name, and the lines listed for the rules are still what the rules say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { BARKS_OF, RULE_LINES, RULE_LINES_OF, VOICES, VOICE_CANDIDATES, VOICE_NAME, line, lineId, levelLines, standingLines, voiceId } from '../src/defs/voice.js';
import { CHARACTERS } from '../src/defs/units.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
/** Every line anybody says: the standing ones and each level's, by its own speaker. */
function everyLine() {
  const all = standingLines();
  for (const id of JSON.parse(read('levels/index.json')).levels.map((l) => l.id)) {
    const json = JSON.parse(read(`levels/${id}.json`));
    for (const l of levelLines(json)) all.push({ ...l, from: id });
  }
  return all;
}

test('every character has a voice, and every occasion has lines', () => {
  for (const who of Object.keys(CHARACTERS)) {
    assert.ok(VOICES[who] && VOICES[who].voice && VOICES[who].style, `${who} has no voice`);
    assert.ok(BARKS_OF[who], `${who} has nothing to say`);
    for (const need of ['select', 'move', 'spotted', 'won', 'lost']) assert.ok(BARKS_OF[who][need], `${who} says nothing on "${need}"`);
    // He remarks on his own skills and not on anybody else's.
    for (const occasion of Object.keys(BARKS_OF[who])) {
      const other = Object.entries(CHARACTERS).find(([name, c]) => name !== who && c.skills.includes(occasion));
      assert.ok(!other || CHARACTERS[who].skills.includes(occasion), `${who} remarks on ${occasion}, which is ${other && other[0]}'s`);
    }
  }
  for (const [who, barks] of Object.entries(BARKS_OF)) {
    for (const [name, B] of Object.entries(barks)) {
      assert.ok(B.lines.length >= 2, `${who} ${name}: needs at least two lines, or he repeats himself`);
      assert.ok([1, 2, 3].includes(B.pri), `${who} ${name}: pri`);
      assert.ok(B.gap >= 0 && B.chance > 0 && B.chance <= 1, `${who} ${name}: gap and chance`);
      for (const e of B.lines) {
        const l = line(e, who);
        assert.ok(l.text.length > 2 && l.text.length < 60, `${who} ${name}: "${l.text}" is too long to say between orders`);
        assert.ok(!/[()]/.test(l.say), `${who} ${name}: "${l.say}" has brackets in what is spoken`);
      }
    }
  }
  assert.ok(VOICE_CANDIDATES.includes(VOICE_NAME));
  assert.notEqual(VOICES.daniel.voice, VOICES.eliezer.voice, 'two men, two voices');
});

test('a line has one name whoever says it, and two speakers of the same words have two recordings', () => {
  const seen = new Map();
  for (const l of everyLine()) {
    assert.match(l.id, /^[a-z0-9-]+$/, 'a name that is safe as a file name');
    const key = `${l.who}|${l.text}`;
    assert.ok(!seen.has(l.id) || seen.get(l.id) === key, `"${key}" and "${seen.get(l.id)}" share the name ${l.id}`);
    seen.set(l.id, key);
  }
  assert.equal(lineId('Moving.'), voiceId('Moving.'), "Eliezer's are named by the words alone");
  assert.notEqual(lineId('Moving.', 'daniel'), lineId('Moving.'), 'the same word in another mouth is another file');
});

test('the lines listed for the rules are worded as the rules word them', () => {
  const src = read('src/sim/world.js');
  for (const t of RULE_LINES) assert.ok(src.includes(`'${t}'`), `the rules no longer say "${t}"`);
  // And nothing the rules make him say by name is left without a recording to be made.
  const said = [...src.matchAll(/say\(w, '([^']+)'\)/g)].map((m) => m[1]);
  for (const t of said) assert.ok(RULE_LINES.includes(t), `"${t}" is said by the rules but is not in RULE_LINES`);
  for (const [who, list] of Object.entries(RULE_LINES_OF)) for (const t of list) assert.ok(RULE_LINES.includes(t), `${who}: "${t}" is not something the rules say`);
});

test('every recording listed exists, and belongs to a line that is still spoken', () => {
  const file = new URL('../assets/voice/manifest.json', import.meta.url);
  if (!existsSync(file)) return; // no recordings made: the game shows the lines as text
  const m = JSON.parse(readFileSync(file, 'utf8'));
  const all = new Set(everyLine().map((l) => l.id));
  for (const [id, c] of Object.entries(m.lines)) {
    assert.ok(existsSync(new URL(`../assets/voice/${c.src}`, import.meta.url)), `${c.src} is listed but missing`);
    assert.ok(all.has(id), `${c.src} is a recording of a line nobody says any more: run node tools/voice.mjs`);
    assert.ok(c.dur > 0.2 && c.dur < 30, `${c.src}: ${c.dur}s`);
  }
});

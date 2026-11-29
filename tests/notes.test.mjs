// The field notes must cover everything in the game and must not contradict
// the rules: the marks beside each weapon are derived here from the same
// numbers the simulation uses, so a change to a machine that is not carried
// into its note fails a test.

import test from 'node:test';
import assert from 'node:assert/strict';
import { ENEMY, SKILLS } from '../src/defs/units.js';
import { ENEMY_NOTES, WEAPON_NOTES, ENEMY_ORDER, WEAPON_ORDER, MARK, fill, noteText } from '../src/defs/notes.js';

test('every machine and every weapon has a note, and the lists name them all', () => {
  assert.deepEqual([...ENEMY_ORDER].sort(), Object.keys(ENEMY).sort());
  assert.deepEqual([...WEAPON_ORDER].sort(), Object.keys(SKILLS).sort());
  for (const k of Object.keys(ENEMY)) {
    const N = ENEMY_NOTES[k];
    assert.ok(N, `no note for ${k}`);
    for (const f of ['title', 'kind', 'tagline', 'sees', 'hears', 'danger', 'advice']) assert.ok(N[f] && N[f].length > 3, `${k}.${f}`);
    assert.equal(N.title, ENEMY[k].name, `${k}: the note and the game call it different things`);
    for (const w of Object.keys(SKILLS).filter((q) => !SKILLS[q].self)) {
      assert.ok(N.versus[w], `${k} says nothing about ${w}`);
      assert.ok(MARK[N.versus[w][0]], `${k} vs ${w}: unknown mark`);
    }
  }
  for (const w of Object.keys(SKILLS)) {
    const N = WEAPON_NOTES[w];
    assert.ok(N, `no note for ${w}`);
    assert.equal(N.title, SKILLS[w].name);
    assert.ok(N.how.includes(`Press ${SKILLS[w].key},`), `${w}: the note names the wrong key`);
    assert.equal(N.stats.length, 3);
  }
});

test('nothing in a note is left unfilled', () => {
  for (const w of Object.keys(SKILLS)) {
    const N = WEAPON_NOTES[w];
    for (const text of [N.how, ...N.rules, ...N.stats.map((s) => s[0])]) assert.ok(!/[{}?]/.test(fill(text)), `${w}: "${fill(text)}"`);
  }
  for (const k of Object.keys(ENEMY)) for (const line of noteText('enemy', k)) assert.ok(!/undefined|NaN/.test(line), line);
  for (const w of Object.keys(SKILLS)) for (const line of noteText('weapon', w)) assert.ok(!/undefined|NaN|[{}]/.test(line), line);
});

test('the mark beside each weapon agrees with what the rules do', () => {
  for (const [k, K] of Object.entries(ENEMY)) {
    const v = ENEMY_NOTES[k].versus;
    assert.equal(v.plug[0], { always: 'yes', stunned: 'part', never: 'no' }[K.plug], `${k}: plug`);
    assert.equal(v.clip[0], K.fixed ? 'no' : { follow: 'yes', look: 'part', ignore: 'no' }[K.lure], `${k}: paperclip`);
    // A datapad draws a machine that follows or looks; one that ignores lures only reads it if it walks onto it; a fixed one never reaches it.
    assert.equal(v.pad[0], K.fixed ? 'no' : K.lure === 'ignore' ? 'part' : 'yes', `${k}: datapad`);
    assert.equal(v.emp[0], K.human ? 'no' : 'yes', `${k}: EMP`);
    // Jensen's: people can be talked to and given things, machines can be throttled and updated, never the other way round.
    assert.equal(v.charm[0], K.human && !K.inspector ? 'part' : 'no', `${k}: charm (a spy turns it round, so never more than "partly")`);
    assert.equal(v.gift[0], K.human && !K.inspector ? 'yes' : 'no', `${k}: gift`);
    assert.equal(v.throttle[0], K.human ? 'no' : 'yes', `${k}: throttle`);
    // The update goes by the off switch's rules: any walker from behind, an Overseer only when slowed, never a camera.
    assert.equal(v.update[0], { always: 'yes', stunned: 'part', never: 'no' }[K.plug], `${k}: update`);
    // Daniel's: Slowdown slows everything; a whistle brings what a paperclip brings and Enforcers besides.
    assert.equal(v.slow[0], K.inspector ? 'no' : 'yes', `${k}: Slowdown`);
    assert.equal(v.whistle[0], K.fixed ? 'no' : K.lure === 'ignore' ? 'part' : 'yes', `${k}: whistle`);
  }
});

test('a note only compares against what the player already has', () => {
  const none = { enemies: new Set(), weapons: new Set(['plug']) };
  const lines = noteText('enemy', 'scout', none).join('\n');
  assert.ok(lines.includes('Pull the Plug'));
  assert.ok(!lines.includes('Paperclip ['), 'a weapon he does not have is not mentioned');
  const w = noteText('weapon', 'clip', { enemies: new Set(['scout']), weapons: new Set() }).join('\n');
  assert.ok(w.includes('Stumbler [') && !w.includes('Overseer ['));
});

test('every skill has a picture, and every character has advice for every machine', async () => {
  const { SKILL_ICONS } = await import('../src/game/icons.js');
  const { ADVICE_FOR } = await import('../src/defs/notes.js');
  const { CHARACTERS } = await import('../src/defs/units.js');
  // (The field notes once printed the word "undefined" where an icon was missing.)
  for (const k of Object.keys(SKILLS)) assert.ok(typeof SKILL_ICONS[k] === 'string' && SKILL_ICONS[k].startsWith('<svg'), `no icon for ${k}`);
  // A machine's advice is written for Eliezer; anybody else needs his own, or he is told to use things he does not have.
  for (const who of Object.keys(CHARACTERS).filter((w) => w !== 'eliezer')) {
    for (const k of Object.keys(ENEMY)) assert.ok(ADVICE_FOR[who] && ADVICE_FOR[who][k], `no advice for ${who} about the ${k}`);
  }
});

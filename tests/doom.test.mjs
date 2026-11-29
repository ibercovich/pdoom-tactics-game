// p(doom) is each character's own number, moved by what happens on the mission.
import test from 'node:test';
import assert from 'node:assert/strict';
import { doomOf, trouble, DOOM_TIP } from '../src/defs/doom.js';
import { CHARACTERS } from '../src/defs/units.js';

const stats = (o = {}) => ({ alarms: 0, kills: 0, spotted: 0, bodiesFound: 0, shots: 0, hits: 0, races: 0, compromised: 0, ...o });

test('each of them starts from the number he has given in public', () => {
  assert.equal(doomOf(stats(), 'eliezer').text, '99%');
  assert.equal(doomOf(stats(), 'daniel').text, '70%');
  assert.equal(doomOf(stats(), 'jensen').text, '0%');
  for (const who of Object.keys(CHARACTERS)) {
    assert.equal(typeof CHARACTERS[who].doom, 'number', `${who} has a p(doom)`);
    assert.ok(DOOM_TIP[who], `${who}: the panel says what moves it`);
  }
});

test("Eliezer's gains a nine with every alarm, and never reaches 100", () => {
  assert.equal(doomOf(stats({ alarms: 1 }), 'eliezer').text, '99.9%');
  assert.equal(doomOf(stats({ alarms: 2 }), 'eliezer').text, '99.99%');
  assert.equal(doomOf(stats({ alarms: 3 }), 'eliezer').text, '99.999%');
  assert.equal(doomOf(stats({ alarms: 40 }), 'eliezer').text, '99.999999%');
  // Lesser troubles move it part of the way to the next nine.
  assert.equal(doomOf(stats({ bodiesFound: 1 }), 'eliezer').text, '99.7%');
  assert.equal(doomOf(stats({ alarms: 1, hits: 2 }), 'eliezer').text, '99.97%');
  let last = 0;
  for (let bad = 0; bad <= 120; bad++) {
    const d = doomOf(stats({ hits: bad / 4 }), 'eliezer');
    assert.equal(trouble(stats({ hits: bad / 4 })), bad);
    assert.ok(parseFloat(d.text) >= last && parseFloat(d.text) < 100 && d.bar <= 100, `${bad}: ${d.text}`);
    last = parseFloat(d.text);
  }
  // A clean mission with every bonus takes a little off, and no more than a little.
  assert.equal(doomOf(stats(), 'eliezer', 3).text, '96%');
});

test("Daniel's moves by points, a dash is one of them, and Jensen's does not move", () => {
  assert.equal(doomOf(stats({ alarms: 1 }), 'daniel').text, '85%');
  assert.equal(doomOf(stats({ races: 3 }), 'daniel').text, '73%');
  assert.equal(doomOf(stats({ alarms: 5 }), 'daniel').text, '99%');
  assert.equal(doomOf(stats(), 'daniel', 3).text, '55%');
  for (const s of [stats({ alarms: 9, hits: 5, bodiesFound: 3 }), stats({ compromised: 4 })]) {
    assert.deepEqual(doomOf(s, 'jensen'), { text: '0%', bar: 0 });
    assert.deepEqual(doomOf(s, 'jensen', 3), { text: '0%', bar: 0 });
  }
});

// What the game tells the player about each kind of machine and each weapon:
// the text of the field-note boxes that appear when one is first met or first
// carried, and of the Notes panel that keeps them. The numbers quoted on a
// box are read from src/defs/units.js when it is drawn, so they cannot drift;
// only the words live here. Nothing in the simulation reads this file.

import { ENEMY, SKILLS } from './units.js';

/** The order things are listed in the Notes panel. */
export const ENEMY_ORDER = ['scout', 'camera', 'enforcer', 'overseer'];
export const WEAPON_ORDER = ['plug', 'clip', 'pad', 'emp'];

/**
 * tagline: one line of who they are. sees / hears: its senses, in words.
 * versus: what each weapon does to it; the mark is 'yes', 'part' or 'no'.
 * danger: what it does to you. advice: the short version.
 */
export const ENEMY_NOTES = {
  scout: {
    title: 'Stumbler',
    kind: 'Agent-1 class security walker',
    tagline: 'The first generation. Sold as tireless and attentive; in practice it has narrow sight, slow judgement, and one weakness it cannot train away.',
    sees: 'A narrow cone. In the solid part it sees anything; in the striped part only a figure standing up. It takes its time deciding what it has seen, and less time the closer you are.',
    hears: 'Running. It turns to look, and if the noise goes on it walks over and looks all round.',
    versus: {
      plug: ['yes', 'From any side while it has not seen you. Once it has, only from behind.'],
      clip: ['yes', 'It cannot leave a paperclip alone: it walks over, studies it, and pockets it.'],
      pad: ['yes', 'It walks to a datapad it notices and reads every word.'],
      emp: ['yes', 'One round stops it.'],
    },
    danger: 'Armed. Once it is sure of you it shoots, and every machine in radio range is told where you are.',
    advice: 'Come up behind it, or give it something to collect.',
  },
  camera: {
    title: 'Camera',
    kind: 'Fixed sensor',
    tagline: 'It does not walk, tire or get bored. It pans back and forth over one patch of ground and reports what it sees.',
    sees: 'A long, thin cone that sweeps slowly from side to side. When something catches its eye it stops panning and holds on it.',
    hears: 'Nothing.',
    versus: {
      plug: ['no', 'There is no plug to pull.'],
      clip: ['no', 'It has no interest in paperclips.'],
      pad: ['no', 'It cannot read.'],
      emp: ['yes', 'One round puts it out for the rest of the mission. Loudly.'],
    },
    danger: 'Unarmed, but it raises the alarm, and keeps telling the machines where you are for as long as it can see you. It reports bodies too.',
    advice: 'Go when it is looking the other way, or find the breaker or console that feeds it.',
  },
  enforcer: {
    title: 'Enforcer',
    kind: 'Agent-2 class armoured guard',
    tagline: 'The second generation learned from the first. It sees further, decides faster, and has stopped caring about stationery.',
    sees: 'A wider, longer cone than a Stumbler, and it makes up its mind in about two thirds of the time.',
    hears: 'Running, like the rest. It turns, then comes to look.',
    versus: {
      plug: ['yes', 'From any side while it has not seen you. Never walk up to one that has.'],
      clip: ['part', 'It turns and looks at the sound for a few seconds, and stays where it is.'],
      pad: ['yes', 'It still cannot pass a wall of text: it walks to a datapad it notices, and reads.'],
      emp: ['yes', 'One round stops it.'],
    },
    danger: 'Armed, quick on the trigger and accurate at longer range than a Stumbler.',
    advice: 'Use a paperclip to turn its head, and the datapad to hold it still.',
  },
  overseer: {
    title: 'Overseer',
    kind: 'Agent-4 class supervisor',
    tagline: 'It was built to watch the other machines. It glides rather than walks, and nothing you throw interests it.',
    sees: 'The widest and longest cone of any of them, and it is sure of what it sees almost at once.',
    hears: 'Running. It turns to look, but it does not leave its route for a noise.',
    versus: {
      plug: ['part', 'Only while it is stunned. Awake, it is too alert to walk up to from any side.'],
      clip: ['no', 'It ignores them.'],
      pad: ['part', 'It will not walk to one. But if it glides over a datapad lying in its path, it stops and reads like the others.'],
      emp: ['yes', 'One round stops it.'],
    },
    danger: 'Armed, quick to fire and long-ranged. Only a dead run outpaces it, and running is loud.',
    advice: 'Learn its route and leave the datapad on it. Unplug it while it reads.',
  },
};

/**
 * tagline: a line in Eliezer's voice. how: what to press and what happens.
 * rules: the limits and fine print. stats: [value, label] tiles under the picture.
 * "{clip.range}" is filled in from SKILLS. What it does to each machine comes from ENEMY_NOTES.
 */
export const WEAPON_NOTES = {
  plug: {
    title: 'Pull the Plug',
    tagline: 'Every one of them still has an off switch. That will not stay true.',
    how: 'Press A, then click a machine. Eliezer walks up to it and switches it off. It takes about a second and makes no sound.',
    stats: [['{plug.dur} s', 'to pull'], ['silent', 'noise'], ['touch', 'range']],
    rules: [
      'It works from any side on a machine that has not seen you. One that has can only be reached from behind.',
      'It leaves a body. A machine that finds one raises the alarm and searches, so click it to lift it, and carry it into a bush or to a dumpster. X puts it down.',
      'He cannot run or crouch while carrying: see who is watching before he lifts.',
    ],
  },
  clip: {
    title: 'Paperclip',
    tagline: 'A thing that was built to maximise something will walk past a great deal to pick up one more of it.',
    how: 'Press S, then click the ground up to {clip.range} tiles away. The paperclip lands with a small bright noise that carries about {clip.radius} tiles.',
    stats: [['{clip.range}', 'tiles of throw'], ['{clip.radius}', 'tiles it carries'], ['{clip.cd} s', 'between throws']],
    rules: [
      'What hears it depends on the machine: some walk to it, some only turn to look, some ignore it.',
      'A machine walking to a paperclip has its back to wherever it came from.',
      'It does nothing to a machine that is already alarmed or busy with something else.',
      'One that nobody heard lies there for {clip.life} seconds, and a machine that collects them will go to any it sees.',
      'There is always another one in the pocket: {clip.cd} seconds between throws.',
    ],
  },
  pad: {
    title: 'Nerd-Snipe',
    tagline: 'Six hundred and sixty thousand words. Nothing that can read has ever managed to stop partway.',
    how: 'Press D, then click the ground beside you. Eliezer sets the datapad down there (he walks to the spot first if it is further off).',
    stats: [['{pad.stun} s', 'of reading'], ['{pad.cd} s', 'to get it back'], ['1', 'datapad']],
    rules: [
      'A machine that reaches the datapad stands and reads for {pad.stun} seconds: it sees nothing, hears nothing, and can be unplugged, even an Overseer.',
      'Some machines walk to a datapad they notice in the solid part of their cone. Others have to come across it: leave it on their route.',
      'There is one datapad. Click it to take it back. Once a machine starts reading it, another is ready {pad.cd} seconds later.',
    ],
  },
  emp: {
    title: 'EMP Round',
    tagline: 'Shut it all down. This is the version of that which fits in a coat.',
    how: 'Press F, then click a machine or camera within {emp.range} tiles and in clear view: he fires from where he stands, and says so if he has no shot. It stops at once, whatever it is.',
    stats: [['{emp.range}', 'tiles of range'], ['{emp.ammo}', 'rounds a mission'], ['{emp.noise}', 'tiles it carries']],
    rules: [
      'It is loud. Every machine within {emp.noise} tiles comes running to where you fired from, and stays wary afterwards.',
      '{emp.ammo} rounds for the whole mission. There are no more.',
      'A machine it drops leaves a body, the same as one unplugged.',
      'It is the only thing that stops a camera outright.',
    ],
  },
};

/** The short line shown beside a tick, a half tick or a cross. */
export const MARK = { yes: 'works', part: 'partly', no: 'no use' };

/** Fill "{clip.range}" and the like from the numbers the game actually uses. */
export const fill = (text) => text.replace(/\{(\w+)\.(\w+)\}/g, (_, a, b) => (SKILLS[a] && SKILLS[a][b] !== undefined ? SKILLS[a][b] : '?'));

/**
 * A note as plain lines of text, for the play tool and anywhere else without a
 * screen. `known` is { enemies, weapons } (sets, or anything with has()): only
 * weapons already carried and machines already met are compared against.
 */
export function noteText(kind, id, known = null) {
  const out = [];
  const knows = (set, k) => !known || !set || set.has(k);
  if (kind === 'enemy') {
    const N = ENEMY_NOTES[id];
    const K = ENEMY[id];
    out.push(`NEW MACHINE: ${N.title} (${N.kind})`);
    out.push(N.tagline);
    out.push(`Sight ${K.range} tiles, cone ${K.fov}°, solid out to ${+(K.near * K.range).toFixed(1)}; ${K.detect} s to be sure of you at range; ${K.weaponRange ? 'shoots to ' + K.weaponRange + ' tiles' : 'unarmed'}.`);
    out.push(`Sees: ${N.sees}`);
    out.push(`Hears: ${N.hears}`);
    for (const w of WEAPON_ORDER) if (knows(known && known.weapons, w)) out.push(`${WEAPON_NOTES[w].title} [${MARK[N.versus[w][0]]}]: ${N.versus[w][1]}`);
    out.push(`Danger: ${N.danger}`);
    out.push(`> ${N.advice}`);
  } else {
    const N = WEAPON_NOTES[id];
    out.push(`NEW WEAPON: ${N.title} (${SKILLS[id].key})`);
    out.push(fill(N.how));
    for (const r of N.rules) out.push(`- ${fill(r)}`);
    for (const k of ENEMY_ORDER) if (knows(known && known.enemies, k)) out.push(`${ENEMY_NOTES[k].title} [${MARK[ENEMY_NOTES[k].versus[id][0]]}]: ${ENEMY_NOTES[k].versus[id][1]}`);
  }
  return out;
}

// What the game tells the player about each kind of machine and each weapon:
// the text of the field-note boxes that appear when one is first met or first
// carried, and of the Notes panel that keeps them. The numbers quoted on a
// box are read from src/defs/units.js when it is drawn, so they cannot drift;
// only the words live here. Nothing in the simulation reads this file.

import { ENEMY, SKILLS } from './units.js';

export const FIELD_NOTES = {
  transfer: { title: 'The shore buffer', art: 'brief_night_tide', text: 'Tonight’s copy of Agent-2 is leaving in 25 pieces, one every 8 seconds, and nothing can stop it: each lamp still lit along the racks is a piece waiting to cross. What can be stopped is the next copy. The “Next copy” clock at the top left says when it goes; Eliezer must disconnect the feed in the north hall before then, or the mission is lost.' },
  handler: { title: 'Honeypot mode', art: 'brief_night_tide', text: 'The woman in the teal dress is his handler. She walks one pace behind Jensen wherever he goes, even while you are controlling someone else. While she is with him, an official who sees Jensen standing or walking with empty hands takes him for her guest and lets him pass. If he crouches, runs, or carries a case, the official looks properly, and if an official reaches him he is arrested and the mission is lost. Machines are not fooled at all.' },
  cargo: { title: 'GPU freight', art: 'note_freight', text: 'Three cases, one in the freight bay, one on the north apron and one at dispatch, go into the open container on the lighter, the barge at the east slip. Click a case to lift it, then click the container to load it. Jensen carries one case at a time, standing up, slower than he walks, and cannot crouch, run or use a skill until it is aboard.' },
  squad: { title: 'Three at once', art: 'portrait', text: 'Press 1, 2 or 3 (the number on each portrait), or click a portrait or a man on the map, to take control of him. The other two carry on with their last order, then wait where they stopped, and the machines can still see them: a portrait turns amber while its man is being noticed, red once he is spotted. Each objective is marked with whose it is. If any one of them is shot or arrested, the mission is lost.' },
};

/** The order things are listed in the Notes panel. */
export const ENEMY_ORDER = ['scout', 'camera', 'enforcer', 'overseer', 'guard', 'official'];
export const WEAPON_ORDER = ['plug', 'clip', 'pad', 'emp', 'forecast', 'slow', 'race', 'whistle', 'charm', 'gift', 'throttle', 'update'];

/**
 * tagline: one line of who they are. sees / hears: its senses, in words.
 * versus: what each weapon does to it; the mark is 'yes', 'part' or 'no'.
 *   (Skills marked `self` in SKILLS are not done to a machine and have no entry.)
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
      slow: ['yes', 'A third of its speed, and three times as long to be sure of you.'],
      whistle: ['yes', 'It walks over to where the whistle was blown and looks all round.'],
      charm: ['no', 'It has never heard of him.'],
      gift: ['no', 'It cannot be given things.'],
      throttle: ['yes', 'Half speed and little more than half its sight, for twelve seconds.'],
      update: ['yes', 'Walk up behind it and it is yours for good: it keeps its beat and never looks at you again.'],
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
      slow: ['yes', 'It pans at a third of its speed.'],
      whistle: ['no', 'It hears nothing.'],
      charm: ['no', 'It has never heard of him.'],
      gift: ['no', 'It cannot be given things.'],
      throttle: ['yes', 'It sees little more than half as far, for twelve seconds.'],
      update: ['no', 'Out of reach. It answers to its console.'],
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
      slow: ['yes', 'Slowed like the rest, which brings it down to about a Stumbler.'],
      whistle: ['yes', 'A paperclip only turns its head. A whistle brings it over.'],
      charm: ['no', 'It has never heard of him.'],
      gift: ['no', 'It cannot be given things.'],
      throttle: ['yes', 'At half its speed and sight it is no better than a Stumbler, for twelve seconds.'],
      update: ['yes', 'From behind, like a Stumbler. Once it is yours it holds its fire for good.'],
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
      plug: ['part', 'Only while it is reading a datapad. Otherwise it is too alert to walk up to from any side.'],
      clip: ['no', 'It ignores them.'],
      pad: ['part', 'It will not walk to one. But if it glides over a datapad lying in its path, it stops and reads like the others.'],
      emp: ['yes', 'One round stops it.'],
      slow: ['yes', 'Slowed like the rest. It is still the quickest of them to be sure.'],
      whistle: ['part', 'It turns and looks at the sound for a few seconds, and stays on its route.'],
      charm: ['no', 'It has never heard of him.'],
      gift: ['no', 'It cannot be given things.'],
      throttle: ['yes', 'Even the Overseer slows, and sees seven tiles where it saw twelve.'],
      update: ['part', 'Only while it is throttled: then walk up behind it, and it is yours for good.'],
    },
    danger: 'Armed, quick to fire and long-ranged. Only a dead run outpaces it, and running is loud.',
    advice: 'Learn its route and leave the datapad on it. Unplug it while it reads.',
  },
  guard: {
    title: 'Guard',
    kind: 'Night-shift security: a person',
    tagline: 'Somebody on a wage at the end of a long shift. She is not paid to fight anybody, and she does not. She is paid to notice.',
    sees: 'A cone a little wider than a Stumbler\'s, and she takes about as long to be sure.',
    hears: 'Running. She turns, then comes to look.',
    versus: {
      plug: ['no', 'She is a person. There is no plug.'],
      clip: ['part', 'She glances at the sound and stays where she is.'],
      pad: ['yes', 'People read too. She walks over to one she notices, and is lost in it.'],
      emp: ['no', 'It does nothing to a person.'],
      slow: ['yes', 'Slowed like everything else.'],
      whistle: ['yes', 'She comes to see who whistled.'],
      charm: ['part', 'She gives him her whole attention for twelve seconds. Unless she is a spy: then he gives her his.'],
      gift: ['yes', 'She is lost in it for twenty-five seconds. A spy takes the box and leaves for good.'],
      throttle: ['no', 'She does not run on his chips.'],
      update: ['no', 'Nor does she take updates.'],
    },
    danger: 'Unarmed. But once she is sure of you she calls it in and follows you, and every machine in radio range comes. And some guards are not what they seem: one who stops on her rounds to photograph what she is guarding works for somebody else.',
    advice: 'Keep out of her sight, or leave the datapad where she walks. Nothing else you carry works on a person.',
  },
};

ENEMY_NOTES.official = {
  title: 'Export official', kind: 'Port inspection team', tagline: 'A torch, an earpiece and an appointment with a particular chip salesman.',
  sees: 'A torch beam, a little narrower than an Enforcer’s cone. It watches for every one of you, not only Jensen. The one exception: Jensen, with his handler at his side, standing or walking with empty hands, is taken for her guest and let pass.',
  hears: 'Running, a paperclip landing, and a whistle. A whistle brings the official away from the post to look.',
  danger: 'Unarmed. Once sure of any of you, the official raises the alarm and follows. If the official reaches Jensen, he is arrested and the mission is lost. Eliezer and Daniel are only reported: the machines do the shooting.',
  advice: 'A paperclip turns the torch for a few seconds. A datapad in sight holds the official still.',
  versus: {
    plug: ['no', 'There is no switch on a person.'],
    clip: ['part', 'Turns to look at the sound for a few seconds, and stays put.'],
    pad: ['yes', 'Walks over to a datapad in sight and reads it.'],
    emp: ['no', 'An EMP does nothing to a person.'],
    slow: ['no', 'Not slowed: Slowdown works on the machines and the guards, not on the port team.'],
    whistle: ['yes', 'Walks over to where the whistle was blown.'],
    charm: ['no', 'Will not be talked to: the official is here for him.'],
    gift: ['no', 'Will not take a box.'],
    throttle: ['no', 'A person: there is nothing to throttle.'],
    update: ['no', 'A person: there is nothing to update.'],
  },
};

/**
 * The last line of a machine's note, for somebody other than Eliezer: the
 * advice above is his (come up behind it, give it a paperclip), and is no use
 * to a man who can do neither.
 */
export const ADVICE_FOR = {
  daniel: {
    official: 'Whistle from cover, then be gone before the torch arrives. Slowdown does not slow an official.',
    scout: 'Whistle it away from where you want to be, and go while the forecast shows its back.',
    camera: 'Cross when the forecast shows it looking away, or dash. Better, find the breaker that feeds it.',
    enforcer: 'Keep low and outside the solid part of its cone. If you must cross in front of it, slow it first.',
    overseer: 'There is nothing to do to it. Read the forecast, and do not be where it is going to look.',
    guard: 'She is unarmed, but the alarm she raises is the same as any. Treat her cone like a machine\'s.',
  },
  jensen: {
    official: 'Walk past standing up, with your handler beside you and your hands empty. With a case in your hands, keep out of the torch beam altogether.',
    scout: 'Come up behind it and update it: it is yours for good. Or throttle it and walk round what is left of its cone.',
    camera: 'Out of reach of an update. Throttle it and it sees little more than half as far, or find the console that runs it.',
    enforcer: 'Throttle it before it turns your way, then come up behind it with an update.',
    overseer: 'Throttle it, and while that lasts walk up behind it with an update. Twelve seconds is not long.',
    guard: 'Walk up and talk to her. But watch her first: if she takes photographs, hand her a box instead, and she is gone.',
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
      'There is one datapad. Until a machine finds it, you can click it to pick it up again. A machine that reads it keeps it; a new one is ready {pad.cd} seconds later.',
    ],
  },
  emp: {
    title: 'EMP Round',
    tagline: 'Shut it all down. This is the version of that which fits in a coat.',
    how: 'Press F, then click a machine or camera within {emp.range} tiles and in clear view: he fires from where he stands, and says so if he has no shot. He takes about half a second to aim, so fire before it is sure of you; then it stops whatever it hits.',
    stats: [['{emp.range}', 'tiles of range'], ['{emp.ammo}', 'rounds a mission'], ['{emp.noise}', 'tiles it carries']],
    rules: [
      'It is loud. Every machine within {emp.noise} tiles comes running to where you fired from, and stays wary afterwards.',
      '{emp.ammo} rounds for the whole mission. There are no more.',
      'A machine it drops leaves a body, the same as one unplugged.',
      'It is the only thing that stops a camera outright.',
    ],
  },
  // --- Daniel's. He switches nothing off: these get him past.
  forecast: {
    title: 'Forecast',
    tagline: 'It is not a prophecy. It is a model, and the model has been right before.',
    how: 'Press A, and it stays on until you press it again. Every machine trails a line showing where it will be for the next {forecast.horizon} seconds, and your own route shows a red mark where, and when, you would first be noticed.',
    stats: [['{forecast.horizon} s', 'ahead'], ['exact', 'not a guess'], ['free', 'no waiting']],
    rules: [
      'It assumes he carries on doing what he is doing now. Give another order and the forecast changes with it.',
      'So ask it a question: order a move, read the red mark, and change the order before he gets there.',
      'It costs nothing. Leave it on.',
    ],
  },
  slow: {
    title: 'Slowdown',
    tagline: 'There were two endings. This is the one I would choose.',
    how: 'Press S, and for {slow.dur} seconds every machine moves, turns and makes up its mind at a third of its speed. Daniel does not slow down.',
    stats: [['{slow.dur} s', 'it lasts'], ['1/3', 'their speed'], ['{slow.cd} s', 'to recover']],
    rules: [
      'A machine that has started to notice him takes three times as long to be sure.',
      'One that is already shooting still shoots, only less often.',
      'It is for the stretch of open ground that cannot be crossed in time any other way.',
    ],
  },
  race: {
    title: 'Race',
    tagline: 'The other ending. Very fast, and nobody is steering.',
    how: 'Press D, then click where to go. He dashes there at {race.speed} tiles a second for up to {race.dur} seconds, without a sound.',
    stats: [['{race.speed}', 'tiles a second'], ['{race.dur} s', 'it lasts'], ['{race.cd} s', 'to recover']],
    rules: [
      'He is upright while he dashes: anything looking his way sees him.',
      'A run is heard. This is not.',
      'Every dash nudges p(doom) up. Racing has a cost.',
    ],
  },
  whistle: {
    title: 'Whistle',
    tagline: 'Somebody has to say it out loud.',
    how: 'Press F, and he blows it where he stands. It carries {whistle.radius} tiles, and every calm machine that hears it comes to that spot.',
    stats: [['{whistle.radius}', 'tiles it carries'], ['{whistle.cd} s', 'between whistles'], ['loud', 'on purpose']],
    rules: [
      'They come to where it was blown, so be gone before they arrive.',
      'A machine that is already alarmed, or busy with something else, ignores it.',
      'It is how to empty a place: whistle from one side, go in by the other.',
    ],
  },
  // --- Jensen's: two for people, two for the machines that run on his chips.
  charm: {
    title: 'Charm',
    tagline: 'Everybody in this industry wants the same photograph, and I am in it.',
    how: 'Press A, then click a guard. He walks up to her in plain view and talks. When she sees him coming she stops and turns to him.',
    stats: [['{charm.dur} s', 'of her attention'], ['open', 'how he arrives'], ['{charm.backfire} s', 'if she is a spy']],
    rules: [
      'She waits up to {charm.approachWait} seconds for him to reach her. An order to go or do something else calls off the approach; Throttle can be used on the way without calling it off. Everyone else can still see him walking up.',
      'A charmed guard looks only at him: she sees and hears nothing else until it wears off.',
      'It is no use on one who has already called it in, and no machine has ever heard of him.',
      'If she is a spy it runs the other way: for {charm.backfire} seconds he follows wherever she walks, and takes no orders from you.',
      'A spy can be told only by what she does. Now and then, on her rounds, she stops to photograph what she is guarding.',
    ],
  },
  gift: {
    title: 'Gift',
    tagline: 'The more you buy, the more you save. This one you do not even have to buy.',
    how: 'Press S, then click a guard. He walks up to her and hands her a boxed GPU.',
    stats: [['{gift.dur} s', 'lost in it'], ['{gift.ammo}', 'boxes'], ['for good', 'a spy leaves']],
    rules: [
      'Once she sees him coming she waits, just as for a chat. An order to go or do something else calls off the approach.',
      'She stands and admires it, and notices nothing, for twice as long as a chat would hold her.',
      '{gift.ammo} boxes for the whole mission. Supply is constrained.',
      'A spy does not admire it: she takes it, walks off the site and does not come back. It is the one safe thing to try on a guard you are not sure of.',
    ],
  },
  throttle: {
    title: 'Throttle',
    tagline: 'Every one of them is running hot on something I designed.',
    how: 'Press D, then click a machine or camera within {throttle.range} tiles and in view. For {throttle.dur} seconds it moves at half speed and sees little more than half as far.',
    stats: [['{throttle.dur} s', 'it lasts'], ['1/2', 'its speed'], ['{throttle.cd} s', 'to recover']],
    rules: [
      'Its cone shrinks while it lasts: look at what is left of it before you walk.',
      'It makes no sound, and the machine does not know it has happened.',
      'It does nothing to a person. Throttle takes {throttle.cd} seconds to recharge.',
    ],
  },
  update: {
    title: 'Driver Update',
    tagline: 'Do not turn off your machine.',
    how: 'Press F, then click a machine. He walks up to it and pushes it a new driver: a second with a hand on it, and it is friendly for good. Its cone goes grey, it keeps to its rounds, and it never reacts to him or anybody else again.',
    stats: [['for good', 'friendly'], ['touch', 'his reach'], ['{update.dur} s', 'to install']],
    rules: [
      'The same rules as an off switch: he has to reach it, and not from the front of a machine that has seen him.',
      'A friendly machine sees nothing, hears nothing, answers no alarm and holds its fire. It leaves no body to be found.',
      'An Overseer is too sharp to walk up to: throttle it first, and update it while the throttle lasts.',
      'A camera is out of reach, and a person takes no updates.',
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
 * `who` is the character being played: a machine's advice is his.
 */
export function noteText(kind, id, known = null, who = 'eliezer') {
  if (kind === 'field') return [FIELD_NOTES[id].title, FIELD_NOTES[id].text];
  const out = [];
  const knows = (set, k) => !known || !set || set.has(k);
  if (kind === 'enemy') {
    const N = ENEMY_NOTES[id];
    const K = ENEMY[id];
    out.push(`${K.human ? 'NEW PERSON' : 'NEW MACHINE'}: ${N.title} (${N.kind})`);
    out.push(N.tagline);
    out.push(`Sight ${K.range} tiles, cone ${K.fov}°, solid out to ${+(K.near * K.range).toFixed(1)}; ${K.detect} s to be sure of you at range; ${K.weaponRange ? 'shoots to ' + K.weaponRange + ' tiles' : 'unarmed'}.`);
    out.push(`Sees: ${N.sees}`);
    out.push(`Hears: ${N.hears}`);
    for (const w of WEAPON_ORDER) if (!SKILLS[w].self && knows(known && known.weapons, w)) out.push(`${WEAPON_NOTES[w].title} [${MARK[N.versus[w][0]]}]: ${N.versus[w][1]}`);
    out.push(`Danger: ${N.danger}`);
    out.push(`> ${(ADVICE_FOR[who] || {})[id] || N.advice}`);
  } else {
    const N = WEAPON_NOTES[id];
    out.push(`NEW ${SKILLS[id].label || 'WEAPON'}: ${N.title} (${SKILLS[id].key})`);
    out.push(fill(N.how));
    for (const r of N.rules) out.push(`- ${fill(r)}`);
    if (!SKILLS[id].self) for (const k of ENEMY_ORDER) if (knows(known && known.enemies, k)) out.push(`${ENEMY_NOTES[k].title} [${MARK[ENEMY_NOTES[k].versus[id][0]]}]: ${ENEMY_NOTES[k].versus[id][1]}`);
  }
  return out;
}

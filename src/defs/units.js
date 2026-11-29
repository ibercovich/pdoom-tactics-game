// Numbers for the player character, his skills and the machines.
// Distances are in tiles, times in seconds, angles in degrees.

export const PLAYER = {
  name: 'Eliezer',
  radius: 0.28,
  hp: 3,
  speed: { walk: 2.5, run: 4.5, crouch: 1.55, carry: 1.7 },
  runNoise: 5.5,
  runNoiseEvery: 0.32,
  reach: 0.9,
  slowAfterHit: 1.4, // seconds of limping after being shot
  slowFactor: 0.55,
};

/**
 * Who can be played. A level's player entity names one (`who`); each has his
 * own speed, how much he can take, and his own four skills. PLAYER above holds
 * what they share.
 */
export const CHARACTERS = {
  // Switches machines off and hides them. Slow, and he can take a hit.
  eliezer: {
    name: 'Eliezer', doom: 99, hp: PLAYER.hp, speed: PLAYER.speed, runNoise: PLAYER.runNoise,
    skills: ['plug', 'clip', 'pad', 'emp'], carries: true, sheet: 'eliezer', portrait: 'portrait', kit: 'CARRYING',
  },
  // Touches nothing. Sees what is coming, and is somewhere else when it arrives.
  daniel: {
    name: 'Daniel', doom: 70, hp: 2, speed: { walk: 2.9, run: 5.0, crouch: 1.9, carry: 0 }, runNoise: 3.8,
    skills: ['forecast', 'slow', 'race', 'whistle'], carries: false, sheet: 'daniel', portrait: 'portrait_daniel', kit: 'SKILLS',
  },
  // Walks up to people and talks. The machines run on his chips. Slow on his feet, and too trusting.
  jensen: {
    name: 'Jensen', doom: 0, hp: 3, speed: { walk: 2.4, run: 4.2, crouch: 1.5, carry: 0 }, runNoise: 5.5,
    skills: ['charm', 'gift', 'throttle', 'update'], carries: false, sheet: 'jensen', portrait: 'portrait_jensen', kit: 'SKILLS',
  },
};
/** The character a player state belongs to (a state saved before there was a choice is Eliezer's). */
export const charOf = (p) => CHARACTERS[p && p.who] || CHARACTERS.eliezer;

export const SKILLS = {
  plug: {
    key: 'A', name: 'Pull the Plug', short: 'Unplug', icon: 'plug',
    desc: 'Walk up to a machine and switch it off. Silent. Not from the front of one that has seen you; Overseers must be stunned first.',
    dur: 0.9, reach: 0.9,
  },
  clip: {
    key: 'S', name: 'Paperclip', short: 'Paperclip', icon: 'clip',
    desc: 'Throw a paperclip. Stumblers cannot help walking over to collect it; Enforcers only turn to look.',
    range: 8, radius: 4.5, cd: 3.5, windup: 0.3, speed: 13, life: 25,
  },
  pad: {
    key: 'D', name: 'Nerd-Snipe', short: 'Nerd-snipe', icon: 'pad',
    desc: 'Leave a datapad holding 660,000 words. A machine that reaches it stops to read all of them.',
    placeDur: 0.7, placeReach: 1.3, cd: 20, trigger: 0.75, stun: 11, lure: 4.5,
  },
  emp: {
    key: 'F', name: 'EMP Round', short: 'EMP', icon: 'emp',
    desc: 'Knock out a machine or camera at range. Loud: everything nearby comes running.',
    range: 9, aim: 0.45, ammo: 3, noise: 10,
  },
  // --- Daniel's. `self`: it is not something done to a machine, so the field notes do not compare machines against it.
  forecast: {
    key: 'A', name: 'Forecast', short: 'Forecast', icon: 'forecast', self: true, label: 'SKILL',
    desc: 'Shows where every machine will be over the next few seconds, and where on his way he would be seen.',
    horizon: 6, every: 0.5,
  },
  slow: {
    key: 'S', name: 'Slowdown', short: 'Slowdown', icon: 'slow', label: 'SKILL',
    desc: 'For a few seconds every machine moves, turns and makes up its mind at a third of its speed.',
    dur: 5, factor: 0.33, cd: 22,
  },
  race: {
    key: 'D', name: 'Race', short: 'Race', icon: 'race', self: true, label: 'SKILL',
    desc: 'A short dash to where you click: much faster than a run, and silent.',
    dur: 2.2, speed: 7.5, cd: 12,
  },
  whistle: {
    key: 'F', name: 'Whistle', short: 'Whistle', icon: 'whistle', label: 'SKILL',
    desc: 'A loud whistle. Machines in earshot come to where it was blown, so do not be there.',
    radius: 9, cd: 10,
  },
  // --- Jensen's: two for people, two for machines.
  charm: {
    key: 'A', name: 'Charm', short: 'Charm', icon: 'charm', label: 'SKILL',
    desc: 'Walk up to a guard and talk. She gives him her whole attention for a while. Unless she is not what she seems.',
    reach: 1.3, talk: 0.8, dur: 12, backfire: 8, approachWait: 6,
  },
  gift: {
    key: 'S', name: 'Gift', short: 'Gift', icon: 'gift', label: 'SKILL',
    desc: 'Hand a guard a boxed GPU. She is no use to anybody for a long time. Three boxes.',
    reach: 1.3, talk: 0.8, dur: 25, ammo: 3,
  },
  throttle: {
    key: 'D', name: 'Throttle', short: 'Throttle', icon: 'throttle', label: 'SKILL',
    desc: 'They run on his chips. A machine in view slows to half speed and sees little more than half as far.',
    range: 9, dur: 12, speed: 0.5, sight: 0.6, cd: 14,
  },
  update: {
    key: 'F', name: 'Driver Update', short: 'Update', icon: 'update', label: 'SKILL',
    desc: 'Walk up to a machine and push it a new driver. From then on it is friendly for good. Not from the front of one that has seen you; an Overseer must be throttled first.',
    // The same engagement as the off switch: he has to put a hand on it.
    dur: 0.9, reach: 0.9,
  },

};

/**
 * Does he carry this weapon on this mission? `skills` on the player says which;
 * a state saved before weapons could be held back has no list, meaning all of them.
 */
export const hasSkill = (p, name) => !p.skills || !!p.skills[name];

/**
 * range/fov/near: the view cone. Inside near*range everything is seen; beyond
 * it only a standing figure is.
 * detect: seconds to notice a figure at the far edge of the cone.
 * lure: what a paperclip does: 'follow' walks to it, 'look' turns, 'ignore'.
 */
export const ENEMY = {
  scout: {
    name: 'Stumbler', radius: 0.3, height: 1.15,
    range: 8, fov: 62, near: 0.5, detect: 2.2,
    speed: { patrol: 1.45, investigate: 1.9, chase: 3.3 },
    sweep: 28, lure: 'follow', plug: 'always',
    weaponRange: 7, aim: 0.8, fireCd: 1.25,
  },
  enforcer: {
    name: 'Enforcer', radius: 0.34, height: 1.3,
    range: 10, fov: 70, near: 0.55, detect: 1.6,
    speed: { patrol: 1.6, investigate: 2.1, chase: 3.7 },
    sweep: 32, lure: 'look', plug: 'always',
    weaponRange: 8.5, aim: 0.6, fireCd: 1.0,
  },
  overseer: {
    name: 'Overseer', radius: 0.34, height: 1.45,
    range: 12, fov: 80, near: 0.6, detect: 1.2,
    speed: { patrol: 1.5, investigate: 2.2, chase: 3.9 },
    sweep: 36, lure: 'ignore', plug: 'stunned',
    weaponRange: 10, aim: 0.45, fireCd: 0.85,
  },
  // A person, not a machine. Unarmed: she calls it in and follows, and the machines do the rest.
  guard: {
    name: 'Guard', radius: 0.3, height: 1.15, human: true,
    range: 8, fov: 70, near: 0.5, detect: 2.0,
    speed: { patrol: 1.3, investigate: 1.8, chase: 3.0 },
    sweep: 30, lure: 'look', plug: 'never',
    weaponRange: 0, aim: 0, fireCd: 0,
  },
  official: {
    name: 'Export official', human: true, inspector: true, arrestReach: 1.1, radius: 0.3, height: 1.15,
    range: 9, fov: 64, near: 0.55, detect: 1.7, speed: { patrol: 1.5, investigate: 1.9, chase: 3.4 },
    sweep: 26, lure: 'look', plug: 'never', weaponRange: 0, aim: 0, fireCd: 0,
  },
  camera: {
    name: 'Camera', radius: 0.2, height: 1.9, fixed: true,
    range: 9, fov: 48, near: 0.65, detect: 1.6,
    speed: { patrol: 0, investigate: 0, chase: 0 },
    sweep: 40, lure: 'ignore', plug: 'never',
    weaponRange: 0, aim: 0, fireCd: 0,
  },
};

export const AI = {
  commRadius: 13,      // how far an alarm reaches other machines
  alarmHold: 8,        // seconds an alarm episode lasts after the last sighting
  searchTime: 11,
  lookTime: 3.2,       // how long a machine studies a spot it walked to
  loseSightAfter: 0.7,
  turnRate: 300,       // degrees per second
};

export const FREIGHT = { speed: 1.6, escortGap: 0.85 };

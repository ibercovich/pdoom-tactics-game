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

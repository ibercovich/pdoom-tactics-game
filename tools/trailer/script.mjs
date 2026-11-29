// The trailer's words: what the narrator says. Where each line falls is in
// shots.mjs (a shot names the lines spoken over it); how it is cut is build.mjs.
//
// The second trailer (2026-11-29), for three characters with voices of their own; the user asked to "keep it funny".
// The narrator plays it straight, in every trailer cliché going, and the three men undercut him in their own
// recorded voices (src/defs/voice.js): that contrast is the joke.

/** The narrator: the deepest of the voices tried (79 Hz against Eliezer's 101), so he is never confused with the men. */
export const NARRATOR = 'Alnilam';
const GRAVE = 'movie trailer narrator: very deep, gravelly, slow and ominous; every word carries weight';
const HARD = 'movie trailer narrator: very deep and gravelly; one hard, clipped phrase, like a hammer blow';
const GRAND = 'movie trailer narrator: very deep, gravelly and grand; the title of the film, announced';
const BRISK = 'movie trailer narrator: very deep and gravelly, but brisk and confident, with no pauses';
const DRY = 'movie trailer narrator, very deep and gravelly, but flat and deadpan, as if this was not in the script';

/** id: [what is said, how]. Written the way it should be pronounced. */
export const NARRATION = {
  world: ['In a world where the machines get smarter every quarter,', GRAVE],
  richer: ['and the people who build them get richer every quarter,', GRAVE],
  three: ['three men will try to stop them.', GRAVE],
  saw: ['One saw it coming.', GRAVE],
  forecast: ['One forecast it. To the month.', GRAVE],
  chips: ['And one sold them the chips.', GRAVE],
  skills: ['Each with a very particular set of skills.', GRAVE],
  offswitch: ['An off switch.', HARD],
  seer: ['A forecast.', HARD],
  jacket: ['A leather jacket.', HARD],
  together: ['This time, all three of them. At once.', GRAVE],
  title: ['P doom. Tactics.', GRAND],
  free: ['It is free.', DRY],
  now: ['Now playing, at p doom dot C C.', BRISK],
};

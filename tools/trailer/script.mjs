// The trailer's words: what the narrator says. Where each line falls is in
// shots.mjs (a shot names the lines spoken over it); how it is cut is build.mjs.

/** The narrator: the deepest of the voices tried (79 Hz against Eliezer's 101), so the two are never confused. */
export const NARRATOR = 'Alnilam';
const GRAVE = 'movie trailer narrator: very deep, gravelly, slow and ominous; every word carries weight';
const HARD = 'movie trailer narrator: very deep and gravelly; one hard, clipped word, like a hammer blow';
const GRAND = 'movie trailer narrator: very deep, gravelly and grand; the title of the film, announced';

/** id: [what is said, how]. Written the way it should be pronounced. */
export const NARRATION = {
  helpful: ['They said the machines would be helpful.', GRAVE],
  controlled: ['They said they could be controlled.', GRAVE],
  time: ['They said we had time.', GRAVE],
  one: ['One man disagreed.', GRAVE],
  switch: ['Armed with an off switch,', GRAVE],
  clips: ['a pocket full of paperclips,', GRAVE],
  words: ['and six hundred and sixty thousand words.', GRAVE],
  sneak: ['Sneak.', HARD],
  distract: ['Distract.', HARD],
  unplug: ['Unplug.', HARD],
  missions: ['Three missions, torn from the pages of A.I. twenty twenty-seven, Situational Awareness, and Plan A.', GRAVE],
  title: ['P doom. Tactics.', GRAND],
  tagline: ['Lower your p doom.', GRAVE],
  now: ['Playing now, in a browser near you.', GRAVE],
};

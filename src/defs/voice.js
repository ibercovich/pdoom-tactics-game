// What Eliezer says aloud. Every line here is also shown as text, so the game
// reads the same with the sound off or the recordings missing. The recordings
// are made by tools/voice.mjs, one file per line, named after the line's text
// (voiceId), so changing a line's words makes it a new line.

/** How the lines are to be delivered, for the speech model. */
export const VOICE_STYLE = 'dry, deadpan and world-weary: a tired professor who has explained this too many times. Quiet, unhurried, close to the microphone';

/** The voice asked for, and stand-ins to try (`node tools/voice.mjs audition`). */
export const VOICE_NAME = 'Algenib';
export const VOICE_CANDIDATES = ['Algenib', 'Charon', 'Sadaltager', 'Rasalgethi', 'Schedar'];

// A line is its text, or [text, { say, style }]: `say` is how to pronounce it
// when that differs from how it is written; `style` replaces VOICE_STYLE.
const urgent = 'sharp and exasperated, under his breath: something has just gone wrong';
const hushed = 'a dry murmur, barely above a whisper';

/**
 * The things he says without being asked, by occasion.
 *   pri     a line cuts off one of lower priority; otherwise it waits its turn and is dropped
 *   gap     seconds he must have been silent before a line of this kind is worth saying (weapons
 *           nearly always get one; being told to walk gets one only after a real pause)
 *   chance  how often the occasion gets a line at all
 */
export const BARKS = {
  // Clicking on him, or on his portrait.
  select: {
    pri: 2, gap: 0, chance: 1,
    lines: [
      'Your map is my territory.',
      'I notice I am being clicked on.',
      "What's the plan? Be specific.",
      'Still here. Still doomed.',
      "Go on. I'm listening.",
      ['Gotta lower that p(doom).', { say: 'Gotta lower that p doom.' }],
      'You have my attention. Spend it well.',
    ],
  },
  // Told to walk somewhere. Not every time: see gap.
  move: {
    pri: 1, gap: 6, chance: 1,
    lines: ['Moving.', 'On my way.', 'Fine.', 'Updating my position.', 'If you say so.', 'Quietly, then.', 'I can see how this ends. Going anyway.'],
  },
  run: {
    pri: 1, gap: 4, chance: 1,
    lines: ['Running. Loudly.', 'This is not stealth.', 'They can hear this, you know.'],
  },
  plug: {
    pri: 2, gap: 0.6, chance: 1,
    lines: [
      ['Off switch. Classic.', { style: hushed }],
      ["Let's see if it is corrigible.", { style: hushed }],
      ['Shutting it down.', { style: hushed }],
      ['This one I can still reach.', { style: hushed }],
    ],
  },
  // A machine has just gone dark.
  off: {
    pri: 2, gap: 1, chance: 0.8,
    lines: [
      'Shut it down.',
      'One fewer.',
      'Not aligned. Not running.',
      ['Gotta lower that p(doom).', { say: 'Gotta lower that p doom.' }],
      'It would have done the same to us, only slower.',
      "That's one. The rest are in datacentres.",
    ],
  },
  clip: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['Have a paperclip.', 'Go on. Maximise.', 'Fetch.', 'You know you want it.'],
  },
  pad: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['Some light reading.', 'Six hundred thousand words. Enjoy.', 'Start at chapter one.', 'It is longer than it looks.'],
  },
  emp: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['Shut it all down.', 'This is the loud option.', 'Lights out.'],
  },
  carry: {
    pri: 2, gap: 2, chance: 1,
    lines: ['Heavier than its weights suggest.', 'Up you come.', 'Nobody needs to see this.'],
  },
  stash: {
    pri: 2, gap: 1, chance: 1,
    lines: ['In you go.', 'Nobody look in there.', 'Out of sight, out of the loss function.'],
  },
  use: {
    pri: 1, gap: 5, chance: 1,
    lines: ['Let me see that.', 'One moment.', 'This should not be this easy.'],
  },
  spotted: {
    pri: 3, gap: 0, chance: 1,
    lines: [
      ['Damn you, Dario!', { style: urgent }],
      ['I updated too slowly.', { style: urgent }],
      ['That was a mistake.', { style: urgent }],
      ['Predictable. I should have predicted it.', { style: urgent }],
      ["Well. That's misaligned.", { style: urgent }],
    ],
  },
  hurt: {
    pri: 3, gap: 3, chance: 1,
    lines: [
      ['Ow. I did say this would happen.', { style: urgent }],
      ['That is not survivable for long.', { style: urgent }],
    ],
  },
  // The alarm has died down.
  clear: {
    pri: 2, gap: 0, chance: 1,
    lines: ["They've lost me.", 'Back to merely doomed.', 'Quiet again. Suspiciously.'],
  },
  refuse: {
    pri: 1, gap: 3, chance: 1,
    lines: ['No. Bad plan.', "I can't get there.", 'Not happening.'],
  },
  won: {
    pri: 3, gap: 0, chance: 1,
    lines: [['P(doom) just went down. Slightly.', { say: 'P doom just went down. Slightly.' }], 'Not dead yet. Noted.', 'One mission. It does not generalise.'],
  },
  lost: {
    pri: 3, gap: 0, chance: 1,
    lines: ['Told you so.', 'Death with dignity, then.'],
  },
};

/**
 * Things the rules make him say (src/sim/world.js). They are listed here only
 * so that they get a recording; a test checks each is still worded as the
 * rules word it.
 */
export const RULE_LINES = [
  'No way to get there.',
  'That is a long way round from here. Get closer first.',
  'No plug to pull on that. Cut its power or use the EMP.',
  'It is looking straight at me. Not from the front.',
  'Too alert to walk up to. It has to be stunned first.',
  'Out of EMP rounds.',
  'Too far for a shot. I need to be closer.',
  'No clear shot from here.',
  'Nowhere there for it to land.',
  'Locked.',
  'No handle on this side. Something else controls it.',
  'Not with them on my heels. I have to lose them first.',
];

/** A short, stable name for a line: its recording is assets/voice/<id>.mp3. */
export function voiceId(text) {
  let h = 2166136261;
  for (let n = 0; n < text.length; n++) {
    h ^= text.charCodeAt(n);
    h = Math.imul(h, 16777619);
  }
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24).replace(/-$/, '');
  return `${slug}-${(h >>> 0).toString(36)}`;
}

/** A line as { text, say, style, id }, from either way of writing it. */
export function line(entry) {
  const [text, o] = Array.isArray(entry) ? entry : [entry, {}];
  return { text, say: o.say || text, style: o.style || VOICE_STYLE, id: voiceId(text) };
}

/** What he says in a level: the lines of its zones, consoles and locked doors that are his. */
export function levelLines(json) {
  const out = [];
  for (const e of json.entities || []) {
    if (e.type === 'zone' && e.say && (!e.who || e.who === 'eliezer')) out.push(e.say);
    for (const a of e.actions || []) if (a.do === 'say' && a.text && (!a.who || a.who === 'eliezer')) out.push(a.text);
    if (e.needs) out.push(e.needs);
  }
  return out;
}

// What Eliezer says aloud. Every line here is also shown as text, so the game
// reads the same with the sound off or the recordings missing. The recordings
// are made by tools/voice.mjs, one file per line, named after the line's text
// (voiceId), so changing a line's words makes it a new line.

/** How the lines are to be delivered, for the speech model. */
export const VOICE_STYLE = 'dry, deadpan and world-weary: a tired professor who has explained this too many times. Quiet, unhurried, close to the microphone';

/** The voice asked for, and stand-ins to try (`node tools/voice.mjs audition`). */
export const VOICE_NAME = 'Algenib';
export const VOICE_CANDIDATES = ['Algenib', 'Charon', 'Sadaltager', 'Rasalgethi', 'Schedar'];

/** Daniel: young, quick and bright, where Eliezer is weary. */
export const DANIEL_STYLE = 'a bright, quick, earnest young man in his twenties; light and a little breathless, thinking faster than he talks; friendly, never grave';

/** Jensen: a man who has given a thousand keynotes and enjoyed every one. */
export const JENSEN_STYLE = 'a warm, confident showman in his sixties giving a keynote: smooth and deep, unhurried, smiling, pleased with himself';

/**
 * Who speaks in which voice. The voices were picked by measured pitch, since
 * nobody here can hear: Eliezer about 100 Hz, Daniel about 160.
 */
export const VOICES = {
  eliezer: { voice: VOICE_NAME, style: VOICE_STYLE },
  daniel: { voice: 'Puck', style: DANIEL_STYLE },
  jensen: { voice: 'Algieba', style: JENSEN_STYLE },
};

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

const alarmed = 'the same bright young man, startled and talking fast: something has just gone wrong';

/** Daniel's: a forecaster. He has no weapons to remark on, and four skills that he does. */
export const DANIEL_BARKS = {
  select: {
    pri: 2, gap: 0, chance: 1,
    lines: ['I have a forecast for that.', ['Median outcome: we get through.', { say: 'The median outcome. We get through.' }], 'Go ahead. I have priors.', 'Timelines are short. What do you need?', 'Ask me in probabilities.', 'I wrote this scenario. Sort of.'],
  },
  move: {
    pri: 1, gap: 6, chance: 1,
    lines: ['Moving.', 'On it.', 'Updating.', 'That way. Ninety percent.', 'Quick and quiet.', 'Already going.'],
  },
  run: {
    pri: 1, gap: 4, chance: 1,
    lines: ['Running. They will hear this.', 'Fast is loud.', 'I would not have picked this branch.'],
  },
  forecast: {
    pri: 2, gap: 4, chance: 1,
    lines: ['Here is what happens next.', 'Six seconds out. Look.', 'Let me show you the graph.'],
  },
  slow: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['Slowdown. The good ending.', 'Everybody take a breath.', 'This is the branch I would pick.'],
  },
  race: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['Race. I advise against it.', 'The other ending. Hold on.', 'Fast, and nobody steering.'],
  },
  whistle: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['Somebody had to say it.', 'Loud, and on the record.', 'Over here. Not really.'],
  },
  use: {
    pri: 1, gap: 5, chance: 1,
    lines: ['One breaker, as forecast.', 'Let me see that.', 'This should take a moment.'],
  },
  spotted: {
    pri: 3, gap: 0, chance: 1,
    lines: [
      ['That was a tail risk.', { style: alarmed }],
      ['Outside my confidence interval.', { style: alarmed }],
      ['I did publish a warning.', { style: alarmed }],
      ['That was not the median case.', { style: alarmed }],
    ],
  },
  hurt: {
    pri: 3, gap: 3, chance: 1,
    lines: [['Ow. Updating fast.', { style: alarmed }], ['That was not in the model.', { style: alarmed }]],
  },
  clear: {
    pri: 2, gap: 0, chance: 1,
    lines: ['They have lost me. As predicted.', 'Back inside the error bars.', 'Quiet again.'],
  },
  refuse: {
    pri: 1, gap: 3, chance: 1,
    lines: ['No path there.', 'I cannot make that work.', 'Not on any branch.'],
  },
  won: {
    pri: 3, gap: 0, chance: 1,
    lines: ['Called it.', 'One for the track record.', 'Right on the trendline.'],
  },
  lost: {
    pri: 3, gap: 0, chance: 1,
    lines: ['I did say twenty twenty-seven.', 'The race ending, then.'],
  },
};

const flustered = 'the same showman caught off guard: talking quickly, still trying to smile';

/** Jensen's: a salesman. He talks to people and talks down to machines. */
export const JENSEN_BARKS = {
  select: {
    pri: 2, gap: 0, chance: 1,
    lines: ['The more you buy, the more you save.', 'I love this part.', 'Ask me about accelerated computing.', 'Who wants a jacket signed?', 'I am listening. Briefly.', 'Good. Where to?'],
  },
  move: {
    pri: 1, gap: 6, chance: 1,
    lines: ['On my way.', 'Of course.', 'After you.', 'Fine by me.', 'Leading from the front.', 'Walking. I do not run.'],
  },
  run: {
    pri: 1, gap: 4, chance: 1,
    lines: ['I am running. In this jacket.', 'This is not on the roadmap.', 'Somebody film this.'],
  },
  charm: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['Call me Jensen.', 'I made the chips in this building.', 'You have a wonderful facility here.', 'Have we met? We should have.'],
  },
  gift: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['This one is on the house.', 'Supply is constrained. Enjoy.', 'Fresh off the line.'],
  },
  throttle: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['Running a little hot?', 'Thermal throttling. Classic.', 'Half speed. For your own good.'],
  },
  update: {
    pri: 2, gap: 0.6, chance: 1,
    lines: ['New driver. Do not turn off your machine.', 'Installing. It will only take a moment.', 'A mandatory update.'],
  },
  use: {
    pri: 1, gap: 5, chance: 1,
    lines: ['Let me see that.', 'I know this board.', 'One moment.'],
  },
  spotted: {
    pri: 3, gap: 0, chance: 1,
    lines: [
      ['No photographs, please!', { style: flustered }],
      ['This was not in the keynote.', { style: flustered }],
      ['I can explain.', { style: flustered }],
      ['Wrong audience.', { style: flustered }],
    ],
  },
  hurt: {
    pri: 3, gap: 3, chance: 1,
    lines: [['Not the jacket!', { style: flustered }], ['That is going to move the stock.', { style: flustered }]],
  },
  clear: {
    pri: 2, gap: 0, chance: 1,
    lines: ['They have lost interest.', 'Back to business.', 'The market has calmed.'],
  },
  refuse: {
    pri: 1, gap: 3, chance: 1,
    lines: ['Not possible.', 'I cannot get there.', 'No.'],
  },
  won: {
    pri: 3, gap: 0, chance: 1,
    lines: ['A record quarter.', 'Guidance raised.', 'We are just getting started.'],
  },
  lost: {
    pri: 3, gap: 0, chance: 1,
    lines: ['Sell everything.', 'I resign. Again.'],
  },
};

/** Each character's remarks. */
export const BARKS_OF = { eliezer: BARKS, daniel: DANIEL_BARKS, jensen: JENSEN_BARKS };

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
  // About people, who are not machines.
  'That is a person. There is no plug.',
  'An EMP does nothing to a person.',
  // Jensen's.
  'She has already called it in. Too late for a chat.',
  'No boxes left. Supply is constrained.',
  'She does not run on my chips.',
  'I don’t have a driver for the government.',
  'Machines take drivers. This is for people.',
  'That one already works for me.',
  'Out of reach. That one answers to a console, not to me.',
  'Not while it is looking at me.',
  'Too sharp to walk up to. Throttle it first.',
  'I need to see it, and closer than this.',
  'She did not even look at the box. That one was never a guard.',
  'Of course. Whatever you say.',
  'What did I just agree to? Never mind. I am back.',
];

/** Of those, the ones Daniel can meet: he has no weapons to be refused. */
const SHARED = ['No way to get there.', 'Locked.', 'No handle on this side. Something else controls it.', 'Not with them on my heels. I have to lose them first.'];
const JENSENS = [
  'I don’t have a driver for the government.',
  'She has already called it in. Too late for a chat.', 'No boxes left. Supply is constrained.', 'She does not run on my chips.',
  'Machines take drivers. This is for people.', 'I need to see it, and closer than this.',
  'That one already works for me.', 'Out of reach. That one answers to a console, not to me.', 'Not while it is looking at me.', 'Too sharp to walk up to. Throttle it first.',
  'She did not even look at the box. That one was never a guard.', 'Of course. Whatever you say.', 'What did I just agree to? Never mind. I am back.',
];
export const RULE_LINES_OF = {
  eliezer: RULE_LINES.filter((t) => !JENSENS.includes(t)),
  daniel: SHARED,
  jensen: [...SHARED, ...JENSENS],
};

/** A short, stable name for a piece of text. */
export function voiceId(text) {
  let h = 2166136261;
  for (let n = 0; n < text.length; n++) {
    h ^= text.charCodeAt(n);
    h = Math.imul(h, 16777619);
  }
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24).replace(/-$/, '');
  return `${slug}-${(h >>> 0).toString(36)}`;
}

/**
 * The name of a line as one character says it: its recording is
 * assets/voice/<id>.mp3. Eliezer's are named by the text alone (they were
 * recorded before there was anybody else); the others carry their speaker.
 */
export const lineId = (text, who = 'eliezer') => (who && who !== 'eliezer' ? `${who}-${voiceId(text)}` : voiceId(text));

/**
 * How a line is said when it is not said as it is written: names the speech
 * model stumbles over. ("Agent-2" came back as "eight point two".)
 */
const NUMBER = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five'];
export const pronounce = (text) => text.replace(/Agent-([0-5])/g, (_, n) => `Agent ${NUMBER[+n]}`).replace(/p\(doom\)/gi, 'p doom');

/** A line as { text, say, style, id, who, voice }, from either way of writing it. */
export function line(entry, who = 'eliezer') {
  const [text, o] = Array.isArray(entry) ? entry : [entry, {}];
  const V = VOICES[who] || VOICES.eliezer;
  return { text, say: o.say || pronounce(text), style: o.style || V.style, id: lineId(text, who), who, voice: V.voice };
}

/** Who the player is in a level. */
export const levelSpeaker = (json) => ((json.entities || []).find((e) => e.type === 'player') || {}).who || 'eliezer';

/** What he says in a level: the lines of its zones, consoles and locked doors that are his. */
export function levelLines(json) {
  const out = [];
  const speakers = json.entities.filter(e => e.type === 'player').map(e => e.who || 'eliezer');
  for (const e of json.entities || []) {
    const add = (text, who) => {
      if (who === 'hint' || !text) return;
      for (const name of who ? [who] : e.owner ? [e.owner] : speakers) out.push(line(text, name));
    };
    if (e.type === 'zone') add(e.say, e.who);
    for (const a of e.actions || []) if (a.do === 'say') add(a.text, a.who);
    add(e.needs);
  }
  return out;
}

/** Every line that is not a level's: each character's remarks, and what the rules make him say. */
export function standingLines() {
  const out = [];
  for (const [who, barks] of Object.entries(BARKS_OF)) {
    for (const [occasion, b] of Object.entries(barks)) for (const e of b.lines) out.push({ ...line(e, who), from: `${who} · ${occasion}` });
    for (const t of RULE_LINES_OF[who] || []) out.push({ ...line(t, who), from: `${who} · rules` });
  }
  return out;
}

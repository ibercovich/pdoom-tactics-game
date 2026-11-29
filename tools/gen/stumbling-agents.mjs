// First layout of "Stumbling Agents". See tools/levelkit.mjs.
import { LevelKit } from '../levelkit.mjs';

export default function build() {
  const L = new LevelKit(
    {
      id: 'stumbling-agents',
      title: 'Stumbling Agents',
      source: 'AI 2027 · Mid 2025',
      blurb: 'Copy the Spec from an OpenBrain annex guarded by the first, clumsy generation of agents.',
      art: 'brief_stumbling',
      briefing: [
        'Mid 2025. The world gets its first look at AI agents. They are sold as personal assistants and they bungle half of what they are given. People share the clips and laugh.',
        "OpenBrain's security agents, the ones walking the pavement outside its downtown annex, are the same vintage: narrow sight, slow to notice, easily distracted.",
        'Nobody is laughing inside the annex, where a document called the Spec is being written: the list of things the models are supposed to want. Get in, copy it, get out.',
        'This is the easiest they will ever be.',
      ],
      theme: 'city',
    },
    44,
    34,
    '.',
  );

  // --- ground
  L.g(0, 0, 28, 14, 'c');
  L.g(0, 14, 44, 2, 'p');
  L.g(0, 20, 44, 2, 'p');
  L.g(0, 22, 13, 12, 'g');
  L.g(13, 22, 13, 2, 'c');
  L.g(13, 24, 13, 10, 'w');
  L.g(28, 0, 16, 14, 'c');
  L.g(33, 5, 8, 3, 'm');
  L.patch(1, 28, 5, 5, 'd', 4);
  L.g(3, 23, 2, 6, 'd');
  L.patch(7, 26, 6, 7, 'f', 9);

  // --- the city behind the street
  L.b(0, 0, 28, 14, 'H');
  L.b(2, 1, 7, 8, 'K');
  L.b(15, 2, 8, 7, 'K');

  // --- OpenBrain annex: hall at the back, walled yard, gate on the street
  L.b(28, 0, 1, 14, '#');
  L.b(29, 0, 15, 5, 'J');
  L.b(28, 13, 16, 1, '#');
  L.put(' ', [35, 13], [36, 13]);
  L.b(43, 5, 1, 8, 'F');
  L.put('X', [32, 8], [33, 8], [32, 9]);
  L.put('x', [33, 9], [35, 10], [36, 10], [37, 10], [40, 10]);
  L.put('C', [39, 8], [40, 8]);
  L.put('S', [30, 5], [31, 5], [41, 5], [42, 5]);
  L.put('i', [29, 12]);
  L.put('t', [42, 12]);

  // --- street furniture
  L.put('i', [6, 15], [21, 15], [14, 21], [27, 21]);
  L.put('n', [10, 14], [24, 14]);
  L.car(17, 19).car(23, 19).car(29, 19);
  L.car(3, 16).car(25, 16);
  L.put('q', [14, 14], [15, 14]);

  // --- canal quay
  L.b(13, 23, 13, 1, '=');
  L.put('i', [19, 22]);

  // --- park
  L.put('b', [8, 22], [9, 22], [11, 23], [12, 23], [6, 25], [1, 26]);
  L.put('T', [0, 23], [1, 23], [6, 23], [10, 26], [12, 29], [0, 28], [7, 31], [11, 32], [5, 33], [9, 28]);
  L.put('O', [2, 25], [8, 25], [12, 26], [10, 30], [0, 33], [6, 28]);
  L.put('R', [9, 33]);
  L.put('o', [4, 27]);

  // --- car park
  L.b(26, 24, 1, 10, 'F');
  L.car(29, 23, 'y').car(32, 23, 'y').car(35, 28, 'y').car(32, 30, 'y').car(39, 23, 'y');
  L.car(40, 30, 'y');
  L.put('i', [37, 22], [43, 33]);
  L.put('q', [27, 33], [28, 33]);

  // --- entities
  L.player(2.5, 30.5, 300);
  L.enemy('e1', 'scout', 11.5, 20.5, 0, { sweep: 22 });
  L.enemy('e2', 'scout', 16.5, 18.5, 0, {
    route: [{ x: 16.5, y: 18.5, wait: 3 }, { x: 33.5, y: 18.5, wait: 0 }, { x: 33.5, y: 20.5, wait: 3, look: 180 }],
    loop: 'pingpong',
  });
  L.ent({ id: 'bin1', type: 'container', x: 13.5, y: 15.5 });
  L.ent({ id: 'bin2', type: 'container', x: 31.5, y: 12.5 });
  L.enemy('cam1', 'camera', 37.5, 13.9, 90, { sweep: 38, group: 'gate' });
  L.ent({
    id: 'breaker', type: 'terminal', x: 31.5, y: 14.5, look: 'breaker', duration: 1.5, label: 'Cut the power',
    actions: [{ do: 'disable', group: 'gate' }, { do: 'say', text: 'Camera is dark. Nobody will notice until morning.' }],
  });
  L.enemy('e3', 'scout', 30.5, 11.5, 270, {
    route: [{ x: 30.5, y: 11.5, wait: 1.5 }, { x: 30.5, y: 6.5, wait: 1.5 }, { x: 41.5, y: 6.5, wait: 1.5 }, { x: 41.5, y: 11.5, wait: 1.5 }],
  });
  L.enemy('e4', 'scout', 38.5, 7.5, 90, { sweep: 30 });
  L.ent({
    id: 'console', type: 'terminal', x: 36.5, y: 5.5, look: 'console', duration: 4, label: 'Copy the Spec',
    actions: [{ do: 'flag', id: 'spec' }, { do: 'say', text: 'Got it. "Be helpful. Be honest." And nothing that makes it true. To the van.' }],
  });
  L.enemy('e5', 'scout', 30.5, 27.5, 90, {
    route: [{ x: 30.5, y: 27.5, wait: 1 }, { x: 30.5, y: 32.5, wait: 2 }, { x: 37.5, y: 32.5, wait: 1 }, { x: 37.5, y: 27.5, wait: 2 }],
  });

  L.zone('van', 39, 28, 4, 5, { kind: 'exit' });
  L.zone('h_start', 0, 26, 8, 8, {
    who: 'hint',
    say: 'Left-click to walk. Double-click to run: fast, and loud. SPACE crouches: slower, and much harder to see. Arrow keys or right-drag move the camera.',
  });
  L.zone('h_scout', 2, 20, 8, 6, {
    who: 'hint',
    say: 'A Stumbler. It sees only what is inside its green cone. Press A, then click it, to walk up and pull its plug.',
  });
  L.zone('h_body', 4, 14, 14, 10, {
    who: 'hint', requires: '_kill',
    say: 'Click the body to lift it. Carry it into a bush, or click a dumpster to stash it. X puts it down.',
  });
  L.zone('h_patrol', 13, 16, 6, 6, {
    who: 'hint',
    say: 'This one walks a beat. In the striped part of a cone you are only seen standing up. Press S and click the ground to throw a paperclip: Stumblers cannot help going to collect it.',
  });
  L.zone('h_cam', 24, 14, 6, 8, {
    who: 'hint',
    say: 'A camera covers the gate, and a camera has no plug. The breaker cabinet on the wall to its left cuts its power: click it. An EMP round (F) would stop it too, and wake the whole street.',
  });
  L.zone('h_yard', 34, 12, 4, 3, {
    who: 'hint',
    say: 'Two more in the yard: one walks round it, one watches the console at the back, against the hall. Press D and click to leave the datapad in the path of the walker: it stops to read all of it. Stay low behind the crates, and put what you switch off in the dumpster by the gate.',
  });

  L.zone('h_van', 29, 5, 14, 9, {
    who: 'hint', requires: 'spec',
    say: 'The van is in the car park across the road, at the far end. One more Stumbler walks the rows there.',
  });
  L.zone('h_seen', 0, 0, 44, 34, {
    who: 'hint', requires: '_spotted', urgent: true,
    say: 'Seen. Break its line of sight and get away: behind a wall, or crouched in a bush, until they give up searching. You cannot leave a mission while they are hunting you. F5 saves and F8 goes back to the save.',
  });

  L.json.objectives = [
    { id: 'spec', type: 'flag', flag: 'spec', text: 'Copy the Spec from the annex console' },
    { id: 'van', type: 'reach', zone: 'van', requires: ['spec'], text: 'Reach the van in the car park' },
  ];
  L.json.bonus = [
    { id: 'ghost', type: 'noAlarm', text: 'Never spotted' },
    { id: 'quiet', type: 'noEmp', text: 'No EMP rounds fired' },
    { id: 'fast', type: 'time', limit: 300, text: 'Out in under five minutes' },
  ];
  return L.build();
}

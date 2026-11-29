// First layout of "Racing to the Trillion-Dollar Cluster". See tools/levelkit.mjs.
import { LevelKit } from '../levelkit.mjs';

export default function build() {
  const L = new LevelKit(
    {
      id: 'trillion-dollar-cluster',
      title: 'Racing to the Trillion-Dollar Cluster',
      source: 'Situational Awareness · IIIa',
      blurb: 'A datacentre the size of a town is going up in the pines. All of its power comes through one substation.',
      art: 'brief_cluster',
      briefing: [
        '2028. The race to the trillion-dollar cluster is what the essay said it would be: the most extraordinary techno-capital acceleration anyone has seen. Whole river valleys are being paved for it.',
        'This campus will draw ten gigawatts when it is finished, more than most states. Every watt of it comes through one substation, because power is the binding constraint and nobody had time to build a second.',
        'Three transformer banks feed three halls. Trip the breaker on each and the training run inside dies with them.',
        'Come in by the river. Leave the same way.',
      ],
      theme: 'wild',
    },
    56,
    46,
    'f',
  );

  // --- ground
  L.patch(0, 0, 13, 20, 'g', 3).patch(2, 22, 11, 9, 'g', 5).patch(20, 29, 16, 9, 'g', 7).patch(38, 32, 16, 12, 'g', 9).patch(26, 40, 10, 6, 'g', 11);
  L.g(0, 40, 24, 6, 'w').g(0, 39, 3, 1, 'w');
  L.patch(0, 38, 26, 2, 's', 13);
  L.g(6, 37, 2, 6, 'm');
  L.g(6, 34, 2, 3, 'd').g(8, 32, 1, 3, 'd').g(6, 30, 3, 2, 'd').g(6, 28, 10, 2, 'd').g(14, 18, 2, 12, 'd').g(14, 18, 6, 2, 'd');
  L.g(5, 33, 3, 1, 'r');
  L.g(12, 8, 44, 3, 'c');
  L.g(20, 12, 28, 15, 's');
  L.g(22, 13, 24, 4, 'c').g(21, 17, 26, 2, 'c');
  L.g(48, 11, 8, 20, 's');
  L.g(14, 1, 40, 7, 'c');

  // --- forest
  L.scatter(0, 0, 56, 46, 'TTTO', 0.13, 21, ['f', 'g']);
  L.scatter(0, 0, 56, 46, 'b', 0.05, 22, ['f', 'g']);
  L.scatter(0, 0, 56, 46, 'Ro', 0.022, 23, ['f', 'g']);
  L.b(17, 11, 33, 17, ' ');
  L.b(4, 34, 6, 5, ' ');
  L.b(8, 31, 2, 4, ' ');
  L.b(12, 16, 6, 6, ' ');
  L.put('b', [13, 22], [12, 15], [9, 27], [10, 27], [16, 30], [5, 30], [27, 31], [38, 31], [19, 10]);
  L.b(16, 14, 4, 10, ' ');
  L.b(28, 27, 12, 3, ' ');
  L.put('T', [16, 14], [17, 23], [19, 28], [27, 28], [40, 28], [18, 27], [49, 31]);
  L.put('R', [16, 24], [5, 33], [6, 33], [7, 33]);

  // --- the halls and the road in front of them
  L.b(14, 1, 12, 6, 'J').b(28, 1, 12, 6, 'J').b(42, 1, 12, 6, 'J');
  L.put('P', [26, 3], [27, 5], [40, 2], [41, 4], [26, 6], [41, 6]);
  L.put('i', [20, 7], [34, 7], [48, 7]);
  L.b(12, 0, 44, 1, ' ');

  // --- the substation: fenced yard, three transformer banks
  L.ring(20, 12, 28, 15, 'F');
  L.put(' ', [20, 18], [20, 19], [33, 26], [34, 26], [38, 12]);
  for (const x of [23, 32, 41]) L.put('t', [x, 13], [x + 2, 13], [x, 15], [x + 2, 15]);
  L.put('C', [26, 22], [27, 22], [38, 22], [39, 22]);
  L.put('x', [29, 21], [30, 21], [22, 23], [43, 21]);
  L.put('X', [44, 23], [44, 24], [30, 24]);
  L.put('q', [36, 24], [37, 24], [28, 13]);
  L.put('i', [21, 13], [46, 13], [21, 25], [46, 25]);
  L.put('a', [37, 14]);

  // --- the east lot
  L.b(50, 13, 2, 4, 'C').b(53, 19, 2, 4, 'C');
  L.put('X', [49, 22], [50, 22]).put('x', [51, 25], [54, 28]);
  L.put('i', [52, 11]);
  L.car(50, 29).car(53, 14, 'y');

  // --- entities
  L.player(6.5, 38.5, 270);
  L.zone('boat', 5, 37, 4, 4, { kind: 'exit' });
  L.enemy('s1', 'scout', 6.5, 31.5, 270, {
    route: [{ x: 6.5, y: 31.5, wait: 2 }, { x: 6.5, y: 28.5 }, { x: 14.5, y: 28.5, wait: 1.5 }, { x: 14.5, y: 22.5, wait: 2.5 }],
    loop: 'pingpong',
  });
  L.enemy('s2', 'scout', 18.5, 18.5, 180, { sweep: 24 });
  L.enemy('e1', 'enforcer', 22.5, 19.5, 0, {
    route: [{ x: 22.5, y: 19.5, wait: 2.5, look: 90 }, { x: 45.5, y: 19.5, wait: 2.5, look: 90 }],
    loop: 'pingpong',
  });
  L.enemy('e2', 'enforcer', 33.5, 24.5, 90, { sweep: 30 });
  L.enemy('s3', 'scout', 22.5, 21.5, 90, {
    route: [{ x: 22.5, y: 21.5, wait: 1 }, { x: 22.5, y: 24.5, wait: 1.5 }, { x: 45.5, y: 24.5, wait: 1 }, { x: 45.5, y: 21.5, wait: 1.5 }],
  });
  L.enemy('s4', 'scout', 13.5, 9.5, 0, {
    route: [{ x: 13.5, y: 9.5, wait: 2 }, { x: 53.5, y: 9.5, wait: 2 }],
    loop: 'pingpong',
  });
  L.enemy('s5', 'scout', 49.5, 17.5, 90, {
    route: [{ x: 49.5, y: 17.5, wait: 1 }, { x: 49.5, y: 27.5, wait: 2 }, { x: 52.5, y: 27.5, wait: 1 }, { x: 52.5, y: 17.5, wait: 2 }],
  });
  L.enemy('cam1', 'camera', 35.5, 26.6, 90, { sweep: 36, group: 'grid' });
  L.enemy('cam2', 'camera', 38.5, 7.2, 90, { sweep: 32, group: 'hallB' });
  const breaker = (id, x, bank, extra = []) =>
    L.ent({
      id, type: 'terminal', x, y: 17.5, look: 'breaker', duration: 2.5, label: `Trip bank ${bank}`,
      actions: [{ do: 'flag', id }, { do: 'noise', radius: 13 }, ...extra],
    });
  breaker('b1', 24.5, 'A', [{ do: 'say', text: 'Hall A is dark. Somewhere a loss curve just stopped going down.' }]);
  breaker('b2', 33.5, 'B', [{ do: 'disable', group: 'hallB' }, { do: 'say', text: 'Hall B is dark, and the camera on its wall with it. They will blame the grid operator for an hour or so.' }]);
  breaker('b3', 42.5, 'C', [{ do: 'say', text: 'Hall C is dark. That one was mid-checkpoint.' }]);
  L.ent({ id: 'bin1', type: 'container', x: 16.5, y: 11.5 });

  L.zone('t_start', 4, 34, 6, 6, {
    say: "You can't hide a trillion dollars of compute. Three transformer banks, one breaker each. Then back to the boat.",
  });
  L.zone('t_done', 0, 0, 56, 46, {
    requires: ['b1', 'b2', 'b3'],
    say: 'Ten gigawatts, and it took three levers. Back to the boat, the way I came.',
  });
  L.zone('h_road', 0, 27, 26, 8, {
    who: 'hint',
    say: 'The road is watched. Off it, the forest is yours: trees block sight, crouched in a bush you cannot be seen at all, and a body left in one will not be found.',
  });
  const enforcer = 'The broad ones are Enforcers. A paperclip only makes them turn and look. The datapad still works: leave it where one walks. And never walk up to one that has seen you.';
  L.zone('h_gate', 10, 13, 9, 12, { who: 'hint', say: enforcer, flag: 'h_enforcer', unless: 'h_enforcer' });
  L.zone('h_gate2', 24, 27, 20, 5, { who: 'hint', say: enforcer, flag: 'h_enforcer', unless: 'h_enforcer' });
  L.zone('h_hole', 30, 7, 17, 4, {
    who: 'hint',
    say: 'Somebody has cut the fence north of the middle transformers. The camera on the hall wall sweeps across the gap: go when it looks away, or spend an EMP round on it (F) and expect company.',
  });
  L.zone('h_yard', 20, 12, 28, 15, {
    who: 'hint',
    say: 'A tripped breaker does not go unnoticed: the nearest machines come to look at it. Trip it and be somewhere else.',
  });

  L.json.objectives = [
    { id: 'b1', type: 'flag', flag: 'b1', text: 'Trip the breaker on bank A' },
    { id: 'b2', type: 'flag', flag: 'b2', text: 'Trip the breaker on bank B' },
    { id: 'b3', type: 'flag', flag: 'b3', text: 'Trip the breaker on bank C' },
    { id: 'boat', type: 'reach', zone: 'boat', requires: ['b1', 'b2', 'b3'], text: 'Get back to the boat' },
  ];
  L.json.bonus = [
    { id: 'ghost', type: 'noAlarm', text: 'Never spotted' },
    { id: 'clean', type: 'noBodies', text: 'No body found' },
    { id: 'fast', type: 'time', limit: 480, text: 'Out in under eight minutes' },
  ];
  return L.build();
}

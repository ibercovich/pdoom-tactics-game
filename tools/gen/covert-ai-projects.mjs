// First layout of "Covert AI Projects". See tools/levelkit.mjs.
import { LevelKit } from '../levelkit.mjs';

export default function build() {
  const L = new LevelKit(
    {
      id: 'covert-ai-projects',
      title: 'Covert AI Projects',
      source: 'AI 2040: Plan A · supplement',
      blurb: 'An aluminium smelter with no plume, on a river, drawing a city’s worth of power. Read the serial numbers on what is inside.',
      art: 'brief_covert',
      briefing: [
        '2031. Plan A is holding, barely: a verified slowdown, both sides scaling in the open, inspectors walking each other’s datacentres and writing down the serial number of every chip.',
        'The whole deal rests on one assumption, that nobody is training something bigger where the inspectors are not looking. The supplement on covert projects lists how it would be done: chips declared recycled and never destroyed, a plant on a river so the cooling makes no plume, a cover story with a believable power bill.',
        'This smelter has all three, and it has never shipped any aluminium. Get into the hall behind it and read the serials on three racks. If they match chips that were signed off as scrap, that is a violation with a paper trail.',
        'Inspectors do not break things. Rebels who are caught get nobody a treaty.',
      ],
      theme: 'wild',
    },
    50,
    44,
    'f',
  );

  // --- ground
  L.patch(9, 0, 9, 18, 'g', 3).patch(8, 25, 10, 12, 'g', 5).patch(20, 39, 28, 5, 'g', 7);
  L.g(0, 0, 6, 44, 'w');
  L.patch(6, 0, 3, 44, 's', 9);
  L.g(6, 20, 12, 2, 'w');
  L.g(8, 22, 13, 1, 'm');
  L.g(18, 6, 29, 33, 'c');
  L.patch(19, 31, 12, 7, 's', 11).patch(39, 31, 8, 7, 's', 13);
  L.g(23, 17, 20, 12, 'l');
  L.g(18, 22, 4, 1, 'm');
  L.g(31, 39, 2, 5, 'd');

  // --- forest and river bank
  L.scatter(6, 0, 12, 44, 'TTTO', 0.13, 31, ['f', 'g']);
  L.scatter(6, 0, 12, 44, 'b', 0.06, 32, ['f', 'g']);
  L.scatter(6, 0, 12, 44, 'Ro', 0.03, 33, ['f', 'g', 's']);
  L.scatter(17, 40, 33, 4, 'TTOb', 0.16, 34, ['f', 'g']);
  L.scatter(48, 0, 2, 44, 'TTO', 0.2, 35, ['f', 'g']);
  L.b(6, 34, 5, 7, ' ');
  L.b(8, 19, 10, 5, ' ');
  L.put('b', [9, 24], [10, 24], [13, 24], [15, 19], [16, 24], [12, 19], [8, 33]);
  L.put('R', [11, 23]);

  // --- the plant: fence, the "smelter", and the hall it is hiding
  L.ring(17, 5, 31, 35, 'F');
  L.put(' ', [17, 22], [31, 39], [32, 39]);
  L.b(22, 6, 22, 9, 'J');
  L.b(38, 7, 3, 3, 'K').b(27, 7, 3, 3, 'K');
  L.b(22, 16, 22, 1, 'L').b(22, 16, 1, 14, 'L');
  L.b(22, 29, 22, 1, 'N').b(43, 17, 1, 13, 'N');
  for (const x of [26, 31, 36, 40]) L.b(x, 18, 2, 4, 'S').b(x, 23, 2, 4, 'S');
  L.put(' ', [22, 22], [33, 29]);

  // --- the gatehouse by the south gate
  L.ring(35, 34, 4, 4, 'M');
  L.put(' ', [35, 36]);

  // --- yard clutter
  L.put('C', [19, 8], [19, 9], [45, 20], [45, 21], [25, 33], [26, 33]);
  L.put('X', [20, 12], [41, 33], [42, 33], [28, 36], [28, 35]);
  L.put('x', [19, 26], [20, 27], [45, 26], [24, 36], [43, 36]);
  L.put('P', [44, 9], [45, 9], [44, 12], [19, 17], [19, 18]);
  L.put('t', [45, 14], [46, 16]);
  L.put('q', [20, 34], [21, 34], [39, 31]);
  L.put('i', [18, 6], [46, 6], [18, 38], [46, 38], [21, 31], [44, 31], [30, 40], [33, 40]);
  L.put('a', [46, 28]);
  L.car(27, 31).car(41, 36);

  // --- entities
  L.player(7.5, 38.5, 270);
  L.zone('river', 6, 36, 4, 5, { kind: 'exit' });
  L.enemy('s2', 'scout', 10.5, 22.5, 0, {
    route: [{ x: 10.5, y: 22.5, wait: 2.5, look: 135 }, { x: 15.5, y: 22.5, wait: 2 }],
    loop: 'pingpong',
  });
  L.enemy('s1', 'scout', 20.5, 30.5, 0, {
    route: [{ x: 20.5, y: 30.5, wait: 1 }, { x: 45.5, y: 30.5, wait: 2 }, { x: 45.5, y: 15.5, wait: 1 }, { x: 20.5, y: 15.5, wait: 2 }],
  });
  L.enemy('e2', 'enforcer', 31.5, 38.5, 90, {
    route: [{ x: 31.5, y: 38.5, wait: 3, look: 90 }, { x: 40.5, y: 38.5, wait: 3, look: 90 }],
    loop: 'pingpong',
  });
  L.enemy('e3', 'enforcer', 34.5, 18.5, 90, {
    route: [{ x: 34.5, y: 18.5, wait: 2 }, { x: 34.5, y: 26.5, wait: 2 }],
    loop: 'pingpong',
  });
  L.enemy('e1', 'enforcer', 40.5, 22.5, 180, {
    route: [{ x: 40.5, y: 22.5, wait: 2 }, { x: 19.5, y: 22.5, wait: 3, look: 180 }],
    loop: 'pingpong',
  });
  L.enemy('o1', 'overseer', 24.5, 17.5, 0, {
    route: [{ x: 24.5, y: 17.5, wait: 1.5 }, { x: 42.5, y: 17.5, wait: 1.5 }, { x: 42.5, y: 27.5, wait: 1.5 }, { x: 24.5, y: 27.5, wait: 1.5 }],
  });
  L.enemy('cam2', 'camera', 33.5, 29.9, 90, { sweep: 30, group: 'cams' });
  L.enemy('cam3', 'camera', 23.2, 15.9, 135, { sweep: 30, group: 'cams' });
  L.ent({ id: 'door_w', type: 'door', x: 22.5, y: 22.5, auto: true });
  L.ent({ id: 'door_s', type: 'door', x: 33.5, y: 29.5, requires: 'badge', needs: 'Badge reader. The gatehouse will have one.' });
  L.ent({ id: 'badge', type: 'item', kind: 'keycard', x: 36.5, y: 35.5, flag: 'badge', name: 'inspection badge' });
  L.ent({
    id: 'gatehouse', type: 'terminal', x: 37.5, y: 36.5, look: 'console', duration: 2.5, label: 'Loop the camera feeds',
    actions: [{ do: 'disable', group: 'cams' }, { do: 'say', text: 'The cameras are now watching last Tuesday.' }],
  });
  const rack = (id, x, y, text) =>
    L.ent({ id, type: 'terminal', x, y, look: 'rack', duration: 4, label: 'Read the serials', actions: [{ do: 'flag', id }, { do: 'say', text }] });
  rack('r1', 27.5, 18.5, 'Lot 44-C. Signed off as recycled in 2028. It is very much not recycled.');
  rack('r2', 32.5, 26.5, 'Lot 44-C again. Whoever did the paperwork did not expect anyone to read it.');
  rack('r3', 40.5, 20.5, 'And here. Chips that officially no longer exist, doing a great deal of arithmetic.');
  L.ent({ id: 'bin1', type: 'container', x: 19.5, y: 30.5 });
  L.ent({
    id: 'release', type: 'terminal', x: 23.5, y: 20.5, look: 'breaker', duration: 2, label: 'Release the west door',
    actions: [{ do: 'unlock', target: 'door_w' }, { do: 'say', text: 'That door is nobody\'s now. A way out that needs no badge.' }],
  });

  L.zone('t_start', 6, 35, 5, 6, {
    say: 'No plume. A smelter that makes no steam is not smelting anything. Its cooling water goes in by the channel upstream: there is a walkway beside it, and a gap in the fence where it crosses.',
  });
  L.zone('h_door', 9, 19, 9, 7, {
    who: 'hint',
    say: 'Doors with an amber light open only for machines. An Enforcer comes out of the hall this way on its rounds: slip in behind it while the door is open, or find the other way in. Stand in a doorway and it will not shut on you.',
  });
  L.zone('h_yard', 18, 23, 6, 10, {
    who: 'hint',
    say: 'The gatehouse by the south gate has an inspection badge for the hall\'s other door, and the console that runs the cameras. An Enforcer walks the fence in front of it.',
  });
  L.zone('h_overseer', 23, 17, 20, 12, {
    who: 'hint',
    say: 'The tall one is an Overseer. It ignores paperclips, and it cannot be unplugged unless it is stunned first: the datapad has to be lying where it walks. The lever inside the west door releases that door for good.',
  });
  L.zone('t_done', 0, 0, 50, 44, {
    requires: ['r1', 'r2', 'r3'],
    say: 'Three for three: a covert project, with serial numbers. To the river.',
  });

  L.json.objectives = [
    { id: 'r1', type: 'flag', flag: 'r1', text: 'Read the serials on the first rack' },
    { id: 'r2', type: 'flag', flag: 'r2', text: 'Read the serials on the second rack' },
    { id: 'r3', type: 'flag', flag: 'r3', text: 'Read the serials on the third rack' },
    { id: 'river', type: 'reach', zone: 'river', requires: ['r1', 'r2', 'r3'], text: 'Take the evidence back to the river' },
  ];
  L.json.bonus = [
    { id: 'ghost', type: 'noAlarm', text: 'Never spotted' },
    { id: 'inspector', type: 'noKills', text: 'Inspectors do not break things: switch nothing off' },
    { id: 'fast', type: 'time', limit: 600, text: 'Out in under ten minutes' },
  ];
  return L.build();
}

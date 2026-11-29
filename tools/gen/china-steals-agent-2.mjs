// Night tide, February 2027. The first checkpoint is already in the shore
// buffer. Twenty-five pieces leave, one every eight seconds. Pulling power at
// the source saves tomorrow's checkpoint. It cannot recall tonight's.
// SW dispatch: Eliezer diverts the hatch walker with a clip, hides it, then
// cuts the circuit feeding the quay lenses. A GPU consignment waits here too.
// NW tide station: Daniel starts at the accumulator. Prime the hydraulic
// circuit, leave by the south door and follow the tramway past the bronze.
// Central island: Daniel crosses the relay worker's beat on a forecast,
// slows the machines and races to the gate release. This opens the north
// hall for Eliezer and the loading bay for Jensen. Return to the tide station
// to lower the harbour chain once the cases are aboard.
// NE training hall: Eliezer approaches across the pipe deck, lays the datapad
// on the supervisor's track and disconnects the next training checkpoint.
// One shipping case waits on the outside apron.
// SE cable exchange and freight slip: Jensen and his handler walk empty-handed
// through the torch at the visitor entrance. Each case changes the return
// trip: take the unlit service lane with a load. An update makes the slip
// walker friendly. Three cases fit the lighter. The tide turns at 11:30.
// Tall campus landmarks stay behind the working areas. The loading deck ends
// in open water. The middle span and the two footbridges all remain usable.
import { desertCampus } from './desert-campus.mjs';
import { LevelKit } from '../levelkit.mjs';

export default function build() {
  const L = new LevelKit({
    id: 'china-steals-agent-2',
    title: 'China Steals Agent-2',
    source: 'AI 2027 · February 2027',
    blurb: 'Twenty-five pieces of Agent-2 are in the shore buffer. The first is already on the wire. Down at the slip, someone is loading the computers to run it.',
    briefing: [
      'February 2027. Someone inside OpenBrain has let Chinese intelligence copy Agent-2. At this desert campus twenty-five pieces of tonight’s model are already in the cable buffer. Watch the lights along the racks. Each time one goes dark, another piece is overseas.',
      'Eliezer can still save the next checkpoint. Cut the quay circuit at dispatch, then pull the training feed in the north hall before the next update in five minutes. Daniel starts at the tide station. Prime the pumps there and throw the island release. It opens the hall and the freight bay together.',
      'At the east slip a woman in a teal dress is introducing Jensen to the port officials. She has promised a container of GPUs to China. He has offered to carry them himself. There is one case in the freight bay, one at the north apron and one at dispatch.',
      'Load all three, then bring Daniel back to lower the harbour chain before the tide turns at eleven minutes thirty. The machines will still be looking for the men who saved the next model. Nobody has told them about the man who supplied the first.',
    ],
    theme: 'city', art: 'brief_night_tide', deadline: 690,
    transfer: { pieces: 25, interval: 8, next: 300, isolate: 'isolated' },
  }, 100, 88, 'g');

  // Describe patrols in whole tiles, including the direction of each inspection.
  function patrol(id, kind, points, loop = 'pingpong', extra = {}) {
    const route = points.map(([x, y, look, wait]) => ({ x: x + 0.5, y: y + 0.5, look, wait }));
    const p = route[0];
    L.enemy(id, kind, p.x, p.y, p.look, { route, loop, ...extra });
  }
  const sentry = (id, kind, x, y, facing, sweep) => L.enemy(id, kind, x + 0.5, y + 0.5, facing, { sweep });
  const camera = (id, x, y, facing, group) => L.enemy(id, 'camera', x, y, facing, { sweep: 32, group });
  const terminal = (id, x, y, look, label, duration, actions, extra = {}) =>
    L.ent({ id, type: 'terminal', x: x + 0.5, y: y + 0.5, look, label, duration, actions, ...extra });
  const door = (id, x, y, extra) => L.ent({ id, type: 'door', x: x + 0.5, y: y + 0.5, ...extra });
  const bin = (id, x, y) => L.ent({ id, type: 'container', x: x + 0.5, y: y + 0.5 });
  const flag = (id) => ({ do: 'flag', id });
  const say = (text) => ({ do: 'say', text });
  const disable = (group) => ({ do: 'disable', group });
  const unlock = (target) => ({ do: 'unlock', target });
  const hint = (id, x, y, w, h, text, extra = {}) => L.zone(id, x, y, w, h, { who: 'hint', say: text, ...extra });
  const room = (x, y, w, h) => { L.g(x, y, w, h, 'l').ring(x, y, w, h, 'N'); };

  // The tidal channel widens around the island and flares into the estuary.
  for (let y = 0; y < 88; y++) {
    const bend = Math.round(3 * Math.sin(y / 10));
    const islandReach = Math.exp(-((y - 44) ** 2) / 140);
    const shore = 46 + bend - Math.round(5 * islandReach) - Math.max(0, Math.floor((y - 68) / 5));
    const width = 7 + Math.round(15 * islandReach) + Math.max(0, Math.floor((y - 64) / 4));
    L.g(shore - 3, y, width + 6, 1, 's').g(shore, y, width, 1, 'w');
  }
  for (let x = 0; x < 100; x++) {
    const shore = 79 + Math.round(2 * Math.sin(x / 6));
    L.g(x, shore, 1, 88 - shore, 'w');
  }
  for (const [x, y, w, h] of [[0, 0, 39, 15], [0, 11, 10, 64], [55, 0, 45, 10], [91, 10, 9, 65], [26, 35, 10, 10], [59, 46, 13, 7]]) {
    L.patch(x, y, w, h, 'f', 3).scatter(x, y, w, h, 'TTO', 0.14, 9, ['f']);
  }
  L.scatter(0, 0, 100, 82, 'bob', 0.035, 47, ['s', 'g', 'f']);
  const pave = (x, y, w, h, ch) => L.b(x, y, w, h, ' ').g(x, y, w, h, ch);

  // West towpath, east marsh road and three distinct ways over the water.
  pave(33, 18, 3, 55, 'd');
  pave(56, 23, 3, 52, 's');
  pave(29, 22, 37, 2, 'm');
  pave(32, 71, 32, 2, 'm');
  pave(43, 38, 11, 13, 'r');
  pave(44, 39, 9, 11, 'c');
  pave(30, 44, 34, 3, '.');
  L.put('i', [38, 43], [58, 43], [36, 70], [60, 70], [56, 21]);


  // DISPATCH
  pave(10, 53, 25, 17, 'p');
  pave(11, 63, 21, 5, '.');
  L.b(11, 52, 10, 5, 'H').b(12, 50, 4, 5, 'K');
  room(14, 58, 10, 7);
  L.g(15, 59, 8, 5, 'p');
  L.put(' ', [17, 64], [23, 60]);
  L.g(14, 65, 4, 12, 'd').g(13, 75, 5, 3, 'm').g(13, 78, 3, 4, 'm');
  L.b(13, 70, 5, 12, ' ');
  L.put('i', [13, 75], [19, 65], [24, 57], [31, 61]);
  L.car(26, 63).car(26, 67).car(29, 67);
  L.put('b', [15, 67], [18, 67], [20, 68], [24, 65], [30, 59], [32, 57], [13, 65]);
  L.put('x', [21, 65], [25, 61], [30, 63]).put('q', [13, 58], [12, 58]);
  L.b(11, 69, 4, 1, '=').b(23, 69, 9, 1, 'F');

  // SWITCH ISLAND. The cabinet is in the lee of the transformer bank.
  L.g(42, 40, 2, 4, 'm').g(43, 37, 10, 1, 'c');
  L.b(44, 37, 8, 1, 'M').b(44, 38, 1, 5, 'M');
  L.put(' ', [44, 41]).put('=', [42, 40], [42, 42]);
  L.put('t', [45, 39], [47, 39], [49, 39]).put('a', [45, 38]);
  L.put('P', [50, 41], [51, 41]).put('x', [45, 43], [46, 43], [52, 48]);
  L.b(45, 50, 7, 1, '=').put('b', [37, 48], [44, 49], [37, 43], [52, 47], [60, 49]);
  L.put('i', [44, 43], [52, 43]).put('q', [45, 48], [46, 48]);
  L.put(' ', [60, 48]);
  pave(60, 8, 30, 28, 'c');
  L.b(60, 7, 25, 6, 'J').b(63, 5, 6, 4, 'J').b(73, 5, 8, 4, 'J');
  L.put('P', [66, 13], [68, 13], [75, 13], [77, 13], [86, 10], [87, 10], [86, 12], [87, 12]);
  room(62, 15, 24, 17);
  for (const x of [66, 72, 78]) L.b(x, 19, 2, 3, 'S').b(x, 25, 2, 3, 'S');
  L.b(69, 21, 3, 1, 'x').b(69, 19, 3, 1, 'P');
  L.b(80, 18, 2, 1, 'x');
  L.put('x', [69, 29], [75, 29], [82, 19]).put('i', [61, 14], [80, 33], [87, 31]);
  L.b(60, 35, 15, 1, 'F').b(85, 35, 5, 1, 'F');
  L.put('b', [58, 25], [60, 26], [60, 30], [75, 36], [81, 35], [88, 26], [87, 18]);
  L.put('=', [61, 32], [62, 32], [76, 33], [77, 33]).put('q', [87, 28], [88, 28]);

  // CABLE EXCHANGE
  pave(60, 54, 31, 19, 's');
  pave(65, 56, 24, 14, 'm');
  pave(62, 70, 28, 4, '.');
  L.b(66, 52, 15, 3, 'J').b(65, 50, 5, 3, 'H');
  room(67, 56, 19, 13);
  L.g(68, 57, 17, 11, 'm').b(77, 66, 9, 3, ' ').g(78, 66, 8, 3, 'c');
  L.b(77, 65, 9, 1, 'N').b(77, 66, 1, 3, 'N');
  L.g(88, 64, 4, 18, 'w').g(86, 67, 2, 4, 'w').g(86, 71, 6, 2, 'm');
  for (const y of [66, 68, 70]) L.g(78, y, 8, 1, 'm');
  for (const x of [72, 77]) L.b(x, 59, 3, 1, 'S').b(x, 64, 3, 1, 'P');
  L.b(69, 60, 1, 3, 'S').put('a', [67, 55], [70, 55]);
  L.b(70, 62, 2, 1, '=');
  L.b(61, 60, 3, 1, '=').b(87, 63, 1, 4, '=');
  L.put('i', [65, 57], [86, 55], [82, 70], [61, 69]).put('q', [65, 66], [66, 66], [86, 63]);
  L.put('b', [64, 63], [66, 62], [60, 66], [70, 74], [82, 74], [85, 70], [87, 59]);
  L.b(62, 74, 7, 1, 'F').b(74, 74, 7, 1, 'F').b(85, 74, 3, 1, 'F');
  L.car(87, 71).car(64, 71);
  // A stack of freight tubs screens the final turn onto the gangway.
  L.b(82, 70, 1, 3, 'X').b(82, 73, 1, 1, '=');

  // TIDE STATION
  pave(10, 13, 24, 20, 's');
  L.b(10, 12, 15, 6, 'H').b(12, 10, 5, 5, 'K');
  pave(26, 19, 26, 3, 'w');
  L.g(29, 16, 4, 8, 'w').g(29, 19, 5, 2, 'm');
  L.g(30, 20, 2, 5, 'm').g(27, 23, 8, 3, 'm');
  L.g(12, 20, 13, 12, 'c');
  room(13, 20, 14, 12);
  L.g(14, 21, 12, 10, 'c');
  L.put(' ', [26, 25]);
  L.put('P', [14, 22], [15, 22], [20, 22], [21, 22]).put('x', [19, 27], [20, 27]);
  L.put('q', [25, 23], [24, 23], [31, 26]).put('i', [29, 23], [24, 32], [11, 19], [35, 27]);
  L.b(11, 32, 6, 1, '=').b(20, 32, 6, 1, 'F');
  L.put('b', [32, 27], [28, 27], [30, 30], [16, 33], [19, 34], [12, 30], [34, 18]);
  L.put('b', [36, 24]).b(34, 26, 2, 1, '=');
  L.g(28, 69, 7, 2, 's').g(20, 70, 14, 2, 'd');
  L.g(58, 44, 5, 2, '.').g(57, 36, 3, 10, 's');
  L.g(86, 35, 3, 20, 's').b(86, 36, 3, 18, ' ');
  L.g(78, 39, 10, 2, 's');
  for (const x of [38, 41, 54, 59]) {
    for (const y of [21, 24, 70, 73]) L.g(x, y, 1, 1, 'm').put('=', [x, y]);
  }
  L.g(38, 21, 4, 1, 'm').put('i', [39, 21]);
  L.g(38, 43, 1, 1, 'm');
  L.b(29, 5, 9, 5, 'H').b(30, 3, 4, 4, 'K').b(54, 2, 11, 4, 'J');
  L.patch(18, 41, 8, 10, 's', 52).patch(19, 42, 6, 8, 'w', 55);
  L.patch(71, 43, 11, 8, 's', 53).patch(72, 44, 9, 6, 'w', 56);
  L.put(' ', [76, 48], [91, 74]);
  pave(17, 33, 2, 19, 'd');
  pave(17, 50, 7, 2, 'd');
  pave(22, 50, 2, 8, 'd');
  L.put('b', [19, 49], [25, 45], [27, 46], [71, 49], [79, 51], [84, 45]);
  L.put('i', [18, 38], [18, 51], [58, 33], [86, 44], [34, 53]);

  L.player(15.5, 76.5, 270);
  L.ent({id:'daniel',type:'player',who:'daniel',x:18.5,y:24.5,facing:90});
  L.ent({id:'jensen',type:'player',who:'jensen',honeypot:true,x:84.5,y:74.5,facing:270});
  const el = {owner:'eliezer'}, da = {owner:'daniel'}, je = {owner:'jensen'};

  sentry('hatch','scout',18,63,90,25);
  patrol('parking','scout',[[26,64,0,4],[32,64,0,4]]);
  camera('roadEye',20.9,55.5,10,'quay');
  terminal('quayPower',22,59,'breaker','Isolate the quay circuit',3,[
    flag('shoreDark'),disable('quay'),say('The quay is dark. I appear to have made a customer very happy.'),
  ],el);
  bin('dispatchBin',15,65);
  hint('hatchApproach',8,66,23,8,'A Stumbler walks past the hatch. Press S and click the ground beside the hatch to throw a paperclip there; while the walker is busy with it, press A and click it to switch it off. Then click its body and click the bin to hide it.',{...el,teach:'clip'});
  hint('offSwitch',10,63,15,5,'Inside dispatch, click the breaker on the wall: it cuts the power to the quay cameras on both banks.',{...el,teach:'plug'});
  L.zone('monument',21,42,14,12,{...el,say:'They even preserved the air gap.'});

  door('pumpDoor',17,31,{...da,remote:true});
  terminal('prime',16,23,'breaker','Prime the chain pumps',4,[flag('pressure'),unlock('pumpDoor')],da);
  hint('tideBrief',14,20,11,11,'Prime the pumps here. Leave by the south door, pass the bronze monument and take the middle bridge to the island release.',{...da,teach:'forecast'});
  patrol('tideWatch','enforcer',[[28,27,0,3],[34,27,90,3]]);
  sentry('tram','scout',11,40,180,18);

  patrol('relay','scout',[[50,42,0,5],[53,42,90,3],[53,46,180,3],[50,46,270,3]],'loop');
  sentry('span','enforcer',48,46,0,12);
  camera('relayEye',50.5,37.9,90,'quay');
  terminal('release',45,41,'breaker','Release both service gates',3,[
    flag('gates'),unlock('hallService'),unlock('bayDoor'),disable('service'),
    say('Both gates opened. I only ran that branch once.'),
  ],{...da,requires:'pressure'});
  hint('spanApproach',28,37,18,16,'The bridge to the island is watched. Press A for the forecast and cross when it shows no red mark on your way. Slowdown (S) slows every machine on the map, so it helps whoever else is moving at the same time. Race (D) gets Daniel across to the west side of the switchgear in one silent dash.',{...da,teach:'slow'});
  L.zone('raceNote',36,40,8,10,{...da,teach:'race'});
  L.zone('whistleNote',15,31,11,10,{...da,teach:'whistle'});

  door('hallService',62,24,{...el,remote:true});
  door('hallMain',81,31,{...el,requires:'gates'});
  camera('hallEye',62.05,21.5,155,'service');
  camera('apronEye',83.5,31.95,105,'quay');
  patrol('supervisor','overseer',[[65,23,0,4],[80,23,90,4],[80,28,180,4],[65,28,270,4]],'loop');
  patrol('cooling','scout',[[87,15,270,3],[87,22,0,4]]);
  bin('rackBin',64,25);
  terminal('trainingFeed',79,20,'rack','Disconnect the next checkpoint',5,[
    flag('isolated'),say('That saves tomorrow’s model. Tonight’s is already in the cable.'),
  ],{...el,requires:'gates',transferLights:true});
  hint('rackApproach',55,14,31,19,'The Overseer walking the live aisle turns at each end. Lay the datapad on its track, step aside, then unplug it while it reads.',{...el,teach:'pad'});
  hint('roadLens',29,21,17,16,'A clear EMP shot stops a camera. The dispatch breaker takes out the quay lenses quietly.',{...el,teach:'emp'});

  door('bayDoor',81,65,{...je,remote:true});
  door('trenchDoor',67,63,{...je,requires:'gates'});
  camera('quayEye',78.5,65.95,65,'quay');
  sentry('slipWalker','scout',85,69,180,10);
  sentry('gateOfficial','official',78,68,0,4);
  sentry('apronOfficial','official',76,35,0,20);
  const inspector = (id, x, side) => L.enemy(id, 'official', x, 60.5, 90, {
    route: [
      { x, y: 60.5, wait: 5, look: 270 + side * 20 }, { x, y: 71.5 },
      { x: x + side * 2, y: 71.5, wait: 3, look: side < 0 ? 180 : 0 },
    ], loop: 'pingpong',
  });
  inspector('quayOfficial', 34.5, -1);
  const load = (id, x, y, label, tip) => terminal(id, x, y, 'gpu', label, 2,
    tip ? [{ do: 'say', who: 'hint', text: tip }] : [], je);
  load('bayCase',75,62,'Lift the freight bay GPUs');
  load('northCase',82,34,'Lift the north apron GPUs', 'Leave by the east end of the apron fence. Follow the service road south, then go behind the freight bay to its west trench door.');
  load('westCase',19,60,'Lift the dispatch GPUs', 'Take the south hatch and follow the waterfront road east. Both inspectors turn back toward the car park after checking the road. Watch from the dispatch end and cross behind the inspection. Beyond the low footbridge, turn up the bank toward the freight bay’s west trench door. Approach the lighter from the south.');
  // The barge lies beyond the quay edge, bow and open container towards land.
  L.b(85,71,6,2,' ').g(86,71,4,2,'m');
  terminal('lighter',89,71,'freight','Load the China container',2.5,[
    flag('loaded'), say('Three cases. She says I have a future in distribution.'),
  ],{...je,quota:3});
  hint('slipWelcome',78,69,14,9,'Walk empty-handed past the official at the bay entrance. Approach the slip walker from behind and update it before bringing out a case.',{...je,teach:'update'});
  hint('insideBay',68,55,18,11,'Take the case out through the west trench door, follow the outside of the bay’s south wall past the official’s back, then turn towards the gap beside the freight tubs. Approach the lighter from the south.',je);
  hint('northApron',72,32,17,9,'The official faces along the apron, and a loaded case is visible as soon as you lift it. Plan the way out before you lift: not back south past the screen, where he can see you, but out by the east end of the apron fence, then south along the service road.',je);
  // A corrugated windscreen gives the porter a pocket on the far side of inspection.
  L.b(80,34,1,2,'M');
  terminal('chain',22,28,'console','Lower the harbour chain',4,[
    flag('sailed'), say('I gave the ship a very small chance. I even opened the gate.'),
  ],{...da,requires:'loaded',needs:'Not yet. The lighter sails when all three cases are aboard.',transferLights:true});
  L.zone('steps',13,75,5,4,{kind:'exit',...el});
  L.json.objectives = [
    {id:'shoreDark',type:'flag',...el,text:'Cut the quay circuit at dispatch'},
    {id:'gates',type:'flag',...da,text:'Prime the tide pumps and release the island gates'},
    {id:'isolated',type:'flag',...el,text:'Disconnect the north hall before the next copy goes'},
    {id:'out',type:'reach',zone:'steps',...el,requires:['isolated'],text:'Return to the mail steps'},
    {id:'loaded',type:'flag',...je,text:'Load the three GPU cases at the east slip'},
    {id:'sailed',type:'flag',...da,text:'Lower the harbour chain at the tide station'},
  ];
  L.json.bonus = [
    {type:'noAlarm',text:'Keep the campus off the radio'},
    {type:'noBodies',text:'Leave no machine in sight'},
    {type:'noEmp',text:'Keep the night quiet. Fire no EMP rounds.'},
  ];
  inspector('inspectionPartner', 35.5, 1);
  return desertCampus(L.build());
}

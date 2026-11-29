// The hatch circuit feeds the inspection quay. The island release opens both
// banks. A second pair of hands at the pumps can get on with priming them
// while the first pair deals with the night porter.
export default function* walk(g) {
  const low = (x,y) => g.go(x + 0.5, y + 0.5, 'crouch');
  const walk = (x,y) => g.go(x + 0.5, y + 0.5);
  const hatch = g.enemy('hatch');
  g.select('daniel');
  g.cmd({type:'use',id:'prime'});
  g.select('eliezer');
  yield* low(15,67);
  yield* g.clip(21.5,62.5);
  yield* g.until(() => hatch.reason === 'clip' && hatch.x > 19, 20, 'the walker to turn inside the hatch');
  yield* g.plug('hatch');
  yield* g.carry('hatch');
  yield* g.stash('dispatchBin');
  yield* g.use('quayPower');

  g.select('daniel');
  yield* g.careful(17.5,34.5,'crouch');
  yield* g.careful(36.5,44.5,'crouch');
  yield* g.slow();
  yield* g.careful(44.5,41.5,'race',3.5);
  yield* g.use('release');
  yield* g.careful(37.5,43.5);
  g.select('eliezer');
  yield* low(23,51);
  yield* low(34,44);
  yield* low(41,30);
  yield* low(39,22);
  yield* walk(59,23);
  yield* low(60,25);
  const supervisor = g.enemy('supervisor');
  yield* g.until(() => supervisor.y < 24 && supervisor.x > 70 && Math.cos(supervisor.facing) > 0.8, 70, 'the supervisor on its outward beat');
  yield* low(62,24);
  yield* g.pad(65.5,23.5);
  yield* low(60,25);

  // While the supervisor makes its circuit, the host walks her guest through
  // the torch at the freight door. Going low here would identify him.
  g.select('jensen');
  yield* walk(86,71);
  yield* g.throttle('slipWalker');
  yield* g.update('slipWalker');
  yield* walk(81,68);
  yield* g.use('bayCase');
  g.select('eliezer');
  yield* g.until(() => supervisor.state === 'looped',60,'the supervisor to reach the datapad');
  yield* g.plug('supervisor');
  yield* g.carry('supervisor');
  yield* g.stash('rackBin');
  yield* g.use('trainingFeed');
  yield* low(60,25);
  yield* walk(39,22);
  yield* low(41,30);
  yield* low(34,44);
  yield* low(23,51);
  yield* low(15,76);

  g.select('jensen');
  // On the return the cases are too heavy for cover or running. Keep the
  // freight tubs between the open case and the gate official's torch.
  function* berth() {
    yield* walk(71,69);
    yield* walk(75,72);
    yield* walk(81,75);
    yield* walk(85,75);
    yield* g.use('lighter');
  }
  yield* g.use('trenchDoor');
  yield* walk(66,64);
  yield* berth();

  // Go up by the eastern service road. Take the north case back towards the
  // trench, screened by the windbreak at the apron and the cable building.
  yield* walk(86,54);
  yield* walk(86,38);
  yield* g.use('northCase');
  yield* walk(90,34);
  yield* walk(90,37);
  yield* walk(86,38);
  yield* walk(86,54);
  yield* walk(64,55);
  yield* walk(66,64);
  yield* berth();

  // Last comes dispatch, by the low footbridge. Bypass the car park on its
  // southern side in both directions. Bring the chain down from the west.
  yield* walk(70,70);
  yield* walk(59,71);
  yield* walk(34,73);
  yield* walk(28,73);
  yield* walk(20,73);
  yield* walk(17,66);
  yield* g.use('westCase');
  yield* walk(17,66);
  yield* walk(20,73);
  yield* walk(28,73);
  yield* walk(34,73);
  yield* walk(56,71);
  yield* walk(57,66);
  yield* walk(64,66);
  yield* berth();
  g.select('daniel');
  yield* g.careful(17.5,34.5,'walk,crouch');
  yield* g.use('chain');
}

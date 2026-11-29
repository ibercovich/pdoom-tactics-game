// A complete playthrough of "Covert AI Projects": proves the level can be won
// unseen. Used by the tests and by ?script=walk in the browser. It takes the
// gatehouse route and switches off the three machines in the hall; the mission
// can also be done without switching anything off.
export default function* walk(g) {
  const s1 = g.enemy('s1');
  const s2 = g.enemy('s2');
  const e1 = g.enemy('e1');
  const e2 = g.enemy('e2');
  const e3 = g.enemy('e3');
  const o1 = g.enemy('o1');
  const east = (e) => Math.cos(e.facing) > 0.6 && e.moving;
  const west = (e) => Math.cos(e.facing) < -0.6 && e.moving;
  const north = (e) => Math.sin(e.facing) < -0.6 && e.moving;
  const off = (e) => e.state === 'off';

  // Up the bank. The walkway patrol turns its back when it heads for the fence;
  // the Enforcer that comes out of the hall must be on its way back in.
  yield* g.go(8.5, 27.5, 'crouch');
  yield* g.until(() => east(s2) && s2.x > 11.5 && s2.x < 13 && (e1.x > 36 || (east(e1) && e1.x > 23 && e1.x < 32)), 300, 'the walkway patrol to head east with nobody at the door');
  g.cmd({ type: 'crouch', on: false });
  yield* g.plug('s2');
  yield* g.carry('s2');
  yield* g.go(13.5, 24.5);
  yield* g.drop();

  // Wait in the bush by the fence until the yard patrol has gone by to the east
  // and the Enforcer is inside, then through the gap and down the west side.
  yield* g.go(16.5, 24.5, 'crouch');
  yield* g.until(() => s1.y > 30 && s1.x > 24 && s1.x < 32 && east(s1) && (e1.x > 34 || (east(e1) && e1.x > 23)), 300, 'the yard to be clear');
  yield* g.go(17.5, 22.5, 'crouch');
  yield* g.go(18.5, 29.5, 'crouch');

  // Behind the crate stack near the gatehouse. When the fence guard has walked
  // past the hut heading east: in at the west door, badge, into the corner
  // where it cannot see, and loop the cameras.
  yield* g.go(22.5, 35.5, 'crouch');
  yield* g.go(27.5, 36.5, 'crouch');
  yield* g.until(() => east(e2) && e2.x > 34.6 && e2.x < 36.5, 60, 'the fence guard to pass the hut');
  yield* g.go(34.5, 36.5, 'crouch');
  yield* g.go(36.5, 35.5, 'crouch');
  yield* g.go(37.5, 35.5, 'crouch');
  yield* g.use('gatehouse');

  // The yard patrol walks right past the south door, so it goes first: out of
  // the hut behind the fence guard's back as the patrol passes, and after it.
  yield* g.until(() => e2.x > 35.6 && (east(e2) || !e2.moving) && east(s1) && s1.y > 30 && s1.x > 30 && s1.x < 40, 600, 'the yard patrol to pass the hut');
  yield* g.go(34.5, 36.5, 'crouch');
  yield* g.go(34.5, 33.0, 'crouch');
  g.cmd({ type: 'crouch', on: false });
  yield* g.plug('s1');

  // The south door; in when the Overseer is on the far side and the aisle
  // guard is at the far end of its beat.
  yield* g.go(33.5, 30.5, 'crouch');
  const o1ok = () => (o1.y < 18.5 && east(o1) && o1.x < 32) || (o1.x < 25.5 && o1.y < 27 && o1.y > 18.5);
  const e3ok = () => (north(e3) && e3.y < 21) || (e3.y < 19.2 && !e3.moving && e3.waitT > 0.5);
  yield* g.until(() => o1ok() && e3ok(), 1200, 'the hall to be looking the other way');
  yield* g.use('door_s');
  yield* g.go(33.9, 27.4, 'crouch');
  yield* g.pad(34.5, 25.5);
  yield* g.go(38.5, 27.5, 'crouch');
  yield* g.go(38.5, 25.5, 'crouch');

  // The aisle guard reads; switch it off when the Overseer is not in the south aisle.
  yield* g.until(() => e3.state === 'looped', 60, 'the aisle guard to start reading');
  yield* g.until(() => o1.y < 26 || o1.x < 31 || e3.stateT > 6, 12, 'the Overseer to be out of the south aisle');
  yield* g.plug('e3');
  // With it off, the middle aisle is the place to wait: the racks hide it from
  // both cross aisles, and nothing walks it any more.
  yield* g.go(34.5, 25.6, 'crouch');

  // The Enforcer on the cross aisle: the datapad in its path at the head of this aisle.
  yield* g.until(() => g.p.cd.pad <= 0 && !g.p.padOut && (e1.x < 27 || e1.x > 40.2), 200, 'the cross-aisle Enforcer to be at one end');
  yield* g.go(34.5, 23.7, 'crouch');
  yield* g.pad(34.5, 22.5);
  yield* g.go(34.5, 25.6, 'crouch');
  yield* g.until(() => e1.state === 'looped', 120, 'the Enforcer to start reading');
  yield* g.plug('e1');
  yield* g.go(34.5, 25.0, 'crouch');

  // The Overseer cannot be lured: the datapad has to be on its path, at the foot of the aisle.
  yield* g.until(() => g.p.cd.pad <= 0 && !g.p.padOut && (o1.y < 19 || (o1.x < 26 && o1.y < 26)), 200, 'the Overseer to be on the far side');
  yield* g.go(34.5, 26.4, 'crouch');
  yield* g.pad(34.5, 27.5);
  yield* g.go(34.5, 24.2, 'crouch');
  yield* g.until(() => o1.state === 'looped', 120, 'the Overseer to start reading');
  yield* g.plug('o1');
  if (!(off(e1) && off(e3) && off(o1))) throw new Error('the hall is not clear');

  yield* g.use('r3');
  yield* g.use('r1');
  yield* g.use('r2');
  g.cmd({ type: 'crouch', on: true });

  // Out by the south door and home.
  yield* g.go(33.5, 28.5, 'crouch');
  yield* g.go(33.5, 31.5, 'crouch');
  yield* g.go(18.5, 29.5, 'crouch');
  yield* g.go(17.5, 22.5, 'crouch');
  yield* g.go(8.5, 27.5, 'walk');
  yield* g.go(7.5, 38.5, 'walk');
}

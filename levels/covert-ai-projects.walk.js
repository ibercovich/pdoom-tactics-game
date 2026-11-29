// Jensen's scripted win of "Covert AI Projects": unseen, nothing switched off
// (he cannot), and never charmed by the spy. `npm run sim -- covert-ai-projects
// --script=walk --events` plays it; the tests require it to win with no alarm.
//
// The route: up the channel bank, through the fence where the walkway crosses,
// down the yard to the gatehouse (badge and cameras), in by the south door,
// the three racks, and out by the west door once its lever is thrown.
// What he uses, in order: Throttle on the walkway Stumbler; a Gift for the
// yard walker, who photographs the hall and so is no guard; Driver Update on
// the camera over the south door; Charm on the guard at the gatehouse; a Gift
// for the guard on the middle aisle, and, when she has put it down, Charm.
// On the way out he updates the walkway Stumbler and walks past it.
export default function* walk(g) {
  const E = (id) => g.enemy(id);

  // --- The channel bank, and the Stumbler on the walkway.
  yield* g.careful(8.5, 33.5);
  yield* g.careful(9.5, 28.5);
  // Throttle it as it turns away, at the far end of its beat: it is twice as long about everything.
  yield* g.until(() => Math.cos(E('s2').facing) < -0.5 && E('s2').moving && g.cmd({ type: 'throttle', id: 's2' }), 60, 'the walkway Stumbler to turn west, in view');
  // Then, when it has turned to walk east with its back to him, come up behind it with a driver update.
  // From then on it is his: the walkway is open, in and out.
  yield* g.until(() => Math.cos(E('s2').facing) > 0.8 && E('s2').moving && E('e1').x > 24, 60, 'it to turn east, and the door Enforcer to be inside');
  yield* g.update('s2');
  yield* g.careful(16.5, 22.5, 'walk,crouch', 0.3);
  yield* g.careful(18.5, 23.5, 'crouch,walk', 0.3);
  yield* g.careful(18.5, 29.5, 'crouch,walk', 0.5);

  // --- The yard. The one who walks it stops to take photographs: a spy.
  // Hand her a box when she is at this end with nobody looking, and she leaves for good.
  yield* g.until(() => E('g2').x < 22.5 && !E('g2').moving && E('s1').x > 30 && E('e2').x > 34, 120, 'the yard walker to reach the near end with nobody looking');
  yield* g.gift('g2'); // she walks out by the south gate with it, and sees nothing on the way

  // --- The gatehouse. The guard at its door is only a guard.
  yield* g.careful(26.5, 34.5, 'crouch', 0.5);
  yield* g.until(() => E('e2').x > 35.5 && Math.cos(E('e2').facing) > 0.5, 60, 'the fence Enforcer to head east');
  // The camera over the south door looks down this approach, and a camera is out of reach of an update.
  // Throttled, it sees little more than half as far: not as far as her.
  yield* g.throttle('cam2');
  yield* g.charm('g1');
  yield* g.go(35.5, 36.5, 'crouch');
  yield* g.go(36.5, 35.6, 'crouch'); // the badge
  yield* g.use('gatehouse'); // and the cameras, for good
  yield* g.go(35.5, 36.5, 'crouch');
  yield* g.careful(33.5, 31.5, 'crouch,walk', 0.4);
  yield* g.use('door_s');
  yield* g.careful(33.5, 28.5, 'crouch,walk', 0.3);

  // --- The hall. A box holds the guard on the middle aisle long enough for the two racks at this end.
  yield* g.until(() => E('g3').y > 22.5 && g.quiet(1.5), 80, 'the aisle guard to come south');
  yield* g.gift('g3');
  yield* g.use('r2');
  // Wait in her aisle, out of the middle one, until the Enforcer that walks it has gone by to the west.
  yield* g.careful(33.5, 24.5, 'crouch,walk', 0.3);
  yield* g.until(() => E('e1').x < 31 && Math.cos(E('e1').facing) < -0.5, 60, 'the aisle Enforcer to pass west');
  yield* g.careful(39.5, 22.5, 'walk,crouch', 0.3);
  yield* g.careful(39.5, 20.5, 'walk,crouch', 4.2);
  yield* g.use('r3');
  // She has put the box down by now, and she is between him and the last rack. So he talks to her.
  yield* g.charm('g3');
  yield* g.careful(28.5, 18.5, 'walk,crouch', 4.2);
  yield* g.use('r1');

  // --- Out. The lever inside the west door; the Enforcer of the middle aisle goes out by that door
  // and comes back, so stay beside the lever until it has, then leave behind it.
  yield* g.careful(24.5, 20.5, 'walk,crouch', 2.2);
  yield* g.use('release');
  yield* g.until(() => E('e1').x > 26.5 && Math.cos(E('e1').facing) > 0.5 && E('e1').state === 'patrol' && g.quiet(1), 60, 'the aisle Enforcer to come back in and pass');
  yield* g.careful(23.5, 22.5, 'walk,crouch', 0.3);
  yield* g.careful(18.5, 22.5, 'walk,crouch', 0.3);
  // The walkway Stumbler has been his since the way in: straight through its grey cone.
  yield* g.careful(10.5, 22.5, 'walk,crouch', 0.3);
  yield* g.careful(9.5, 28.5, 'walk,crouch', 0.3);
  yield* g.careful(8.5, 33.5, 'walk,crouch', 0.3);
  yield* g.go(7.5, 38.5, 'walk');
}

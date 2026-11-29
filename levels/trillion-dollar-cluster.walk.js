// A complete playthrough of "Racing to the Trillion-Dollar Cluster", used by
// the tests to prove the level can be won without being seen, and by
// ?script=walk in the browser.
//
// This is Daniel's mission, and he switches nothing off. He moves the way a
// player with his Forecast would: `g.careful` goes somewhere only when the
// forecast says the whole way there is unseen, and waits when it is not. The
// breakers are the distraction: tripping one brings every machine in earshot
// to it, and a machine on its way to look at one breaker does not turn for the
// next.
export default function* walk(g) {
  yield* g.wait(2); // Set off as the north camera begins its sweep.
  const lane = g.enemy('s4');

  // Up through the forest, wide of the Stumbler on the road.
  yield* g.careful(9.5, 33.5);
  yield* g.careful(10.5, 26.5);
  yield* g.careful(7.5, 18.5);
  yield* g.careful(8.5, 12.5);

  // Into the service lane behind the halls, after the Stumbler that walks it has set off east.
  yield* g.until(() => lane.x > 22 && lane.moving && Math.cos(lane.facing) > 0.5, 90, 'the lane patrol to set off east');
  yield* g.careful(14.5, 10.5);
  yield* g.careful(24.5, 10.5);
  yield* g.careful(32.5, 10.5);

  // Through the cut in the fence while the camera over it looks the other way: a dash if nothing slower will do.
  yield* g.careful(38.5, 13.5, 'crouch,walk,race', 1);

  // West along the lane behind the transformers. Crouched here he is out of
  // reach of everything that walks the yard. Then down the slot between two
  // transformers to the breaker, once the three seconds it takes are clear.
  yield* g.careful(27.5, 14.5);
  yield* g.careful(24.5, 14.5);
  yield* g.careful(24.5, 16.5, 'crouch', 3);
  yield* g.use('b1');

  // Everything in earshot is coming to bank A. Slow them, go back up the slot,
  // and be at the far bank while they are still on their way to this one.
  yield* g.slow();
  yield* g.careful(24.5, 14.5, 'crouch', 0.2);
  yield* g.careful(42.5, 14.5, 'race,crouch', 0.4);
  yield* g.careful(42.5, 16.5, 'crouch', 3);
  yield* g.use('b3');

  // The middle bank last: it takes the camera over the cut with it.
  yield* g.careful(42.5, 14.5, 'crouch', 0.2);
  yield* g.careful(33.5, 14.5, 'crouch', 0.4);
  yield* g.careful(33.5, 16.5, 'crouch', 3);
  yield* g.use('b2');

  // Sit in the pocket between two transformers, where nothing that comes to
  // look can see, until the lane patrol has gone by outside heading east.
  yield* g.careful(33.5, 13.5, 'crouch', 0.2);
  yield* g.until(() => lane.x > 44 && Math.cos(lane.facing) > 0.5 && g.quiet(3), 120, 'the lane patrol to pass the cut going east');

  // Out by the cut, west along the lane behind its back, and home through the forest.
  yield* g.careful(38.5, 13.5, 'crouch', 0.3);
  yield* g.careful(38.5, 10.5, 'crouch,walk', 0.3);
  yield* g.careful(24.5, 10.5, 'walk,crouch');
  yield* g.careful(14.5, 10.5, 'walk,crouch');
  yield* g.careful(8.5, 12.5, 'walk,crouch');
  yield* g.careful(7.5, 18.5);
  yield* g.careful(10.5, 26.5);
  yield* g.careful(9.5, 33.5);
  yield* g.careful(6.5, 38.5);
}

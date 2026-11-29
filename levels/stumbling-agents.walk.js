// A complete playthrough of "Stumbling Agents", used by the tests to prove the
// level can be won without being seen, and by ?script=walk in the browser.
export default function* walk(g) {
  const e3 = g.enemy('e3');

  // The Stumbler on the corner: up behind it, then into the bushes with it.
  yield* g.go(9.5, 21.5, 'crouch');
  yield* g.plug('e1');
  yield* g.carry('e1');
  yield* g.go(9.5, 22.5);
  yield* g.drop();

  // Along the far pavement, crouched, past the one walking the road.
  yield* g.go(12.5, 14.6, 'crouch');
  yield* g.go(30.5, 14.5, 'crouch');
  yield* g.use('breaker');

  // He carries only the off switch and paperclips here. At the gate, wait for
  // the yard patrol to come along the near side, then drop a paperclip just
  // ahead of it: it stops to collect it with its back to the gate. The crates
  // hide the lane from the one watching the console.
  yield* g.go(34.4, 14.5, 'crouch');
  yield* g.until(() => e3.y > 11 && e3.x < 35.5 && e3.x > 33.5, 80, 'the yard patrol to pass the gate');
  yield* g.clip(32.5, 12.5);
  yield* g.until(() => e3.state === 'investigate' && e3.reason === 'clip' && !e3.moving, 20, 'it to stop over the paperclip');
  yield* g.plug('e3');
  yield* g.carry('e3');
  yield* g.stash('bin2');
  g.cmd({ type: 'crouch', on: true });

  // Round the west side of the yard, low, and up behind the one at the console.
  yield* g.go(31.5, 10.5, 'crouch');
  yield* g.go(31.5, 6.5, 'crouch');
  yield* g.go(36.5, 6.5, 'crouch');
  yield* g.plug('e4');
  yield* g.go(36.5, 6.6, 'walk');
  yield* g.use('console');

  // Out through the gate and down the east edge to the van.
  yield* g.go(36.5, 14.5, 'crouch');
  yield* g.go(42.5, 16.5, 'crouch');
  yield* g.go(42.5, 27.5, 'crouch');
  yield* g.go(41.5, 29.5, 'crouch');
}

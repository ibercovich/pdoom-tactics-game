// A complete playthrough of "Stumbling Agents", used by the tests to prove the
// level can be won without being seen, and by ?script=walk in the browser.
export default function* walk(g) {
  const e3 = g.enemy('e3');
  const e4 = g.enemy('e4');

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

  // Leave the datapad inside the gate while the yard patrol is on its far leg.
  // The crates hide the lane from the one watching the console.
  yield* g.go(34.4, 14.5, 'crouch');
  yield* g.until(() => e3.y < 8 && e3.x < 36, 60, 'the yard patrol to be at the back');
  yield* g.go(35.5, 12.7, 'crouch');
  yield* g.pad(34.5, 11.5);
  yield* g.go(34.4, 14.5, 'crouch');
  yield* g.until(() => e3.state === 'looped' || e4.state === 'looped', 60, 'something to start reading');
  const first = e4.state === 'looped' ? 'e4' : 'e3';
  const second = first === 'e4' ? 'e3' : 'e4';
  yield* g.plug(first);
  yield* g.carry(first);
  yield* g.stash('bin2');
  g.cmd({ type: 'crouch', on: true });

  if (second === 'e3') {
    // Wait for it to pass the gate heading west, then follow it.
    yield* g.go(34.4, 14.5, 'crouch');
    yield* g.until(() => e3.y > 11 && e3.x < 34 && e3.x > 31, 60, 'the yard patrol to pass the gate');
    yield* g.plug('e3');
  } else {
    // Round the west side of the yard, low, and up behind the one at the console.
    yield* g.go(31.5, 10.5, 'crouch');
    yield* g.go(31.5, 6.5, 'crouch');
    yield* g.go(36.5, 6.5, 'crouch');
    yield* g.plug('e4');
  }
  yield* g.go(36.5, 6.6, 'walk');
  yield* g.use('console');

  // Out through the gate and down the east edge to the van.
  yield* g.go(36.5, 14.5, 'crouch');
  yield* g.go(42.5, 16.5, 'crouch');
  yield* g.go(42.5, 27.5, 'crouch');
  yield* g.go(41.5, 29.5, 'crouch');
}

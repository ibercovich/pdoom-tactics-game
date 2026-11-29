// A complete playthrough of "Racing to the Trillion-Dollar Cluster": proves the
// level can be won unseen. Used by the tests and by ?script=walk in the browser.
export default function* walk(g) {
  const s2 = g.enemy('s2');
  const e1 = g.enemy('e1');
  const s3 = g.enemy('s3');
  const s4 = g.enemy('s4');
  const alive = (e) => e.state !== 'off';
  const eastbound = (e) => Math.cos(e.facing) > 0.6 && e.moving;
  // s3 can see the west gate while it walks west along the top of its loop.
  const s3Away = () => !alive(s3) || s3.state === 'looped' || (!(s3.y < 22.6 && s3.x < 36) && !(s3.x < 23.5 && s3.y < 23));
  const e1Away = () => !alive(e1) || e1.state === 'looped' || e1.x > 33.5 || (eastbound(e1) && e1.x > 26);
  const quiet = () => g.s.enemies.every((e) => e.state === 'off' || e.state === 'patrol' || e.kind === 'camera');
  const STAGE = [16.5, 22.5]; // outside the fence, far enough from the yard to be seen only standing

  // The road patrol turns its back as soon as it sets off: follow it and switch it off.
  yield* g.plug('s1');
  yield* g.carry('s1');
  yield* g.go(5.5, 30.5);
  yield* g.drop();

  // Through the trees to the bush south-west of the gate. A paperclip thrown
  // past the gate guard turns its back; the yard must be looking elsewhere.
  yield* g.go(13.5, 25.5, 'crouch');
  yield* g.go(13.5, 22.5, 'crouch');
  yield* g.until(() => eastbound(e1) && e1.x > 27 && e1.x < 33 && s3Away(), 150, 'the yard to look away from the gate');
  yield* g.clip(16.5, 16.5);
  yield* g.until(() => s2.state === 'investigate' && s2.arrived, 20, 'the gate guard to reach the paperclip');
  g.cmd({ type: 'crouch', on: false });
  yield* g.plug('s2');
  yield* g.carry('s2');
  yield* g.go(12.5, 15.5);
  yield* g.drop();
  yield* g.go(...STAGE, 'crouch');

  // Two machines cover the yard: an Enforcer along the row of breakers and a
  // Stumbler round the south half. Leave the datapad inside the gate; whichever
  // comes to it first is switched off while it reads, and then the other.
  while (alive(e1) || alive(s3)) {
    yield* g.until(() => g.p.cd.pad <= 0 && e1Away() && s3Away() && (!alive(e1) || e1.x < 36), 200, 'the yard to look away from the gate');
    yield* g.go(21.5, 19.5, 'crouch');
    yield* g.pad(22.5, 19.5);
    yield* g.go(...STAGE, 'crouch');
    yield* g.until(() => e1.state === 'looped' || s3.state === 'looped', 150, 'something to start reading');
    const reader = e1.state === 'looped' ? e1 : s3;
    const other = reader === e1 ? s3 : e1;
    yield* g.until(() => (other === e1 ? e1Away() : s3Away()) || reader.stateT > 5.5, 12, 'the other one to be elsewhere');
    yield* g.plug(reader.id);
    yield* g.carry(reader.id);
    yield* g.go(13.5, 22.5);
    yield* g.drop();
    yield* g.go(...STAGE, 'crouch');
  }

  // The guard on the south gate only looks out.
  yield* g.go(33.5, 21.5, 'crouch');
  yield* g.plug('e2');

  // Each breaker brings whatever is left to look at it, so trip one, walk out
  // of the west gate, and come back when they have gone. The last one is
  // tripped when the road patrol is far enough east to come in by the cut.
  for (const id of ['b3', 'b2', 'b1']) {
    if (id === 'b1') yield* g.until(() => s4.x > 37 && quiet(), 200, 'the road patrol to be east');
    yield* g.use(id);
    yield* g.go(21.5, 18.5, 'walk');
    yield* g.go(...STAGE, 'crouch');
    if (id !== 'b1') yield* g.until(quiet, 120, 'the machines to go back to their rounds');
  }

  // Home, round the rocks to the pier.
  yield* g.go(13.5, 25.5, 'crouch');
  yield* g.go(8.5, 33.0, 'walk');
  yield* g.go(6.5, 38.5, 'walk');
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { levelForSave } from '../src/game/patrol-saves.js';
import { createWorld, loadState, saveState, step, TICK } from '../src/sim/world.js';

const read = async path => JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
const archive = async path => ({ ok: true, json: () => read(path) });
const unexpectedFetch = () => assert.fail('unexpected archive fetch');
const { levels } = await read('levels/index.json');

for (const { id } of levels) {
  test(id + ' resumes a previous-release quicksave and can save it again', async () => {
    const current = await read('levels/' + id + '.json');
    const old = createWorld(await read('levels/pre-patrol/' + id + '.json'));
    for (let i = 0; i < 60; i++) step(old, TICK);
    const saved = saveState(old);
    const fresh = createWorld(current);
    assert.throws(() => loadState(fresh, saved));
    assert.equal(await levelForSave(current, fresh.state.stamp, unexpectedFetch), current);
    const resumed = createWorld(await levelForSave(current, old.state.stamp, archive));
    loadState(resumed, saved);
    assert.equal(saveState(resumed), saved);
    step(resumed, TICK);
    const reopened = createWorld(await levelForSave(current, resumed.state.stamp, archive));
    loadState(reopened, saveState(resumed));
    assert.equal(reopened.state.t, resumed.state.t);
    assert.equal(await levelForSave({ ...current, deadline: 1 }, old.state.stamp, unexpectedFetch), null);
    await assert.rejects(() => levelForSave(current, old.state.stamp, async () => ({ ok: false })));
    await assert.rejects(() => levelForSave(current, old.state.stamp, async () => ({ ok: true, json: () => current })));
  });
}

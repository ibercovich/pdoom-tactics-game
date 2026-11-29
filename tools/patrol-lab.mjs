// Build an isolated copy for blind patrol playtests. The original mission IDs
// retain their art, equipment, and random seeds. Serve the lab on its own port
// so its browser saves and quicksaves are separate from the usual dev site.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serializeLevel, validateLevel } from '../src/sim/level.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const condition = process.argv[2] || 'pair';
if (!['original', 'pilot', 'solo', 'pair'].includes(condition)) throw new Error('Use original, pilot, solo, or pair');
const lab = join(root, '.play', 'patrol-review', condition);

const campaign = join(root, 'levels');
const archive = join(campaign, 'pre-patrol');

function portTrial(doc) {
  const partner = doc.entities.find(e => e.id === 'inspectionPartner');
  const lead = doc.entities.find(e => e.id === 'quayOfficial');
  const hint = map => map.entities.find(e => e.id === 'westCase').actions.find(a => a.who === 'hint');
  if (condition === 'solo') {
    doc.entities = doc.entities.filter(e => e !== partner);
    hint(doc).text = hint(doc).text.replace('Both inspectors turn', 'The inspector turns');
  } else if (condition === 'pilot') {
    for (const guard of [lead, partner]) {
      guard.y = 65.5;
      Object.assign(guard.route[0], { y: guard.y, wait: 3, look: 270 });
    }
    hint(doc).text = hint(JSON.parse(readFileSync(join(archive, doc.id + '.json'), 'utf8'))).text;
  }
}

mkdirSync(join(lab, 'tools'), { recursive: true });
const routes = join(lab, 'levels');
mkdirSync(routes, { recursive: true });
cpSync(archive, join(routes, 'pre-patrol'), { recursive: true });
cpSync(join(root, 'src'), join(lab, 'src'), { recursive: true });
for (const file of ['server.mjs', 'index.html', 'editor.html', 'style.css', 'package.json', 'levels/index.json',
  'tools/play.mjs', 'tools/sim.mjs', 'tools/shot.mjs']) {
  copyFileSync(join(root, file), join(lab, file));
}
for (const dir of ['assets', 'trailer']) {
  if (!existsSync(join(lab, dir))) symlinkSync(join(root, dir), join(lab, dir), 'dir');
}
const { levels } = JSON.parse(readFileSync(join(lab, 'levels/index.json'), 'utf8'));
for (const { id } of levels) {
  const file = join(routes, id + '.json');
  const source = condition === 'original' ? archive : campaign;
  const raw = readFileSync(join(source, id + '.json'), 'utf8');
  const doc = JSON.parse(raw);
  const trial = id === 'china-steals-agent-2' && (condition === 'pilot' || condition === 'solo');
  if (trial) portTrial(doc);
  const { errors } = validateLevel(doc);
  if (errors.length) throw new Error(id + ': ' + errors.join(', '));
  // Readers always see a whole map, including when refreshing an existing lab.
  const tmp = file + '.' + process.pid + '.tmp';
  writeFileSync(tmp, trial ? serializeLevel(doc) : raw);
  renameSync(tmp, file);
  const walkDir = condition === 'original' && id === 'trillion-dollar-cluster' ? archive : campaign;
  copyFileSync(join(walkDir, id + '.walk.js'), join(routes, id + '.walk.js'));
}
console.log('Patrol lab ready at ' + lab);

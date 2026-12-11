import { writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { runTrajectory } from '../site/js/simulation.js';

const examples = {
  direct: [{}, 18],
  multibounce: [{ incidentEnergy: 0.95, orientation: 'n-down' }, 45],
  adiabatic: [{ dynamics: 'adiabatic' }, 22],
};

for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(examples)) {
  const [settings, sampleEvery] = examples[name];
  const trajectory = runTrajectory(settings, { sampleEvery });
  await writeFile(new URL('../site/data/' + name + '.json.gz', import.meta.url), gzipSync(JSON.stringify(trajectory) + '\n'));
  console.log(name, trajectory.summary);
}

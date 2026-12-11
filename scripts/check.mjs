import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { makeBath, makeSpectrum, diagonalize } from '../site/js/electronic.js';
import { spectrumEnergyDomain } from '../site/js/plots.js';
import { evaluatePotential, makeBonds, makePotentialWorkspace, makeSlab, MOLECULE_SITE, putMolecule } from '../site/js/potential.js';
import { rescaleForHop, runTrajectory } from '../site/js/simulation.js';

function close(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? (actual + ' differs from ' + expected));
}

const slab = makeSlab();
const bonds = makeBonds(slab);
assert.equal(slab.coordinates.length / 3, 528);
assert.equal(bonds.length, 2772);
const x = new Float64Array(slab.coordinates.length + 6);
x.set(slab.coordinates, 6);
const work = makePotentialWorkspace(x.length);
putMolecule(x, [...MOLECULE_SITE, 2.6], [0, 0, 1], 1.6);
evaluatePotential(x, slab.box, bonds, work);
// Independent GetH2 reference on the rounded historical ideal slab.
close(work.neutral, 4.02135073624951, 4e-7);
close(work.ion, 4.00154038060574, 4e-7);
close(work.coupling, -2.30391421704178, 4e-7);
close(work.neutralGradient[2], -8.9594561307106, 4e-7);
close(work.neutralGradient[2] + work.affinityGradient[2], -5.65190439241284, 4e-7);

putMolecule(x, [...MOLECULE_SITE, 2.6], [Math.sin(0.5), 0, Math.cos(0.5)], 1.6);
x[78] += 0.031;
evaluatePotential(x, slab.box, bonds, work);
const gradients = [work.neutralGradient.slice(), work.affinityGradient.slice(), work.couplingGradient.slice()];
const delta = 1e-5;
for (const coordinate of [0, 2, 4, 5, 76, 78]) {
  x[coordinate] += delta;
  const { neutral: plusNeutral, affinity: plusGap, coupling: plusV } = evaluatePotential(x, slab.box, bonds, work);
  x[coordinate] -= 2 * delta;
  const { neutral: minusNeutral, affinity: minusGap, coupling: minusV } = evaluatePotential(x, slab.box, bonds, work);
  x[coordinate] += delta;
  for (const [j, value] of [plusNeutral - minusNeutral, plusGap - minusGap, plusV - minusV].entries()) {
    close(value / (2 * delta), gradients[j][coordinate], 1e-7, 'Gradient ' + j + ' at coordinate ' + coordinate);
  }
}

const bath = makeBath(40);
close(bath.energies[20] - bath.energies[19], 0.024050, 1e-6);
close(bath.weights.reduce((sum, weight) => sum + weight ** 2, 0), 1, 1e-12);
const spectrum = makeSpectrum(bath);
for (const coupling of [0, 1e-10, -2.3]) {
  diagonalize(1.2, coupling, bath, spectrum);
  for (let i = 0; i < bath.orbitals; i++) {
    const vector = spectrum.vectors.subarray(i * bath.orbitals, (i + 1) * bath.orbitals);
    const eigenvalue = spectrum.energies[i];
    let molecularRow = 1.2 * vector[0];
    for (let k = 0; k < bath.energies.length; k++) {
      const offDiagonal = coupling * bath.weights[k];
      molecularRow += offDiagonal * vector[k + 1];
      close(offDiagonal * vector[0] + bath.energies[k] * vector[k + 1], eigenvalue * vector[k + 1], 1e-9);
    }
    close(molecularRow, eigenvalue * vector[0], 1e-9);
    for (let j = 0; j <= i; j++) {
      let product = 0;
      for (let k = 0; k < bath.orbitals; k++) product += vector[k] * spectrum.vectors[j * bath.orbitals + k];
      close(product, Number(i === j), 1e-9);
    }
  }
}

const velocity = [1.2, -0.5, 0];
const inverseMass = [0.5, 2, 0];
const kineticEnergy = () => velocity.slice(0, 2).reduce((sum, value, i) => sum + 0.5 * value ** 2 / inverseMass[i], 0);
const kineticBefore = kineticEnergy();
assert.ok(rescaleForHop(velocity, inverseMass, [2, -1, 7], 0.6));
close(kineticEnergy() - kineticBefore, -0.6, 1e-12);
assert.equal(velocity[2], 0);
assert.equal(rescaleForHop(velocity, inverseMass, [2, -1, 7], 10), false);

const trajectory = runTrajectory({}, { sampleEvery: 100 });
assert.equal(trajectory.summary.result, 'scattered');
assert.equal(trajectory.summary.bounces, 1);
assert.equal(trajectory.summary.finalVibration, 1);
assert.ok(trajectory.summary.accepted > 0);
assert.ok(trajectory.summary.maxDrift < 0.001);
for (const hop of trajectory.events.filter(event => event.kind === 'hop')) {
  const frame = trajectory.frames.find(frame => frame.time === hop.time);
  assert.ok(frame, 'An exact recorded frame exists for each accepted hop');
  assert.equal(frame.active[hop.to], 1);
  assert.equal(frame.active[hop.from], 0);
  close(frame.population.reduce((sum, value) => sum + value, 0), 20, 0.0025);
  close(frame.populationSum, 20, 1e-6);
  close(frame.kinetic + frame.activeEnergy, frame.total, 2e-7);
  close(hop.deltaKinetic + hop.gap, 0, 1e-12);
  close(hop.probability, Math.max(0, 2 * 0.1 * hop.overlapRatio * hop.velocityCoupling), 1e-12);
  assert.ok(hop.random >= hop.intervalStart && hop.random < hop.intervalEnd);
  assert.ok(hop.directionalKinetic >= hop.gap);
}

for (const key of ['direct', 'multibounce', 'adiabatic']) {
  const data = await readFile(new URL('../site/data/' + key + '.json.gz', import.meta.url));
  const example = JSON.parse(gunzipSync(data));
  assert.equal(example.version, 2);
  assert.equal(example.frames.at(-1).time, example.summary.duration);
  assert.ok(example.frames.every((f, i) => i === 0 || f.time > example.frames[i - 1].time));
  assert.ok(example.frames.every(f => f.gold.length === example.gold.length * 3 && f.levels.length === example.metal.length + 1));
  const [low, high] = spectrumEnergyDomain(example);
  for (const frame of example.frames) {
    const bare = frame.u1 - frame.u0;
    assert.ok(low < Math.min(bare, frame.levels[0]) && high > Math.max(bare, frame.levels.at(-1)),
      'The replay energy domain contains the bare and mixed orbitals in every frame');
  }
  assert.ok(example.summary.maxDrift < 0.003);
  if (key === 'direct') assert.equal(example.summary.accepted, trajectory.summary.accepted);
  if (key === 'multibounce') {
    const frustrated = example.events.find(event => event.kind === 'frustrated');
    const frame = example.frames.find(frame => frame.time === frustrated.time);
    assert.ok(frustrated.directionalKinetic < frustrated.gap);
    assert.equal(frustrated.deltaKinetic, 0);
    assert.equal(frame.active[frustrated.from], 1);
    assert.equal(frame.active[frustrated.to], 0);
  }
}

const benchmarks = JSON.parse(await readFile(new URL('../site/data/benchmarks.json', import.meta.url)));
assert.equal(benchmarks.series.length, 3);
assert.equal(benchmarks.allTrajectoriesSeries.length, 2);
for (const series of [...benchmarks.series, ...benchmarks.allTrajectoriesSeries]) {
  for (const points of Object.values(series.channels)) {
    assert.ok(points.length > 0);
    assert.ok(points.every((p, i) => (
      Number.isFinite(p.energy) && p.probability >= 0 && p.probability <= 1 && (i === 0 || p.energy > points[i - 1].energy)
    )));
  }
}
console.log('PES reference and gradients, eigensolver, hop energy conservation, trajectory frames, and benchmark data passed.');

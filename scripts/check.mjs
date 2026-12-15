import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { makeBath, makeSpectrum, diagonalize } from '../site/js/electronic.js';
import { spectrumEnergyDomain } from '../site/js/plots.js';
import { eigenbasis, evolve, populations, project, projectedDOS, sweep } from '../site/js/quantum.js';
import { budget } from '../site/js/replay.js';
import { computeMap } from '../site/js/potential-view.js';
import { evaluatePotential, makeBonds, makePotentialWorkspace, makeSlab, MOLECULE_SITE, putMolecule } from '../site/js/potential.js';
import { rescaleForHop, runTrajectory } from '../site/js/simulation.js';

function close(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) < tolerance, message ?? (actual + ' differs from ' + expected));
}

const basis = eigenbasis(0, .2);
close(2 * basis.energy, .4, 1e-12);
close(basis.c ** 2, .5, 1e-12);
const original = evolve([1, 0, 0, 0], -.3, .2, 4);
const rotated = evolve([0, 1, 0, 0], -.3, .2, 4);
close(populations(original)[0], populations(rotated)[0], 1e-12);
const projected = project(original, basis);
const leftDetector = project([1, 0, 0, 0], basis);
const leftReal = projected[0] * leftDetector[0] + projected[2] * leftDetector[2];
const leftImag = projected[1] * leftDetector[0] + projected[3] * leftDetector[2];
close(leftReal ** 2 + leftImag ** 2, populations(original)[0], 1e-12);
for (const duration of [1, 12, 60]) {
  const rows = sweep(duration, .2);
  for (const row of rows) {
    close(row.left + row.right, 1, 1e-10);
    close(row.lower + row.upper, 1, 1e-10);
  }
  const final = rows.at(-1);
  close(final.upper, sweep(duration, .2, .001).at(-1).upper, 5e-6);
  if (duration === 1) assert.ok(final.upper > .9);
  if (duration === 60) assert.ok(final.lower > .99);
}
close(sweep(10, 0).at(-1).left, 1, 1e-10);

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
const fullGradient = work.couplingGradient[2];
const fullStrength = work.coupling;
evaluatePotential(x, slab.box, bonds, work, .5);
close(work.coupling, fullStrength * .5, 1e-12);
close(work.couplingGradient[2], fullGradient * .5, 1e-12);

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
const map = computeMap(MOLECULE_SITE, [0, 0, 1], 'ground', 40, .5);
x.set(slab.coordinates, 6);
putMolecule(x, [...MOLECULE_SITE, map.yDomain[0] + 16 * map.dy], [0, 0, 1], map.xDomain[0] + 30 * map.dx);
evaluatePotential(x, slab.box, [], work, .5);
diagonalize(work.affinity, work.coupling, bath, spectrum);
let ground = work.neutral;
for (let i = 0; i < bath.electrons; i++) ground += spectrum.energies[i] - bath.energies[i];
close(map.values[30][16], ground, 1e-7);
for (const coupling of [0, 1e-10, -2.3]) {
  diagonalize(1.2, coupling, bath, spectrum);
  const weights = spectrum.molecule.map(v => v ** 2);
  close(projectedDOS(spectrum.energies, weights, .12, 0).area, 1, 1e-6);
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
  assert.equal(example.version, 3);
  const times = new Set(example.frames.map(f => f.time));
  assert.ok(example.events.every(e => times.has(e.time)));
  assert.equal(example.frames.at(-1).time, example.summary.duration);
  assert.ok(example.frames.every((f, i) => i === 0 || f.time > example.frames[i - 1].time));
  assert.ok(example.frames.every(f => f.gold.length === example.gold.length * 3 && f.levels.length === example.metal.length + 1));
  const [low, high] = spectrumEnergyDomain(example);
  for (const frame of example.frames) {
    assert.equal(frame.forces.length, 6);
    close(frame.forces[2] + frame.forces[5], frame.forceZ, 1.1e-5);
    close(budget(frame, example.reference).sum, frame.total - example.reference, 3e-5);
    const bare = frame.u1 - frame.u0;
    assert.ok(low < Math.min(bare, frame.levels[0]) && high > Math.max(bare, frame.levels.at(-1)),
      'The replay energy domain contains the bare and mixed orbitals in every frame');
  }
  assert.ok(example.summary.maxDrift < 0.003);
  // The guided checkpoints and comparison text refer to these recorded samples.
  if (key === 'direct') {
    assert.equal(example.summary.accepted, trajectory.summary.accepted);
    assert.deepEqual(example.events.map(e => e.time), [328.7, 352.4, 479.3]);
    const first = example.events[0];
    const frame = example.frames.find(f => f.time === first.time);
    assert.equal(first.to, 22);
    close(first.directionalKinetic, .2155, .00005);
    close(first.gap, .2086, .00005);
    close(frame.character[first.to], .0063, .00005);
    close(frame.population[first.to], .0197, .00005);
    close(example.summary.energy.excitation, .241, .0005);
  }
  if (key === 'adiabatic') {
    assert.equal(example.summary.attempts, 0);
    assert.equal(example.summary.finalVibration, 2);
    close(Math.max(...example.frames.map(f => f.charge)), .44, .005);
    assert.ok(example.frames.every(f => f.excitation === 0));
  }
  if (key === 'multibounce') {
    const frustrated = example.events.find(event => event.kind === 'frustrated');
    assert.equal(frustrated.time, 328.7);
    close(frustrated.directionalKinetic, .1947, .00005);
    close(frustrated.gap, .2087, .00005);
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
console.log('Two-state dynamics, spectral weights, PES and gradients, hop and energy accounting, examples and benchmarks passed.');

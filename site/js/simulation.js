import {
  MASS, MOLECULE_SITE, MORSE_NEUTRAL, NITROGEN_FRACTION, energyForVibration, evaluatePotential,
  makeBonds, makePotentialWorkspace, makeSlab, morseEnergy, putMolecule, vibrationForEnergy, wrapDifference,
} from './potential.js';
import {
  chooseHop, derivativeFactors, diagonalize, initializeWavefunction, makeBath, makeElectronicState,
  makeSpectrum, projectWavefunction, propagateWavefunction,
} from './electronic.js';

export const MD_STEP_FS = 0.1;
const dt = MD_STEP_FS;
const startHeight = 10.75;
const exitHeight = 11;
const totalMass = MASS[0] + MASS[1];
const reducedMass = MASS[0] * MASS[1] / totalMass;
export const DEFAULT_SETTINGS = {
  incidentEnergy: 1.08, initialVibration: 3, orientation: 'parallel',
  seed: 1, metalLevels: 40, lattice: 'moving', dynamics: 'iesh', couplingScale: 1,
};

const slab = makeSlab();
const bonds = makeBonds(slab);
const orientationNames = ['n-down', 'o-down', 'parallel', 'random'];

export function normalizeSettings(input = {}) {
  const settings = { ...DEFAULT_SETTINGS, ...input };
  if (!Number.isFinite(settings.couplingScale) || settings.couplingScale < 0 || settings.couplingScale > 1) {
    throw new RangeError('Coupling scale must be between zero and one.');
  }
  if (!Number.isFinite(settings.incidentEnergy) || settings.incidentEnergy < 0.05 || settings.incidentEnergy > 1.2) {
    throw new RangeError('Incident energy must be between 0.05 and 1.20 eV.');
  }
  if (!Number.isInteger(settings.initialVibration) || settings.initialVibration < 0 || settings.initialVibration > 16) {
    throw new RangeError('Initial vibrational state must be an integer between 0 and 16.');
  }
  if (!Number.isInteger(settings.seed) || settings.seed < 1 || settings.seed > 4294967295) {
    throw new RangeError('The seed must be an integer between 1 and 4,294,967,295.');
  }
  if (!orientationNames.includes(settings.orientation) || ![20, 40, 80].includes(settings.metalLevels)
    || !['moving', 'frozen'].includes(settings.lattice) || !['iesh', 'adiabatic'].includes(settings.dynamics)) {
    throw new RangeError('Invalid simulation setting.');
  }
  return settings;
}

function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function initialAxis(orientation) {
  const tilt = Math.PI / 7;
  if (orientation === 'n-down') return [Math.sin(tilt), 0, Math.cos(tilt)];
  if (orientation === 'o-down') return [Math.sin(tilt), 0, -Math.cos(tilt)];
  if (orientation === 'parallel') return [1, 0, 0];
  // Keep the sampled geometry fixed when a learner changes the hopping seed.
  const random = randomSource(641173);
  const z = 2 * random() - 1;
  const phi = 2 * Math.PI * random();
  const lateral = Math.sqrt(1 - z * z);
  return [lateral * Math.cos(phi), lateral * Math.sin(phi), z];
}

function visibleSlab() {
  const atoms = [];
  for (let i = 0; i < slab.coordinates.length; i += 3) {
    const dx = wrapDifference(slab.coordinates[i] - MOLECULE_SITE[0], slab.box[0]);
    const dy = wrapDifference(slab.coordinates[i + 1] - MOLECULE_SITE[1], slab.box[1]);
    if (Math.abs(dx) <= 11 && Math.abs(dy) <= 9 && slab.coordinates[i + 2] > -2.5) {
      atoms.push({ index: i + 6, x: MOLECULE_SITE[0] + dx, y: MOLECULE_SITE[1] + dy, z: slab.coordinates[i + 2] });
    }
  }
  return atoms;
}

function calculateForces(force, inverseMass, pot, spectrum, occupied) {
  let affinitySlope = 0;
  let couplingSlope = 0;
  for (const i of occupied) {
    affinitySlope += spectrum.molecule[i] * spectrum.molecule[i];
    couplingSlope += 2 * spectrum.molecule[i] * spectrum.metal[i];
  }
  for (let i = 0; i < force.length; i++) {
    force[i] = inverseMass[i] === 0 ? 0
      : -(pot.neutralGradient[i] + affinitySlope * pot.affinityGradient[i] + couplingSlope * pot.couplingGradient[i]);
  }
}

export function rescaleForHop(velocity, inverseMass, gradient, gap, diagnostic) {
  let quadratic = 0;
  let linear = 0;
  for (let i = 0; i < velocity.length; i++) {
    if (inverseMass[i] === 0) continue;
    quadratic += 0.5 * gradient[i] ** 2 * inverseMass[i];
    linear += velocity[i] * gradient[i];
  }
  const discriminant = linear * linear - 4 * quadratic * gap;
  if (diagnostic) diagnostic.directionalKinetic = quadratic === 0 ? 0 : linear ** 2 / (4 * quadratic);
  if (discriminant < 0 || quadratic === 0) return false;
  const denominator = Math.abs(linear) + Math.sqrt(discriminant);
  const adjustment = denominator === 0 ? 0 : (linear < 0 ? 1 : -1) * 2 * gap / denominator;
  let deltaKinetic = 0;
  for (let i = 0; i < velocity.length; i++) {
    if (inverseMass[i] === 0) continue;
    const change = adjustment * inverseMass[i] * gradient[i];
    if (diagnostic) deltaKinetic += (velocity[i] + 0.5 * change) * change / inverseMass[i];
    velocity[i] += change;
  }
  if (diagnostic) diagnostic.deltaKinetic = deltaKinetic;
  return true;
}

function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

function round(value, digits = 5) {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function frameObservables(x, v, force, pot, spectrum, electronic, bath, gold, mode, time, initialTotal) {
  let translationVelocitySquared = 0;
  let relativeVelocitySquared = 0;
  let radialVelocity = 0;
  for (let k = 0; k < 3; k++) {
    translationVelocitySquared += (NITROGEN_FRACTION * v[k] + (1 - NITROGEN_FRACTION) * v[k + 3]) ** 2;
    relativeVelocitySquared += (v[k + 3] - v[k]) ** 2;
    radialVelocity += (v[k + 3] - v[k]) * (x[k + 3] - x[k]) / pot.bond;
  }
  const translation = 0.5 * totalMass * translationVelocitySquared;
  const vibration = morseEnergy(pot.bond) + 0.5 * reducedMass * radialVelocity ** 2;
  const rotation = 0.5 * reducedMass * Math.max(0, relativeVelocitySquared - radialVelocity ** 2);
  let lattice = pot.terms[7];
  for (let k = 6; k < v.length; k++) lattice += 0.5 * MASS[2] * v[k] ** 2;
  let occupiedEnergy = 0;
  let groundEnergy = 0;
  for (let i = 0; i < bath.electrons; i++) {
    occupiedEnergy += spectrum.energies[electronic.occupied[i]];
    groundEnergy += spectrum.energies[i];
  }
  const kinetic = translation + vibration + rotation + lattice - pot.terms[2] - pot.terms[7];
  const activeEnergy = pot.neutral + occupiedEnergy;
  const total = kinetic + activeEnergy;
  const occupations = new Set(electronic.occupied);
  const active = spectrum.energies.map((_, i) => Number(occupations.has(i)));
  const population = new Float64Array(bath.orbitals);
  let charge = 0;
  if (mode === 'adiabatic') {
    population.set(active);
    for (const i of electronic.occupied) charge += spectrum.molecule[i] ** 2;
  } else {
    for (let e = 0; e < bath.electrons; e++) charge += electronic.real[e] ** 2 + electronic.imaginary[e] ** 2;
    for (let i = 0; i < bath.orbitals; i++) {
      for (let e = 0; e < bath.electrons; e++) {
        const k = i * bath.electrons + e;
        population[i] += electronic.adiabaticReal[k] ** 2 + electronic.adiabaticImaginary[k] ** 2;
      }
    }
  }
  const goldDisplacement = [];
  for (const { index } of gold) {
    for (let k = 0; k < 3; k++) goldDisplacement.push(round(x[index + k] - slab.coordinates[index + k - 6], 3));
  }
  return {
    time: round(time, 3), xyz: Array.from(x.subarray(0, 6), value => round(value, 4)),
    height: round(pot.height), bond: round(pot.bond), charge: round(charge),
    translation: round(translation), vibration: round(vibration), rotation: round(rotation),
    lattice: round(lattice), excitation: round(occupiedEnergy - groundEnergy),
    drift: round(total - (initialTotal ?? total), 7), total,
    kinetic: round(kinetic, 7), activeEnergy: round(activeEnergy, 7),
    occupiedEnergy: round(occupiedEnergy, 7), forceZ: round(force[2] + force[5], 7),
    populationSum: round(population.reduce((sum, value) => sum + value, 0), 7),
    u0: round(pot.neutral), u1: round(pot.ion), coupling: round(pot.coupling),
    terms: Array.from(pot.terms, value => round(value)),
    forces: Array.from(force.subarray(0, 6), value => round(value)),
    interaction: round(pot.terms[0] + pot.terms[1] + groundEnergy - bath.reference, 7),
    levels: Array.from(spectrum.energies, value => round(value, 4)),
    character: Array.from(spectrum.molecule, value => round(value ** 2, 4)),
    active: Array.from(active), population: Array.from(population, value => round(value, 4)),
    gold: goldDisplacement,
  };
}

export function runTrajectory(input, options = {}) {
  const settings = normalizeSettings(input);
  const maxSteps = options.maxSteps ?? 80000;
  const sampleEvery = options.sampleEvery ?? 30;
  const record = options.record ?? true;
  const bath = makeBath(settings.metalLevels);
  bath.reference = bath.energies.slice(0, bath.electrons).reduce((sum, e) => sum + e, 0);
  const spectrum = makeSpectrum(bath);
  const electronic = makeElectronicState(bath);
  const random = randomSource(settings.seed);
  const x = new Float64Array(slab.coordinates.length + 6);
  x.set(slab.coordinates, 6);
  const velocity = new Float64Array(x.length);
  const inverseMass = new Float64Array(x.length);
  const movingLimit = settings.lattice === 'moving' ? 6 + slab.fixedFrom * 3 : 6;
  for (let k = 0; k < movingLimit; k++) inverseMass[k] = 1 / MASS[Math.min(Math.floor(k / 3), 2)];
  const axis = initialAxis(settings.orientation);
  putMolecule(x, [...MOLECULE_SITE, startHeight], axis, MORSE_NEUTRAL[2]);
  const stretchSpeed = Math.sqrt(2 * energyForVibration(settings.initialVibration) / reducedMass);
  const incidentSpeed = Math.sqrt(2 * settings.incidentEnergy / totalMass);
  for (let k = 0; k < 3; k++) {
    velocity[k] = -(1 - NITROGEN_FRACTION) * stretchSpeed * axis[k];
    velocity[k + 3] = NITROGEN_FRACTION * stretchSpeed * axis[k];
  }
  velocity[2] -= incidentSpeed;
  velocity[5] -= incidentSpeed;
  const pot = makePotentialWorkspace(x.length);
  const force = new Float64Array(x.length);
  const direction = new Float64Array(x.length);
  const gold = record ? visibleSlab() : [];
  const latticeBonds = settings.lattice === 'moving' ? bonds : [];
  evaluatePotential(x, slab.box, latticeBonds, pot, settings.couplingScale);
  diagonalize(pot.affinity, pot.coupling, bath, spectrum);
  initializeWavefunction(electronic, spectrum, bath);
  projectWavefunction(electronic, spectrum, bath);
  calculateForces(force, inverseMass, pot, spectrum, electronic.occupied);
  const frames = [];
  const events = [];
  const initial = frameObservables(x, velocity, force, pot, spectrum, electronic, bath, gold, settings.dynamics, 0);
  const initialTotal = initial.total;
  if (record) frames.push(initial);
  let result = 'timed-out';
  let attempts = 0;
  let accepted = 0;
  let bounces = 0;
  let bouncedAt = -Infinity;
  let bounceArmed = true;
  let minHeight = pot.height;
  let maxDrift = 0;
  let maxHopProbability = 0;
  let last = initial;
  let step = 0;
  let zVelocity = -incidentSpeed;
  for (; step < maxSteps; step++) {
    if (options.progress && step % 500 === 0) {
      options.progress({ time: round(step * dt, 1), height: round(pot.height, 2), fraction: step / maxSteps });
    }
    let hop = null;
    if (settings.dynamics === 'iesh') {
      const gapRate = dot(velocity, pot.affinityGradient);
      const couplingRate = dot(velocity, pot.couplingGradient);
      hop = chooseHop(electronic, spectrum, bath, gapRate, couplingRate, dt, random());
      if (hop) {
        attempts++;
        maxHopProbability = Math.max(maxHopProbability, hop.total);
        const [a, b] = derivativeFactors(spectrum, hop.from, hop.to);
        const gap = spectrum.energies[hop.to] - spectrum.energies[hop.from];
        for (let k = 0; k < movingLimit; k++) direction[k] = a * pot.affinityGradient[k] + b * pot.couplingGradient[k];
        const diagnostic = record ? { forceBefore: force[2] + force[5], deltaKinetic: 0 } : null;
        const success = rescaleForHop(velocity, inverseMass, direction, gap, diagnostic);
        if (success) {
          electronic.occupied[hop.slot] = hop.to;
          accepted++;
          calculateForces(force, inverseMass, pot, spectrum, electronic.occupied);
        }
        if (record) {
          const time = round(step * dt, 3);
          const eventFrame = frameObservables(x, velocity, force, pot, spectrum, electronic, bath, gold, settings.dynamics, time, initialTotal);
          events.push({
            kind: success ? 'hop' : 'frustrated', time,
            from: hop.from, to: hop.to, gap, probability: hop.probability, totalProbability: hop.total,
            activeProbability: hop.activeProbability, overlapRatio: hop.overlapRatio, velocityCoupling: hop.velocityCoupling,
            random: hop.random, intervalStart: hop.intervalStart, intervalEnd: hop.intervalEnd,
            ...diagnostic,
          });
          if (frames.at(-1)?.time === time) frames[frames.length - 1] = eventFrame;
          else frames.push(eventFrame);
        }
      }
      propagateWavefunction(electronic, spectrum, bath, dt);
    }

    for (let k = 0; k < movingLimit; k++) {
      velocity[k] += 0.5 * dt * inverseMass[k] * force[k];
      x[k] += dt * velocity[k];
    }
    evaluatePotential(x, slab.box, latticeBonds, pot, settings.couplingScale);
    if (!Number.isFinite(pot.neutral) || !Number.isFinite(pot.affinity) || pot.bond < 0.45 || pot.height < -0.5) {
      throw new Error('The trajectory left the supported numerical range.');
    }
    diagonalize(pot.affinity, pot.coupling, bath, spectrum);
    calculateForces(force, inverseMass, pot, spectrum, electronic.occupied);
    for (let k = 0; k < movingLimit; k++) velocity[k] += 0.5 * dt * inverseMass[k] * force[k];
    if (settings.dynamics === 'iesh') projectWavefunction(electronic, spectrum, bath);

    minHeight = Math.min(minHeight, pot.height);
    const oldZVelocity = zVelocity;
    zVelocity = NITROGEN_FRACTION * velocity[2] + (1 - NITROGEN_FRACTION) * velocity[5];
    if (pot.height > bouncedAt + 0.3) bounceArmed = true;
    const atBounce = oldZVelocity < 0 && zVelocity >= 0 && pot.height < 5 && bounceArmed;
    if (atBounce) {
      bounceArmed = false;
      bouncedAt = pot.height;
      bounces++;
      if (record) events.push({ kind: 'bounce', time: round((step + 1) * dt, 3), height: round(pot.height) });
    }
    const escaped = pot.height > exitHeight && zVelocity > 0;
    const dissociated = pot.bond >= 4;
    if ((record && atBounce) || (step + 1) % sampleEvery === 0 || escaped || dissociated || step + 1 === maxSteps) {
      last = frameObservables(x, velocity, force, pot, spectrum, electronic, bath, gold, settings.dynamics, (step + 1) * dt, initialTotal);
      maxDrift = Math.max(maxDrift, Math.abs(last.drift));
      if (record) frames.push(last);
    }
    if (escaped || dissociated) {
      result = dissociated ? 'dissociated' : 'scattered';
      break;
    }
  }
  return {
    version: 3, sampleInterval: round(sampleEvery * dt), reference: bath.reference,
    settings,
    metal: Array.from(bath.energies, value => round(value, 5)),
    gold: gold.map(({ x, y, z }) => [round(x, 4), round(y, 4), round(z, 4)]),
    frames, events,
    summary: {
      result, bounces, attempts, accepted, maxDrift: round(maxDrift, 7),
      maxSelectedHopProbability: round(maxHopProbability, 6), closest: round(minHeight, 4),
      duration: last.time, finalVibration: result === 'scattered' ? vibrationForEnergy(last.vibration) : null,
      energy: { translation: last.translation, vibration: last.vibration, rotation: last.rotation, lattice: last.lattice, excitation: last.excitation },
    },
  };
}

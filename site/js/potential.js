// Lengths are in Å, energies in eV, and time in fs.
const eV = 1.60217646e-19;
const kJmol = 1.660538863e-21 / eV;
const massUnit = 1.66053886e-27 * 1e10 / eV;
const springUnit = 1e-20 / eV;
const cutoff = 10;

export const HBAR = 1.05457148e-34 / (eV * 1e-15);
export const MASS = [14.0030744, 15.99491502, 196.966548].map(value => value * massUnit);
export const NITROGEN_FRACTION = MASS[0] / (MASS[0] + MASS[1]);
export const GOLD_SPACING = 2.95217081;
export const MOLECULE_SITE = [3 * GOLD_SPACING, GOLD_SPACING / Math.sqrt(3)];
export const MORSE_NEUTRAL = [638.5 * kJmol, 2.743, 1.15077];
export const MORSE_ION = [495.9809807 * kJmol, 2.47093477934, 1.29289837288];
export const OXYGEN = [457000.052788 * kJmol, 3.75257871821];
export const NITROGEN = [30788.8486039 * kJmol, 2.9728905911];
export const ION_NITROGEN = [23.8597594272 * kJmol, 1.91014033785, 2.38958832878];
export const COUPLING = [
  [-70.5259924491 * kJmol, 0.00470023958504, 1.95982478112],
  [-16.7488672932 * kJmol, 0.00617151653727, 1.35353579356],
];
const imageStrength = 347.2225355 * kJmol;
const imageSoftening = 1.25581276843;
const imagePlane = 1.153606314;
export const ION_OFFSET = 512.06425722 * kJmol;

function logistic(distance, prefactor, decay) {
  return 1 / (1 + prefactor * Math.exp(decay * distance));
}

const couplingShifts = COUPLING.map(([, prefactor, decay]) => logistic(cutoff, prefactor, decay));
const neutralShifts = [NITROGEN, OXYGEN].map(([, decay]) => Math.exp(-decay * cutoff));
const ionShift = Math.exp(-ION_NITROGEN[1] * (cutoff - ION_NITROGEN[2]));

export function morseEnergy(distance, parameters = MORSE_NEUTRAL) {
  const [depth, decay, equilibrium] = parameters;
  return depth * (1 - Math.exp(-decay * (distance - equilibrium))) ** 2;
}

const reducedMass = MASS[0] * MASS[1] / (MASS[0] + MASS[1]);
export const MORSE_QUANTUM = HBAR * MORSE_NEUTRAL[1] * Math.sqrt(2 * MORSE_NEUTRAL[0] / reducedMass);

export function energyForVibration(level) {
  const harmonicEnergy = MORSE_QUANTUM * (level + 0.5);
  return harmonicEnergy * (1 - harmonicEnergy / (4 * MORSE_NEUTRAL[0]));
}

export function vibrationForEnergy(energy) {
  const depth = MORSE_NEUTRAL[0];
  if (energy >= depth) return null;
  const action = 2 * energy / (1 + Math.sqrt(1 - Math.max(0, energy) / depth));
  return Math.max(0, Math.round(action / MORSE_QUANTUM - 0.5));
}

export function wrapDifference(value, length) {
  return value - length * Math.floor(value / length + 0.5);
}

// Rectangular periodic cell, with four ABC-stacked layers and a hollow above layer two.
export function makeSlab() {
  const d = GOLD_SPACING;
  const row = Math.sqrt(3) * d;
  const box = [11 * d, 6 * row];
  const coordinates = [];
  for (let layer = 0; layer < 4; layer++) {
    for (let iy = 0; iy < 6; iy++) {
      for (let ix = 0; ix < 11; ix++) {
        for (let basis = 0; basis < 2; basis++) {
          coordinates.push(
            (ix + basis / 2) * d,
            ((iy + basis / 2 + (layer % 3) / 3) * row) % box[1],
            -layer * d * Math.sqrt(2 / 3),
          );
        }
      }
    }
  }
  return { coordinates: Float64Array.from(coordinates), box, fixedFrom: 396 };
}

const rotation = [
  [-1 / Math.sqrt(2), 1 / Math.sqrt(6), -1 / Math.sqrt(3)],
  [0, -2 / Math.sqrt(6), -1 / Math.sqrt(3)],
  [1 / Math.sqrt(2), 1 / Math.sqrt(6), -1 / Math.sqrt(3)],
];

function springMatrix(direction) {
  const crystal = rotation.map(row => row.reduce((sum, value, i) => sum + value * direction[i], 0));
  const zero = crystal.findIndex(value => Math.abs(value) < 1e-7);
  const diagonal = crystal.map((_, i) => (i === zero ? -4.94 : 17.15) * springUnit);
  const [a, b] = [0, 1, 2].filter(i => i !== zero);
  const offDiagonal = 19.4 * Math.sign(crystal[a] * crystal[b]) * springUnit;
  return [0, 1, 2].flatMap(i => [0, 1, 2].map(j =>
    rotation.reduce((sum, row, k) => sum + row[i] * diagonal[k] * row[j], 0)
    + offDiagonal * (rotation[a][i] * rotation[b][j] + rotation[b][i] * rotation[a][j])));
}

export function makeBonds(slab) {
  const { coordinates: x, box } = slab;
  const pairs = [];
  for (let i = 0; i < x.length; i += 3) {
    for (let j = i + 3; j < x.length; j += 3) {
      const direction = [
        wrapDifference(x[j] - x[i], box[0]),
        wrapDifference(x[j + 1] - x[i + 1], box[1]),
        x[j + 2] - x[i + 2],
      ];
      const squared = direction[0] ** 2 + direction[1] ** 2 + direction[2] ** 2;
      if (squared > (1.01 * GOLD_SPACING) ** 2) continue;
      pairs.push({ i: i + 6, j: j + 6, direction, matrix: springMatrix(direction) });
    }
  }
  return pairs;
}

function addPair(gradient, a, b, x, y, z, factor) {
  gradient[a] += factor * x;
  gradient[a + 1] += factor * y;
  gradient[a + 2] += factor * z;
  gradient[b] -= factor * x;
  gradient[b + 1] -= factor * y;
  gradient[b + 2] -= factor * z;
}

function latticeEnergy(x, box, bonds, gradient) {
  let energy = 0;
  for (const { i, j, direction, matrix: k } of bonds) {
    const dx = wrapDifference(x[j] - x[i], box[0]) - direction[0];
    const dy = wrapDifference(x[j + 1] - x[i + 1], box[1]) - direction[1];
    const dz = x[j + 2] - x[i + 2] - direction[2];
    const fx = k[0] * dx + k[1] * dy + k[2] * dz;
    const fy = k[3] * dx + k[4] * dy + k[5] * dz;
    const fz = k[6] * dx + k[7] * dy + k[8] * dz;
    energy += 0.5 * (dx * fx + dy * fy + dz * fz);
    addPair(gradient, j, i, fx, fy, fz, 1);
  }
  return energy;
}

export function makePotentialWorkspace(size) {
  return {
    neutralGradient: new Float64Array(size),
    affinityGradient: new Float64Array(size),
    couplingGradient: new Float64Array(size),
    terms: new Float64Array(8),
  };
}

export function evaluatePotential(x, box, bonds, work, couplingScale = 1) {
  const { neutralGradient: g0, affinityGradient: ga, couplingGradient: gv, terms } = work;
  g0.fill(0);
  ga.fill(0);
  gv.fill(0);
  const dx = x[3] - x[0];
  const dy = x[4] - x[1];
  const dz = x[5] - x[2];
  const bondSquared = dx * dx + dy * dy + dz * dz;
  const bond = Math.sqrt(bondSquared);
  const cosSquared = dz * dz / bondSquared;
  let goldNitrogen = 0;
  let goldOxygen = 0;
  let goldIonNitrogen = 0;
  let strength = 0;
  let angular = 0;

  for (let element = 0; element < 2; element++) {
    const atom = element * 3;
    const [repulsion, decay] = element === 0 ? NITROGEN : OXYGEN;
    const [amplitude, prefactor, width] = COUPLING[element];
    for (let j = 6; j < x.length; j += 3) {
      const z = x[atom + 2] - x[j + 2];
      if (Math.abs(z) >= cutoff) continue;
      const a = wrapDifference(x[atom] - x[j], box[0]);
      const b = wrapDifference(x[atom + 1] - x[j + 1], box[1]);
      const r2 = a * a + b * b + z * z;
      if (r2 >= cutoff ** 2) continue;
      const r = Math.sqrt(r2);
      const exponential = Math.exp(-decay * r);
      const energy = repulsion * (exponential - neutralShifts[element]);
      const radialGradient = -repulsion * decay * exponential;
      addPair(g0, atom, j, a, b, z, radialGradient / r);
      const couplingFactor = logistic(r, prefactor, width);
      strength += amplitude * (couplingFactor - couplingShifts[element]);
      addPair(gv, atom, j, a, b, z, -amplitude * width * couplingFactor * (1 - couplingFactor) / r);

      if (element === 1) {
        goldOxygen += energy;
      } else {
        goldNitrogen += energy;
        const [depth, beta, equilibrium] = ION_NITROGEN;
        const q = Math.exp(-beta * (r - equilibrium));
        goldIonNitrogen += depth * (q * q - ionShift * ionShift - 2 * cosSquared * (q - ionShift));
        const ionRadialGradient = -2 * depth * beta * q * (q - cosSquared);
        addPair(ga, atom, j, a, b, z, (ionRadialGradient - radialGradient) / r);
        angular -= 2 * depth * (q - ionShift);
      }
    }
  }
  addPair(ga, 3, 0, -cosSquared * dx, -cosSquared * dy, dz * (1 - cosSquared), 2 * angular / bondSquared);

  const q0 = Math.exp(-MORSE_NEUTRAL[1] * (bond - MORSE_NEUTRAL[2]));
  const q1 = Math.exp(-MORSE_ION[1] * (bond - MORSE_ION[2]));
  const neutralBond = MORSE_NEUTRAL[0] * (1 - q0) ** 2;
  const ionBond = MORSE_ION[0] * (1 - q1) ** 2;
  const bondGrad0 = 2 * MORSE_NEUTRAL[0] * MORSE_NEUTRAL[1] * q0 * (1 - q0);
  const bondGrad1 = 2 * MORSE_ION[0] * MORSE_ION[1] * q1 * (1 - q1);
  addPair(g0, 3, 0, dx, dy, dz, bondGrad0 / bond);
  addPair(ga, 3, 0, dx, dy, dz, (bondGrad1 - bondGrad0) / bond);

  const height = NITROGEN_FRACTION * x[2] + (1 - NITROGEN_FRACTION) * x[5];
  const imageDistance = height - imagePlane;
  const imageDenominator = Math.hypot(imageSoftening, imageDistance);
  const image = -imageStrength / imageDenominator;
  const imageGradient = imageStrength * imageDistance / imageDenominator ** 3;
  ga[2] += NITROGEN_FRACTION * imageGradient;
  ga[5] += (1 - NITROGEN_FRACTION) * imageGradient;

  const lattice = latticeEnergy(x, box, bonds, g0);
  terms[0] = goldNitrogen;
  terms[1] = goldOxygen;
  terms[2] = neutralBond;
  terms[3] = goldIonNitrogen;
  terms[4] = ionBond;
  terms[5] = image;
  terms[6] = ION_OFFSET;
  terms[7] = lattice;
  work.neutral = goldNitrogen + goldOxygen + neutralBond + lattice;
  work.affinity = goldIonNitrogen + ionBond + image + ION_OFFSET - goldNitrogen - neutralBond;
  work.ion = work.neutral + work.affinity;
  work.coupling = couplingScale * strength;
  if (couplingScale !== 1) {
    for (let i = 0; i < gv.length; i++) gv[i] *= couplingScale;
  }
  work.bond = bond;
  work.height = height;
  return work;
}

export function putMolecule(x, center, axis, bond) {
  for (let i = 0; i < 3; i++) {
    x[i] = center[i] - (1 - NITROGEN_FRACTION) * bond * axis[i];
    x[i + 3] = center[i] + NITROGEN_FRACTION * bond * axis[i];
  }
}

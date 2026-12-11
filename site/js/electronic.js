import { HBAR } from './potential.js';

export function makeBath(metalLevels = 40, bandwidth = 7) {
  if (!Number.isInteger(metalLevels) || metalLevels < 2 || metalLevels % 2 !== 0) {
    throw new RangeError('The metal band must contain a positive even number of levels.');
  }
  const n = metalLevels / 2;
  const energies = new Float64Array(metalLevels);
  const weights = new Float64Array(metalLevels);
  const halfInterval = bandwidth / 4;
  for (let k = 0; k < n; k++) {
    let node = -Math.cos(Math.PI * (k + 0.75) / (n + 0.5));
    let derivative;
    for (let iteration = 0; iteration < 16; iteration++) {
      let previous = 1;
      let polynomial = node;
      for (let j = 2; j <= n; j++) {
        const next = ((2 * j - 1) * node * polynomial - (j - 1) * previous) / j;
        previous = polynomial;
        polynomial = next;
      }
      derivative = n * (node * polynomial - previous) / (node * node - 1);
      const step = polynomial / derivative;
      node -= step;
      if (Math.abs(step) < 1e-15) break;
    }
    energies[k] = halfInterval * (node - 1);
    energies[k + n] = halfInterval * (node + 1);
    weights[k] = Math.sqrt(0.5 / ((1 - node * node) * derivative * derivative));
    weights[k + n] = weights[k];
  }
  return { energies, weights, orbitals: metalLevels + 1, electrons: n };
}

export function makeSpectrum(bath) {
  const { orbitals } = bath;
  return {
    energies: new Float64Array(orbitals),
    vectors: new Float64Array(orbitals * orbitals),
    molecule: new Float64Array(orbitals),
    metal: new Float64Array(orbitals),
    couplings: new Float64Array(orbitals - 1),
    shifts: new Float64Array(orbitals - 1),
    origins: new Float64Array(orbitals),
    deltas: new Float64Array(orbitals),
    lastStrength: 0,
  };
}

// The metal block is diagonal. Its poles bracket the roots of the secular
// equation, and shifting by the nearest pole keeps tiny avoided gaps resolvable.
export function diagonalize(affinity, strength, bath, spectrum) {
  const { energies: poles, weights } = bath;
  const { energies, vectors, molecule, metal, shifts, couplings, origins, deltas } = spectrum;
  const size = bath.orbitals;
  const count = size - 1;
  const strengthRatio = Math.abs(strength / spectrum.lastStrength);
  const usePreviousRoots = strengthRatio > 0.5 && strengthRatio < 2;
  spectrum.lastStrength = strength;
  if (Math.abs(strength) < 1e-12) {
    vectors.fill(0);
    molecule.fill(0);
    let bathIndex = 0;
    for (let i = 0; i < size; i++) {
      const offset = i * size;
      if (bathIndex !== i || (bathIndex < count && poles[bathIndex] < affinity)) {
        energies[i] = poles[bathIndex];
        vectors[offset + bathIndex + 1] = 1;
        metal[i] = weights[bathIndex++];
      } else {
        energies[i] = affinity;
        vectors[offset] = 1;
        molecule[i] = 1;
        metal[i] = 0;
      }
      origins[i] = energies[i];
      deltas[i] = 0;
    }
    return spectrum;
  }

  const padding = Math.abs(strength) + 1;
  for (let k = 0; k < count; k++) couplings[k] = strength * weights[k];
  for (let i = 0; i < size; i++) {
    let low = i === 0 ? Math.min(affinity, poles[0]) - padding : poles[i - 1];
    let high = i === count ? Math.max(affinity, poles[count - 1]) + padding : poles[i];
    let nearest = i === 0 ? 0 : i - 1;
    if (i > 0 && i < count) {
      const midpoint = (low + high) / 2;
      let f = midpoint - affinity;
      for (let k = 0; k < count; k++) f -= couplings[k] ** 2 / (midpoint - poles[k]);
      if (f < 0) {
        nearest = i;
        low = midpoint;
      } else {
        high = midpoint;
      }
    }
    const origin = poles[nearest];
    const previous = origins[i] === origin ? deltas[i] : energies[i] - origin;
    low -= origin;
    high -= origin;
    for (let k = 0; k < count; k++) shifts[k] = origin - poles[k];
    let atPole = origin - affinity;
    for (let k = 0; k < count; k++) {
      if (k !== nearest) atPole -= couplings[k] ** 2 / shifts[k];
    }
    const estimate = couplings[nearest] ** 2 / atPole;
    let delta = usePreviousRoots && previous > low && previous < high ? previous : estimate;
    if (!(delta > low && delta < high)) delta = (low + high) / 2;
    for (let iteration = 0; iteration < 64; iteration++) {
      let value = origin - affinity + delta;
      let slope = 1;
      for (let k = 0; k < count; k++) {
        const denominator = shifts[k] + delta;
        const ratio = couplings[k] / denominator;
        value -= couplings[k] * ratio;
        slope += ratio * ratio;
      }
      const correction = value / slope;
      if (Math.abs(correction) <= Math.abs(delta) * 2e-14) break;
      if (value < 0) low = delta;
      else high = delta;
      const candidate = delta - correction;
      const next = candidate > low && candidate < high ? candidate : (low + high) / 2;
      if (next === delta || next === 0) break;
      delta = next;
    }
    energies[i] = origin + delta;
    origins[i] = origin;
    deltas[i] = delta;
    const offset = i * size;
    let norm = 1;
    let metalWeight = 0;
    for (let k = 0; k < count; k++) {
      const component = couplings[k] / (shifts[k] + delta);
      vectors[offset + k + 1] = component;
      norm += component * component;
      metalWeight += component * weights[k];
    }
    const factor = 1 / Math.sqrt(norm);
    vectors[offset] = molecule[i] = factor;
    metal[i] = metalWeight * factor;
    for (let k = 1; k < size; k++) vectors[offset + k] *= factor;
  }
  return spectrum;
}

export function makeElectronicState(bath) {
  const size = bath.orbitals * bath.electrons;
  const overlapSize = 2 * bath.electrons ** 2;
  return {
    real: new Float64Array(size), imaginary: new Float64Array(size),
    adiabaticReal: new Float64Array(size), adiabaticImaginary: new Float64Array(size),
    occupied: Array.from({ length: bath.electrons }, (_, i) => i),
    occupancy: new Uint8Array(bath.orbitals),
    lu: new Float64Array(overlapSize), inverse: new Float64Array(overlapSize),
    permutation: new Int32Array(bath.electrons),
    solve: new Float64Array(2 * bath.electrons),
    rates: new Float64Array(size),
    hopProbabilities: new Float64Array(size),
  };
}

export function initializeWavefunction(state, spectrum, bath) {
  const { orbitals, electrons } = bath;
  for (let j = 0; j < electrons; j++) {
    const offset = state.occupied[j] * orbitals;
    for (let i = 0; i < orbitals; i++) state.real[i * electrons + j] = spectrum.vectors[offset + i];
  }
}

export function projectWavefunction(state, spectrum, bath) {
  const { real, imaginary, adiabaticReal: ar, adiabaticImaginary: ai } = state;
  const { orbitals, electrons } = bath;
  ar.fill(0);
  ai.fill(0);
  for (let i = 0; i < orbitals; i++) {
    const row = i * electrons;
    for (let k = 0; k < orbitals; k++) {
      const weight = spectrum.vectors[i * orbitals + k];
      if (weight === 0) continue;
      const source = k * electrons;
      for (let e = 0; e < electrons; e++) {
        ar[row + e] += weight * real[source + e];
        ai[row + e] += weight * imaginary[source + e];
      }
    }
  }
}

export function propagateWavefunction(state, spectrum, bath, dt) {
  const { real, imaginary, adiabaticReal: ar, adiabaticImaginary: ai } = state;
  const { orbitals, electrons } = bath;
  real.fill(0);
  imaginary.fill(0);
  for (let i = 0; i < orbitals; i++) {
    const phase = -spectrum.energies[i] * dt / HBAR;
    const cosine = Math.cos(phase);
    const sine = Math.sin(phase);
    const row = i * electrons;
    for (let e = 0; e < electrons; e++) {
      const re = ar[row + e];
      const im = ai[row + e];
      ar[row + e] = re * cosine - im * sine;
      ai[row + e] = re * sine + im * cosine;
    }
    for (let k = 0; k < orbitals; k++) {
      const weight = spectrum.vectors[i * orbitals + k];
      if (weight === 0) continue;
      const target = k * electrons;
      for (let e = 0; e < electrons; e++) {
        real[target + e] += weight * ar[row + e];
        imaginary[target + e] += weight * ai[row + e];
      }
    }
  }
}

function factorOccupiedOverlap(state, n) {
  const { lu, permutation, occupied, adiabaticReal, adiabaticImaginary } = state;
  for (let i = 0; i < n; i++) {
    permutation[i] = i;
    for (let j = 0; j < n; j++) {
      const source = occupied[i] * n + j;
      const target = 2 * (i * n + j);
      lu[target] = adiabaticReal[source];
      lu[target + 1] = adiabaticImaginary[source];
    }
  }
  let probability = 1;
  for (let k = 0; k < n; k++) {
    let pivot = k;
    let magnitude = 0;
    for (let i = k; i < n; i++) {
      const p = 2 * (i * n + k);
      const squared = lu[p] ** 2 + lu[p + 1] ** 2;
      if (squared > magnitude) {
        magnitude = squared;
        pivot = i;
      }
    }
    if (magnitude < 1e-28) throw new Error('The active Slater determinant overlap became singular.');
    if (pivot !== k) {
      const first = permutation[k];
      permutation[k] = permutation[pivot];
      permutation[pivot] = first;
      for (let j = 0; j < 2 * n; j++) {
        const a = 2 * k * n + j;
        const b = 2 * pivot * n + j;
        const temp = lu[a];
        lu[a] = lu[b];
        lu[b] = temp;
      }
    }
    probability *= magnitude;
    const diagonal = 2 * (k * n + k);
    const dr = lu[diagonal];
    const di = lu[diagonal + 1];
    for (let i = k + 1; i < n; i++) {
      const row = 2 * (i * n + k);
      const re = (lu[row] * dr + lu[row + 1] * di) / magnitude;
      const im = (lu[row + 1] * dr - lu[row] * di) / magnitude;
      lu[row] = re;
      lu[row + 1] = im;
      for (let j = k + 1; j < n; j++) {
        const target = 2 * (i * n + j);
        const source = 2 * (k * n + j);
        lu[target] -= re * lu[source] - im * lu[source + 1];
        lu[target + 1] -= re * lu[source + 1] + im * lu[source];
      }
    }
  }
  return probability;
}

function subtractProduct(vector, row, matrix, entry, column) {
  const br = vector[column];
  const bi = vector[column + 1];
  const ar = matrix[entry];
  const ai = matrix[entry + 1];
  vector[row] -= ar * br - ai * bi;
  vector[row + 1] -= ar * bi + ai * br;
}

function inverseOccupiedOverlap(state, n) {
  const { lu, inverse, solve, permutation } = state;
  for (let column = 0; column < n; column++) {
    solve.fill(0);
    for (let i = 0; i < n; i++) {
      if (permutation[i] === column) solve[2 * i] = 1;
      for (let j = 0; j < i; j++) subtractProduct(solve, 2 * i, lu, 2 * (i * n + j), 2 * j);
    }
    for (let i = n - 1; i >= 0; i--) {
      const row = 2 * i;
      for (let j = i + 1; j < n; j++) subtractProduct(solve, row, lu, 2 * (i * n + j), 2 * j);
      const entry = 2 * (i * n + i);
      const dr = lu[entry];
      const di = lu[entry + 1];
      const denominator = dr * dr + di * di;
      const target = 2 * (i * n + column);
      inverse[target] = (solve[row] * dr + solve[row + 1] * di) / denominator;
      inverse[target + 1] = (solve[row + 1] * dr - solve[row] * di) / denominator;
      solve[row] = inverse[target];
      solve[row + 1] = inverse[target + 1];
    }
  }
}

export function derivativeFactors(spectrum, i, j) {
  const { molecule, metal } = spectrum;
  return [molecule[i] * molecule[j], molecule[i] * metal[j] + molecule[j] * metal[i]];
}

export function chooseHop(state, spectrum, bath, affinityRate, couplingRate, dt, random) {
  let bound = 0;
  if (Math.abs(affinityRate) + Math.abs(couplingRate) < 1e-14) return null;
  const { electrons: n, orbitals } = bath;
  const { occupancy, occupied, rates, hopProbabilities, adiabaticReal, adiabaticImaginary, inverse } = state;
  const { energies, molecule, metal, origins, deltas } = spectrum;
  occupancy.fill(0);
  for (const k of occupied) occupancy[k] = 1;
  for (let j = 0; j < orbitals; j++) {
    if (occupancy[j]) continue;
    for (let slot = 0; slot < n; slot++) {
      const i = occupied[slot];
      const derivative = affinityRate * molecule[i] * molecule[j]
        + couplingRate * (molecule[i] * metal[j] + molecule[j] * metal[i]);
      const gap = energies[j] - energies[i] || (origins[j] - origins[i]) + (deltas[j] - deltas[i]);
      const rate = gap === 0 ? 0 : derivative / gap;
      rates[j * n + slot] = rate;
      bound += rate * rate;
    }
  }
  if (bound < 1e-22) return null;
  const activeProbability = Math.min(1, factorOccupiedOverlap(state, n));
  const upperBound = 2 * dt * Math.sqrt(bound * (1 - activeProbability) / activeProbability);
  if (random >= upperBound) return null;
  inverseOccupiedOverlap(state, n);

  // A single row replacement gives det(S') / det(S) = newRow * inv(S)[:, slot].
  let total = 0;
  for (let j = 0; j < orbitals; j++) {
    if (occupancy[j]) continue;
    for (let slot = 0; slot < n; slot++) {
      let ratioReal = 0;
      for (let e = 0; e < n; e++) {
        const source = j * n + e;
        const entry = 2 * (e * n + slot);
        ratioReal += adiabaticReal[source] * inverse[entry] - adiabaticImaginary[source] * inverse[entry + 1];
      }
      const pos = j * n + slot;
      hopProbabilities[pos] = Math.max(0, 2 * ratioReal * rates[pos] * dt);
      total += hopProbabilities[pos];
    }
  }
  if (random >= total) return null;
  const normalization = Math.max(1, total);
  const threshold = random * normalization;
  let cumulative = 0;
  for (let j = 0; j < orbitals; j++) {
    if (occupancy[j]) continue;
    for (let slot = 0; slot < n; slot++) {
      const position = j * n + slot;
      const probability = hopProbabilities[position];
      const intervalStart = cumulative / normalization;
      cumulative += probability;
      if (cumulative > threshold) {
        const velocityCoupling = rates[position];
        return {
          slot, from: occupied[slot], to: j, probability, total, activeProbability,
          velocityCoupling, overlapRatio: probability / (2 * dt * velocityCoupling),
          random, intervalStart, intervalEnd: cumulative / normalization,
        };
      }
    }
  }
  return null;
}

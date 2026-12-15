import { HBAR } from './potential.js';

// H = [[q, V], [V, -q]], in eV. The lower eigenvector is (c, -s).
export function eigenbasis(q, coupling) {
  const energy = Math.hypot(q, coupling);
  const angle = energy === 0 ? 0 : Math.atan2(coupling, -q) / 2;
  return { c: Math.cos(angle), s: Math.sin(angle), energy };
}

// Components are [Re L, Im L, Re R, Im R]. H² = E² I gives an exact frozen-H step.
export function evolve(state, q, coupling, dt) {
  const energy = Math.hypot(q, coupling);
  if (!energy) return state.slice();
  const a = Math.cos(energy * dt / HBAR);
  const b = Math.sin(energy * dt / HBAR) / energy;
  const [x, y, u, v] = state;
  return [
    a * x + b * (q * y + coupling * v),
    a * y - b * (q * x + coupling * u),
    a * u + b * (coupling * y - q * v),
    a * v - b * (coupling * x - q * u),
  ];
}

export function project(state, { c, s }) {
  const [x, y, u, v] = state;
  return [c * x - s * u, c * y - s * v, s * x + c * u, s * y + c * v];
}

export function populations([x, y, u, v]) {
  return [x * x + y * y, u * u + v * v];
}

export function sweep(duration, coupling, maxStep = 0.02) {
  const initial = eigenbasis(-1, coupling);
  let state = [initial.c, 0, -initial.s, 0];
  const samples = 240;
  const substeps = Math.ceil(duration / (samples * maxStep));
  const dt = duration / (samples * substeps);
  const rows = [];
  for (let i = 0; i <= samples; i++) {
    const q = 2 * i / samples - 1;
    const [left, right] = populations(state);
    const [lower, upper] = populations(project(state, eigenbasis(q, coupling)));
    rows.push({ q, left, right, lower, upper });
    if (i === samples) break;
    for (let j = 0; j < substeps; j++) {
      const midpoint = q + 2 * (j + 0.5) / (samples * substeps);
      state = evolve(state, midpoint, coupling, dt);
    }
  }
  return rows;
}

export function projectedDOS(energies, weights, sigma, selected) {
  const min = energies[0] - 5 * sigma;
  const max = energies.at(-1) + 5 * sigma;
  const count = Math.ceil((max - min) / (sigma / 6));
  const step = (max - min) / count;
  const points = [];
  const component = [];
  let area = 0;
  for (let i = 0; i <= count; i++) {
    const x = min + i * step;
    let density = 0;
    for (let j = 0; j < energies.length; j++) {
      const z = (x - energies[j]) / sigma;
      const weight = weights[j] * Math.exp(-0.5 * z * z) / (Math.sqrt(2 * Math.PI) * sigma);
      density += weight;
      if (j === selected) component.push([x, weight]);
    }
    points.push([x, density]);
    area += density * step * (i === 0 || i === count ? 0.5 : 1);
  }
  return { points, component, area, domain: [min, max] };
}

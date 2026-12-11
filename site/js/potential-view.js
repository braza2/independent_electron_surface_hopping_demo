import { evaluatePotential, GOLD_SPACING, makePotentialWorkspace, makeSlab, MOLECULE_SITE, putMolecule } from './potential.js';
import { color, drawGapMap, drawPlot, makeLegend } from './plots.js';

const byId = id => document.getElementById(id);
const slab = makeSlab();
const x = new Float64Array(slab.coordinates.length + 6);
x.set(slab.coordinates, 6);
const work = makePotentialWorkspace(x.length);
const site = { hollow: MOLECULE_SITE, top: [3 * GOLD_SPACING, 0], bridge: [3.5 * GOLD_SPACING, 0] };
const axis = { 'n-down': [0, 0, 1], 'o-down': [0, 0, -1], parallel: [1, 0, 0] };
const fields = {
  diabats: [
    { label: 'Neutral U₀', color: color.blue, value: p => p.neutral },
    { label: 'Anion U₁', color: color.red, value: p => p.ion },
  ],
  neutral: [
    { label: 'Au–N repulsion', color: color.orange, value: p => p.terms[0] },
    { label: 'Au–O repulsion', color: color.teal, value: p => p.terms[1] },
    { label: 'N–O bond', color: color.blue, value: p => p.terms[2] },
  ],
  anion: [
    { label: 'Image attraction', color: color.purple, value: p => p.terms[5] },
    { label: 'Au–N', color: color.orange, value: p => p.terms[3] },
    { label: 'Au–O repulsion', color: color.teal, value: p => p.terms[1] },
    { label: 'N–O bond', color: color.blue, value: p => p.terms[4] },
    { label: 'Charge-transfer offset', color: color.grey, dashed: true, value: p => p.terms[6] },
  ],
  inputs: [
    { label: 'Bare NO level U₁ − U₀', color: color.red, value: p => p.affinity },
    { label: 'Coupling magnitude |V|', color: color.orange, value: p => Math.abs(p.coupling) },
  ],
};

function atGeometry(height, bond, position, orientation) {
  putMolecule(x, [...position, height], orientation, bond);
  return evaluatePotential(x, slab.box, [], work);
}

function interpolateCrossing(a, b) {
  const fraction = a[2] / (a[2] - b[2]);
  return [a[0] + fraction * (b[0] - a[0]), a[1] + fraction * (b[1] - a[1])];
}

function computeMap(position, orientation) {
  const width = 64;
  const height = 72;
  const xDomain = [1, 2.2];
  const yDomain = [1.5, 6.5];
  const dx = (xDomain[1] - xDomain[0]) / (width - 1);
  const dy = (yDomain[1] - yDomain[0]) / (height - 1);
  const values = Array.from({ length: width }, (_, i) =>
    Array.from({ length: height }, (_, j) => atGeometry(yDomain[0] + j * dy, xDomain[0] + i * dx, position, orientation).affinity));
  const crossings = [];
  for (let i = 0; i < width - 1; i++) {
    for (let j = 0; j < height - 1; j++) {
      const a = xDomain[0] + i * dx;
      const b = yDomain[0] + j * dy;
      const corners = [
        [a, b, values[i][j]], [a + dx, b, values[i + 1][j]],
        [a + dx, b + dy, values[i + 1][j + 1]], [a, b + dy, values[i][j + 1]],
      ];
      const hits = [];
      for (let k = 0; k < corners.length; k++) {
        const from = corners[k];
        const to = corners[(k + 1) % corners.length];
        if ((from[2] < 0) !== (to[2] < 0)) hits.push(interpolateCrossing(from, to));
      }
      for (let k = 0; k + 1 < hits.length; k += 2) crossings.push([hits[k], hits[k + 1]]);
    }
  }
  return { width, height, xDomain, yDomain, dx, dy, values, crossings };
}

function lineCurves(position, orientation, bond, mode) {
  const selectedFields = fields[mode];
  const series = selectedFields.map(field => ({ ...field, points: [] }));
  for (let i = 0; i <= 160; i++) {
    const height = 2 + i * 0.0375;
    const p = atGeometry(height, bond, position, orientation);
    for (const curve of series) curve.points.push([height, curve.value(p)]);
  }
  const energies = series.flatMap(curve => curve.points.map(point => point[1]));
  // Keep the low-energy features visible for strongly repulsive orientations.
  const max = Math.min(20, Math.max(mode === 'diabats' ? 8 : 5, Math.ceil(Math.max(...energies) + 0.4)));
  const min = Math.min(0, Math.floor(Math.min(...energies)));
  return { series, yDomain: [min, max], clipped: Math.max(...energies) > max };
}

export function connectPotentialView(getReplay) {
  const canvas = byId('pes-chart');
  const legend = byId('pes-legend');
  const controls = [...document.querySelectorAll('[data-pes]')];
  const bondInput = byId('pes-bond');
  const orientationInput = byId('pes-orientation');
  const siteInput = byId('pes-site');
  const termsInput = byId('pes-terms');
  const overlay = byId('pes-overlay');
  const pointOutput = byId('pes-point');
  let mode = 'diabats';
  let lastDataKey;
  let data;
  let space;
  let replayPath;
  let replayTrajectory;

  function draw() {
    if (!data) return;
    const { frame, trajectory } = getReplay();
    if (mode === 'map') {
      if (trajectory !== replayTrajectory) {
        replayPath = trajectory?.frames.map(f => [f.bond, f.height]);
        replayTrajectory = trajectory;
      }
      space = drawGapMap(canvas, data, overlay.checked ? replayPath : null, frame);
    } else {
      space = drawPlot(canvas, {
        ...data, xDomain: [2, 8], xLabel: 'NO center-of-mass height (Å)', yLabel: 'Energy (eV)',
        cursor: frame?.height, band: mode === 'inputs' ? [-3.5, 3.5] : null,
      });
    }
  }

  function update() {
    const bond = bondInput.valueAsNumber;
    const selected = mode === 'terms' ? termsInput.value : mode;
    const key = [selected, siteInput.value, orientationInput.value, mode === 'map' ? '' : bond].join('/');
    const position = site[siteInput.value];
    const orientation = axis[orientationInput.value];
    byId('pes-bond-value').textContent = bond.toFixed(2) + ' Å';
    byId('pes-bond-label').hidden = mode === 'map';
    byId('pes-overlay-label').hidden = mode !== 'map';
    byId('pes-terms-label').hidden = mode !== 'terms';
    if (lastDataKey !== key) {
      lastDataKey = key;
      data = mode === 'map' ? computeMap(position, orientation) : lineCurves(position, orientation, bond, selected);
    }
    if (mode === 'map') {
      makeLegend(legend, [
        { label: 'Anion lower → neutral lower', gradient: true },
        { label: 'U₀ = U₁', color: color.dark },
        ...(overlay.checked ? [{ label: 'Projected trajectory', color: color.grey, dashed: true }] : []),
      ]);
      canvas.setAttribute('aria-label', 'Two-dimensional energy gap with the zero-gap crossing seam');
      byId('pes-caption').textContent = overlay.checked
        ? 'The replay is projected onto a fixed slab, site, and orientation.'
        : 'Colors show the energy gap U₁ − U₀ on the selected fixed geometry.';
    } else {
      makeLegend(legend, data.series);
      canvas.setAttribute('aria-label', controls.find(button => button.dataset.pes === mode).textContent + ' versus center-of-mass height');
      const label = mode === 'inputs' ? 'The shaded band spans the bare Au levels. Zero energy is the Fermi reference.'
        : 'The dashed cursor marks the replay height on this fixed-geometry cut.';
      byId('pes-caption').textContent = data.clipped ? label + ' Some repulsive energies exceed the plot range.' : label;
    }
    pointOutput.textContent = '';
    draw();
  }

  for (const button of controls) button.addEventListener('click', () => {
    mode = button.dataset.pes;
    for (const item of controls) item.setAttribute('aria-pressed', String(item === button));
    update();
  });
  bondInput.addEventListener('input', update);
  for (const field of [orientationInput, siteInput, termsInput, overlay]) field.addEventListener('change', update);
  canvas.addEventListener('pointerdown', event => {
    if (!space) return;
    const bounds = canvas.getBoundingClientRect();
    const xPixel = event.clientX - bounds.left;
    const yPixel = event.clientY - bounds.top;
    if (xPixel < space.left || xPixel > space.right || yPixel < space.top || yPixel > space.bottom) return;
    const height = mode === 'map' ? space.fromY(yPixel) : space.fromX(xPixel);
    const bond = mode === 'map' ? space.fromX(xPixel) : bondInput.valueAsNumber;
    const p = atGeometry(height, bond, site[siteInput.value], axis[orientationInput.value]);
    pointOutput.textContent = 'Height ' + height.toFixed(2) + ' Å · bond ' + bond.toFixed(2)
      + ' Å · U₀ ' + p.neutral.toFixed(2) + ' eV · U₁ ' + p.ion.toFixed(2)
      + ' eV · |V| ' + Math.abs(p.coupling).toFixed(2) + ' eV';
  });
  update();
  return draw;
}

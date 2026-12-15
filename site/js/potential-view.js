import { evaluatePotential, GOLD_SPACING, makePotentialWorkspace, makeSlab, MOLECULE_SITE, putMolecule } from './potential.js';
import { color, drawGapMap, drawPlot, makeLegend } from './plots.js';
import { diagonalize, makeBath, makeSpectrum } from './electronic.js';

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

function atGeometry(height, bond, position, orientation, scale = 1) {
  putMolecule(x, [...position, height], orientation, bond);
  return evaluatePotential(x, slab.box, [], work, scale);
}

function interpolateCrossing(a, b) {
  const fraction = a[2] / (a[2] - b[2]);
  return [a[0] + fraction * (b[0] - a[0]), a[1] + fraction * (b[1] - a[1])];
}

export function computeMap(position, orientation, field, metalLevels, scale) {
  const bath = makeBath(metalLevels);
  const spectrum = makeSpectrum(bath);
  const reference = bath.energies.slice(0, bath.electrons).reduce((a, b) => a + b, 0);
  const width = 64;
  const height = 72;
  const xDomain = [1, 2.2];
  const yDomain = [1.5, 6.5];
  const dx = (xDomain[1] - xDomain[0]) / (width - 1);
  const dy = (yDomain[1] - yDomain[0]) / (height - 1);
  const values = Array.from({ length: width }, () => new Float64Array(height));
  const gap = Array.from({ length: width }, () => new Float64Array(height));
  for (let i = 0; i < width; i++) {
    for (let j = 0; j < height; j++) {
      const p = atGeometry(yDomain[0] + j * dy, xDomain[0] + i * dx, position, orientation, scale);
      gap[i][j] = p.affinity;
      if (field === 'ground') {
        diagonalize(p.affinity, p.coupling, bath, spectrum);
        let energy = p.neutral - reference;
        for (let k = 0; k < bath.electrons; k++) energy += spectrum.energies[k];
        values[i][j] = energy;
      } else if (field === 'gap') values[i][j] = p.affinity;
      else if (field === 'coupling') values[i][j] = Math.abs(p.coupling);
      else values[i][j] = p[field];
    }
  }
  const crossings = [];
  for (let i = 0; i < width - 1; i++) {
    for (let j = 0; j < height - 1; j++) {
      const a = xDomain[0] + i * dx;
      const b = yDomain[0] + j * dy;
      const corners = [
        [a, b, gap[i][j]], [a + dx, b, gap[i + 1][j]],
        [a + dx, b + dy, gap[i + 1][j + 1]], [a, b + dy, gap[i][j + 1]],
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
  return { width, height, xDomain, yDomain, dx, dy, values, crossings, field };
}

function lineCurves(position, orientation, bond, mode, scale) {
  const selectedFields = fields[mode];
  const series = selectedFields.map(field => ({ ...field, points: [] }));
  for (let i = 0; i <= 160; i++) {
    const height = 2 + i * 0.0375;
    const p = atGeometry(height, bond, position, orientation, scale);
    for (const curve of series) curve.points.push([height, curve.value(p)]);
  }
  const energies = series.flatMap(curve => curve.points.map(point => point[1]));
  // Keep the low-energy features visible for strongly repulsive orientations.
  const max = Math.min(20, Math.max(mode === 'diabats' ? 8 : 5, Math.ceil(Math.max(...energies) + 0.4)));
  const min = Math.min(0, Math.floor(Math.min(...energies)));
  return { series, yDomain: [min, max], clipped: Math.max(...energies) > max };
}

export function connectPotentialView(getReplay, seek) {
  const canvas = byId('pes-chart');
  const legend = byId('pes-legend');
  const controls = [...document.querySelectorAll('[data-pes]')];
  const bondInput = byId('pes-bond');
  const orientationInput = byId('pes-orientation');
  const siteInput = byId('pes-site');
  const termsInput = byId('pes-terms');
  const overlay = byId('pes-overlay');
  const mapField = byId('map-type');
  const forces = byId('map-force');
  const scrub = byId('map-time');
  scrub.oninput = () => seek(scrub.valueAsNumber);
  let probe;
  const cache = new Map();
  let pending;
  let model;
  const pointOutput = byId('pes-point');
  let mode = 'diabats';
  let lastDataKey;
  let data;
  let space;
  let replayPath;
  let replayTrajectory;

  function draw() {
    const { frame, trajectory, time } = getReplay();
    const settings = trajectory?.settings;
    if (model !== settings) {
      model = settings;
      update();
      return;
    }
    if (!data) return;
    if (mode === 'map') {
      if (frame && trajectory) {
        scrub.max = trajectory.summary.duration;
        scrub.value = time;
        byId('map-time-value').textContent = frame.time.toFixed(1) + ' fs · r ' + frame.bond.toFixed(2) + ' Å · z ' + frame.height.toFixed(2) + ' Å';
      }
      if (trajectory !== replayTrajectory) {
        const events = new Map(trajectory?.events.map(e => [e.time, e.kind]));
        replayPath = trajectory?.frames.map(f => ({ bond: f.bond, height: f.height, kind: events.get(f.time), time: f.time }));
        replayTrajectory = trajectory;
      }
      space = drawGapMap(canvas, data, overlay.checked ? replayPath : null, frame, forces.checked);
      if (probe) {
        const [i, j] = probe;
        const r = data.xDomain[0] + i * data.dx;
        const z = data.yDomain[0] + j * data.dy;
        space.ctx.strokeStyle = color.ink;
        space.ctx.lineWidth = 2;
        space.ctx.strokeRect(space.x(r) - 5, space.y(z) - 5, 10, 10);
      }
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
    const grid = model?.metalLevels ?? 40;
    const scale = model?.couplingScale ?? 1;
    const key = [selected, siteInput.value, orientationInput.value, mode === 'map' ? mapField.value : bond, grid, scale].join('/');
    const position = site[siteInput.value];
    const orientation = axis[orientationInput.value];
    byId('pes-bond-value').textContent = bond.toFixed(2) + ' Å';
    byId('pes-bond-label').hidden = mode === 'map';
    byId('pes-overlay-label').hidden = mode !== 'map';
    byId('map-time-label').hidden = mode !== 'map' || !overlay.checked || !model;
    canvas.tabIndex = mode === 'map' ? 0 : -1;
    byId('pes-terms-label').hidden = mode !== 'terms';
    byId('map-type-label').hidden = byId('map-force-label').hidden = mode !== 'map';
    if (lastDataKey !== key) {
      pending?.terminate();
      lastDataKey = key;
      data = mode === 'map' ? cache.get(key) : lineCurves(position, orientation, bond, selected, scale);
      if (!data) {
        space = null;
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        const task = new Worker(new URL('./map-worker.js', import.meta.url), { type: 'module' });
        pending = task;
        task.onmessage = event => {
          task.terminate();
          if (key !== lastDataKey || pending !== task) return;
          data = event.data;
          if (cache.size >= 12) cache.delete(cache.keys().next().value);
          cache.set(key, data);
          update();
        };
        task.onerror = () => {
          if (key !== lastDataKey) return;
          lastDataKey = null;
          byId('pes-caption').textContent = 'Grid computation failed. Select the map to retry.';
        };
        task.postMessage([position, orientation, mapField.value, grid, scale]);
      }
    }
    if (mode === 'map') {
      makeLegend(legend, [
        { label: '−4 to +4 eV · saturated outside range', gradient: true },
        { label: 'U₀ = U₁', color: color.dark },
        ...(overlay.checked ? [{ label: 'Projected trajectory · ● hop · × frustrated', color: color.grey, dashed: true }] : []),
      ]);
      const label = mapField.selectedOptions[0].textContent;
      canvas.setAttribute('aria-label', label + ' with the zero-gap crossing seam');
      byId('pes-caption').textContent = data ? label + ' · fixed slab, site and orientation. '
        + (mapField.value === 'ground' ? grid + ' metal levels · filled bare band reference. ' : '')
        + (forces.checked ? 'Arrows show normalized downhill directions in (r, z). ' : '')
        + 'Select a point or use the arrow keys for the nearest grid value.' : 'Computing ' + label + '…';
    } else {
      makeLegend(legend, data.series);
      canvas.setAttribute('aria-label', controls.find(button => button.dataset.pes === mode).textContent + ' versus center-of-mass height');
      const label = mode === 'inputs' ? 'The shaded band spans the bare Au levels. Zero energy is the Fermi reference.'
        : 'The dashed cursor marks the replay height on this fixed-geometry cut.';
      byId('pes-caption').textContent = data.clipped ? label + ' Some repulsive energies exceed the plot range.' : label;
    }
    pointOutput.textContent = '';
    probe = null;
    draw();
  }

  for (const button of controls) button.addEventListener('click', () => {
    mode = button.dataset.pes;
    for (const item of controls) item.setAttribute('aria-pressed', String(item === button));
    update();
  });
  bondInput.addEventListener('input', update);
  for (const field of [orientationInput, siteInput, termsInput, overlay, mapField, forces]) field.addEventListener('change', update);
  function inspect(i, j) {
    i = Math.max(0, Math.min(data.width - 1, i));
    j = Math.max(0, Math.min(data.height - 1, j));
    probe = [i, j];
    pointOutput.textContent = 'r ' + (data.xDomain[0] + i * data.dx).toFixed(3) + ' Å · z '
      + (data.yDomain[0] + j * data.dy).toFixed(3) + ' Å · ' + mapField.selectedOptions[0].textContent
      + ' = ' + data.values[i][j].toFixed(3) + ' eV';
    draw();
  }
  canvas.addEventListener('keydown', event => {
    if (!space || mode !== 'map' || !event.key.startsWith('Arrow')) return;
    event.preventDefault();
    const [i, j] = probe ?? [Math.floor(data.width / 2), Math.floor(data.height / 2)];
    inspect(i + (event.key === 'ArrowRight') - (event.key === 'ArrowLeft'),
      j + (event.key === 'ArrowUp') - (event.key === 'ArrowDown'));
  });
  canvas.addEventListener('pointerdown', event => {
    if (!space) return;
    const bounds = canvas.getBoundingClientRect();
    const xPixel = event.clientX - bounds.left;
    const yPixel = event.clientY - bounds.top;
    if (xPixel < space.left || xPixel > space.right || yPixel < space.top || yPixel > space.bottom) return;
    const height = mode === 'map' ? space.fromY(yPixel) : space.fromX(xPixel);
    const bond = mode === 'map' ? space.fromX(xPixel) : bondInput.valueAsNumber;
    if (mode === 'map') {
      const i = Math.round((bond - data.xDomain[0]) / data.dx);
      const j = Math.round((height - data.yDomain[0]) / data.dy);
      inspect(i, j);
      return;
    }
    const p = atGeometry(height, bond, site[siteInput.value], axis[orientationInput.value], model?.couplingScale ?? 1);
    pointOutput.textContent = 'Height ' + height.toFixed(2) + ' Å · bond ' + bond.toFixed(2)
      + ' Å · U₀ ' + p.neutral.toFixed(2) + ' eV · U₁ ' + p.ion.toFixed(2)
      + ' eV · |V| ' + Math.abs(p.coupling).toFixed(2) + ' eV';
  });
  update();
  return draw;
}

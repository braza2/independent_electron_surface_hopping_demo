import { diagonalize, makeBath, makeSpectrum } from './electronic.js';
import { HBAR } from './potential.js';
import { drawSpectrum } from './plots.js';
import { MD_STEP_FS } from './simulation.js';
import { connectMatrix } from './matrix.js';

const byId = id => document.getElementById(id);
const replace = (id, value) => { byId(id).textContent = value; };
const fixed = (value, digits = 3) => Number.isFinite(value)
  ? (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toFixed(digits).replace('-', '−')
  : '—';
const energy = (value, digits) => Number.isFinite(value) ? fixed(value, digits) + ' eV' : '—';
const small = value => Number.isFinite(value) ? value.toPrecision(4).replace('-', '−') : '—';
const formatSignedEnergy = value => (value > 0.00005 ? '+' : '') + energy(value, 4);

function option(value, label) {
  const entry = document.createElement('option');
  entry.value = value;
  entry.textContent = label;
  return entry;
}

function isAttempt(event) {
  return event && (event.kind === 'hop' || event.kind === 'frustrated');
}

export function connectEquations({ getState, seek, jump }) {
  const buttons = [...document.querySelectorAll('[data-equation]')];
  const timeControl = byId('equation-time');
  const couplingControl = byId('equation-coupling');
  const sideControl = byId('equation-surface-side');
  const orbitalControl = byId('equation-orbital');
  const phaseControl = byId('equation-phase');
  const eventControl = byId('equation-event');
  const hamiltonianCanvas = byId('equation-spectrum');
  const matrix = byId('matrix-lab');
  const drawMatrix = connectMatrix(draw);
  let mode = 'hamiltonian';
  let loadedTrajectory;
  let bath;
  let spectrum;
  let lastFrame;
  let lastScale;
  let calculatedSpectrum;
  let previousEvent;
  let surfaceList;

  function prepareTrajectory(trajectory) {
    loadedTrajectory = trajectory;
    bath = makeBath(trajectory.settings.metalLevels);
    spectrum = makeSpectrum(bath);
    lastFrame = null;
    previousEvent = null;
    orbitalControl.replaceChildren(...Array.from({ length: bath.orbitals }, (_, i) => option(i, 'Level ' + (i + 1))));
    orbitalControl.value = bath.electrons - 1;
    orbitalControl.disabled = false;
    const attempts = trajectory.events.flatMap((event, index) => isAttempt(event)
      ? [option(index, event.time.toFixed(1) + ' fs · ' + (event.from + 1) + ' → ' + (event.to + 1) + ' · '
        + (event.kind === 'hop' ? 'accepted' : 'frustrated'))] : []);
    const placeholder = option('', attempts.length ? 'Choose a hop attempt' : 'No hop attempts');
    placeholder.disabled = true;
    eventControl.replaceChildren(placeholder, ...attempts);
    eventControl.disabled = attempts.length === 0;
    timeControl.max = trajectory.summary.duration;
    timeControl.disabled = false;
  }

  function renderHamiltonian(trajectory, frame, energyDomain) {
    const grid = matrix.open && Number(byId('matrix-grid').value) || trajectory.settings.metalLevels;
    if (bath.energies.length !== grid) {
      bath = makeBath(grid);
      spectrum = makeSpectrum(bath);
      lastFrame = null;
    }
    const scale = couplingControl.valueAsNumber / 100;
    const affinity = frame.u1 - frame.u0;
    const strength = scale * frame.coupling;
    replace('equation-coupling-value', fixed(100 * scale, 0) + '%');
    if (frame !== lastFrame || scale !== lastScale) {
      lastFrame = frame;
      lastScale = scale;
      const { energies, molecule } = diagonalize(affinity, strength, bath, spectrum);
      calculatedSpectrum = { ...frame, levels: Array.from(energies), character: Array.from(molecule, value => value ** 2) };
      const firstEmpty = bath.electrons;
      replace('eq-h-aa', fixed(affinity));
      for (const [label, index] of [['low', firstEmpty - 1], ['high', firstEmpty]]) {
        const coupling = fixed(strength * bath.weights[index], 4);
        replace('eq-h-ak-' + label, coupling);
        replace('eq-h-ka-' + label, coupling);
        replace('eq-h-kk-' + label, fixed(bath.energies[index], 4));
      }
    }
    const selected = matrix.open ? drawMatrix(bath, spectrum, calculatedSpectrum, strength) : null;
    drawSpectrum(hamiltonianCanvas, { metal: bath.energies }, calculatedSpectrum, energyDomain, 'character', selected);
    hamiltonianCanvas.setAttribute('aria-label', 'Bare and adiabatic orbital energies at ' + fixed(frame.time, 1)
      + ' femtoseconds with coupling at ' + fixed(100 * scale, 0) + ' percent');
  }

  function renderSurface(frame, event) {
    const accepted = event?.kind === 'hop';
    const useBefore = accepted && sideControl.value === 'before';
    const gap = useBefore ? event.gap : 0;
    const kineticChange = useBefore ? event.deltaKinetic : 0;
    sideControl.disabled = !accepted;
    if (!accepted) sideControl.value = 'after';
    replace('eq-surface-neutral', energy(frame.u0));
    replace('eq-surface-orbitals', energy(frame.occupiedEnergy - gap, 4));
    replace('eq-surface-active', energy(frame.activeEnergy - gap, 4));
    replace('eq-surface-kinetic', energy(frame.kinetic - kineticChange, 4));
    replace('eq-surface-total', energy(frame.total, 4));
    replace('eq-surface-force', fixed(useBefore ? event.forceBefore : frame.forceZ, 4) + ' eV/Å');
    const occupied = frame.active.flatMap((flag, i) => {
      const included = useBefore && (i === event.from || i === event.to) ? i === event.from : flag;
      return included ? [i] : [];
    });
    const key = occupied.join(',') + '/' + (event?.time ?? '');
    if (surfaceList !== key) {
      surfaceList = key;
      byId('eq-surface-states').replaceChildren(...occupied.map(index => {
        const chip = document.createElement('span');
        chip.textContent = index + 1;
        if (index === event?.from || index === event?.to) chip.className = 'changed-state';
        return chip;
      }));
    }
  }

  function renderWave(trajectory, frame) {
    const index = Number(orbitalControl.value);
    const elapsed = phaseControl.valueAsNumber;
    const eigenvalue = frame.levels[index];
    const shift = -eigenvalue * elapsed / HBAR;
    replace('equation-phase-value', fixed(elapsed, 3) + ' fs');
    replace('eq-wave-energy', energy(eigenvalue, 4));
    replace('eq-wave-phase', fixed(shift, 4) + ' rad');
    replace('eq-wave-quantum', fixed(frame.population[index], 4));
    replace('eq-wave-active', String(frame.active[index]));
    replace('eq-wave-total', 'Population summed over all orbitals: ' + fixed(frame.populationSum, 4)
      + ' of ' + bath.electrons + ' electrons.'
      + (trajectory.settings.dynamics === 'adiabatic' ? ' This replay uses the instantaneous ground state.' : ''));
    byId('equation-phase-arrow').style.transform = 'rotate(' + (-shift) + 'rad)';
    byId('equation-phasor').setAttribute('aria-label', 'Unit phase factor with real part ' + fixed(Math.cos(shift), 3)
      + ' and imaginary part ' + fixed(Math.sin(shift), 3));
  }

  function renderHop(frame, event) {
    const visible = isAttempt(event);
    byId('eq-probability-visual').hidden = !visible;
    byId('eq-hop-occupations').hidden = !visible;
    byId('eq-momentum-visual').hidden = !visible || event.gap <= 0;
    if (!visible) {
      replace('equation-event-state', eventControl.disabled
        ? 'This trajectory has no recorded attempts. The Direct scattering example has accepted hops and Multiple bounces includes frustrated hops.'
        : 'Choose a recorded hop attempt to inspect the two decisions.');
      for (const key of ['overlap', 'ratio', 'coupling', 'probability', 'directional', 'gap', 'delta-surface', 'delta-kinetic']) {
        replace('eq-hop-' + key, '—');
      }
      return;
    }
    const accepted = event.kind === 'hop';
    const reason = !accepted ? 'directional kinetic energy falls short of the gap'
      : event.gap > 0 ? 'directional kinetic energy covers the uphill gap' : 'the downhill hop releases energy';
    replace('equation-event-state', (accepted ? 'Accepted' : 'Frustrated') + ' at '
      + fixed(event.time, 1) + ' fs · ' + reason + '.');
    replace('eq-hop-overlap', small(event.activeProbability));
    replace('eq-hop-ratio', small(event.overlapRatio));
    replace('eq-hop-coupling', small(event.velocityCoupling) + ' fs⁻¹');
    replace('eq-hop-probability', small(event.probability));

    const allCandidates = Math.min(1, event.totalProbability);
    const start = 100 * event.intervalStart / allCandidates;
    const end = 100 * event.intervalEnd / allCandidates;
    const point = 100 * event.random / allCandidates;
    const band = byId('eq-probability-band');
    band.style.left = start + '%';
    band.style.width = (end - start) + '%';
    byId('eq-probability-draw').style.left = point + '%';
    replace('eq-probability-label', 'Draw ' + small(event.random) + ' fell in [' + small(event.intervalStart) + ', '
      + small(event.intervalEnd) + '). The strip shows only the attempt region, from 0 to ' + small(allCandidates) + '.');
    replace('eq-hop-directional', energy(event.directionalKinetic, 4));
    replace('eq-hop-gap', formatSignedEnergy(event.gap));
    replace('eq-hop-delta-surface', formatSignedEnergy(accepted ? event.gap : 0));
    replace('eq-hop-delta-kinetic', formatSignedEnergy(event.deltaKinetic));
    if (event.gap > 0) {
      const max = 1.05 * Math.max(event.directionalKinetic, event.gap);
      for (const [id, value] of [['eq-direction-meter', event.directionalKinetic], ['eq-gap-meter', event.gap]]) {
        byId(id).max = max;
        byId(id).value = value;
      }
    }
    for (const [key, index] of [['from', event.from], ['to', event.to]]) {
      replace('eq-hop-' + key + '-label', 'Level ' + (index + 1));
      replace('eq-hop-' + key + '-after', String(frame.active[index]));
      replace('eq-hop-' + key + '-quantum', fixed(frame.population[index], 4));
    }
  }

  function draw() {
    const { frame, trajectory, energyDomain, time, eventIndex } = getState();
    if (!trajectory || !frame) return;
    if (loadedTrajectory !== trajectory) prepareTrajectory(trajectory);
    timeControl.value = time;
    const sample = Math.abs(time - frame.time) >= 0.1 ? ' · sampled ' + fixed(frame.time, 1) + ' fs' : '';
    replace('equation-time-value', fixed(time, 1) + ' fs' + sample);
    const exactIndex = eventIndex ?? trajectory.events.findIndex(event => Math.abs(event.time - time) < 1e-8 && isAttempt(event));
    const event = isAttempt(trajectory.events[exactIndex]) ? trajectory.events[exactIndex] : null;
    if (event !== previousEvent) {
      previousEvent = event;
      eventControl.value = event ? exactIndex : '';
      if (event) orbitalControl.value = event.to;
    }
    if (mode === 'hamiltonian') renderHamiltonian(trajectory, frame, energyDomain);
    else if (mode === 'surface') renderSurface(frame, event);
    else if (mode === 'wave') renderWave(trajectory, frame);
    else renderHop(frame, event);
  }

  function selectPanel(name) {
    mode = name;
    matrix.hidden = mode !== 'hamiltonian';
    if (matrix.hidden && loadedTrajectory && bath.energies.length !== loadedTrajectory.settings.metalLevels) {
      bath = makeBath(loadedTrajectory.settings.metalLevels);
      spectrum = makeSpectrum(bath);
      lastFrame = null;
    }
    for (const button of buttons) {
      const selected = button.dataset.equation === mode;
      button.setAttribute('aria-pressed', String(selected));
      byId(button.getAttribute('aria-controls')).hidden = !selected;
    }
    draw();
  }

  for (const button of buttons) button.addEventListener('click', () => selectPanel(button.dataset.equation));
  timeControl.addEventListener('input', () => seek(timeControl.valueAsNumber));
  couplingControl.addEventListener('input', draw);
  sideControl.addEventListener('change', draw);
  orbitalControl.addEventListener('change', draw);
  phaseControl.addEventListener('input', draw);
  eventControl.addEventListener('change', () => {
    if (eventControl.value !== '') jump(Number(eventControl.value));
  });
  byId('inspect-hop').addEventListener('click', () => {
    const { trajectory, eventIndex } = getState();
    const index = isAttempt(trajectory?.events[eventIndex]) ? eventIndex : trajectory?.events.findIndex(isAttempt);
    selectPanel('hop');
    if (index >= 0) jump(index);
  });
  return draw;
}

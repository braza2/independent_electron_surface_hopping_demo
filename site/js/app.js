import { DEFAULT_SETTINGS, normalizeSettings } from './simulation.js';
import { color, drawEnsemble, drawPlot, drawScene, drawSpectrum, makeLegend, spectrumEnergyDomain } from './plots.js';
import { connectPotentialView } from './potential-view.js';
import { connectEquations } from './equations.js';
import { connectPreview, connectReplay } from './replay.js';
import { connectTheory } from './theory.js';
import { connectComparison } from './comparison.js';

const byId = id => document.getElementById(id);
const scene = byId('scene');
const spectrum = byId('spectrum');
const trace = byId('trace');
const timeline = byId('timeline');
const play = byId('play');
const form = byId('run-form');
const example = byId('example');
const orbital = byId('orbital-select');
const eventSelect = byId('event-select');
const runStatus = byId('run-status');
const ensembleStatus = byId('ensemble-status');
const benchmarkCanvas = byId('benchmark-chart');
const ensembleCanvas = byId('ensemble-chart');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const exampleSettings = {
  direct: {},
  multibounce: { incidentEnergy: 0.95, orientation: 'n-down' },
  adiabatic: { dynamics: 'adiabatic' },
};

const traces = {
  energy: {
    label: 'Energy (eV)', description: 'Vibration uses the gas-phase bond potential. Electronic excitation is measured above the instantaneous ground state.',
    curves: [
      ['vibration', 'Vibration', color.blue], ['translation', 'Translation', color.teal],
      ['excitation', 'Electronic excitation', color.orange], ['lattice', 'Gold lattice', color.purple],
      ['rotation', 'Rotation', color.grey],
    ],
  },
  geometry: {
    label: 'Distance (Å)', description: 'Height is measured from the equilibrium surface plane.',
    curves: [['height', 'NO height', color.teal], ['bond', 'N–O bond', color.blue]],
  },
  charge: {
    label: 'Population', description: 'Occupation of the bare NO affinity orbital.',
    curves: [['charge', 'NO affinity population', color.orange]],
  },
};

let trajectory;
let frame;
let frameIndex = -1;
let selectedTime = 0;
let currentEvent = null;
let previousEventsKey = '';
let acceptedEvents = [];
let occupation = 'active';
let traceMode = 'energy';
let traceConfig;
let traceSpace;
let spectrumSpace;
let energyDomain;
let animation = null;
let lastTick = 0;
let worker = null;
let workerCount = 0;
let pendingExample = 0;
let benchmark;
let benchmarkSpace;
let benchmarkSeries;
let ensemble = [];

function option(value, label) {
  const choice = document.createElement('option');
  choice.value = value;
  choice.textContent = label;
  return choice;
}

function fetchData(name) {
  return fetch(new URL('../data/' + name, import.meta.url)).then(response => {
    if (!response.ok) throw new Error('Could not load ' + name + '.');
    return response;
  });
}

function settingsFromForm() {
  const raw = Object.fromEntries(new FormData(form));
  for (const key of ['incidentEnergy', 'initialVibration', 'seed', 'metalLevels', 'couplingScale']) raw[key] = Number(raw[key]);
  return normalizeSettings(raw);
}

function setForm(settings) {
  for (const [key, value] of Object.entries(settings)) {
    const field = form.elements.namedItem(key);
    if (field) field.value = value;
  }
}

function setSegment(buttons, selected) {
  for (const button of buttons) button.setAttribute('aria-pressed', String(button === selected));
}

function upperBound(rows, time) {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (rows[middle].time <= time + 1e-8) low = middle + 1;
    else high = middle;
  }
  return low;
}

function eventLabel(event) {
  if (event.kind === 'bounce') return 'Bounce · ' + event.height.toFixed(2) + ' Å';
  return (event.kind === 'hop' ? 'Hop' : 'Frustrated') + ' · ' + (event.from + 1) + ' → ' + (event.to + 1);
}

function eventTime(event) {
  return event.time.toFixed(1) + ' fs';
}

function buildEventList() {
  if (!trajectory) return;
  const events = trajectory.events;
  const list = byId('event-list');
  const center = upperBound(events, selectedTime);
  const start = Math.min(Math.max(0, center - 2), Math.max(0, events.length - 5));
  const key = [start, currentEvent].join('/');
  if (key === previousEventsKey) return;
  previousEventsKey = key;
  if (!events.length) {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = 'No hops or bounces in this replay.';
    item.append(label);
    list.replaceChildren(item);
    return;
  }
  const focused = list.contains(document.activeElement);
  const focusedIndex = document.activeElement?.dataset.eventIndex;
  list.replaceChildren(...events.slice(start, start + 5).map((event, index) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const time = document.createElement('span');
    button.type = 'button';
    button.dataset.eventIndex = String(start + index);
    button.setAttribute('aria-current', String(start + index === currentEvent));
    time.textContent = eventTime(event);
    button.append(eventLabel(event), time);
    item.append(button);
    return item;
  }));
  if (focused && focusedIndex) list.querySelector('[data-event-index="' + focusedIndex + '"]')?.focus();
}

function jumpToEvent(index, guided = false) {
  if (!trajectory || !Number.isInteger(index) || !trajectory.events[index]) return;
  if (!guided) stopGuide();
  pause();
  currentEvent = index;
  eventSelect.value = index;
  const event = trajectory.events[index];
  if (event.to !== undefined) orbital.value = event.to;
  setTime(event.time);
}

function summarizeAttempts(events) {
  const groups = [];
  let start = 0;
  let group;
  for (const [index, event] of events.entries()) {
    if (event.kind === 'bounce') {
      start = event.time;
      group = null;
      continue;
    }
    if (!group) {
      group = { start, index, accepted: 0, frustrated: 0 };
      groups.push(group);
    }
    group[event.kind === 'hop' ? 'accepted' : 'frustrated']++;
  }
  byId('clusters').hidden = events.length <= 5 || !groups.length;
  byId('clusters').open = false;
  byId('cluster-list').replaceChildren(...groups.map(group => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = 'From ' + group.start.toFixed(1) + ' fs · ' + group.accepted + ' accepted · ' + group.frustrated + ' frustrated';
    button.onclick = () => jumpToEvent(group.index);
    item.append(button);
    return item;
  }));
}

byId('event-list').addEventListener('click', event => {
  const button = event.target.closest('button[data-event-index]');
  if (button) jumpToEvent(Number(button.dataset.eventIndex));
});
eventSelect.addEventListener('change', () => {
  if (eventSelect.value !== '') jumpToEvent(Number(eventSelect.value));
});

function drawElectronic() {
  if (!frame) return;
  const index = orbital.value === '' ? null : Number(orbital.value);
  const event = trajectory.events[currentEvent];
  spectrumSpace = drawSpectrum(spectrum, trajectory, frame, currentDomain(), occupation, index, event);
  const filled = trajectory.metal.length / 2;
  const holes = [];
  const excited = [];
  frame.active.forEach((flag, i) => {
    if (i < filled && !flag) holes.push(i + 1);
    if (i >= filled && flag) excited.push(i + 1);
  });
  byId('pairs').textContent = holes.length
    ? 'Active holes ' + holes.join(', ') + ' · promoted electrons ' + excited.join(', ')
    : 'Active configuration · ground filling';
  byId('occupation-key').textContent = occupation === 'active' ? '● Occupied · ○ Hole' : '● Dot size shows quantum population';
  byId('spectrum-hop-key').hidden = event?.to === undefined;
  byId('hamiltonian-readout').textContent = 'Bare NO level ' + (frame.u1 - frame.u0).toFixed(2)
    + ' eV · coupling magnitude ' + Math.abs(frame.coupling).toFixed(2) + ' eV';
  if (index === null) {
    byId('orbital-detail').textContent = 'Select an orbital to inspect it.';
    return;
  }
  const population = occupation === 'active' ? String(frame.active[index]) : frame.population[index].toFixed(2);
  byId('orbital-detail').textContent = frame.levels[index].toFixed(3) + ' eV · '
    + (100 * frame.character[index]).toFixed(1) + '% NO · occupation ' + population;
}

function setTrace() {
  const definition = traces[traceMode];
  const series = definition.curves.map(([key, label, stroke]) =>
    ({ label, color: stroke, points: (trajectory?.frames || []).map(f => [f.time, f[key]]) }));
  const peak = series.reduce((max, curve) => curve.points.reduce((highest, point) => Math.max(highest, point[1]), max), 0);
  const upper = traceMode === 'charge' ? 1 : Math.max(1, Math.ceil(peak * 2) / 2);
  traceConfig = {
    series, xDomain: [0, trajectory?.summary.duration || 1], yDomain: [0, upper],
    xLabel: 'Time (fs)', yLabel: definition.label,
    markers: (trajectory?.events || []).filter(event => event.kind !== 'frustrated').map(event =>
      ({ value: event.time, color: event.kind === 'hop' ? color.orange : color.blue })),
  };
  byId('trace-description').textContent = definition.description;
  trace.setAttribute('aria-label', definition.label + ' during the trajectory');
  makeLegend(byId('trace-legend'), series);
}

const zoomDomain = [-0.32, 0.32];
const currentDomain = () => byId('zoom').getAttribute('aria-pressed') === 'true' ? zoomDomain : energyDomain;
byId('zoom').onclick = () => {
  byId('zoom').setAttribute('aria-pressed', String(currentDomain() !== zoomDomain));
  drawFrame();
};

function seek(time) {
  pause();
  unselectEvent();
  setTime(time);
}
const drawReplay = connectReplay({ redraw: drawFrame, seek, jump: jumpToEvent });
const drawPotential = connectPotentialView(() => ({ frame, trajectory, time: selectedTime }), seek);
const drawEquations = connectEquations({
  getState: () => ({ frame, trajectory, energyDomain, time: selectedTime, eventIndex: currentEvent }),
  seek,
  jump: jumpToEvent,
});

function drawFrame() {
  if (!frame) {
    drawScene(scene);
    return;
  }
  const next = trajectory.frames[frameIndex + 1];
  const blend = next ? Math.max(0, Math.min(1, (selectedTime - frame.time) / (next.time - frame.time))) : 0;
  const displayed = blend > 0 ? {
    xyz: frame.xyz.map((number, i) => number + blend * (next.xyz[i] - number)),
    gold: frame.gold.map((number, i) => number + blend * (next.gold[i] - number)),
  } : frame;
  drawReplay(trajectory, frame, displayed, selectedTime, currentDomain(), trajectory.events[currentEvent]);
  drawElectronic();
  if (traceConfig) traceSpace = drawPlot(trace, { ...traceConfig, cursor: selectedTime });
  drawPotential();
  drawEquations();
}

function setTime(time) {
  if (!trajectory) return;
  selectedTime = Math.max(0, Math.min(trajectory.summary.duration, time));
  frameIndex = Math.max(0, upperBound(trajectory.frames, selectedTime) - 1);
  frame = trajectory.frames[frameIndex];
  timeline.value = selectedTime;
  byId('current-time').textContent = selectedTime.toFixed(1) + ' fs';
  updateReadouts();
  buildEventList();
  drawFrame();
}

function updateReadouts() {
  byId('metric-height').textContent = frame.height.toFixed(2) + ' Å';
  byId('metric-bond').textContent = frame.bond.toFixed(2) + ' Å';
  byId('metric-charge').textContent = frame.charge.toFixed(2);
  byId('metric-hops').textContent = upperBound(acceptedEvents, selectedTime) + ' / ' + trajectory.summary.accepted;
  const event = currentEvent === null ? null : trajectory.events[currentEvent];
  const remaining = selectedTime < trajectory.summary.duration;
  const state = trajectory.settings.dynamics === 'iesh' ? 'IESH' : 'Adiabatic';
  const stage = frame.height < 5 ? 'Surface encounter' : remaining ? 'Flight' : outcomeLabels[trajectory.summary.result];
  byId('scene-status').textContent = event ? eventLabel(event) + (event.gap !== undefined ? ' · ' + event.gap.toFixed(3) + ' eV' : '')
    : state + ' · ' + stage;
}

const outcomeLabels = { scattered: 'Scattered', 'timed-out': 'Time limit reached', dissociated: 'Dissociated' };

function loadTrajectory(data, preferEncounter = true) {
  pause();
  stopGuide();
  byId('guide-start').disabled = false;
  trajectory = data;
  energyDomain = spectrumEnergyDomain(data);
  frame = null;
  previousEventsKey = '';
  currentEvent = null;
  acceptedEvents = data.events.filter(event => event.kind === 'hop');
  setForm({ ...DEFAULT_SETTINGS, ...data.settings });
  timeline.max = data.summary.duration;
  timeline.disabled = false;
  for (const id of ['play', 'restart', 'step-back', 'step-forward', 'orbital-select']) byId(id).disabled = false;
  orbital.replaceChildren(option('', 'Mixed orbital'), ...data.metal.concat(0).map((_, i) => option(i, 'Level ' + (i + 1))));
  const events = data.events;
  summarizeAttempts(events);
  eventSelect.replaceChildren(option('', 'Select an event'), ...events.map((event, i) => option(i, eventTime(event) + ' · ' + eventLabel(event))));
  eventSelect.disabled = events.length === 0;
  const track = byId('timeline-events');
  track.replaceChildren(...events.filter(event => event.kind !== 'frustrated').map(event => {
    const marker = document.createElement('i');
    marker.className = event.kind;
    marker.style.setProperty('--at', (100 * event.time / data.summary.duration).toFixed(3) + '%');
    return marker;
  }));
  const summary = data.summary;
  const finalV = summary.finalVibration === null ? '' : ' · final v ≈ ' + summary.finalVibration;
  byId('collision-outcome').textContent = outcomeLabels[summary.result] + finalV + ' · ' + summary.bounces
    + (summary.bounces === 1 ? ' bounce' : ' bounces');
  byId('trajectory-quality').textContent = 'Closest COM ' + summary.closest.toFixed(2) + ' Å · '
    + 'max sampled energy drift ' + (1000 * summary.maxDrift).toFixed(2) + ' meV.'
    + (summary.maxSelectedHopProbability > 1 ? ' A hop step exceeded total probability one.' : '');
  setTrace();
  const firstContact = events.find(event => event.kind === 'bounce')?.time;
  const previewTime = preferEncounter && !reducedMotion.matches ? (firstContact ?? 0) : 0;
  setTime(previewTime);
}

function pause() {
  if (animation !== null) cancelAnimationFrame(animation);
  animation = null;
  play.textContent = 'Play';
}

let guideTarget;
let guideStops = [];

function stopGuide() {
  guideTarget = null;
  byId('guide').hidden = true;
  byId('guide-start').textContent = 'Start guided replay';
}

function arrive(stop) {
  pause();
  guideTarget = null;
  const event = stop.event;
  const attempt = event?.to !== undefined;
  currentEvent = null;
  eventSelect.value = '';
  if (attempt) {
    orbital.value = event.to;
    const before = trajectory.frames[upperBound(trajectory.frames, stop.time) - 2];
    setTime(before?.time ?? 0);
  } else if (event) jumpToEvent(trajectory.events.indexOf(event), true);
  else setTime(stop.time);
  byId('guide').hidden = false;
  byId('guide-start').textContent = 'Exit guide';
  const last = stop === guideStops.at(-1);
  let title = 'Incoming NO';
  let prompt = 'Which motions carry energy at the start?';
  let answer = 'Translation carries ' + frame.translation.toFixed(3) + ' eV and vibration carries ' + frame.vibration.toFixed(3) + ' eV.';
  let equation = 'hamiltonian';
  if (event?.kind === 'bounce') {
    title = 'First turning point';
    prompt = 'Which coordinate reverses direction here?';
    answer = 'The center-of-mass height turns at ' + event.height.toFixed(3) + ' Å. The bond can continue stretching or contracting.';
    if (frame.time !== event.time) answer += ' The preceding recorded sample is at ' + eventTime(frame) + '.';
    equation = 'surface';
  } else if (event) {
    title = 'Proposed switch ' + (event.from + 1) + ' → ' + (event.to + 1);
    prompt = 'Available along coupling ' + event.directionalKinetic.toFixed(4) + ' eV · gap ' + event.gap.toFixed(4) + ' eV. Can the switch occur?';
    answer = event.kind === 'hop' ? 'Accepted. Nuclear kinetic energy changes by ' + event.deltaKinetic.toFixed(4) + ' eV at fixed geometry.'
      : 'Frustrated. The kinetic energy in the coupling direction falls short of the gap.';
    equation = 'hop';
  } else if (last) {
    const summary = trajectory.summary;
    title = outcomeLabels[summary.result];
    prompt = summary.attempts ? 'How many attempted switches changed the active surface?' : 'Can the vibration change without any surface hops?';
    answer = (summary.attempts ? summary.accepted + ' of ' + summary.attempts + ' attempts succeeded. '
      : 'Yes. The bond can exchange energy with translation, rotation and the lattice. No switches were proposed. ')
      + (summary.finalVibration === null ? 'No outgoing vibrational assignment.' : 'Final v ≈ ' + summary.finalVibration + '.')
      + (summary.attempts ? ' Inspect each attempt in Collision events.' : '');
    equation = 'surface';
  }
  byId('guide-title').textContent = title + ' · ' + stop.time.toFixed(1) + ' fs';
  byId('guide-prompt').textContent = prompt + (attempt ? ' The replay is paused at the preceding sample.' : '');
  byId('guide-answer').textContent = answer;
  byId('guide-answer').hidden = true;
  byId('guide-reveal').hidden = false;
  byId('guide-next').disabled = false;
  byId('guide-equation').hidden = false;
  byId('guide-reveal').onclick = () => {
    if (attempt) {
      jumpToEvent(trajectory.events.indexOf(event), true);
      byId('guide-prompt').textContent = prompt;
    }
    byId('guide-answer').hidden = false;
    byId('guide-reveal').hidden = true;
  };
  byId('guide-equation').onclick = () => {
    if (attempt && !byId('guide-reveal').hidden) byId('guide-reveal').click();
    document.querySelector('[data-equation="' + equation + '"]').click();
  };
  byId('guide-next').textContent = last ? 'Finish' : 'Continue';
  byId('guide-next').onclick = () => {
    if (last) return stopGuide();
    guideTarget = guideStops[guideStops.indexOf(stop) + 1];
    if (reducedMotion.matches) return arrive(guideTarget);
    currentEvent = null;
    eventSelect.value = '';
    byId('guide-title').textContent = 'Playing to the next checkpoint';
    byId('guide-prompt').textContent = 'Watch the bond and the mixed orbital energies as the molecule moves.';
    byId('guide-answer').hidden = byId('guide-reveal').hidden = byId('guide-equation').hidden = true;
    byId('guide-next').disabled = true;
    lastTick = performance.now();
    animation = requestAnimationFrame(tick);
    play.textContent = 'Pause';
  };
}

byId('guide-start').onclick = () => {
  if (guideTarget || !byId('guide').hidden) {
    pause();
    stopGuide();
    return;
  }
  const first = trajectory.events.find(e => e.to !== undefined);
  const bounce = trajectory.events.find(e => e.kind === 'bounce');
  const next = trajectory.events.find(e => e.kind === 'hop' && e !== first && e.time > (bounce?.time ?? 0));
  const stops = [first, bounce, next].filter(Boolean).sort((a, b) => a.time - b.time);
  guideStops = [{ time: 0 }, ...stops.map(event => ({ time: event.time, event })), { time: trajectory.summary.duration }];
  arrive(guideStops[0]);
};

function tick(now) {
  if (now - lastTick < 32) {
    animation = requestAnimationFrame(tick);
    return;
  }
  const speed = Number(byId('speed').value);
  const elapsed = Math.min(100, now - lastTick);
  lastTick = now;
  const nextTime = selectedTime + elapsed * trajectory.summary.duration * speed / 8500;
  if (guideTarget && nextTime >= guideTarget.time) {
    arrive(guideTarget);
    return;
  }
  setTime(nextTime);
  if (selectedTime < trajectory.summary.duration) animation = requestAnimationFrame(tick);
  else pause();
}

function unselectEvent() {
  stopGuide();
  currentEvent = null;
  eventSelect.value = '';
}

play.addEventListener('click', () => {
  if (animation !== null) {
    pause();
    stopGuide();
    return;
  }
  unselectEvent();
  if (selectedTime >= trajectory.summary.duration) setTime(0);
  lastTick = performance.now();
  animation = requestAnimationFrame(tick);
  play.textContent = 'Pause';
});
timeline.addEventListener('input', () => {
  pause();
  unselectEvent();
  setTime(timeline.valueAsNumber);
});
byId('restart').addEventListener('click', () => {
  pause();
  unselectEvent();
  setTime(0);
});
for (const [id, delta] of [['step-back', -1], ['step-forward', 1]]) {
  byId(id).addEventListener('click', () => {
    pause();
    unselectEvent();
    const index = Math.max(0, Math.min(trajectory.frames.length - 1, frameIndex + delta));
    setTime(trajectory.frames[index].time);
  });
}

const occupationButtons = [...document.querySelectorAll('[data-occupation]')];
for (const button of occupationButtons) button.addEventListener('click', () => {
  occupation = button.dataset.occupation;
  setSegment(occupationButtons, button);
  drawElectronic();
});
orbital.addEventListener('change', drawElectronic);
spectrum.addEventListener('pointerdown', event => {
  if (!spectrumSpace) return;
  const rect = spectrum.getBoundingClientRect();
  if (event.clientX - rect.left < spectrumSpace.middle) return;
  const y = event.clientY - rect.top;
  let nearest = 0;
  spectrumSpace.levels.forEach((value, i) => { if (Math.abs(value - y) < Math.abs(spectrumSpace.levels[nearest] - y)) nearest = i; });
  orbital.value = nearest;
  drawElectronic();
});

const traceButtons = [...document.querySelectorAll('[data-trace]')];
for (const button of traceButtons) button.addEventListener('click', () => {
  traceMode = button.dataset.trace;
  setSegment(traceButtons, button);
  setTrace();
  drawFrame();
});
trace.addEventListener('pointerdown', event => {
  if (!traceSpace) return;
  pause();
  unselectEvent();
  setTime(traceSpace.fromX(event.clientX - trace.getBoundingClientRect().left));
});

function showEnsemble(selected) {
  ensemble = selected;
  const counts = drawEnsemble(ensembleCanvas, ensemble);
  const resolved = [...counts.values()].reduce((a, b) => a + b, 0);
  const states = [...counts].sort((a, b) => a[0] - b[0]).map(([state, count]) =>
    'v ' + state + ' · ' + count + '/' + resolved + ' (' + (100 * count / resolved).toFixed(1) + '%)');
  const scattered = selected.filter(summary => summary.result === 'scattered').length;
  const pending = selected.filter(summary => summary.result === 'timed-out').length;
  const dissociated = selected.filter(summary => summary.result === 'dissociated').length;
  const parts = [scattered + ' scattered of ' + selected.length + ' completed'];
  if (resolved < scattered) parts.push((scattered - resolved) + ' scattered without a vibrational assignment');
  if (pending) parts.push(pending + ' timed out');
  if (dissociated) parts.push(dissociated + ' dissociated');
  if (states.length) parts.push(states.join(', '));
  ensembleCanvas.setAttribute('aria-label', selected.length + ' runs. ' + parts.join('. '));
  return parts.join(' · ');
}

function workerBusy(count, busy) {
  byId('run').disabled = busy;
  byId('next-seed').disabled = busy;
  byId('ensemble-run').disabled = busy;
  for (const button of document.querySelectorAll('[data-cancel]')) {
    const ensembleButton = Boolean(button.closest('.ensemble-actions'));
    button.hidden = !busy || ensembleButton !== Boolean(count);
  }
}

function stopWorker() {
  if (!worker) return;
  worker.terminate();
  const status = workerCount ? ensembleStatus : runStatus;
  status.textContent = workerCount && ensemble.length ? 'Stopped · ' + showEnsemble(ensemble) : 'Stopped';
  worker = null;
  workerCount = 0;
  workerBusy(0, false);
}

function launch(settings, count = 0) {
  stopWorker();
  const status = count ? ensembleStatus : runStatus;
  if (count) {
    showEnsemble([]);
    const conditions = byId('ensemble-conditions');
    const orientation = form.elements.namedItem('orientation').selectedOptions[0].textContent;
    conditions.textContent = (settings.dynamics === 'iesh' ? 'IESH' : 'Adiabatic') + ' · '
      + settings.incidentEnergy.toFixed(2) + ' eV · initial v = ' + settings.initialVibration
      + ' · ' + orientation + ' · first seed ' + settings.seed;
    conditions.hidden = false;
  } else {
    pause();
    stopGuide();
  }
  status.textContent = count ? 'Starting ' + count + ' trajectories…' : 'Starting trajectory…';
  workerCount = count;
  workerBusy(count, true);
  let task;
  try {
    task = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  } catch {
    status.textContent = 'Could not start the simulation worker.';
    workerCount = 0;
    workerBusy(0, false);
    return;
  }
  worker = task;
  const finish = message => {
    status.textContent = message;
    task.terminate();
    worker = null;
    workerCount = 0;
    workerBusy(0, false);
  };
  task.onmessage = ({ data }) => {
    if (worker !== task) return;
    switch (data.type) {
      case 'trajectory-progress':
        status.textContent = 'Computing · ' + data.value.time.toFixed(0) + ' fs simulated';
        break;
      case 'trajectory':
        loadTrajectory(data.trajectory);
        finish(outcomeLabels[data.trajectory.summary.result] + ' · seed ' + settings.seed);
        break;
      case 'ensemble-progress':
        status.textContent = data.completed + ' of ' + count + ' complete · current trajectory at ' + data.time.toFixed(0) + ' fs';
        break;
      case 'ensemble-trial':
        showEnsemble(data.summaries);
        break;
      case 'ensemble':
        finish(count + ' runs · ' + showEnsemble(data.summaries));
        break;
      case 'error':
        finish(data.message);
        break;
    }
  };
  task.onerror = () => {
    if (worker === task) finish('Could not start the simulation worker.');
  };
  task.postMessage({ settings, count });
}

for (const button of document.querySelectorAll('[data-cancel]')) button.addEventListener('click', stopWorker);
form.addEventListener('submit', event => {
  event.preventDefault();
  pendingExample++;
  launch(settingsFromForm());
});
byId('next-seed').addEventListener('click', () => {
  if (!form.reportValidity()) return;
  const seed = form.elements.namedItem('seed');
  seed.value = seed.valueAsNumber % 4294967295 + 1;
  form.requestSubmit();
});
byId('ensemble-run').addEventListener('click', () => {
  if (!form.reportValidity()) return;
  pendingExample++;
  launch(settingsFromForm(), Number(byId('ensemble-count').value));
});

const saved = new Map();
async function readExample(name) {
  if (!saved.has(name)) {
    const request = fetchData(name + '.json.gz?v=3').then(async response => {
      const decoded = response.body.pipeThrough(new DecompressionStream('gzip'));
      const data = await new Response(decoded).json();
      if (![2, 3].includes(data.version)) throw new Error('Unsupported example version.');
      return data;
    }).catch(error => {
      saved.delete(name);
      throw error;
    });
    saved.set(name, request);
  }
  return saved.get(name);
}

async function loadExample(name) {
  stopWorker();
  const request = ++pendingExample;
  runStatus.textContent = 'Loading example…';
  try {
    const data = await readExample(name);
    if (request !== pendingExample) return;
    loadTrajectory(data);
    runStatus.textContent = '';
  } catch {
    if (request === pendingExample) launch({ ...DEFAULT_SETTINGS, ...exampleSettings[name] });
  }
}
example.addEventListener('change', () => loadExample(example.value));

function updateBenchmark() {
  if (!benchmark) return;
  const channel = byId('benchmark-channel').value;
  const all = byId('benchmark-all').checked;
  const definitions = all ? [benchmark.series[0], ...benchmark.allTrajectoriesSeries] : benchmark.series;
  const colors = { experiment: color.dark, pw91: color.teal, rst: color.orange };
  benchmarkSeries = definitions.map(series => ({
    label: series.label, color: colors[series.id], line: series.id !== 'experiment',
    dashed: series.id === 'rst', markers: true,
    points: series.channels[channel].map(({ energy, probability, error }) => [energy, 100 * probability, error == null ? null : 100 * error]),
  }));
  makeLegend(byId('benchmark-legend'), benchmarkSeries.map(item => ({ ...item, markers: item.line === false })));
  byId('benchmark-point').textContent = all ? 'Simulations include all trajectories.' : 'Simulations include only single-bounce trajectories.';
  drawBenchmark();
}

function drawBenchmark() {
  if (!benchmarkSeries) return;
  benchmarkSpace = drawPlot(benchmarkCanvas, {
    series: benchmarkSeries, xDomain: [0, 1.24], yDomain: [0, 100],
    xLabel: 'Incident energy (eV)', yLabel: 'Branching ratio (%)',
  });
}

for (const id of ['benchmark-channel', 'benchmark-all']) byId(id).addEventListener('change', updateBenchmark);
benchmarkCanvas.addEventListener('pointerdown', event => {
  if (!benchmarkSpace) return;
  const bounds = benchmarkCanvas.getBoundingClientRect();
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  let nearest = null;
  for (const series of benchmarkSeries) {
    for (const [energy, probability, error] of series.points) {
      const distance = Math.hypot(benchmarkSpace.x(energy) - x, benchmarkSpace.y(probability) - y);
      if (!nearest || distance < nearest.distance) nearest = { energy, probability, error, label: series.label, distance };
    }
  }
  if (!nearest || nearest.distance > 28) return;
  const uncertainty = nearest.error == null ? '' : ' ± ' + nearest.error.toFixed(1) + '%';
  byId('benchmark-point').textContent = nearest.label + ' · ' + nearest.energy.toFixed(3)
    + ' eV · ' + nearest.probability.toFixed(1) + '%' + uncertainty;
});

const observer = new ResizeObserver(entries => {
  const changed = new Set(entries.map(entry => entry.target));
  if (changed.has(ensembleCanvas)) drawEnsemble(ensembleCanvas, ensemble);
  if (changed.has(benchmarkCanvas)) drawBenchmark();
  if ([scene, spectrum, trace, byId('pes-chart')].some(element => changed.has(element))) drawFrame();
  else if (changed.has(byId('equation-spectrum'))) drawEquations();
});
for (const canvas of document.querySelectorAll('canvas')) observer.observe(canvas);
connectTheory({ loadExample: readExample, pause: () => {
  pause();
  if (guideTarget) stopGuide();
}, inspect: (data, guided = false) => {
  pendingExample++;
  stopWorker();
  example.value = data.settings.orientation === 'parallel' ? 'direct' : 'multibounce';
  loadTrajectory(data);
  if (guided) return byId('guide-start').click();
  jumpToEvent(data.events.findIndex(e => e.to !== undefined));
  byId('inspect-hop').click();
} });
connectComparison(readExample);
connectPreview(readExample);
setForm(DEFAULT_SETTINGS);
setTrace();
loadExample(example.value);
fetchData('benchmarks.json').then(response => response.json()).then(data => {
  benchmark = data;
  updateBenchmark();
}).catch(error => {
  byId('benchmark-point').textContent = error.message;
});

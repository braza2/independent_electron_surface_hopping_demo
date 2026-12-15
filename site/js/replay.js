import { color, prepare, text, line, circle, arrow, sphere, drawPlot, drawScene, chartSpace, axes } from './plots.js';
import { morseEnergy } from './potential.js';

const el = id => document.getElementById(id);
const energyKinds = [
  ['translation', 'Translation', color.teal], ['vibration', 'Bond', color.blue], ['rotation', 'Rotation', color.grey],
  ['lattice', 'Lattice', color.purple], ['excitation', 'Electrons', color.orange], ['interaction', 'Interaction', color.red],
];

export function budget(frame, reference) {
  const interaction = frame.interaction ?? frame.terms[0] + frame.terms[1]
    + frame.levels.slice(0, frame.active.length >> 1).reduce((a, b) => a + b, 0) - reference;
  return { ...frame, interaction, sum: frame.translation + frame.vibration + frame.rotation + frame.lattice + frame.excitation + interaction };
}

function drawBeam() {
  const { ctx, width, height } = prepare(el('beam-scene'));
  const mid = width / 2;
  for (let i = -4; i <= 4; i++) sphere(ctx, mid + i * 19, height - 23, 9, ['#ffe2a2', '#d2a35d', '#745837']);
  for (const sign of [-1, 1]) {
    const x = mid + sign * width * .44;
    const dx = mid + sign * 18;
    const a = [x, 16];
    const b = [dx, height - 49];
    arrow(ctx, ...(sign < 0 ? [...a, ...b] : [...b, ...a]), '#a4bed9');
    const cx = (x + dx) / 2;
    circle(ctx, cx - 6, 40, 7, '#70aefa');
    circle(ctx, cx + 6, 40, 7, '#ed8278');
  }
  text(ctx, 'Au(111)', mid, height - 2, '#fff', 'center');
}

export function connectPreview(readExample) {
  const preview = el('preview');
  const canvas = el('preview-scene');
  const slider = el('preview-frame');
  const output = el('preview-readout');
  let direct;
  function draw() {
    if (!direct || !preview.open) return;
    const f = direct.frames[slider.valueAsNumber];
    drawScene(canvas, direct, f);
    output.textContent = f.time.toFixed(1) + ' fs · height ' + f.height.toFixed(2) + ' Å · bond ' + f.bond.toFixed(2) + ' Å';
  }
  preview.ontoggle = async () => {
    if (!preview.open || direct) return draw();
    try {
      direct = await readExample('direct');
    } catch {
      output.textContent = 'Could not load the recording. Reopen this preview to retry.';
      return;
    }
    const bounce = direct.events.find(e => e.kind === 'bounce').time;
    slider.min = direct.frames.findIndex(f => f.time >= bounce - 125);
    slider.max = direct.frames.findIndex(f => f.time >= bounce + 175);
    slider.value = direct.frames.findIndex(f => f.time >= bounce);
    slider.disabled = false;
    draw();
  };
  slider.oninput = draw;
  new ResizeObserver(draw).observe(canvas);
}

function drawHistory(canvas, trajectory, domain) {
  const space = chartSpace(canvas, [0, trajectory.summary.duration], domain);
  const { ctx, left, right, top, bottom, x, y } = space;
  axes(space, 'Time (fs)', 'Energy (eV)');
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, right - left, bottom - top);
  ctx.clip();
  const { frames } = trajectory;
  for (let level = 0; level < frames[0].levels.length; level++) {
    ctx.beginPath();
    for (const frame of frames) ctx.lineTo(x(frame.time), y(frame.levels[level]));
    ctx.strokeStyle = '#a4b5c5';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    for (let j = 1; j < frames.length; j++) {
      const current = frames[j];
      const prev = frames[j - 1];
      const w = Math.sqrt(current.character[level]);
      if (w < .06) continue;
      ctx.globalAlpha = Math.min(1, w * 2);
      line(ctx, x(prev.time), y(prev.levels[level]), x(current.time), y(current.levels[level]), color.orange, 1 + w * 2);
    }
    ctx.globalAlpha = 1;
  }
  ctx.setLineDash([5, 4]);
  line(ctx, left, y(0), right, y(0), color.dark);
  ctx.setLineDash([]);
  const byTime = new Map(frames.map(f => [f.time, f]));
  for (const event of trajectory.events) {
    if (event.kind === 'bounce') continue;
    const levels = byTime.get(event.time)?.levels;
    if (!levels) continue;
    const px = x(event.time);
    const py = y(levels[event.to]);
    if (event.kind === 'frustrated') {
      line(ctx, px - 3, py - 3, px + 3, py + 3, color.red, 1.6);
      line(ctx, px - 3, py + 3, px + 3, py - 3, color.red, 1.6);
    } else {
      const start = y(levels[event.from]);
      arrow(ctx, px, start, px, py, color.teal, 2.5);
      if (Math.abs(py - start) < 5) circle(ctx, px, py, 3, color.teal);
    }
  }
  ctx.restore();
  return space;
}

function displayBudget(trajectory, frame, event) {
  const reference = trajectory.reference ?? trajectory.metal.slice(0, trajectory.metal.length / 2).reduce((a, b) => a + b, 0);
  const frames = [trajectory.frames[0], frame, trajectory.frames.at(-1)].map(f => budget(f, reference));
  const labels = ['Incoming', 'Current', trajectory.summary.result === 'scattered' ? 'Outgoing' : 'Last sample'];
  const positive = frames.map(f => f.sum - Math.min(0, f.interaction));
  const min = Math.min(0, ...frames.map(f => f.interaction));
  const length = Math.max(...positive) - min;
  const panel = el('energy-budget');
  el('budget-time').textContent = frame.time.toFixed(1) + ' fs · drift ' + (frame.drift * 1000).toFixed(3) + ' meV';
  const rows = frames.map((f, index) => {
    const row = document.createElement('div');
    row.className = 'budget-bar';
    const name = document.createElement('b');
    name.textContent = labels[index];
    const bar = document.createElement('div');
    bar.style.setProperty('--zero', -100 * min / length + '%');
    let start = 0;
    for (const [key, label, fill] of energyKinds) {
      const part = document.createElement('span');
      const amount = f[key];
      part.title = label + ' ' + amount.toFixed(4) + ' eV';
      part.style.left = 100 * ((amount < 0 ? amount : start) - min) / length + '%';
      part.style.width = 100 * Math.abs(amount) / length + '%';
      part.style.background = fill;
      bar.append(part);
      start += amount;
    }
    row.append(name, bar, f.sum.toFixed(3));
    return row;
  });
  const values = document.createElement('div');
  values.className = 'budget-values';
  for (const [key, label, fill] of energyKinds) {
    const item = document.createElement('span');
    item.style.borderLeftColor = fill;
    item.textContent = label + '  ' + frames.map(f => f[key].toFixed(3)).join('  /  ');
    values.append(item);
  }
  panel.replaceChildren(...rows, values);
  const exchange = el('exchange');
  if (event?.kind === 'hop') {
    exchange.textContent = 'At ' + event.time + ' fs  ·  ΔK = ' + event.deltaKinetic.toFixed(4) + ' eV  ·  Δℰ = ' + event.gap.toFixed(4) + ' eV';
    const transfer = document.createElement('span');
    transfer.className = 'transfer' + (event.gap < 0 ? ' downhill' : '');
    transfer.textContent = 'Nuclear kinetic energy   ↔   Active potential';
    exchange.append(transfer);
  } else {
    exchange.textContent = event?.kind === 'frustrated' ? 'Frustrated attempt · ΔK = Δℰ = 0 eV' : '';
  }
}

export function connectReplay({ redraw, seek, jump }) {
  const picture = el('scene');
  const history = el('history-chart');
  const backing = document.createElement('canvas');
  let cached;
  let previousFrame;
  let previousEvent;
  let space;
  let previousWidth;
  let dragging;
  new ResizeObserver(drawBeam).observe(el('beam-scene'));
  new ResizeObserver(redraw).observe(history);
  for (const input of document.querySelectorAll('.replay-tools input, .replay-tools select, #camera input')) {
    input.oninput = () => {
      el('camera').hidden = !el('rotate-scene').checked;
      el('stretch-panel').hidden = !el('show-stretch').checked;
      picture.classList.toggle('rotating', el('rotate-scene').checked);
      redraw();
    };
  }
  picture.onpointerdown = e => {
    if (!el('rotate-scene').checked) return;
    picture.setPointerCapture(e.pointerId);
    dragging = { x: e.clientX, y: e.clientY, az: el('azimuth').valueAsNumber, elevation: el('elevation').valueAsNumber };
  };
  picture.onlostpointercapture = () => { dragging = null; };
  picture.onpointermove = e => {
    if (!dragging) return;
    el('azimuth').value = dragging.az + (e.clientX - dragging.x) * .6;
    el('elevation').value = dragging.elevation + (dragging.y - e.clientY) * .5;
    redraw();
  };
  history.onpointerdown = e => {
    if (!space) return;
    const pixel = e.clientX - history.getBoundingClientRect().left;
    const event = cached.trajectory.events.findIndex(row => row.kind !== 'bounce' && Math.abs(pixel - space.x(row.time)) < 4);
    if (event >= 0) jump(event);
    else seek(space.fromX(pixel));
  };
  el('history-seek').oninput = e => seek(e.target.valueAsNumber);
  return function render(trajectory, frame, displayed, time, domain, event) {
    const options = {
      rotate: el('rotate-scene').checked, azimuth: value('azimuth'), elevation: value('elevation'),
      theta: el('show-theta').checked, halo: el('show-halo').checked, forces: el('show-force').checked,
      magnify: Number(el('magnify').value),
    };
    el('show-force').parentElement.hidden = !frame.forces;
    const [nx, ny, nz, ox, oy, oz] = displayed.xyz;
    const theta = Math.atan2(Math.hypot(ox - nx, oy - ny), oz - nz);
    drawScene(picture, trajectory, { ...displayed, charge: frame.charge, forces: frame.forces, theta }, options);
    const notes = [];
    if (options.theta) {
      notes.push('N→O from surface normal ' + (theta * 180 / Math.PI).toFixed(1) + '°');
    }
    if (options.halo) notes.push('Schematic halo · affinity population ' + frame.charge.toFixed(3));
    if (options.magnify !== 1) notes.push('Au displacements displayed at ' + options.magnify + '×');
    if (options.forces && frame.forces) notes.push('Projected forces · 8 px per eV/Å · N, O (x, y, z) ' + frame.forces.map(v => v.toFixed(2)).join(', '));
    el('overlay-key').textContent = notes.join(' · ');
    if (cached?.trajectory !== trajectory || cached.domain !== domain || previousWidth !== history.clientWidth) {
      cached = { trajectory, domain };
      previousWidth = history.clientWidth;
      space = drawHistory(history, trajectory, domain);
      backing.width = history.width;
      backing.height = history.height;
      backing.getContext('2d').drawImage(history, 0, 0);
      el('history-seek').max = trajectory.summary.duration;
      el('history-seek').disabled = false;
      const interval = trajectory.sampleInterval ?? trajectory.frames[1]?.time;
      el('history-caption').textContent = 'Energy order · thicker orange lines carry more NO character · arrows mark hops (dots for small gaps) · × frustrated · dashed Fermi line. Samples every ' + interval + ' fs plus attempts. Select a mark to inspect it.';
    }
    const { ctx, width, height } = prepare(history);
    ctx.drawImage(backing, 0, 0, width, height);
    line(ctx, space.x(time), space.top, space.x(time), space.bottom, color.ink, 1.5);
    el('history-seek').value = time;
    el('history-time').textContent = time.toFixed(1) + ' fs · sample ' + frame.time.toFixed(1) + ' fs';
    if (previousFrame !== frame || previousEvent !== event) {
      displayBudget(trajectory, frame, event);
      previousFrame = frame;
      previousEvent = event;
    }
    if (!el('stretch-panel').hidden) drawStretch(trajectory, frame);
  };
}

const value = id => el(id).valueAsNumber;

function drawStretch(trajectory, frame) {
  const points = trajectory.frames.map(f => [f.time, f.bond]);
  const min = Math.min(.95, ...points.map(p => p[1]));
  const max = Math.max(1.45, ...points.map(p => p[1]));
  drawPlot(el('stretch-trace'), { series: [{ color: color.blue, points }], xDomain: [0, trajectory.summary.duration],
    yDomain: [min, max], cursor: frame.time, xLabel: 'Time (fs)', yLabel: 'Bond length (Å)' });
  const curve = Array.from({ length: 151 }, (_, i) => {
    const r = min + i / 150 * (max - min);
    return [r, morseEnergy(r)];
  });
  const energy = frame.vibration;
  drawPlot(el('morse'), { series: [{ points: curve, color: color.blue },
    { points: [[min, energy], [max, energy]], dashed: true, color: color.orange },
    { points: [[frame.bond, morseEnergy(frame.bond)]], markers: true, color: color.dark }],
    xDomain: [min, max], yDomain: [0, Math.max(2, ...trajectory.frames.map(f => f.vibration * 1.2))], cursor: frame.bond,
    xLabel: 'Bond length (Å)', yLabel: 'Energy (eV)' });
  el('morse-label').textContent = 'Potential ' + morseEnergy(frame.bond).toFixed(3) + ' eV · dashed vibrational energy ' + energy.toFixed(3) + ' eV. The vertical difference is radial kinetic energy.';
}

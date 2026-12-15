import { color, prepare, text, line, circle, arrow, drawPlot, drawSpectrum, spectrumEnergyDomain } from './plots.js';
import { HBAR, MORSE_ION, morseEnergy } from './potential.js';
import { eigenbasis, sweep, project } from './quantum.js';

const el = id => document.getElementById(id);
const value = id => el(id).valueAsNumber;
const percent = x => (100 * x).toFixed(1) + '%';
const fixed = x => x.toFixed(3);
const blue = color.blue;
const amber = color.orange;
const chart = el('concept-chart');
const picture = el('concept');

function describe(canvas, label) {
  canvas.setAttribute('aria-label', label);
}

function orbital() {
  const { ctx, width } = prepare(picture);
  const r = value('separation');
  const density = el('orbital-view').value === 'density';
  const anti = el('orbital-kind').value === 'anti';
  const scale = Math.min(width / 3.5, 85);
  const mid = width / 2;
  for (let x = 0; x < width; x += 2) {
    for (let y = 0; y < 150; y += 2) {
      const px = (x - mid) / scale;
      const py = (75 - y) / scale;
      const lobe = center => 3.8 * py * Math.exp(-3 * ((px - center) ** 2 + py ** 2));
      const psi = lobe(-r / 2) + (anti ? -1 : 1) * lobe(r / 2);
      ctx.fillStyle = density ? color.teal : psi > 0 ? blue : amber;
      ctx.globalAlpha = Math.min(1, density ? psi ** 2 : Math.abs(psi));
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([4, 4]);
  line(ctx, mid - scale * 1.4, 75, mid + scale * 1.4, 75, color.muted);
  if (anti) line(ctx, mid, 5, mid, 145, color.muted);
  ctx.setLineDash([]);
  for (const sign of [-1, 1]) {
    const x = mid + sign * r * scale / 2;
    circle(ctx, x, 75, 10, color.dark);
    text(ctx, sign < 0 ? 'N' : 'O', x, 79, 'white', 'center');
  }
  text(ctx, density ? 'Density · dashed nodes' : 'Blue +    Rust −    Dashed nodes', mid, 165, color.ink, 'center');
  const curves = [undefined, MORSE_ION].map((params, i) => ({
    color: i ? amber : blue, dashed: Boolean(i),
    points: Array.from({ length: 121 }, (_, j) => {
      const bond = 0.9 + j / 120;
      return [bond, morseEnergy(bond, params)];
    }),
  }));
  drawPlot(chart, { xDomain: [0.9, 1.9], yDomain: [0, 5], xLabel: 'N–O distance (Å)', yLabel: 'Bond energy (eV)', series: curves, cursor: r });
  describe(picture, 'Schematic π orbital with ' + (anti ? 'an additional node between nuclei' : 'overlap across the bond'));
  describe(chart, 'Bond potentials with each minimum set to zero');
  return ['r = ' + r.toFixed(2) + ' Å · neutral (solid) ' + fixed(morseEnergy(r)) + ' eV · anion (dashed) '
    + fixed(morseEnergy(r, MORSE_ION)) + ' eV. Each minimum defines its own zero.',
  (anti ? 'The additional node between the atoms marks π*.' : 'The bonding combination reinforces the amplitude between atoms above and below the axis.')
    + ' Adding an electron to π* weakens the bond. The fitted minimum shifts from 1.151 to 1.293 Å. The beam resolves vibrational states, while the orbital diagram describes electronic structure.'];
}

function wells(q, left, phases = []) {
  const { ctx, width } = prepare(picture);
  const mid = width / 2;
  const radius = Math.min(29, width / 10);
  for (const side of [-1, 1]) {
    const x = mid + side * width * 0.235;
    const probability = side < 0 ? left : 1 - left;
    const floor = 115 + side * 24 * q;
    const stroke = side < 0 ? blue : amber;
    ctx.beginPath();
    ctx.moveTo(x - width * .205, 38);
    ctx.quadraticCurveTo(x - width * .15, floor + 16, x, floor + 16);
    ctx.quadraticCurveTo(x + width * .15, floor + 16, x + width * .205, 38);
    ctx.strokeStyle = color.muted;
    ctx.stroke();
    line(ctx, x - width * .115, floor, x + width * .115, floor, stroke, 2);
    circle(ctx, x, floor - radius, Math.sqrt(Math.max(0, probability)) * radius, stroke + '44');
    const phase = phases[side < 0 ? 0 : 1];
    if (phases.length) {
      text(ctx, side < 0 ? 'E−' : 'E+', x - 38, 199, color.dark, 'center');
      if (phase != null) {
        circle(ctx, x, 195, 21, '#dce8f1');
        arrow(ctx, x, 195, x + 20 * Math.cos(phase), 195 - 20 * Math.sin(phase), color.dark, 2);
      } else text(ctx, 'empty', x + 5, 199, color.muted, 'center');
    }
    text(ctx, (side < 0 ? 'L  ' : 'R  ') + percent(probability), x, 21, stroke, 'center');
  }
  const caption = phases.length ? 'Energy component phases' : 'Circle area shows probability';
  text(ctx, caption, mid, phases.length ? 161 : 170, color.muted, 'center');
  describe(picture, 'Left probability ' + percent(left) + ', right ' + percent(1 - left));
}

function phase() {
  const t = value('phase-time');
  const v = value('phase-v');
  const common = value('common-phase') * Math.PI / 180;
  const mode = el('prepare-state').value;
  const coherent = mode === 'left';
  const leftAt = time => coherent ? Math.cos(v * time / HBAR) ** 2 : 0.5;
  const angle = v * t / HBAR;
  const angles = mode === 'mixture' ? [] : [common + angle, coherent ? common - angle : null];
  wells(0, leftAt(t), angles);
  drawPlot(chart, { xDomain: [0, 20], yDomain: [0, 1], xLabel: 'Time (fs)', yLabel: 'Probability', cursor: t,
    series: [0, 1].map(side => ({ color: side ? amber : blue, dashed: Boolean(side),
      points: Array.from({ length: 201 }, (_, j) => [j / 10, Math.abs(side - leftAt(j / 10))]) })) });
  describe(chart, 'Probabilities of L (solid) and R (dashed) versus time');
  const shift = coherent ? ' · relative phase ' + fixed(-2 * angle) + ' rad' : '';
  const populations = mode === 'lower' ? '1 and 0' : '½ and ½';
  return ['Energy weights ' + populations + shift + '. L solid · R dashed. At V = 0 we keep the limiting eigenbasis.',
    'P(L) = ' + fixed(leftAt(t)) + '. ' + (coherent ? 'Only relative phase affects interference. With V = 0 both components acquire the same phase and the electron stays left.'
      : mode === 'lower' ? 'One eigenstate acquires a global phase. Its density stays fixed.' : 'The mixture averages probabilities, with no phase relation. Both traces coincide at ½.')];
}

function mixingColor(left) {
  return 'rgb(' + [40, 108, 172].map((n, i) => Math.round(n * left + [172, 96, 38][i] * (1 - left))).join(',') + ')';
}

function basis() {
  const q = value('bias');
  const v = value('basis-v');
  const basis = eigenbasis(q, v);
  const { c, s, energy } = basis;
  const upper = el('follow').value === 'left' && q > 0;
  const weight = upper ? s * s : c * c;
  wells(q, weight);
  const { ctx, x, y } = drawPlot(chart, { xDomain: [-1, 1], yDomain: [-1.2, 1.2], xLabel: 'Bias q (eV)', yLabel: 'Energy (eV)', series: [], cursor: q });
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 160; i++) {
      const a = i / 80 - 1;
      const b = a + 1 / 80;
      const start = eigenbasis(a, v);
      line(ctx, x(a), y(sign * start.energy), x(b), y(sign * Math.hypot(b, v)), mixingColor(sign < 0 ? start.c ** 2 : start.s ** 2), 3);
    }
    ctx.setLineDash([5, 4]);
    line(ctx, x(-1), y(-sign), x(1), y(sign), color.ink, 1.25);
    ctx.setLineDash([]);
  }
  circle(ctx, x(q), y(upper ? energy : -energy), 5, color.ink);
  const eigen = el('coordinates').value === 'eigen';
  const [a, , b] = eigen ? project([1, 0, 0, 0], basis) : [1, 0, 0, 0];
  const probability = (a * a + b * b) ** 2;
  describe(chart, 'Dashed localized energies ±q, solid instantaneous energies ±' + fixed(energy) + ' eV');
  return ['H = [' + fixed(q) + ', ' + v + ' / ' + v + ', ' + fixed(-q) + '] eV · E± = ±' + fixed(energy) + ' eV.\n'
    + 'Solid ' + (upper ? 'upper' : 'lower') + ' eigenvector (L, R) = (' + fixed(upper ? s : c) + ', ' + fixed(upper ? c : -s) + '). Dashed lines retain L or R character.\n'
    + 'Test |L⟩ = (' + fixed(a) + ', ' + fixed(b) + ') · P = [' + fixed(a*a) + ', ' + fixed(a*b) + ' / ' + fixed(a*b) + ', ' + fixed(b*b) + '] · P(L) = ' + fixed(probability),
  !energy ? 'At exact degeneracy the eigenvectors are nonunique. We show the localized pair.' :
    'The selected branch has ' + percent(weight) + ' left character. ' + (v ? 'At q = 0 the gap is ' + fixed(2*v) + ' eV and both states have equal weights. The lower branch changes sides continuously, just as a metal-like level can become molecular.' : 'With zero coupling the diabatic curves cross and energy ordering swaps the labels.')];
}

let lastSweep;
function passage() {
  const v = value('sweep-v');
  const duration = value('duration');
  if (lastSweep?.v !== v || lastSweep.duration !== duration) lastSweep = { v, duration, rows: sweep(duration, v) };
  const rows = lastSweep.rows;
  const index = value('sweep-time');
  const time = duration * index / 240;
  const current = rows[index];
  wells(current.q, current.left);
  const series = ['left', 'right', 'lower', 'upper'].map((key, i) => ({
    color: [blue, amber, color.teal, color.purple][i], dashed: i % 2, pattern: [[], [6, 4], [2, 2], [9, 3, 2, 3]][i],
    points: rows.map((row, j) => [duration * j / 240, row[key]]),
  }));
  drawPlot(chart, { xDomain: [0, duration], yDomain: [0, 1], xLabel: 'Time (fs)', yLabel: 'Probability', cursor: time, series });
  describe(chart, 'Time evolution of localized and adiabatic populations');
  return ['At ' + time.toFixed(2) + ' fs · q = ' + fixed(current.q) + ' eV. L solid · R dashed.\nLower (dots) '
    + fixed(current.lower) + ' · upper (dash-dot) ' + fixed(current.upper) + ' · sum ' + fixed(current.lower + current.upper),
  'Final left probability ' + percent(rows.at(-1).left) + ', final upper probability ' + percent(rows.at(-1).upper) + '. '
    + (v ? 'A slower passage relative to the gap favors adiabatic following. A fast passage can preserve localization as the energy ordering reverses.' : 'At zero coupling the electron stays left. The two branches cross exactly and their ordering reverses.')];
}

function fit() {
  const angle = value('rotation') * Math.PI / 180;
  const rotate = el('detector').value === 'rotate';
  const leftAt = a => rotate ? 1 : Math.cos(a * Math.PI / 180) ** 2;
  wells(0, leftAt(value('rotation')));
  drawPlot(chart, { xDomain: [0, 90], yDomain: [0, 1], xLabel: 'Rotation (degrees)', yLabel: 'Neutral probability', cursor: value('rotation'),
    series: [{ color: blue, points: Array.from({length: 91}, (_, i) => [i, leftAt(i)]) }] });
  describe(chart, 'Neutral probability as the Hamiltonian rotates');
  const q = -Math.cos(2 * angle);
  const v = fixed(Math.sin(2 * angle));
  return ['H = [' + fixed(q) + ', ' + v + ' / ' + v + ', ' + fixed(-q) + '] eV · eigenvalues −1, +1 eV',
    rotate ? 'The lower state and the neutral detector rotate together. Their overlap stays one. This is the same physical prediction in different coordinates.'
      : 'The fixed neutral detector gives ' + percent(leftAt(value('rotation'))) + '. These candidate models share their energy spectrum but assign different charge character. Charge-sensitive data help choose between them.'];
}

export function connectTheory({ loadExample, inspect, pause }) {
  const buttons = [...document.querySelectorAll('[data-lesson]')];
  let lesson = 'orbitals';
  let animation;
  let attempt;
  let attemptDomain;
  let stepRequest = 0;
  let answer = '';
  const render = { orbitals: orbital, phase, basis, sweep: passage, fit, step };
  const reveal = el('lesson-reveal');
  const play = el('lesson-play');
  const next = el('lesson-next');
  const quantities = el('step-values');
  const items = [...quantities.querySelectorAll('button')];
  let quantity = 0;
  items.forEach((button, i) => {
    button.onclick = () => {
      quantity = i;
      draw();
    };
  });

  function step() {
    if (!attempt) return ['Loading the recorded step…', ''];
    const { frame, event } = attempt;
    const index = quantity;
    const level = event.to;
    const labels = ['Squared NO coefficient in the destination eigenvector', 'Sum of squared propagated projections onto this level',
      'Occupation in the force-generating determinant', 'Sum of squared projections onto the bare NO orbital'];
    const values = [(100 * frame.character[level]).toFixed(2) + '%', frame.population[level].toFixed(4), frame.active[level], fixed(frame.charge)];
    items.forEach((button, i) => {
      button.querySelector('b').textContent = values[i];
      button.setAttribute('aria-pressed', String(index === i));
    });
    const mode = ['character', 'population', 'active', 'affinity'][index];
    drawSpectrum(picture, attempt.trajectory, frame, attemptDomain, mode, index === 3 ? null : level);
    describe(picture, labels[index] + ' ' + values[index]);
    return [(index === 3 ? 'Bare NO' : 'Level ' + (level + 1)) + ' · ' + labels[index] + ' = ' + values[index] + '\nAvailable ' + event.directionalKinetic.toFixed(4) + ' eV · cost ' + event.gap.toFixed(4) + ' eV',
      (event.kind === 'hop' ? 'Accepted. ' : 'Frustrated. ') + 'The draw selected the candidate. Directional kinetic energy decides if the nuclei can pay the gap. A level can be occupied while having very little NO character.'];
  }

  function draw() {
    const form = el(lesson);
    for (const slider of form.querySelectorAll('input')) {
      const output = slider.parentElement.querySelector('output');
      output.textContent = slider.id === 'sweep-time' ? Math.round(slider.valueAsNumber / 2.4) + '%' : slider.value;
    }
    const [label, explanation] = render[lesson]();
    el('concept-values').textContent = label;
    answer = explanation;
    el('lesson-answer').textContent = answer;
  }

  function stop() {
    cancelAnimationFrame(animation);
    animation = null;
    play.textContent = 'Animate';
  }

  function conceal() {
    el('lesson-answer').hidden = true;
    reveal.textContent = 'Reveal explanation';
  }

  async function loadStep() {
    attempt = null;
    reveal.disabled = next.disabled = quantities.hidden = true;
    prepare(picture);
    describe(picture, 'Waiting for first attempt');
    el('lesson-inspect').hidden = true;
    draw();
    const request = ++stepRequest;
    const data = await loadExample(el('attempt-example').value).catch(() => null);
    if (request !== stepRequest || lesson !== 'step') return;
    if (!data) {
      el('concept-values').textContent = 'This example could not load. Reset the lesson to retry.';
      return;
    }
    const event = data.events.find(e => e.to !== undefined);
    if (!event) {
      el('concept-values').textContent = 'The example is unavailable. Try opening the collision replay.';
      return;
    }
    attempt = { trajectory: data, event, frame: data.frames.find(f => f.time === event.time) };
    attemptDomain = spectrumEnergyDomain(data);
    reveal.disabled = next.disabled = quantities.hidden = false;
    el('lesson-inspect').hidden = false;
    draw();
  }

  function select(name) {
    stop();
    pause();
    conceal();
    lesson = name;
    for (const button of buttons) {
      const active = name === button.dataset.lesson;
      button.setAttribute('aria-pressed', String(active));
      el(button.dataset.lesson).hidden = !active;
    }
    play.hidden = !['phase', 'sweep'].includes(name);
    chart.hidden = name === 'step';
    quantities.hidden = true;
    reveal.disabled = next.disabled = false;
    picture.classList.toggle('phase', name === 'phase');
    picture.classList.toggle('tall', name === 'step');
    next.textContent = name === 'step' ? 'Start guided replay →' : 'Next lesson →';
    if (name === 'step') loadStep();
    else draw();
  }

  el('lesson-inspect').onclick = () => {
    if (attempt) inspect(attempt.trajectory);
  };
  for (const button of buttons) {
    const name = button.dataset.lesson;
    button.onclick = () => select(name);
    const form = el(name);
    for (const input of form.querySelectorAll('input')) input.before(document.createElement('output'));
    form.onsubmit = event => event.preventDefault();
    form.oninput = () => {
      stop();
      draw();
    };
  }
  el('attempt-example').onchange = loadStep;
  for (const link of document.querySelectorAll('[data-teach]')) link.onclick = () => select(link.dataset.teach);
  el('lesson-reset').onclick = () => {
    quantity = 0;
    el(lesson).reset();
    select(lesson);
  };
  next.onclick = () => {
    if (lesson === 'step') {
      if (attempt) inspect(attempt.trajectory, true);
      window.location.hash = 'collision';
      return;
    }
    select(buttons[buttons.findIndex(b => b.dataset.lesson === lesson) + 1].dataset.lesson);
    el('theory').scrollIntoView();
  };
  reveal.onclick = () => {
    el('lesson-answer').hidden = !el('lesson-answer').hidden;
    reveal.textContent = el('lesson-answer').hidden ? 'Reveal explanation' : 'Hide explanation';
  };
  play.onclick = () => {
    if (animation) return stop();
    const slider = el(lesson === 'phase' ? 'phase-time' : 'sweep-time');
    if (slider.value === slider.max) slider.value = 0;
    const start = performance.now() - 8000 * slider.valueAsNumber / Number(slider.max);
    function tick(now) {
      slider.value = Math.min(1, (now - start) / 8000) * Number(slider.max);
      draw();
      if (slider.valueAsNumber < Number(slider.max)) animation = requestAnimationFrame(tick);
      else stop();
    }
    play.textContent = 'Pause animation';
    animation = requestAnimationFrame(tick);
  };
  new ResizeObserver(draw).observe(picture);
  draw();
}

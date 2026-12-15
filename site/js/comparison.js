import { drawScene, drawPlot, color } from './plots.js';
import { DEFAULT_SETTINGS } from './simulation.js';

const el = id => document.getElementById(id);
const comparisons = {
  dynamics: ['direct', 'adiabatic', 'IESH', 'Adiabatic ground state', 'Can you see bond energy enter other nuclear modes when the electrons stay in the ground configuration?'],
  attempt: ['direct', 'multibounce', '1.08 eV · parallel', '0.95 eV · nitrogen first', 'Compare the first proposed switches at 328.7 fs. Both the approach energy and orientation differ. Which switch can conserve energy?'],
  lattice: ['direct', { lattice: 'frozen' }, 'Moving Au', 'Frozen Au', 'Compare recoil with and without energy transfer to lattice motion.'],
  orientation: [{ orientation: 'n-down' }, { orientation: 'o-down' }, 'Nitrogen first', 'Oxygen first', 'Watch how the orientation at closest approach differs from the incoming orientation.'],
  incidentEnergy: [{ incidentEnergy: .4 }, 'direct', '0.40 eV', '1.08 eV', 'Align the first bounces to separate flight time from contact dynamics.'],
  couplingScale: [{ couplingScale: .5 }, 'direct', '50% coupling', '100% coupling', 'These runs scale both the electronic coupling and its gradients. Compare the hop histories and nuclear paths.'],
  seed: ['direct', { seed: 2 }, 'Seed 1', 'Seed 2', 'The incoming geometry is identical. Where do different random draws first separate the trajectories?'],
};

function frameAt(frames, time) {
  let lo = 0;
  let hi = frames.length;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (frames[mid].time > time) hi = mid;
    else lo = mid;
  }
  return frames[lo];
}

export function connectComparison(readExample) {
  const selector = el('contrast');
  const alignment = el('alignment');
  const play = el('pair-play');
  const slider = el('pair-seek');
  const status = el('compare-status');
  const pair = el('pair');
  const cancel = el('compare-cancel');
  const retry = el('compare-retry');
  let generation = 0;
  let running = [];
  let runs;
  let offsets;
  let curves;
  let energyLimit;
  let animation;

  function pause() {
    cancelAnimationFrame(animation);
    animation = null;
    play.textContent = 'Play both';
  }

  function cancelRuns() {
    generation++;
    pause();
    for (const stop of running) stop();
    running = [];
    cancel.hidden = true;
  }

  function compute(input) {
    if (typeof input === 'string') return readExample(input);
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      running.push(() => {
        worker.terminate();
        reject(new Error('Stopped'));
      });
      worker.onmessage = ({ data }) => {
        if (data.type === 'trajectory') {
          worker.terminate();
          resolve(data.trajectory);
        } else if (data.type === 'error') reject(new Error(data.message));
        else if (data.type === 'trajectory-progress') status.textContent = 'Computing comparison · ' + data.value.time.toFixed(0) + ' fs';
      };
      worker.onerror = () => reject(new Error('Could not run comparison.'));
      worker.postMessage({ settings: { ...DEFAULT_SETTINGS, ...input }, count: 0 });
    });
  }

  function draw() {
    if (!runs || pair.hidden) return;
    const time = slider.valueAsNumber;
    const predicting = !el('pair-decision').hidden && el('pair-answer').hidden;
    el('pair-time').textContent = time.toFixed(1) + ' fs';
    runs.forEach((run, i) => {
      const side = i ? 'right' : 'left';
      const t = Math.max(0, Math.min(time + offsets[i], run.summary.duration));
      const frame = frameAt(run.frames, t);
      const canvas = el(side + '-scene');
      drawScene(canvas, run, frame);
      const ended = t >= run.summary.duration;
      const label = frame.time.toFixed(1) + ' fs · z ' + frame.height.toFixed(2) + ' Å · r ' + frame.bond.toFixed(2)
        + ' Å · affinity population ' + frame.charge.toFixed(3)
        + (predicting ? '' : ' · vibration ' + frame.vibration.toFixed(3) + ' eV · excitation ' + frame.excitation.toFixed(3) + ' eV');
      el(side + '-state').textContent = label + (ended ? ' · ' + run.summary.result + (run.summary.finalVibration === null ? '' : ' · v ≈ ' + run.summary.finalVibration) : '');
      canvas.setAttribute('aria-label', label);
      const plot = el(side + '-energy');
      plot.hidden = predicting;
      if (predicting) return;
      drawPlot(plot, { xDomain: [Number(slider.min), Number(slider.max)], yDomain: [0, energyLimit * 1.1],
        xLabel: alignment.value === 'bounce' ? 'From first bounce (fs)' : 'Time (fs)', yLabel: 'Energy (eV)', cursor: t - offsets[i], series: curves[i] });
      plot.setAttribute('aria-label', 'Bond and electronic excitation · ' + label);
    });
  }

  function align() {
    if (!runs) return;
    pause();
    const bounces = runs.map(run => run.events.find(e => e.kind === 'bounce')?.time);
    alignment.options[1].disabled = bounces.includes(undefined);
    if (alignment.options[1].disabled) alignment.value = 'absolute';
    offsets = alignment.value === 'bounce' ? bounces : [0, 0];
    curves = runs.map((run, i) => ['vibration', 'excitation'].map((key, j) => ({
      color: j ? color.orange : color.blue, dashed: Boolean(j),
      points: run.frames.map(f => [f.time - offsets[i], f[key]]),
    })));
    energyLimit = Math.max(1, ...curves.flatMap(series => series.flatMap(s => s.points.map(p => p[1]))));
    slider.min = -Math.max(...offsets);
    slider.max = Math.max(...runs.map((run, i) => run.summary.duration - offsets[i]));
    slider.value = selector.value === 'attempt' && alignment.value === 'absolute' ? runs[0].events[0].time : 0;
    draw();
  }

  async function load() {
    cancelRuns();
    const request = generation;
    runs = null;
    pair.hidden = true;
    retry.hidden = true;
    cancel.hidden = false;
    slider.disabled = play.disabled = true;
    el('pair-decision').hidden = true;
    el('pair-answer').hidden = true;
    el('pair-time').textContent = '';
    const key = selector.value;
    const [left, right, a, b, note] = comparisons[key];
    el('left-condition').textContent = a;
    el('right-condition').textContent = b;
    el('compare-note').textContent = note;
    status.textContent = 'Preparing comparison…';
    try {
      const result = await Promise.all([compute(left), compute(right)]);
      if (request !== generation) return;
      running = [];
      runs = result;
      status.textContent = 'Direct preset with the changes shown below · initial v = 3 · solid bond energy · dashed electronic excitation.';
      pair.hidden = false;
      cancel.hidden = true;
      slider.disabled = play.disabled = false;
      if (key === 'attempt') {
        alignment.value = 'absolute';
        el('pair-decision').hidden = false;
        el('predict-pair').hidden = false;
        const attempts = runs.map(run => run.events[0]);
        el('compare-note').textContent = note + ' Available energy / gap (eV) · ' + attempts.map(event =>
          event.directionalKinetic.toFixed(4) + ' / ' + event.gap.toFixed(4)).join(' versus ');
        el('pair-answer').textContent = attempts.map((event, i) => (i ? b : a) + ' · ' + (event.kind === 'hop' ? 'accepted' : 'frustrated')).join('   /   ');
      }
      align();
    } catch (error) {
      if (generation !== request) return;
      cancelRuns();
      status.textContent = error.message;
      retry.hidden = false;
    }
  }

  el('predict-pair').onclick = () => {
    el('pair-answer').hidden = false;
    el('predict-pair').hidden = true;
    draw();
  };
  cancel.onclick = () => {
    cancelRuns();
    status.textContent = 'Comparison stopped.';
    retry.hidden = false;
  };
  slider.oninput = () => { pause(); draw(); };
  play.onclick = () => {
    if (animation) return pause();
    if (slider.valueAsNumber >= Number(slider.max)) slider.value = slider.min;
    const initial = slider.valueAsNumber;
    const start = performance.now();
    const speed = (Number(slider.max) - Number(slider.min)) / 13000;
    let last = 0;
    function tick(now) {
      if (now - last >= 35) {
        slider.value = initial + (now - start) * speed;
        draw();
        last = now;
      }
      if (slider.valueAsNumber >= Number(slider.max)) pause();
      else animation = requestAnimationFrame(tick);
    }
    play.textContent = 'Pause both';
    animation = requestAnimationFrame(tick);
  };
  alignment.onchange = align;
  selector.onchange = retry.onclick = load;
  new ResizeObserver(draw).observe(pair);
  load();
}

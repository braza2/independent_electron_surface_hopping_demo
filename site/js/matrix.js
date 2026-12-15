import { prepare, drawPlot, color } from './plots.js';
import { projectedDOS } from './quantum.js';

const el = id => document.getElementById(id);
const label = i => i === 0 ? 'NO' : 'Au ' + i;

export function connectMatrix(redraw) {
  const panel = el('matrix-lab');
  const matrix = el('matrix');
  const level = el('matrix-level');
  const row = el('matrix-row');
  const col = el('matrix-column');
  const diagonal = () => el('matrix-basis').value === 'eigen';
  let lastSpectrum;
  let previousDOS;
  function selectCell() {
    if (!lastSpectrum) return;
    const n = lastSpectrum.energies.length;
    const basis = Math.max(row.valueAsNumber, col.valueAsNumber) - 1;
    if (basis < 0 || basis >= n || !Number.isInteger(basis)) return;
    if (diagonal()) level.value = row.value;
    else {
      let best = 0;
      for (let i = 1; i < n; i++) {
        const vectors = lastSpectrum.vectors;
        if (Math.abs(vectors[i * n + basis]) > Math.abs(vectors[best * n + basis])) best = i;
      }
      level.value = best + 1;
    }
    redraw();
  }
  panel.ontoggle = redraw;
  matrix.onpointerdown = e => {
    const rect = matrix.getBoundingClientRect();
    row.value = 1 + Math.floor((e.clientY - rect.top) / rect.height * Number(row.max));
    col.value = 1 + Math.floor((e.clientX - rect.left) / rect.width * Number(col.max));
    selectCell();
  };
  row.oninput = col.oninput = selectCell;
  el('matrix-basis').onchange = selectCell;
  el('matrix-grid').onchange = redraw;
  el('dos-width').oninput = redraw;
  level.onchange = () => {
    if (diagonal()) row.value = col.value = level.value;
    redraw();
  };
  new ResizeObserver(() => { if (panel.open && !panel.hidden) redraw(); }).observe(matrix);

  return function render(bath, spectrum, frame, strength) {
    lastSpectrum = spectrum;
    const n = bath.orbitals;
    if (level.options.length !== n) {
      level.replaceChildren(...Array.from({ length: n }, (_, i) => new Option('Level ' + (i + 1), i + 1)));
      level.value = bath.electrons + 1;
      row.max = col.max = n;
      row.value = diagonal() ? level.value : 1;
      col.value = bath.electrons + 1;
    }
    const selected = Number(level.value) - 1;
    const i = Math.max(0, Math.min(n - 1, Math.round(Number(row.value)) - 1));
    const j = Math.max(0, Math.min(n - 1, Math.round(Number(col.value)) - 1));
    const isDiagonal = diagonal();
    function entry(a, b) {
      if (isDiagonal) return a === b ? frame.levels[a] : 0;
      if (a === b) return a === 0 ? frame.u1 - frame.u0 : bath.energies[a - 1];
      return a && b ? 0 : strength * bath.weights[Math.max(a, b) - 1];
    }
    const { ctx, width, height } = prepare(matrix);
    const dx = width / n;
    const dy = height / n;
    const bound = Math.max(3.5, Math.abs(frame.levels[0]), Math.abs(frame.levels.at(-1)));
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const v = entry(a, b);
        ctx.fillStyle = v < 0 ? color.blue : color.orange;
        ctx.globalAlpha = Math.sqrt(Math.abs(v) / bound);
        ctx.fillRect(b * dx, a * dy, dx, dy);
      }
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#d7e2ea';
    ctx.lineWidth = .55;
    for (let a = 0; a < n; a++) ctx.strokeRect(a * dx, a * dy, dx, dy);
    ctx.strokeStyle = color.teal;
    ctx.lineWidth = 2;
    ctx.strokeRect(j * dx, i * dy, dx, dy);
    const name = isDiagonal ? k => 'Level ' + (k + 1) : label;
    const component = isDiagonal ? 0 : Math.max(i, j);
    el('cell-info').textContent = name(i) + ' × ' + name(j) + ' = ' + entry(i, j).toFixed(5) + ' eV.\nLevel ' + (selected + 1)
      + ' · ' + frame.levels[selected].toFixed(4) + ' eV · ' + (100 * frame.character[selected]).toFixed(2) + '% NO. '
      + label(component) + ' amplitude ' + spectrum.vectors[selected * n + component].toFixed(4) + '.';
    const sigma = el('dos-width').valueAsNumber;
    if (previousDOS?.frame !== frame || previousDOS.selected !== selected || previousDOS.sigma !== sigma) {
      previousDOS = { frame, selected, sigma, ...projectedDOS(frame.levels, frame.character, sigma, selected) };
    }
    const { points, component: part, domain, area } = previousDOS;
    drawPlot(el('dos'), { xDomain: domain, yDomain: [0, Math.max(...points.map(p => p[1])) * 1.08],
      series: [{ color: color.orange, points }, { color: color.blue, dashed: true, points: part }],
      cursor: frame.levels[selected], xLabel: 'Energy (eV)', yLabel: 'NO weight / eV' });
    el('dos-info').textContent = 'σ = ' + sigma.toFixed(2) + ' eV · integrated NO weight ' + area.toFixed(5);
    return selected;
  };
}

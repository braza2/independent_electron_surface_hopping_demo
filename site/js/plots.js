export const color = {
  ink: '#243b52', muted: '#566b7f', grid: '#e1e7ee', blue: '#286cac', teal: '#177762',
  orange: '#ac6026', purple: '#7650a1', red: '#ab3d47', grey: '#667587', dark: '#122033',
};

const chartFont = '12px system-ui, sans-serif';

export { prepare, line, circle, text, sphere, chartSpace, axes };

export function arrow(ctx, x, y, endX, endY, stroke, weight = 2) {
  const angle = Math.atan2(endY - y, endX - x);
  const tip = Math.min(7, Math.hypot(endY - y, endX - x) * 0.6);
  line(ctx, x, y, endX, endY, stroke, weight);
  for (const a of [angle - 0.5, angle + 0.5]) {
    line(ctx, endX, endY, endX - tip * Math.cos(a), endY - tip * Math.sin(a), stroke, weight);
  }
}

function prepare(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.font = chartFont;
  ctx.lineWidth = 1;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  return { ctx, width, height };
}

function line(ctx, x1, y1, x2, y2, stroke, weight = 1) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = weight;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function circle(ctx, x, y, radius, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

function text(ctx, label, x, y, fill = color.muted, align = 'left') {
  ctx.textAlign = align;
  ctx.fillStyle = fill;
  ctx.fillText(label, x, y);
}

function sphere(ctx, x, y, radius, palette) {
  const gradient = ctx.createRadialGradient(x - radius * 0.32, y - radius * 0.43, radius * 0.06, x, y, radius);
  gradient.addColorStop(0, palette[0]);
  gradient.addColorStop(0.52, palette[1]);
  gradient.addColorStop(1, palette[2]);
  circle(ctx, x, y, radius, gradient);
}

export function drawScene(canvas, trajectory, frame, options = {}) {
  const { ctx, width, height } = prepare(canvas);
  const bg = ctx.createRadialGradient(width * 0.52, height * 0.57, 0, width * 0.52, height * 0.56, width * 0.65);
  bg.addColorStop(0, '#243651');
  bg.addColorStop(1, '#111d2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  if (!frame) {
    text(ctx, 'Loading trajectory', width / 2, height / 2, '#c2d0e1', 'center');
    return;
  }
  const baseline = height - 52;
  const az = options.azimuth * Math.PI / 180;
  const el = options.elevation * Math.PI / 180;
  const scale = options.rotate ? Math.min(width / 30, (height - 20) / 28) : Math.min((baseline - 16) / 12, width / 26);
  const originX = width * 0.51;
  const anchor = [trajectory.frames[0].xyz[0], trajectory.frames[0].xyz[1]];
  const project = (x, y, z) => {
    if (!options.rotate) return [(x - 0.43 * y) * scale, -(z - 0.2 * y) * scale, y];
    const depth = x * Math.sin(az) + y * Math.cos(az);
    return [(x * Math.cos(az) - y * Math.sin(az)) * scale, (depth * Math.sin(el) - z * Math.cos(el)) * scale,
      depth * Math.cos(el) + z * Math.sin(el)];
  };
  const atomPosition = (x, y, z) => {
    const [dx, dy, depth] = project(x - anchor[0], y - anchor[1], z);
    return [originX + dx, (options.rotate ? height / 2 : baseline) + dy, depth];
  };
  for (let z = 0; !options.rotate && z <= 10; z += 2) {
    const py = baseline - z * scale;
    line(ctx, 37, py, width - 18, py, z === 0 ? '#7584986e' : '#8298b832');
    text(ctx, String(z), 29, py + 4, '#aabad0', 'right');
  }
  if (!options.rotate) text(ctx, 'Å', 24, 16, '#aabad0', 'center');

  const mag = options.magnify ?? 1;
  const gold = trajectory.gold.map(([x, y, z], i) => [
    ...atomPosition(x + mag * frame.gold[3 * i], y + mag * frame.gold[3 * i + 1], z + mag * frame.gold[3 * i + 2]), z,
  ]);
  gold.sort((a, b) => options.rotate ? a[2] - b[2] : a[3] - b[3] || a[2] - b[2]);
  for (const [px, py, , layer] of gold) {
    if (px < 31 || px > width + 10) continue;
    const palette = layer < -1 ? ['#d4ab67', '#a7763b', '#57442f'] : ['#ffe2a2', '#d2a35d', '#745837'];
    const radius = Math.max(4.5, Math.min(12, scale * 0.49));
    sphere(ctx, px, py, radius, palette);
  }
  const nitrogen = atomPosition(...frame.xyz.slice(0, 3)).slice(0, 2);
  const oxygen = atomPosition(...frame.xyz.slice(3, 6)).slice(0, 2);
  const radius = Math.max(9, Math.min(15, scale * 0.57));
  if (options.halo) {
    const x = (nitrogen[0] + oxygen[0]) / 2;
    const y = (nitrogen[1] + oxygen[1]) / 2;
    const halo = ctx.createRadialGradient(x, y, 0, x, y, radius * 4);
    halo.addColorStop(0, 'rgba(86,242,219,' + Math.sqrt(Math.min(1, frame.charge)) + ')');
    halo.addColorStop(1, 'rgba(86,242,219,0)');
    circle(ctx, x, y, radius * 4, halo);
  }
  line(ctx, ...nitrogen, ...oxygen, '#dae5f0', Math.max(3, radius * 0.37));
  sphere(ctx, ...nitrogen, radius, ['#c5e1ff', '#6faaf1', '#32649c']);
  sphere(ctx, ...oxygen, radius * 0.95, ['#ffccbd', '#e88579', '#9c4a4b']);
  ctx.font = 'bold 12px system-ui, sans-serif';
  const labelAtom = (label, point, other) => {
    const angle = Math.atan2(point[1] - other[1], point[0] - other[0]);
    text(ctx, label, point[0] + (radius + 12) * Math.cos(angle),
      point[1] + (radius + 12) * Math.sin(angle) + 4, '#f4f8fc', 'center');
  };
  labelAtom('N', nitrogen, oxygen);
  labelAtom('O', oxygen, nitrogen);
  if (options.forces && frame.forces) {
    for (const [i, atom] of [nitrogen, oxygen].entries()) {
      const [dx, dy] = project(...frame.forces.slice(i * 3, i * 3 + 3));
      arrow(ctx, ...atom, atom[0] + dx * 8 / scale, atom[1] + dy * 8 / scale, '#93ffcb', 2.5);
    }
  }
  if (options.theta) {
    const angle = frame.theta;
    const x = width - 63;
    const y = 55;
    circle(ctx, x, y, 45, '#112036e0');
    line(ctx, x, y, x, y - 36, '#aabad0');
    arrow(ctx, x, y, x + 34 * Math.sin(angle), y - 34 * Math.cos(angle), '#ffcc75');
    ctx.beginPath();
    ctx.arc(x, y, 18, -Math.PI / 2, angle - Math.PI / 2);
    ctx.stroke();
    text(ctx, 'θ ' + (angle * 180 / Math.PI).toFixed(1) + '°', x, y + 15, 'white', 'center');
  }
}

export function spectrumEnergyDomain(trajectory) {
  let low = Infinity;
  let high = -Infinity;
  for (const frame of trajectory.frames) {
    const bare = frame.u1 - frame.u0;
    low = Math.min(low, bare, frame.levels[0]);
    high = Math.max(high, bare, frame.levels.at(-1));
  }
  // The extreme eigenvalues at full coupling bound those at weaker coupling too.
  return [Math.min(-4, 2 * Math.floor((low - 0.1) / 2)), Math.max(4, 2 * Math.ceil((high + 0.1) / 2))];
}

export function drawSpectrum(canvas, trajectory, frame, energyDomain, mode, selected, event = null) {
  const { ctx, width, height } = prepare(canvas);
  if (!frame) return null;
  const left = 37;
  const right = width - 9;
  const middle = (left + right) / 2;
  const bare = frame.u1 - frame.u0;
  const [yMin, yMax] = energyDomain;
  const position = value => height - 17 - (value - yMin) * (height - 41) / (yMax - yMin);
  const levelPositions = frame.levels.map(position);

  text(ctx, 'Bare orbitals', (left + middle) / 2, 12, color.ink, 'center');
  text(ctx, mode === 'character' ? 'Adiabatic orbitals' : 'Mixed orbitals', (middle + right) / 2, 12, color.ink, 'center');
  for (const value of ticks(energyDomain, 6)) {
    const dashed = value === 0;
    const y = position(value);
    if (dashed) ctx.setLineDash([4, 4]);
    line(ctx, left, y, right, y, dashed ? '#758399' : color.grid);
    ctx.setLineDash([]);
    text(ctx, axisNumber(value), left - 7, y + 4, color.muted, 'right');
  }
  text(ctx, 'eV', 9, 14, color.muted);
  text(ctx, 'Fermi level', left + 5, position(0) - 5, color.muted);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 17, right - left, height - 27);
  ctx.clip();
  for (const e of trajectory.metal) line(ctx, left + 6, position(e), middle - 20, position(e), '#8b9caf9e');
  line(ctx, left + 7, position(bare), middle - 11, position(bare), '#ae671f', 2.8);
  if (bare >= yMin && bare <= yMax) text(ctx, 'NO', middle - 16, Math.max(25, position(bare) - 4), '#a05c1d', 'right');
  if (mode === 'affinity') {
    ctx.strokeStyle = color.blue;
    ctx.strokeRect(left + 3, position(bare) - 6, middle - left - 10, 12);
  }

  for (let i = 0; i < frame.levels.length; i++) {
    const y = levelPositions[i];
    const character = frame.character[i];
    const start = middle + 12;
    const end = right - 16;
    line(ctx, start, y, end, y, '#9aabbb', i === selected ? 2 : 1);
    if (character > 0.004) {
      line(ctx, start, y, start + (end - start) * Math.min(1, Math.sqrt(character)), y, '#aa631d', 1.15 + 2.8 * character);
    }
    if (mode === 'active') {
      const groundFilled = i < trajectory.metal.length / 2;
      if (frame.active[i]) circle(ctx, end + 7, y, groundFilled ? 2.2 : 3.4, groundFilled ? color.blue : color.teal);
      else if (groundFilled) {
        circle(ctx, end + 7, y, 3.3, color.blue);
        circle(ctx, end + 7, y, 1.9, '#fff');
      }
    }
    if (mode === 'population' && frame.population[i] > 0.005) {
      circle(ctx, end + 7, y, 1 + 2.2 * Math.sqrt(Math.min(1, frame.population[i])), color.teal);
    }
  }
  if (event?.to !== undefined) {
    const start = middle + 5;
    const end = right - 4;
    ctx.setLineDash([3, 3]);
    line(ctx, start, levelPositions[event.from], end, levelPositions[event.from], color.blue, 1.65);
    ctx.setLineDash([]);
    line(ctx, start, levelPositions[event.to], end, levelPositions[event.to], color.teal, 1.9);
  }
  if (selected !== null && selected !== event?.to && selected !== event?.from) {
    const y = levelPositions[selected];
    ctx.strokeStyle = color.blue;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(middle + 6, y - 5, right - middle - 5, 10);
  }
  ctx.restore();
  return { middle, levels: levelPositions };
}

function niceStep(span, count) {
  const step = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(step));
  const fraction = step / magnitude;
  const base = fraction < 1.5 ? 1 : fraction < 3 ? 2 : fraction < 7 ? 5 : 10;
  return base * magnitude;
}

function ticks(domain, count) {
  const [min, max] = domain;
  const step = niceStep(max - min, count);
  const values = [];
  for (let k = Math.ceil(min / step - 1e-8); k * step <= max + step * 1e-8; k++) values.push(k * step);
  return values;
}

function axisNumber(value) {
  return String(Number(value.toPrecision(4))).replace('-', '−');
}

function chartSpace(canvas, xDomain, yDomain) {
  const { ctx, width, height } = prepare(canvas);
  const left = width > 430 ? 53 : 42;
  const right = Math.max(left + 3, width - 13);
  const top = 14;
  const bottom = Math.max(top + 3, height - 42);
  const x = value => left + (value - xDomain[0]) * (right - left) / (xDomain[1] - xDomain[0]);
  const y = value => bottom - (value - yDomain[0]) * (bottom - top) / (yDomain[1] - yDomain[0]);
  const fromX = pixel => xDomain[0] + (pixel - left) * (xDomain[1] - xDomain[0]) / (right - left);
  const fromY = pixel => yDomain[0] + (bottom - pixel) * (yDomain[1] - yDomain[0]) / (bottom - top);
  return { ctx, width, height, left, right, top, bottom, x, y, fromX, fromY, xDomain, yDomain };
}

function axes(space, xLabel, yLabel, grid = true) {
  const { ctx, width, height, left, right, top, bottom, x, y, xDomain, yDomain } = space;
  const xTicks = ticks(xDomain, width < 380 ? 4 : 6);
  for (const value of xTicks) {
    const pos = x(value);
    if (grid) line(ctx, pos, top, pos, bottom, color.grid);
    text(ctx, axisNumber(value), pos, bottom + 15, color.muted, 'center');
  }
  for (const value of ticks(yDomain, 5)) {
    const pos = y(value);
    if (grid) line(ctx, left, pos, right, pos, value === 0 ? '#aab8c7' : color.grid);
    text(ctx, axisNumber(value), left - 7, pos + 4, color.muted, 'right');
  }
  line(ctx, left, top, left, bottom, '#aab8c7');
  line(ctx, left, bottom, right, bottom, '#aab8c7');
  text(ctx, xLabel, (left + right) / 2, height - 5, color.ink, 'center');
  ctx.save();
  ctx.translate(10, (top + bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  text(ctx, yLabel, 0, 0, color.ink, 'center');
  ctx.restore();
}

function drawSeries(ctx, x, y, item) {
  if (item.points.length > 1 && item.line !== false) {
    ctx.strokeStyle = item.color;
    ctx.lineWidth = item.dashed ? 1.7 : 2;
    ctx.setLineDash(item.pattern ?? (item.dashed ? [5, 4] : []));
    ctx.beginPath();
    item.points.forEach(([a, b], i) => {
      if (i === 0) ctx.moveTo(x(a), y(b));
      else ctx.lineTo(x(a), y(b));
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (!item.markers) return;
  for (const [a, b, error] of item.points) {
    if (error !== undefined && error !== null) {
      const stroke = item.color;
      line(ctx, x(a), y(b - error), x(a), y(b + error), stroke, 1.2);
      line(ctx, x(a) - 3, y(b - error), x(a) + 3, y(b - error), stroke);
      line(ctx, x(a) - 3, y(b + error), x(a) + 3, y(b + error), stroke);
    }
    circle(ctx, x(a), y(b), item.line === false ? 3.2 : 2.4, item.color);
  }
}

export function drawPlot(canvas, { series, xDomain, yDomain, xLabel, yLabel, cursor, markers = [], band, empty }) {
  const space = chartSpace(canvas, xDomain, yDomain);
  const { ctx, left, right, top, bottom, x, y } = space;
  if (band) {
    ctx.fillStyle = '#eaf2f8';
    const y0 = y(Math.min(yDomain[1], band[1]));
    const y1 = y(Math.max(yDomain[0], band[0]));
    ctx.fillRect(left, y0, right - left, y1 - y0);
  }
  axes(space, xLabel, yLabel);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, right - left, bottom - top);
  ctx.clip();
  for (const item of series) drawSeries(ctx, x, y, item);
  for (const { value, color: stroke } of markers) line(ctx, x(value), bottom, x(value), bottom - 8, stroke, 1.6);
  if (cursor !== undefined && cursor !== null) {
    ctx.setLineDash([3, 4]);
    line(ctx, x(cursor), top, x(cursor), bottom, '#375573', 1.05);
    ctx.setLineDash([]);
  }
  ctx.restore();
  if (empty) text(ctx, empty, (left + right) / 2, (top + bottom) / 2, color.muted, 'center');
  return space;
}

function gapColor(value) {
  const amplitude = Math.min(Math.abs(value) / 4, 1);
  const zero = [250, 248, 242];
  const pole = value < 0 ? [47, 116, 166] : [190, 80, 52];
  const values = zero.map((component, i) => Math.round(component + amplitude * (pole[i] - component)));
  return 'rgb(' + values.join(',') + ')';
}

export function drawGapMap(canvas, map, trajectory, frame, forces) {
  const space = chartSpace(canvas, map.xDomain, map.yDomain);
  const { ctx, left, right, top, bottom, x, y } = space;
  for (let i = 0; i < map.width - 1; i++) {
    const x0 = map.xDomain[0] + i * map.dx;
    for (let j = 0; j < map.height - 1; j++) {
      const y0 = map.yDomain[0] + j * map.dy;
      const value = (map.values[i][j] + map.values[i + 1][j] + map.values[i][j + 1] + map.values[i + 1][j + 1]) / 4;
      ctx.fillStyle = gapColor(value);
      ctx.fillRect(x(x0), y(y0 + map.dy), x(x0 + map.dx) - x(x0) + 0.3, y(y0) - y(y0 + map.dy) + 0.3);
    }
  }
  axes(space, 'N–O bond length (Å)', 'NO height (Å)', false);
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, right - left, bottom - top);
  ctx.clip();
  for (const [a, b] of map.crossings) line(ctx, x(a[0]), y(a[1]), x(b[0]), y(b[1]), '#222e3d', 1.65);
  if (forces) {
    for (let i = 3; i < map.width - 1; i += 5) {
      for (let j = 3; j < map.height - 1; j += 6) {
        const px = x(map.xDomain[0] + i * map.dx);
        const py = y(map.yDomain[0] + j * map.dy);
        const dr = (map.values[i - 1][j] - map.values[i + 1][j]) / (2 * map.dx);
        const dz = (map.values[i][j - 1] - map.values[i][j + 1]) / (2 * map.dy);
        if (Math.hypot(dr, dz) < 1e-5) continue;
        const u = x(dr) - x(0);
        const v = y(dz) - y(0);
        const length = Math.hypot(u, v);
        arrow(ctx, px, py, px + 12 * u / length, py + 12 * v / length, '#253c51b0', 1.3);
      }
    }
  }
  if (trajectory && frame) {
    const past = trajectory.filter(p => p.time <= frame.time);
    for (let i = 1; i < past.length; i++) {
      const a = past[i - 1];
      const b = past[i];
      ctx.globalAlpha = .15 + .85 * Math.exp((b.time - frame.time) / 90);
      line(ctx, x(a.bond), y(a.height), x(b.bond), y(b.height), '#193550', 2);
    }
    ctx.globalAlpha = 1;
    for (const point of past) {
      const px = x(point.bond);
      const py = y(point.height);
      if (point.kind === 'hop') circle(ctx, px, py, 3.5, color.teal);
      if (point.kind === 'frustrated') {
        line(ctx, px - 3, py - 3, px + 3, py + 3, color.dark, 1.5);
        line(ctx, px + 3, py - 3, px - 3, py + 3, color.dark, 1.5);
      }
    }
    circle(ctx, x(frame.bond), y(frame.height), 6, '#fff');
    circle(ctx, x(frame.bond), y(frame.height), 4, '#202d42');
  }
  ctx.restore();
  return space;
}

export function drawEnsemble(canvas, summaries) {
  const counts = new Map();
  for (const { finalVibration } of summaries) {
    if (finalVibration !== null) counts.set(finalVibration, (counts.get(finalVibration) || 0) + 1);
  }
  const end = Math.max(4, ...counts.keys());
  const yMax = Math.max(4, ...counts.values());
  const space = chartSpace(canvas, [-0.55, end + 0.55], [0, yMax]);
  const { ctx, left, right, top, bottom, x, y, height, width } = space;
  for (const n of ticks([0, yMax], 4)) {
    line(ctx, left, y(n), right, y(n), color.grid);
    text(ctx, String(n), left - 7, y(n) + 4, color.muted, 'right');
  }
  const xStep = width < 420 && end > 10 ? 2 : 1;
  const barWidth = (x(1) - x(0)) * 0.57;
  for (let k = 0; k <= end; k++) {
    if (k % xStep === 0) text(ctx, String(k), x(k), bottom + 15, color.muted, 'center');
    const count = counts.get(k);
    if (!count) continue;
    ctx.fillStyle = color.blue;
    ctx.fillRect(x(k) - barWidth / 2, y(count), barWidth, bottom - y(count));
    if (count < yMax) text(ctx, String(count), x(k), y(count) - 5, color.ink, 'center');
  }
  line(ctx, left, bottom, right, bottom, '#aab8c7');
  text(ctx, 'Final vibrational state v', (left + right) / 2, height - 5, color.ink, 'center');
  if (counts.size === 0) text(ctx, 'No scattered trajectories yet', (left + right) / 2, (top + bottom) / 2, color.muted, 'center');
  return counts;
}

export function makeLegend(container, entries) {
  container.replaceChildren(...entries.map(({ label, color: stroke, dashed, markers, gradient }) => {
    const item = document.createElement('span');
    const sample = document.createElement('i');
    sample.setAttribute('aria-hidden', 'true');
    if (stroke) sample.style.setProperty('--series', stroke);
    if (dashed) sample.className = 'dashed';
    if (markers) sample.className = 'point';
    if (gradient) sample.className = 'gradient';
    item.append(sample, label);
    return item;
  }));
}

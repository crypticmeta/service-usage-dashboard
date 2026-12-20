import { dateLabel as label } from './filters.js';

// One point per calendar day. A null splits both the stroke and area paths.
const ticks = [0, 1, 2, 3, 4];
const fmt = n => n.toLocaleString('en-US', { maximumFractionDigits: 3 });

export function axisStep(values) {
  const rough = Math.max(0, ...values.filter(Number.isFinite)) / 4 || 1;
  const step = 10 ** Math.floor(Math.log10(rough));
  return step * [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * step >= rough);
}

function plot(root, dates, values, unit, id) {
  const step = axisStep(values);
  const x = i => dates.length === 1 ? 50 : 100 * i / (dates.length - 1);
  const y = v => 100 - 25 * v / step;
  const lines = [];
  let segment = [];
  values.forEach((v, i) => {
    if (v == null) {
      segment = [];
    } else {
      if (!segment.length) lines.push(segment);
      segment.push([x(i), y(v)]);
    }
  });
  const paths = lines.map(points => {
    const stroke = 'M' + points.join(' L');
    const area = stroke + 'V100 H' + points[0][0] + 'Z';
    return '<path d="' + area + '" fill="url(#' + id + ')"/>' +
      '<path d="' + stroke + '" class="trace" vector-effect="non-scaling-stroke"/>';
  }).join('');

  // Only numeric coordinates, generated labels and internal identifiers enter SVG.
  root.innerHTML = `
    <div class="y-axis">${ticks.map(n => '<span>' + fmt((4 - n) * step) +
      (unit === '%' ? '%' : '') + '</span>').join('')}</div>
    <div class="graph">
      <div class="guides">${'<i></i>'.repeat(5)}</div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
          <stop stop-color="currentColor" stop-opacity=".16"/>
          <stop offset="1" stop-color="currentColor" stop-opacity=".015"/>
        </linearGradient></defs>
        ${paths}
      </svg>
      <div class="cursor" hidden><b></b></div>
      <output hidden></output>
    </div>
    <div class="x-axis"></div>`;
  const graph = root.querySelector('.graph');
  const axis = root.querySelector('.x-axis');
  const cursor = graph.querySelector('.cursor');
  const tip = graph.querySelector('output');
  const dot = cursor.querySelector('b');

  // Leave at least one fifth of the plot between whole-day labels on phones.
  const span = dates.length - 1;
  let intervals = Math.min(4, span);
  while (intervals > 1 && Math.floor(span / intervals) <= span / 5) intervals--;
  for (let i = 0; i <= intervals; i++) {
    const index = intervals ? Math.round(i * span / intervals) : 0;
    const tick = document.createElement('span');
    tick.style.left = x(index) + '%';
    tick.textContent = label(dates[index]);
    axis.append(tick);
  }
  for (const points of lines) {
    const marker = document.createElement('span');
    marker.className = 'endpoint';
    const [left, top] = points.at(-1);
    marker.style.left = left + '%';
    marker.style.top = top + '%';
    graph.append(marker);
  }
  if (!lines.length) {
    root.querySelector('.y-axis').replaceChildren();
    root.querySelector('.guides').remove();
    const empty = document.createElement('span');
    empty.className = 'no-values';
    empty.textContent = 'No measurements in this period';
    graph.append(empty);
  }
  return index => {
    cursor.hidden = tip.hidden = index == null;
    if (index == null) return;
    const v = values[index];
    cursor.style.left = x(index) + '%';
    dot.hidden = v == null;
    if (v != null) dot.style.top = y(v) + '%';
    tip.style.left = 'clamp(54px, ' + x(index) + '%, 100% - 54px)';
    tip.textContent = label(dates[index]) + ' · ' + (v == null ? 'N/A' :
      (unit === '%' ? v.toFixed(2) : fmt(v)) + unit);
  };
}

// A native range thumb is inset at both edges. The SVG spans the full plot.
export function dayAt(clientX, bounds, length) {
  const fraction = (clientX - bounds.left) / bounds.width;
  return Math.round(Math.max(0, Math.min(1, fraction)) * (length - 1));
}

export function drawCharts(service, dates) {
  const days = service.days;
  const roots = [...document.querySelectorAll('.chart')];
  const paint = [
    plot(roots[0], dates, days.map(d => d?.errorRate), '%', 'errors'),
    plot(roots[1], dates, days.map(d => d?.p95_ms), ' ms', 'latency'),
  ];
  const show = index => paint.forEach(fn => fn(index));
  if (dates.length === 1) return;
  roots.forEach(root => {
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = 0;
    slider.max = dates.length - 1;
    slider.value = dates.length - 1;
    const measure = root.parentElement.querySelector('h3').textContent;
    slider.setAttribute('aria-label', service.name + ' ' + measure + ' by day');
    const update = () => {
      const index = Number(slider.value);
      const day = days[index];
      const rate = day?.errorRate == null ? 'unavailable' : day.errorRate.toFixed(2) + '%';
      const latency = day?.p95_ms == null ? 'unavailable' : day.p95_ms + ' ms';
      slider.setAttribute('aria-valuetext', label(dates[index]) +
        ', error rate ' + rate + ', P95 latency ' + latency);
      show(index);
    };
    slider.oninput = slider.onfocus = update;
    slider.onblur = () => show(null);
    slider.onkeydown = e => { if (e.key === 'Escape') show(null); };
    const graph = root.querySelector('.graph');
    const point = e => {
      slider.value = dayAt(e.clientX, graph.getBoundingClientRect(), dates.length);
      update();
    };
    graph.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      // Suppress the follow-up mouse press that would blur the slider after a tap.
      e.preventDefault();
      slider.focus({ preventScroll: true });
      graph.setPointerCapture(e.pointerId);
      point(e);
    };
    graph.onpointermove = e => {
      if (e.isPrimary && (e.pointerType === 'mouse' || e.buttons)) point(e);
    };
    graph.onpointercancel = () => show(null);
    graph.onpointerleave = e => { if (e.pointerType === 'mouse') show(null); };
    graph.append(slider);
  });
}

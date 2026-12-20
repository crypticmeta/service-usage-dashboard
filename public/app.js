import { drawCharts } from './chart.js';
import { dateLabel, filterUsage, presetRange, rangeError } from './filters.js';

const $ = selector => document.querySelector(selector);
const filter = $('#service');
const query = $('#query');
const rangeDialog = $('#range-dialog');
const from = $('#from');
const to = $('#to');
const integer = new Intl.NumberFormat('en-US');
const dayLabel = date => data.dates.includes(date) ? dateLabel(date) : 'Unknown date';
const percent = value => value == null ? 'N/A' : value.toFixed(2) + '%';
const count = value => value == null ? 'N/A' : integer.format(value);
const latency = value => value == null ? 'N/A' : count(value) + ' ms';

let data;
let view;
let order = 'errorChange';
let ascending = false;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const paths = {
  magnifier: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
  report: 'M5 3h10l4 4v14H5zM9 16v-3m3 3V9m3 7v-5',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
  picture: 'M3 4h18v16H3zM3 17l5-5 4 4 3-3 6 6M17 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  card: 'M3 5h18v14H3zM3 10h18M7 15h3',
  bell: 'M5 10a7 7 0 1 1 14 0v4l2 4H3l2-4zM10 21h4',
  book: 'M5 4q0-1 2-1h12v17H7q-2 0-2-2zM5 18q0-2 2-2h12M9 7h6M9 11h4',
  up: 'M12 20V4m-6 6 6-6 6 6',
  down: 'M12 4v16m-6-6 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  sort: 'm7 9 5-5 5 5M7 15l5 5 5-5',
};

function serviceIcon(name) {
  const match = [
    [/catalog|search/, 'magnifier'], [/export|report/, 'report'],
    [/sign-in|auth/, 'lock'], [/edge|gateway/, 'globe'],
    [/preview|media/, 'picture'], [/order|payment/, 'card'],
    [/mail|notif/, 'bell'],
  ].find(([pattern]) => pattern.test(name));
  return icon(match?.[1] || 'book');
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

function delta(value, isRate) {
  if (value == null) return element('span', 'N/A', 'muted');
  const magnitude = Math.abs(value);
  const number = isRate ? (magnitude > 0 && magnitude < 0.005 ? '<0.01' :
    magnitude.toFixed(2)) + ' pp' : latency(magnitude);
  const direction = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
  const span = element('span', null, 'delta ' + direction);
  if (value) {
    span.append(icon(direction), element('span', value > 0 ? 'Increase of ' : 'Decrease of ', 'sr-only'));
  }
  span.append(number);
  return span;
}

function renderFocus(service) {
  const current = service.days.at(-1);
  const previous = data.services.find(s => s.name === service.name).days[data.dates.indexOf(view.priorDate)];
  $('#focus-name').replaceChildren(serviceIcon(service.name), service.name);
  let reason = service.region;
  if (view.services.length > 1) {
    if (!view.canCompare) reason = 'Highest error rate';
    else if (service.errorChange > 0) reason = 'Largest increase in error rate';
  }
  $('#reason').textContent = reason;
  function measure(selector, latest, before, change) {
    const strong = element('strong', latest);
    const reading = $(selector + ' .reading');
    reading.replaceChildren(strong);
    if (change != null) {
      reading.append(delta(change, selector === '.error-rate'), element('span', 'from ' + before, 'muted'));
    } else {
      reading.append(element('span', latest === 'N/A' ? 'No measurement on ' +
        dayLabel(view.dates.at(-1)) : 'Comparison unavailable', 'muted'));
    }
  }
  measure('.error-rate', percent(current?.errorRate), percent(previous?.errorRate), service.errorChange);
  measure('.latency', latency(current?.p95_ms), latency(previous?.p95_ms), service.latencyChange);
  drawCharts(service, view.dates);
}

const overview = [
  ['name', 'Service'], ['region', 'Region'], ['errorRate', 'Error rate'],
  ['errorChange', '7d change'], ['p95_ms', 'P95 latency'], ['latencyChange', '7d change'],
];
const historyColumns = [
  ['date', 'Date'], ['requests', 'Requests'], ['errors', 'Errors'],
  ['errorRate', 'Error rate'], ['p95_ms', 'P95 latency'],
];

function compare(a, b) {
  const av = a[order], bv = b[order];
  if (av == null || bv == null) return Number(av == null) - Number(bv == null);
  return (ascending ? 1 : -1) * (typeof av === 'string' ? av.localeCompare(bv) : av - bv);
}

function renderTable(selected) {
  const columns = selected ? historyColumns : overview;
  const body = $('tbody');
  const header = element('tr');
  $('table').classList.toggle('daily', Boolean(selected));
  $('#table-title').textContent = selected ? 'Daily breakdown' : 'Service comparison';
  if (query.value.trim() && !selected) {
    $('#table-title').append(' · ' + view.matches.length + ' of ' + data.services.length);
  }
  $('#reset').lastChild.textContent = query.value.trim() ? 'Back to matches' : 'All services';
  $('#legend').textContent = selected ? 'pp = percentage points' : 'Change over 7 days · pp = percentage points';
  $('#reset').hidden = !selected;
  for (const [key, title] of columns) {
    const th = element('th');
    th.scope = 'col';
    const sort = element('button', title);
    const active = order === key;
    if (key.endsWith('Change')) {
      sort.setAttribute('aria-label', title + ' in ' + (key === 'errorChange' ? 'error rate' : 'P95 latency'));
    }
    if (active) th.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
    sort.append(icon(active ? (ascending ? 'up' : 'down') : 'sort'));
    sort.onclick = () => {
      ascending = active ? !ascending : ['name', 'region'].includes(key);
      order = key;
      renderTable(selected);
      $('th[aria-sort] button').focus({ preventScroll: true });
    };
    th.append(sort);
    header.append(th);
  }
  $('thead').replaceChildren(header);
  const records = selected
    ? selected.days.map((day, i) => ({ date: view.dates[i], ...day }))
    : view.services.map(s => ({ ...s, ...s.days.at(-1) }));
  body.replaceChildren();
  for (const item of records.sort(compare)) {
    const row = element('tr');
    if (!selected) {
      const button = element('button', item.name, 'service-link');
      button.prepend(serviceIcon(item.name));
      button.setAttribute('aria-label', 'View ' + item.name);
      button.onclick = () => choose(item.name, true);
      const name = element('th');
      name.scope = 'row';
      name.append(button);
      const rate = element('td');
      rate.append(delta(item.errorChange, true));
      const ms = element('td');
      ms.append(delta(item.latencyChange, false), icon('right'));
      row.append(name, element('td', item.region, 'region'), element('td', percent(item.errorRate)),
        rate, element('td', latency(item.p95_ms)), ms);
      if (item.name === view.services[0].name) row.className = 'highlight';
      row.onclick = event => { if (!event.target.closest('button')) button.click(); };
    } else {
      const date = element('th', dayLabel(item.date));
      date.scope = 'row';
      row.append(date, element('td', count(item.requests)), element('td', count(item.errors)),
        element('td', percent(item.errorRate)), element('td', latency(item.p95_ms)));
    }
    body.append(row);
  }
}

function render() {
  const params = new URLSearchParams(location.search);
  const priorView = view;
  view = filterUsage(data, params);
  const first = view.dates[0];
  const last = view.dates.at(-1);
  const searchText = params.get('q') || '';
  if (query.value !== searchText) query.value = searchText;
  $('#clear').hidden = !searchText;
  const label = searchText.trim() ? 'All matches' : 'All services';
  filter.replaceChildren(new Option(label, ''), ...view.matches.map(name => new Option(name, name)));
  filter.value = view.selected;
  filter.disabled = !view.matches.length;

  const year = last.slice(0, 4);
  $('#period').textContent = dayLabel(last) + ', ' + year + (view.priorDate
    ? ' compared with ' + dayLabel(view.priorDate) : ' · No prior week in snapshot');
  const rangeLabel = dayLabel(first) + (first === last ? '' : ' – ' + dayLabel(last));
  $('#date-range').textContent = rangeLabel;
  $('#dates').setAttribute('aria-label', 'Date range, ' + rangeLabel + ', ' + year);
  for (const button of document.querySelectorAll('.range button')) {
    const days = Number(button.dataset.days);
    const range = presetRange(data.dates, last, days);
    button.disabled = !range;
    button.title = range ? dayLabel(range[0]) + ' – ' + dayLabel(range[1]) :
      'Choose a later end date to see ' + days + ' days';
    button.setAttribute('aria-pressed', String(range?.[0] === first && range?.[1] === last));
  }

  const focus = view.services[0];
  $('#dashboard').hidden = !focus;
  $('#empty').hidden = Boolean(focus);
  if (!focus) {
    $('#message').textContent = 'No matching services.';
    return;
  }
  if (view.selected !== priorView?.selected || view.canCompare !== priorView?.canCompare) {
    order = view.selected ? 'date' : view.canCompare ? 'errorChange' : 'errorRate';
    ascending = false;
  }
  renderFocus(focus);
  renderTable(view.selected ? focus : null);
  $('#message').textContent = view.services.length + (view.services.length === 1
    ? ' matching service. Charts for ' : ' matching services. Charts for ') +
    focus.name + ', ' + rangeLabel + '.';
}

function navigate(changes, replace = false) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.href !== location.href) {
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  }
  render();
}

function choose(name, moveFocus = false) {
  navigate({ service: name });
  if (moveFocus) {
    filter.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function renderIssues() {
  $('#issue-count').textContent = data.issues.length;
  $('#summary').textContent = data.received + ' source records · ' + data.included + ' of ' +
    data.services.length * data.dates.length + ' service-days included. ' +
    (data.demo ? 'These records are synthetic.' : 'The original file is unchanged.');
  const list = $('#issues');
  list.replaceChildren();
  for (const issue of data.issues) {
    const entry = element('li');
    const detail = element('p', issue.detail);
    const ref = issue.row ? ' · Record ' + issue.row : '';
    const name = typeof issue.service === 'string' ? issue.service : 'Unknown service';
    entry.append(element('strong', issue.kind), element('span',
      dayLabel(issue.date) + ' · ' + name + ref, 'muted'), detail);
    list.append(entry);
  }
  if (!data.issues.length) list.append(element('li', 'No issues detected.'));
}

async function load() {
  const message = $('#message');
  $('#retry').hidden = true;
  message.textContent = 'Loading service data…';
  try {
    const response = await fetch('/api/usage', { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Unavailable');
    data = await response.json();
    if (!data.services?.length) throw new Error('No services');
    for (const input of [from, to]) {
      input.min = data.dates[0];
      input.max = data.dates.at(-1);
    }
    const bounds = dayLabel(data.dates[0]) + ' – ' + dayLabel(data.dates.at(-1)) + ', ' +
      data.dates[0].slice(0, 4);
    $('#demo').hidden = !data.demo;
    $('#source').textContent = (data.demo ? 'Synthetic demo' : 'Local snapshot') + ' · ' + bounds;
    $('#date-limits').textContent = 'Available dates are ' + bounds + '.';
    renderIssues();
    render();
    message.className = 'sr-only';
    query.disabled = $('#dates').disabled = $('#quality').disabled = false;
  } catch {
    message.textContent = 'Could not load the snapshot. Check the local server and data file, then retry.';
    $('#retry').hidden = false;
  }
}

filter.onchange = () => choose(filter.value);
window.onpopstate = () => { if (data) render(); };
$('#retry').onclick = load;
$('#quality').onclick = () => $('#audit').showModal();
$('#close').onclick = () => $('#audit').close();
$('#reset').prepend(icon('back'));
$('#reset').onclick = () => choose('', true);
query.oninput = () => navigate({ q: query.value, service: '' }, true);
$('#clear').onclick = $('#clear-empty').onclick = () => {
  navigate({ q: '' }, true);
  query.focus();
};

function applyRange(start, end) {
  navigate({ from: start === data.dates[0] ? '' : start, to: end === data.dates.at(-1) ? '' : end });
}
$('#dates').onclick = () => {
  from.value = view.dates[0];
  to.value = view.dates.at(-1);
  $('#date-error').textContent = '';
  rangeDialog.showModal();
};
$('#cancel').onclick = () => rangeDialog.close();
$('#full-range').onclick = () => {
  from.value = from.min;
  to.value = to.max;
  $('#date-error').textContent = '';
};
$('#range-form').oninput = () => { $('#date-error').textContent = ''; };
$('#range-form').onsubmit = event => {
  event.preventDefault();
  const error = rangeError(data.dates, from.value, to.value);
  if (error) {
    $('#date-error').textContent = error;
    (from.validity.valid ? to : from).focus();
    return;
  }
  applyRange(from.value, to.value);
  rangeDialog.close();
};
for (const button of document.querySelectorAll('.range button')) {
  button.onclick = () => {
    const range = presetRange(data.dates, view.dates.at(-1), Number(button.dataset.days));
    if (range) applyRange(...range);
  };
}
load();

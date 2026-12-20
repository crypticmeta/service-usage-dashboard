const calendar = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const dateLabel = date => calendar.format(new Date(date));

// Shortcuts preserve the selected end date. All restores the full snapshot.
export function presetRange(dates, end, days) {
  if (!days) return [dates[0], dates.at(-1)];
  const start = dates.indexOf(end) + 1 - days;
  return start >= 0 ? [dates[start], end] : null;
}

export function rangeError(dates, from, to) {
  if (!from || !to) return 'Enter both dates.';
  if (!dates.includes(from) || !dates.includes(to)) return 'Choose dates between ' + dates[0] + ' and ' + dates.at(-1) + '.';
  if (from > to) return 'Start date must be on or before the end date.';
  return '';
}

function difference(current, prior) {
  return current == null || prior == null ? null : current - prior;
}

// Compare before slicing so a short range still uses the exact prior weekday.
export function filterUsage({ dates, services }, params = new URLSearchParams()) {
  let start = dates.indexOf(params.get('from') ?? dates[0]);
  let end = dates.indexOf(params.get('to') ?? dates.at(-1));
  if (start < 0 || end < start) {
    start = 0;
    end = dates.length - 1;
  }
  const query = (params.get('q') || '').trim().toLowerCase();
  const matches = services.filter(s => [s.name, s.region].some(v => v.toLowerCase().includes(query)));
  const selected = matches.find(s => s.name === params.get('service'));
  const ranked = (selected ? [selected] : matches).map(({ name, region, days }) => {
    const latest = days[end];
    const prior = days[end - 7];
    return {
      name, region, days: days.slice(start, end + 1),
      errorChange: difference(latest?.errorRate, prior?.errorRate),
      latencyChange: difference(latest?.p95_ms, prior?.p95_ms),
    };
  });
  const canCompare = ranked.some(s => s.errorChange != null);
  const score = s => (canCompare ? s.errorChange : s.days.at(-1)?.errorRate) ?? -Infinity;
  ranked.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  return {
    dates: dates.slice(start, end + 1),
    services: ranked,
    matches: matches.map(s => s.name).sort(),
    selected: selected?.name || '',
    priorDate: dates[end - 7],
    canCompare,
  };
}

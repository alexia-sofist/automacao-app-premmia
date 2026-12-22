function normalizeStationName(name) {
  if (typeof name !== 'string') return '';

  return name.trim().toLowerCase()
    .replace(/^posto(?:\s+|$)/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

var raw = maestro.copiedText;
output.stationMatch = false;

if (ACTION === 'capture') {
  output.expectedStationName = raw;
  output.normalizedExpectedStationName =
    normalizeStationName(raw);
} else if (ACTION === 'compare') {
  output.actualStationName = raw;
  output.normalizedActualStationName =
    normalizeStationName(raw);

  output.stationMatch = Boolean(
    output.normalizedExpectedStationName &&
    output.normalizedActualStationName &&
    output.normalizedExpectedStationName ===
      output.normalizedActualStationName
  );
} else {
  throw new Error('Invalid station action');
}

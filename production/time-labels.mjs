// The planner and calendar already supply Mountain Time. Format only at display time.
export function timeText(value) {
  if (!value) return '';
  const [hour, minute] = value.split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minute).padStart(2, '0') + (hour < 12 ? ' a.m.' : ' p.m.');
}

export function timeRange(start, end) {
  return [timeText(start), timeText(end)].filter(Boolean).join(' – ');
}

/* Pure local-date calculations shared by the calendar and its tests. */
(function (scope) {
  'use strict';
  const dateKey = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  function localDay(day, offset = 0) {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(year, month - 1, date + offset, 12);
  }
  function monthGrid(year, month) {
    const first = new Date(year, month, 1, 12);
    return [...Array(first.getDay()).fill(null), ...Array.from(
      { length: new Date(year, month + 1, 0, 12).getDate() }, (_, i) => dateKey(new Date(year, month, i + 1, 12))
    )];
  }
  function dayKind(date, today, dayStats, goalMet, frozen) {
    if (date > today) return 'future';
    if (goalMet(date)) return 'goal';
    if (frozen[date]) return 'frozen';
    return dayStats(date).n > 0 ? 'read' : 'empty';
  }
  function sequencePhase(today, dayDone) {
    if (dayDone(today)) return 'done';
    if (dayDone(dateKey(localDay(today, -1)))) return 'risk';
    if (dayDone(dateKey(localDay(today, -2)))) return 'lost';
    return 'idle';
  }
  const api = { dateKey, localDay, monthGrid, dayKind, sequencePhase };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.readingCalendar = api;
})(typeof window === 'undefined' ? null : window);

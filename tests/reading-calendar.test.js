'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const c = require('../www/reading-calendar.js');
const dates = (...keys) => day => keys.includes(day);
test('mês civil: domingo primeiro, fevereiro bissexto e janeiro', () => {
  const days = c.monthGrid(2024, 1);
  assert.equal(days.filter(Boolean).length, 29);
  assert.equal(days[4], '2024-02-01');
  assert.equal(days.at(-1), '2024-02-29');
  assert.equal(c.monthGrid(2025, 0).at(-1), '2025-01-31');
});
test('dias locais sem UTC cruzam ano, mês e DST', () => {
  assert.equal(c.dateKey(c.localDay('2025-01-01', -1)), '2024-12-31');
  assert.equal(c.dateKey(c.localDay('2024-03-01', -1)), '2024-02-29');
  assert.equal(c.dateKey(c.localDay('2026-03-08', 1)), '2026-03-09');
  assert.equal(c.dateKey(c.localDay('2026-11-01', -1)), '2026-10-31');
});
test('leituras parciais, múltiplas e folga usam um só dia', () => {
  const today = '2026-12-22';
  const stats = d => ({ n: ({ '2026-12-21': 2, [today]: 1 })[d] ?? 0 });
  const goal = dates('2026-12-21');
  assert.equal(c.dayKind('2026-12-21', today, stats, goal, {}), 'goal');
  assert.equal(c.dayKind(today, today, stats, goal, {}), 'read');
  assert.equal(c.dayKind(today, today, stats, goal, { [today]: 1 }), 'frozen');
  assert.equal(c.dayKind('2026-12-23', today, stats, goal, {}), 'future');
});
test('dia aberto em risco não é perda até terminar', () => {
  const a = dates('2026-12-21');
  assert.equal(c.sequencePhase('2026-12-22', a), 'risk');
  assert.equal(c.sequencePhase('2026-12-23', a), 'lost');
  assert.equal(c.sequencePhase('2026-12-24', a), 'idle');
  assert.equal(c.sequencePhase('2026-12-23', dates('2026-12-21', '2026-12-22')), 'risk');
});
test('retroativo, exclusão e restauração se refletem sem persistência paralela', () => {
  let days = new Set(['2026-12-21', '2026-12-22']);
  const dayDone = d => days.has(d);
  assert.equal(c.sequencePhase('2026-12-22', dayDone), 'done');
  days.delete('2026-12-22');
  assert.equal(c.sequencePhase('2026-12-22', dayDone), 'risk');
  days.add('2026-12-22');
  assert.equal(c.sequencePhase('2026-12-22', dayDone), 'done');
  days = new Set();
  assert.equal(c.sequencePhase('2026-12-22', dayDone), 'idle');
});

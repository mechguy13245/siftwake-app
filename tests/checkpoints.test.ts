import assert from 'node:assert/strict'
import test from 'node:test'
import { checkpointDay, checkpoints } from '../lib/checkpoints'

const shipped = Date.parse('2026-12-20T15:41:17.123Z')
const seventh = shipped + 7 * 86_400_000
const thirtieth = shipped + 30 * 86_400_000
const shippedAt = new Date(shipped).toISOString()
function decision(...times: number[]) {
  return {
    shippedAt,
    status: times.length ? ('reviewed' as const) : ('shipped' as const),
    reviews: times.map((time) => ({
      date: new Date(time).toISOString(),
      result: 'Observed',
      followUp: 'Repeat',
    })),
  }
}

test('unshipped and invalidated decisions have no follow-ups', () => {
  assert.deepEqual(checkpoints({ status: 'planned' }), [])
  assert.deepEqual(checkpoints({ ...decision(seventh), status: 'invalidated' }), [])
})

test('early outcomes stay in history and day 7 opens exactly seven days after shipment', (t) => {
  let now = seventh - 1
  t.mock.method(Date, 'now', () => now)
  const d = decision(shipped, now)
  assert.equal(checkpointDay(shippedAt, now), undefined)
  assert.deepEqual(checkpoints(d), [
    { day: 7, when: seventh, done: false, missed: false, due: false },
    { day: 30, when: thirtieth, done: false, missed: false, due: false },
  ])
  now = seventh
  assert.equal(checkpoints(d)[0].due, true)
  assert.equal(d.reviews.length, 2)
})

test('the day 7 window excludes day 30 and portfolio counts only actionable follow-ups', (t) => {
  let now = thirtieth - 1
  t.mock.method(Date, 'now', () => now)
  const d = decision()
  assert.equal(checkpoints(d)[0].due, true)
  now = thirtieth
  assert.deepEqual(checkpoints(d), [
    { day: 7, when: seventh, done: false, missed: true, due: false },
    { day: 30, when: thirtieth, done: false, missed: false, due: true },
  ])
  const portfolio = [d, decision(seventh), decision(thirtieth)]
  assert.deepEqual(
    portfolio
      .flatMap(checkpoints)
      .filter((c) => c.due)
      .map((c) => c.day),
    [30, 30],
  )
})

test('a late outcome cannot complete a missed day 7 follow-up', (t) => {
  t.mock.method(Date, 'now', () => thirtieth + 1)
  assert.deepEqual(checkpoints(decision(thirtieth, thirtieth + 1)), [
    { day: 7, when: seventh, done: false, missed: true, due: false },
    { day: 30, when: thirtieth, done: true, missed: false, due: false },
  ])
  for (const time of [seventh, thirtieth - 1]) {
    assert.equal(checkpointDay(shippedAt, time), 7)
    assert.deepEqual(checkpoints(decision(time, thirtieth)), [
      { day: 7, when: seventh, done: true, missed: false, due: false },
      { day: 30, when: thirtieth, done: true, missed: false, due: false },
    ])
  }
})

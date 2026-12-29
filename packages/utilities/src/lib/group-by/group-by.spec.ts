import { describe, expect, expectTypeOf, test } from 'vitest'

import { groupBy } from './group-by.js'

describe('group by', () => {
  test('missing groups are undefined', () => {
    const groups = groupBy([1, 3], (value) => value % 2)
    expectTypeOf(groups[0]).toEqualTypeOf<number[] | undefined>()
    expect(groups[0]).toBeUndefined()
    expect(groups[1]).toEqual([1, 3])
  })

  test('numbers floor', () => {
    expect(groupBy([3.5, 3.2, 5.1, 5.0, 6], Math.floor)).toEqual({
      3: [3.5, 3.2],
      5: [5.1, 5.0],
      6: [6],
    })
  })
  test('string length', () => {
    expect(groupBy(['a', 'cc', 'dd', 'b'], 'length')).toEqual({
      1: ['a', 'b'],
      2: ['cc', 'dd'],
    })
  })
  test('objects prop', () => {
    const o1 = { a: true, b: 'ok' }
    const o2 = { a: false, b: 'nok' }
    expect(groupBy([o1, o2], 'a')).toEqual({
      true: [o1],
      false: [o2],
    })
    expect(groupBy([o1, o2], (i) => i.b.length)).toEqual({
      2: [o1],
      3: [o2],
    })
  })
})

import { describe, expect, it } from 'vitest'
import example from '~~/shared/data/exampleGearSet.json'
import { sharedGearSet } from '~/utils/gearShare'
import { buildGearStats, countedGear, readGearSet } from '~/utils/gearStats'
import { allEntries, readGivenSets } from '~/utils/gearStore'
import { buildResistances } from '~/utils/resistances'
import { STAT_LIST } from './gearSets'

describe('example set of the armoury', () => {
  const { sets: [set], skipped } = readGivenSets([example])

  it('can be read as a whole', () => {
    expect(skipped).toBe(0)
    expect(allEntries(set!)).toHaveLength(25)
    // Nothing that only means something in the browser it came from.
    expect(sharedGearSet(set!, { notes: true, costs: true, bench: true })).toEqual(example)
  })

  it('leaves nothing out of the sums', () => {
    const read = readGearSet(set!, STAT_LIST)
    const gaps = (withWishes: boolean) => ([1, 2, 3] as const).flatMap(weaponSet => buildGearStats(countedGear(read, weaponSet, withWishes)).gaps)
    expect(gaps(false)).toEqual([])
    // The wished boots only ask for the sum of the elements.
    expect(new Set(gaps(true).map(({ kind, source }) => `${source.place} ${kind}`))).toEqual(new Set(['boots sumOnly']))
  })

  it('has a whole character', () => {
    const { rows } = buildResistances(buildGearStats(countedGear(readGearSet(set!, STAT_LIST), 1)), set!.character)
    expect(rows.every(({ rest }) => rest !== undefined)).toBe(true)
  })
})

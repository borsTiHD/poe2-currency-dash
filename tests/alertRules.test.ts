import { describe, expect, it } from 'vitest'
import type { AlertRuleEntry } from '~~/shared/types/poe'
import {
  changesAlertTrigger,
  classifyAlertRules,
  mergeAlertRuleEntry,
  readAlertRule,
  suggestAlertRuleId,
  validateAlertRule
} from '~~/shared/utils/alertRules'

const VALID = { id: 'divine-high', type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 300, channels: ['discord'] }
const CHANNELS = ['discord', 'phone']
const errorsOf = (input: Record<string, unknown>) => validateAlertRule({ ...VALID, ...input }, CHANNELS).errors
const read = (input: Record<string, unknown> = {}) => readAlertRule({ ...VALID, ...input }).rule as AlertRuleEntry

describe('validateAlertRule', () => {
  it('fills in the same defaults as the config file and drops unknown fields', () => {
    const { rule, errors } = validateAlertRule({ ...VALID, label: '  High  ', windowHours: 5, url: 'https://x' }, CHANNELS)
    expect(errors).toEqual({})
    expect(rule).toEqual({ ...read(), label: 'High' })
    expect(rule).toMatchObject({ cooldownMinutes: 60, enabled: true })
    expect(validateAlertRule({ ...VALID, condition: 'changePercent', value: -10 }, CHANNELS).rule.windowHours).toBe(24)
  })

  it.each([
    [{ id: '' }, { id: 'required' }],
    [{ id: 'My Rule' }, { id: 'idFormat' }],
    [{ id: 'a'.repeat(81) }, { id: 'tooLong' }],
    [{ label: 'a\nb' }, { label: 'invalid' }],
    [{ label: 'a'.repeat(121) }, { label: 'tooLong' }],
    [{ league: 5 }, { league: 'invalid' }],
    [{ type: 'Unknown' }, { type: 'invalid' }],
    [{ itemId: ' ' }, { itemId: 'required' }],
    [{ targetId: undefined }, { targetId: 'required' }],
    [{ targetId: 'divine' }, { targetId: 'sameItem' }],
    [{ condition: 'equals' }, { condition: 'invalid' }],
    [{ type: 'UniqueWeapons', condition: 'gggStockBelow' }, { condition: 'notOnExchange' }],
    [{ type: 'TrackedItems', condition: 'gggVolumeChange' }, { condition: 'notOnExchange' }],
    [{ value: undefined }, { value: 'required' }],
    [{ value: Number.NaN }, { value: 'required' }],
    [{ value: '300' }, { value: 'invalid' }],
    [{ value: 0 }, { value: 'positive' }],
    [{ value: -1 }, { value: 'positive' }],
    [{ condition: 'changePercent', value: 0 }, { value: 'changeRange' }],
    [{ condition: 'gggVolumeChange', value: -100 }, { value: 'changeRange' }],
    [{ condition: 'changePercent', windowHours: 0 }, { windowHours: 'range' }],
    [{ condition: 'changePercent', windowHours: 8761 }, { windowHours: 'range' }],
    [{ cooldownMinutes: -1 }, { cooldownMinutes: 'range' }],
    [{ cooldownMinutes: Number.NaN }, { cooldownMinutes: 'range' }],
    [{ channels: [] }, { channels: 'required' }],
    [{ channels: 'discord' }, { channels: 'required' }],
    [{ channels: ['discord', 'other'] }, { channels: 'unknownChannel' }],
    [{ enabled: 'yes' }, { enabled: 'invalid' }]
  ])('refuses %j', (input, errors) => {
    expect(errorsOf(input)).toEqual(errors)
  })

  it('accepts whatever is no object as an empty rule', () => {
    for (const input of [null, 'text', []]) expect(validateAlertRule(input, CHANNELS).errors).toMatchObject({ id: 'required', itemId: 'required', value: 'required' })
  })
})

describe('classifyAlertRules', () => {
  it('keeps disabled rules and names unusable ones', () => {
    const entries = classifyAlertRules([{ ...VALID, enabled: false }, { id: 'broken', label: 'No item' }, 'text'])
    expect(entries).toMatchObject([
      { index: 0, status: 'ok', rule: { enabled: false } },
      { index: 1, status: 'invalid', id: 'broken', label: 'No item' },
      { index: 2, status: 'invalid', id: null, label: null }
    ])
  })

  it('marks every rule of a repeated id', () => {
    const entries = classifyAlertRules([{ ...VALID, enabled: false }, { ...VALID, id: 'other' }, VALID, { id: 'other' }])
    expect(entries.map(entry => entry.status)).toEqual(['duplicate', 'ok', 'duplicate', 'invalid'])
  })
})

describe('mergeAlertRuleEntry', () => {
  it('changes only what differs and keeps unknown fields and missing defaults', () => {
    const raw = { id: 'divine-high', itemId: 'divine', condition: 'above', value: 300, channels: ['discord'], note: 'mine', windowHours: 5 }
    const rule = readAlertRule(raw).rule!
    expect(mergeAlertRuleEntry(raw, rule)).toEqual(raw)
    expect(mergeAlertRuleEntry(raw, { ...rule, value: 310, league: 'Rise' })).toEqual({ ...raw, value: 310, league: 'Rise' })
    expect(mergeAlertRuleEntry(raw, { ...rule, enabled: false })).toEqual({ ...raw, enabled: false })
  })

  it('removes emptied fields and writes a new rule completely', () => {
    const raw = { ...VALID, label: 'High', league: 'Rise', condition: 'changePercent', windowHours: 12 }
    expect(mergeAlertRuleEntry(raw, read())).toEqual({ ...VALID })
    expect(mergeAlertRuleEntry(null, read())).toEqual({ ...VALID, cooldownMinutes: 60, enabled: true })
  })
})

describe('changesAlertTrigger', () => {
  it.each([
    [{ league: 'Rise' }, true],
    [{ type: 'Runes' }, true],
    [{ itemId: 'mirror' }, true],
    [{ targetId: 'chaos' }, true],
    [{ condition: 'below' }, true],
    [{ value: 301 }, true],
    [{ windowHours: 12 }, false],
    [{ label: 'Other' }, false],
    [{ channels: ['phone'] }, false],
    [{ cooldownMinutes: 5 }, false],
    [{ enabled: false }, false]
  ])('%j -> %s', (input, expected) => {
    expect(changesAlertTrigger(read(), read(input))).toBe(expected)
  })

  it('compares the window of change rules', () => {
    const change = { condition: 'changePercent', value: 5 }
    expect(changesAlertTrigger(read(change), read({ ...change, windowHours: 12 }))).toBe(true)
    expect(changesAlertTrigger(read(change), read({ ...change, windowHours: 24 }))).toBe(false)
  })
})

describe('suggestAlertRuleId', () => {
  it.each([
    [{}, 'divine-above-300-exalted'],
    [{ condition: 'below', value: 0.5 }, 'divine-below-0-5-exalted'],
    [{ condition: 'changePercent', value: -10 }, 'divine-drop-10-percent-24h'],
    [{ condition: 'changePercent', value: 10, windowHours: 6 }, 'divine-rise-10-percent-6h'],
    [{ condition: 'gggVolumeChange', value: 100 }, 'divine-volume-up-100-percent'],
    [{ condition: 'gggStockBelow', value: 500 }, 'divine-supply-below-500'],
    [{ condition: 'gggSwingAbove', value: 5 }, 'divine-swing-above-5-percent']
  ])('%j -> %s', (input, id) => {
    expect(suggestAlertRuleId(read(input), [])).toBe(id)
    expect(suggestAlertRuleId(read(input), [id])).toBe(`${id}-2`)
  })

  it('always suggests an id the validation accepts', () => {
    for (const input of [{ itemId: 'Metadata/Items/Ünique Thing '.repeat(8) }, { targetId: 'x'.repeat(200) }, { value: 1e-9 }, { value: 1e21 }]) {
      const id = suggestAlertRuleId(read(input), [])
      expect(errorsOf({ id }), id).toEqual({})
    }
    expect(suggestAlertRuleId({ ...read(), value: Number.NaN }, [])).toBe('')
    expect(suggestAlertRuleId({ ...read(), itemId: '' }, [])).toBe('')
  })
})

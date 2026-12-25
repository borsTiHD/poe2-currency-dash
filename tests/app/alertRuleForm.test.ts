import { describe, expect, it } from 'vitest'
import type { AdminAlertChannel, AlertRuleEntry, SnapshotRecordingInfo } from '~~/shared/types/poe'
import { validateAlertRule } from '~~/shared/utils/alertRules'
import { alertConditionsFor, alertRuleObstacle, alertRuleToForm, alertSentence, alertTargetIds, formToAlertRule } from '~/utils/alertRuleForm'

const RULE: AlertRuleEntry = {
  id: 'drop', label: 'Drop', league: 'Rise', type: 'Currency', itemId: 'divine', targetId: 'exalted',
  condition: 'changePercent', value: -10, windowHours: 12, cooldownMinutes: 0, channels: ['discord'], enabled: false
}
const CHANNELS: AdminAlertChannel[] = [
  { id: 'discord', type: 'discord', status: 'active' },
  { id: 'phone', type: 'ntfy', status: 'off' }
]
const recording: SnapshotRecordingInfo = { leagues: ['Rise'], types: ['Currency'], weekCovered: {}, autoLeague: true, intervalMinutes: 60 }

describe('alert rule form', () => {
  it('returns the same rule when nothing was changed', () => {
    const { label: _label, league: _league, windowHours: _window, ...plain } = RULE
    const rules: AlertRuleEntry[] = [RULE, { ...plain, condition: 'gggVolumeChange', value: 50 }, { ...plain, condition: 'above', value: 0.00045 }]
    for (const rule of rules) expect(formToAlertRule(alertRuleToForm(rule, CHANNELS))).toEqual(rule)
    expect(alertRuleToForm(RULE, CHANNELS)).toMatchObject({ direction: 'down', value: 10 })
  })

  it('starts a new rule with the active channels and needs an item and a value', () => {
    const form = alertRuleToForm(undefined, CHANNELS)
    expect(form).toMatchObject({ channels: ['discord'], condition: 'above', targetId: 'exalted', cooldownMinutes: 60, enabled: true })
    expect(validateAlertRule({ ...formToAlertRule(form), id: 'new' }, ['discord']).errors).toEqual({ itemId: 'required', value: 'required' })
  })

  it('refuses cleared numbers instead of using a default', () => {
    const rule = formToAlertRule({ ...alertRuleToForm(RULE, CHANNELS), value: '', windowHours: '', cooldownMinutes: '' })
    expect(validateAlertRule(rule, ['discord']).errors).toEqual({ value: 'required', windowHours: 'range', cooldownMinutes: 'range' })
  })

  it('offers exchange conditions only where the exchange trades', () => {
    expect(alertConditionsFor('Runes')).toHaveLength(6)
    for (const type of ['TrackedItems', 'UniqueWeapons'] as const) expect(alertConditionsFor(type)).toEqual(['above', 'below', 'changePercent'])
  })

  it('never offers the item as its own target and keeps a target from the file', () => {
    expect(alertTargetIds('divine')).toEqual(['exalted', 'chaos'])
    expect(alertTargetIds('mirror', 'annul')).toEqual(['divine', 'exalted', 'chaos', 'annul'])
    expect(alertTargetIds('annul', 'annul')).toEqual(['divine', 'exalted', 'chaos'])
  })

  it('picks the sentence by condition and sign', () => {
    expect(alertSentence(RULE)).toBe('drop')
    expect(alertSentence({ condition: 'changePercent', value: 1 })).toBe('rise')
    expect(alertSentence({ condition: 'gggVolumeChange', value: -1 })).toBe('volumeDown')
    expect(alertSentence({ condition: 'gggStockBelow', value: 1 })).toBe('gggStockBelow')
  })

  it('names what keeps a rule from being checked', () => {
    const obstacle = (rule: Partial<AlertRuleEntry>, server = {}) =>
      alertRuleObstacle({ ...RULE, ...rule }, { channels: CHANNELS, recording, gggExchangeEnabled: true, ...server })
    expect(obstacle({})).toBeNull()
    expect(obstacle({ channels: ['phone', 'gone'] })).toBe('channel')
    expect(obstacle({ league: 'Standard' })).toBe('league')
    expect(obstacle({ type: 'Runes' })).toBe('category')
    expect(obstacle({ type: 'Runes', condition: 'gggStockBelow' })).toBeNull()
    expect(obstacle({ condition: 'gggStockBelow' }, { gggExchangeEnabled: false })).toBe('exchangeOff')
    expect(obstacle({ league: 'Standard' }, { recording: { ...recording, leagues: null } })).toBeNull()
  })
})

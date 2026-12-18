import type { AlertRule, ExchangeType } from '~~/shared/types/poe'
import { incCounter } from '~~/server/utils/metrics'
import type { AlertChannel } from '~~/server/utils/alertConfig'
import { writeAlertDelivery } from '~~/server/utils/alertState'
import { resolveAlertLimits } from '~~/server/utils/limits'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'
import { redactErrorText } from '~~/server/utils/diagnosticRedaction'
import { serverLog } from '~~/server/utils/serverLog'

const RETRY_DELAY_MS = 2000
const DISCORD_MAX_LENGTH = 2000

export interface AlertTrigger {
  rule: AlertRule
  league: string
  type: ExchangeType
  value: number
  rate: number
  baseline?: number
  triggeredAt: number
}

export function formatAlertNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  const rounded = Math.abs(value) >= 100 ? Math.round(value) : Number(value.toPrecision(4))
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 4 })
}

export function buildAlertMessage(trigger: AlertTrigger): { title: string, text: string } {
  const { rule } = trigger
  const title = rule.label || `${rule.itemId} / ${rule.targetId}`
  const rate = `${formatAlertNumber(trigger.rate)} ${rule.targetId} per 1 ${rule.itemId}`
  let condition: string
  if (rule.condition === 'changePercent') {
    const sign = trigger.value > 0 ? '+' : ''
    condition = `changed ${sign}${formatAlertNumber(trigger.value)} % in ${formatAlertNumber(rule.windowHours ?? 24)} h (threshold ${rule.value > 0 ? '+' : ''}${formatAlertNumber(rule.value)} %)`
  } else {
    condition = `${rule.condition === 'above' ? 'rose above' : 'fell below'} ${formatAlertNumber(rule.value)}`
  }
  const text = `${title}: ${condition}. Now ${rate} (${trigger.type}, ${trigger.league}).`
  return { title, text }
}

function buildRequest(channel: AlertChannel, trigger: AlertTrigger): { headers: Record<string, string>, body: string } {
  const message = buildAlertMessage(trigger)
  const headers: Record<string, string> = { 'User-Agent': resolveAppUserAgent() }
  if (channel.token) headers.Authorization = `Bearer ${channel.token}`
  if (channel.type === 'discord') {
    headers['Content-Type'] = 'application/json'
    return {
      headers,
      body: JSON.stringify({ content: message.text.slice(0, DISCORD_MAX_LENGTH), allowed_mentions: { parse: [] } })
    }
  }
  if (channel.type === 'ntfy') {
    headers['Content-Type'] = 'text/plain; charset=utf-8'
    headers.Title = message.title.replace(/[^\x20-\x7E]/g, '?')
    headers.Tags = trigger.rule.condition === 'below' || trigger.value < 0 ? 'chart_with_downwards_trend' : 'chart_with_upwards_trend'
    return { headers, body: message.text }
  }
  headers['Content-Type'] = 'application/json'
  return {
    headers,
    body: JSON.stringify({
      event: 'poe2-currency-dash.alert',
      ruleId: trigger.rule.id,
      label: trigger.rule.label ?? null,
      league: trigger.league,
      type: trigger.type,
      itemId: trigger.rule.itemId,
      targetId: trigger.rule.targetId,
      condition: trigger.rule.condition,
      threshold: trigger.rule.value,
      windowHours: trigger.rule.windowHours ?? null,
      value: trigger.value,
      rate: trigger.rate,
      baseline: trigger.baseline ?? null,
      triggeredAt: trigger.triggeredAt,
      message: message.text
    })
  }
}

async function postOnce(channel: AlertChannel, trigger: AlertTrigger): Promise<void> {
  const { headers, body } = buildRequest(channel, trigger)
  const response = await fetch(channel.url, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(resolveAlertLimits().notifyTimeoutMs)
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
}

/** Posts one alert to one channel with a single retry; errors never contain the webhook URL. */
export async function sendAlertToChannel(channel: AlertChannel, trigger: AlertTrigger, retryDelayMs = RETRY_DELAY_MS): Promise<void> {
  try {
    await postOnce(channel, trigger)
  } catch {
    await new Promise(resolve => setTimeout(resolve, retryDelayMs))
    try {
      await postOnce(channel, trigger)
    } catch (err) {
      const reason = err instanceof Error ? (err.name === 'TimeoutError' ? 'timeout' : err.message) : String(err)
      throw new Error(`channel "${channel.id}" (${channel.type}) failed: ${redactErrorText(reason)}`, { cause: err })
    }
  }
}

let queue: Promise<void> = Promise.resolve()

async function deliver(trigger: AlertTrigger, channels: AlertChannel[]): Promise<void> {
  const errors: string[] = []
  for (const channel of channels) {
    try {
      await sendAlertToChannel(channel, trigger)
      incCounter('poe2_dash_alert_deliveries_total', { channel_type: channel.type, result: 'ok' })
    } catch (err) {
      incCounter('poe2_dash_alert_deliveries_total', { channel_type: channel.type, result: 'error' })
      errors.push(err instanceof Error ? err.message : String(err))
    }
  }
  const delivered = errors.length < channels.length
  const error = errors.length ? errors.join('; ') : null
  if (error) serverLog.warn(`[alerts] delivery for rule "${trigger.rule.id}" (${trigger.league}) had errors: ${error}`)
  else serverLog.info(`[alerts] delivered rule "${trigger.rule.id}" (${trigger.league})`)
  await writeAlertDelivery({
    league: trigger.league,
    ruleId: trigger.rule.id,
    ...(delivered ? { deliveredAt: Date.now() } : {}),
    error
  })
}

/** Queues delivery so webhook latency never blocks the snapshot write or the request that caused it. */
export function enqueueAlertDelivery(trigger: AlertTrigger, channels: AlertChannel[]): void {
  queue = queue
    .then(() => deliver(trigger, channels))
    .catch((err) => {
      serverLog.warn(`[alerts] delivery for rule "${trigger.rule.id}" failed`, err)
    })
}

export function flushAlertDeliveries(): Promise<void> {
  return queue
}

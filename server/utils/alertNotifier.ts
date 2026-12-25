import type { AlertChannelTestResponse, AlertRule, ExchangeType } from '~~/shared/types/poe'
import { incCounter } from '~~/server/utils/metrics'
import type { AlertChannel } from '~~/server/utils/alertConfig'
import type { AlertSubject } from '~~/server/utils/alertSubjects'
import { writeAlertDelivery } from '~~/server/utils/alertState'
import { resolveAlertLimits } from '~~/server/utils/limits'
import { resolveAppUserAgent } from '~~/server/utils/userAgent'
import { redactErrorText } from '~~/server/utils/diagnosticRedaction'
import { serverLog } from '~~/server/utils/serverLog'

const RETRY_DELAY_MS = 2000
const DISCORD_COLORS: Record<AlertTone, number> = { up: 0x57F287, down: 0xED4245, warning: 0xFEE75C }
const NTFY_TAGS: Record<AlertTone, string> = { up: 'chart_with_upwards_trend', down: 'chart_with_downwards_trend', warning: 'warning' }

/** GGG Currency Exchange numbers of the last stored hours (`hours`, up to 24) for exchange rules. */
export interface AlertGggDetails {
  hours: number
  /** Traded units of the item in those hours. */
  units: number
  /** Median order book supply (units), null without data. */
  stock: number | null
  /** Median rate swing in percent, null with too few traded hours. */
  swing: number | null
  /** Average traded units per day before the window (`gggVolumeChange`). */
  baselineUnits?: number
  baselineDays?: number
}

export interface AlertTrigger {
  rule: AlertRule
  league: string
  type: ExchangeType
  /** Value compared with the threshold: rate, percent change, supply or swing. */
  value: number
  /** Current rate, target units per 1 item (exchange rules: from the latest snapshot, when available). */
  rate?: number
  /** Rate at the start of the window (`changePercent`). */
  baseline?: number
  ggg?: AlertGggDetails
  item?: AlertSubject
  target?: AlertSubject
  url?: string
  triggeredAt: number
}

export type AlertTone = 'up' | 'down' | 'warning'

export interface AlertMessage {
  title: string
  headline: string
  fields: Array<{ name: string, value: string }>
  text: string
  tone: AlertTone
}

export function formatAlertNumber(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  const rounded = Math.abs(value) >= 100 ? Math.round(value) : Number(value.toPrecision(4))
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 4 })
}

function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${formatAlertNumber(value)}`
}

function units(value: number): string {
  return `${Math.round(value).toLocaleString('en-US')} units`
}

/** `UniqueWeapons` -> `Unique Weapons`. */
export function alertCategoryLabel(type: ExchangeType): string {
  return type.replace(/([a-z])([A-Z])/g, '$1 $2')
}

function toneOf(trigger: AlertTrigger): AlertTone {
  switch (trigger.rule.condition) {
    case 'above': return 'up'
    case 'below': return 'down'
    case 'changePercent':
    case 'gggVolumeChange':
      return trigger.value < 0 ? 'down' : 'up'
    default: return 'warning'
  }
}

/** Title, one line headline and detail fields of a notification; names come from the item catalog, ids as fallback. */
export function buildAlertMessage(trigger: AlertTrigger): AlertMessage {
  const { rule, ggg } = trigger
  const item = trigger.item?.name ?? rule.itemId
  const target = trigger.target?.name ?? rule.targetId
  const title = rule.label || item
  const fields: AlertMessage['fields'] = []
  const rateField = () => {
    if (trigger.rate !== undefined) fields.push({ name: 'Rate', value: `1 ${item} = ${formatAlertNumber(trigger.rate)} ${target}` })
  }
  const traded = () => {
    if (ggg) fields.push({ name: `Traded (${ggg.hours} h)`, value: units(ggg.units) })
  }
  let headline: string
  switch (rule.condition) {
    case 'above':
    case 'below':
      headline = `${rule.condition === 'above' ? 'Rose above' : 'Fell below'} ${formatAlertNumber(rule.value)} ${target}`
      rateField()
      break
    case 'changePercent': {
      const hours = formatAlertNumber(rule.windowHours ?? 24)
      headline = `${trigger.value < 0 ? 'Fell' : 'Rose'} ${formatAlertNumber(Math.abs(trigger.value))} % in ${hours} h`
      rateField()
      if (trigger.baseline !== undefined) fields.push({ name: `${hours} h ago`, value: `${formatAlertNumber(trigger.baseline)} ${target}` })
      fields.push({ name: 'Threshold', value: `${signed(rule.value)} %` })
      break
    }
    case 'gggVolumeChange':
      headline = `Exchange volume ${trigger.value < 0 ? 'down' : 'up'} ${formatAlertNumber(Math.abs(trigger.value))} %`
      traded()
      if (ggg?.baselineUnits !== undefined) {
        fields.push({ name: `Average day (${ggg.baselineDays ?? '?'} d before)`, value: units(ggg.baselineUnits) })
      }
      fields.push({ name: 'Threshold', value: `${signed(rule.value)} %` })
      rateField()
      break
    case 'gggStockBelow':
      headline = `Exchange supply below ${units(rule.value)}`
      fields.push({ name: 'Supply (median)', value: units(trigger.value) })
      traded()
      rateField()
      break
    case 'gggSwingAbove':
      headline = `Exchange rate swing above ${formatAlertNumber(rule.value)} %`
      fields.push({ name: 'Swing (median)', value: `${formatAlertNumber(trigger.value)} %` })
      traded()
      rateField()
      break
  }
  fields.push({ name: 'Category', value: alertCategoryLabel(trigger.type) }, { name: 'League', value: trigger.league })
  const text = `${title}: ${headline}. ${fields.map(field => `${field.name}: ${field.value}`).join(' · ')}`
  return { title, headline, fields, text, tone: toneOf(trigger) }
}

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

/** ntfy reads RFC 2047 encoded words in headers; plain ASCII stays readable as is. */
export function encodeNtfyHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ')
  if (/^[\x20-\x7E]*$/.test(clean)) return clean
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`
}

function discordBody(trigger: AlertTrigger, message: AlertMessage) {
  const itemImage = trigger.item?.image
  const targetImage = trigger.rate !== undefined ? trigger.target?.image : undefined
  const targetName = trigger.target?.name ?? trigger.rule.targetId
  return {
    allowed_mentions: { parse: [] },
    embeds: [{
      title: clip(message.title, 256),
      description: clip(`**${message.headline}**`, 4096),
      color: DISCORD_COLORS[message.tone],
      ...(trigger.url ? { url: trigger.url } : {}),
      ...(itemImage ? { thumbnail: { url: itemImage } } : {}),
      fields: message.fields.slice(0, 25).map(field => ({ name: clip(field.name, 256), value: clip(field.value, 1024), inline: true })),
      footer: {
        text: trigger.rate !== undefined ? `Rates in ${targetName} · poe2-currency-dash` : 'poe2-currency-dash',
        ...(targetImage ? { icon_url: targetImage } : {})
      },
      timestamp: new Date(trigger.triggeredAt).toISOString()
    }]
  }
}

function ntfyBody(message: AlertMessage): string {
  return [`**${message.headline}**`, '', ...message.fields.map(field => `- ${field.name}: ${field.value}`)].join('\n')
}

interface ChannelRequest {
  headers: Record<string, string>
  body: string
}

function channelHeaders(channel: AlertChannel, title: string, tag: string): Record<string, string> {
  return {
    'User-Agent': resolveAppUserAgent({ contact: false }),
    ...(channel.token ? { Authorization: `Bearer ${channel.token}` } : {}),
    ...(channel.type === 'ntfy'
      ? { 'Content-Type': 'text/plain; charset=utf-8', 'Title': encodeNtfyHeader(title), 'Tags': tag, 'Markdown': 'yes' }
      : { 'Content-Type': 'application/json' })
  }
}

function buildRequest(channel: AlertChannel, trigger: AlertTrigger): ChannelRequest {
  const message = buildAlertMessage(trigger)
  const headers = channelHeaders(channel, message.title, NTFY_TAGS[message.tone])
  if (channel.type === 'discord') return { headers, body: JSON.stringify(discordBody(trigger, message)) }
  if (channel.type === 'ntfy') {
    if (trigger.item?.image) headers.Icon = trigger.item.image
    if (trigger.url) headers.Click = trigger.url
    return { headers, body: ntfyBody(message) }
  }
  return {
    headers,
    body: JSON.stringify({
      event: 'poe2-currency-dash.alert',
      ruleId: trigger.rule.id,
      label: trigger.rule.label ?? null,
      league: trigger.league,
      type: trigger.type,
      itemId: trigger.rule.itemId,
      itemName: trigger.item?.name ?? null,
      itemImage: trigger.item?.image ?? null,
      targetId: trigger.rule.targetId,
      targetName: trigger.target?.name ?? null,
      targetImage: trigger.target?.image ?? null,
      condition: trigger.rule.condition,
      threshold: trigger.rule.value,
      windowHours: trigger.rule.windowHours ?? null,
      value: trigger.value,
      rate: trigger.rate ?? null,
      baseline: trigger.baseline ?? null,
      ggg: trigger.ggg ?? null,
      url: trigger.url ?? null,
      triggeredAt: trigger.triggeredAt,
      headline: message.headline,
      message: message.text
    })
  }
}

/** Says what it is and carries no made-up prices; automations tell it apart by the event name. */
function buildTestRequest(channel: AlertChannel, now: number): ChannelRequest {
  const title = 'Test message'
  const headline = 'Price alerts will arrive here.'
  const headers = channelHeaders(channel, title, 'white_check_mark')
  if (channel.type === 'ntfy') return { headers, body: headline }
  if (channel.type === 'generic') {
    return { headers, body: JSON.stringify({ event: 'poe2-currency-dash.test', triggeredAt: now, headline, message: `${title}: ${headline}` }) }
  }
  return {
    headers,
    body: JSON.stringify({
      allowed_mentions: { parse: [] },
      embeds: [{ title, description: headline, color: DISCORD_COLORS.up, footer: { text: 'poe2-currency-dash' }, timestamp: new Date(now).toISOString() }]
    })
  }
}

async function postRequest(channel: AlertChannel, { headers, body }: ChannelRequest): Promise<Response> {
  return await fetch(channel.url, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(resolveAlertLimits().notifyTimeoutMs)
  })
}

async function postOnce(channel: AlertChannel, trigger: AlertTrigger): Promise<void> {
  const response = await postRequest(channel, buildRequest(channel, trigger))
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
}

/** Posts a test message once and reports what went wrong, without the webhook URL. */
export async function sendTestMessage(channel: AlertChannel): Promise<AlertChannelTestResponse> {
  try {
    const { ok, status } = await postRequest(channel, buildTestRequest(channel, Date.now()))
    return ok ? { ok } : { ok, reason: 'http', status }
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') return { ok: false, reason: 'timeout' }
    const code = ((err as { cause?: { code?: unknown } } | null)?.cause)?.code
    return { ok: false, reason: 'network', code: typeof code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(code) ? code : null }
  }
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

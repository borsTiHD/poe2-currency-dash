import type { EditorRowLabel, ItemEditorRow } from './itemEditor'
import type { ItemModKind } from './itemText'

/** What a mod or value is about, to find it at a glance. */
export type ModTheme = 'life' | 'mana' | 'defence' | 'fire' | 'cold' | 'lightning' | 'elemental' | 'chaos' | 'damage' | 'critical' | 'speed' | 'attribute' | 'skill' | 'other'

/** Every theme has its own symbol, so nobody depends on the color. In the order of the legend. */
export const MOD_THEMES: Record<ModTheme, { icon: string, color: string }> = {
  life: { icon: 'i-lucide-heart', color: 'text-mod-life' },
  mana: { icon: 'i-lucide-droplet', color: 'text-mod-mana' },
  defence: { icon: 'i-lucide-shield', color: 'text-mod-defence' },
  fire: { icon: 'i-lucide-flame', color: 'text-mod-fire' },
  cold: { icon: 'i-lucide-snowflake', color: 'text-mod-cold' },
  lightning: { icon: 'i-lucide-zap', color: 'text-mod-lightning' },
  elemental: { icon: 'i-lucide-triangle', color: 'text-mod-elemental' },
  chaos: { icon: 'i-lucide-skull', color: 'text-mod-chaos' },
  damage: { icon: 'i-lucide-sword', color: 'text-mod-damage' },
  critical: { icon: 'i-lucide-crosshair', color: 'text-mod-critical' },
  speed: { icon: 'i-lucide-chevrons-right', color: 'text-mod-speed' },
  attribute: { icon: 'i-lucide-dumbbell', color: 'text-mod-attribute' },
  skill: { icon: 'i-lucide-sparkles', color: 'text-mod-skill' },
  other: { icon: 'i-lucide-asterisk', color: 'text-muted' }
}

const LABEL_THEMES: Record<EditorRowLabel, ModTheme> = {
  life: 'life',
  mana: 'mana',
  energyShield: 'defence',
  elementalResistance: 'elemental',
  fireResistance: 'fire',
  coldResistance: 'cold',
  lightningResistance: 'lightning',
  chaosResistance: 'chaos',
  strength: 'attribute',
  dexterity: 'attribute',
  intelligence: 'attribute',
  allAttributes: 'attribute',
  movementSpeed: 'speed',
  ar: 'defence',
  ev: 'defence',
  es: 'defence',
  ward: 'defence',
  block: 'defence',
  pdps: 'damage',
  edps: 'elemental',
  crit: 'critical',
  aps: 'speed',
  reload_time: 'speed',
  spirit: 'skill',
  ilvl: 'other',
  quality: 'other',
  sockets: 'other'
}

const ELEMENTS: Array<[ModTheme, RegExp]> = [
  // Not the verb: "fire an additional Projectile".
  ['fire', /\bfire\b(?! (?:an?|\d+|additional|projectiles?)\b)(?! #)|\bignit|\bburning\b|\bflammability\b/],
  ['cold', /\bcold\b|\bfreez|\bfrozen\b|\bchill/],
  ['lightning', /\blightning\b|\bshock|\belectrocut/]
]
/** First match wins, so what decides a mod comes before what it only mentions. */
const TEXT_THEMES: Array<[ModTheme, RegExp]> = [
  ['skill', /\bminions?\b|\bcompanions?\b|\blevel of\b|(?<!azmeri )\bspirit\b|\bgrants skill\b/],
  ['life', /\b(?:leech|gain|recover|regenerat)\w*\b.*\blife\b(?! as extra)/],
  ['mana', /\b(?:leech|gain|recover|regenerat)\w*\b.*\bmana\b(?! as extra)/],
  ['critical', /\bcritical/]
]
const LATER_TEXT_THEMES: Array<[ModTheme, RegExp]> = [
  ['chaos', /\bchaos\b|\bpoison|\bwither/],
  ['speed', /\bspeed\b/],
  ['damage', /\bdamage\b|\baccuracy\b|\bbleed|\bprojectiles?\b/],
  ['defence', /\barmour\b|\bevasion\b|\benergy shield\b|\brunic ward\b|\bblock\b|\bdeflect|\bstun threshold\b/],
  ['life', /\blife\b/],
  ['mana', /\bmana\b/],
  ['attribute', /\bstrength\b|\bdexterity\b|\bintelligence\b|\battributes?\b/]
]

/** Theme of a mod by its English text. */
export function modTheme(text: string, kind?: ItemModKind): ModTheme {
  if (kind === 'skill') return 'skill'
  const lower = text.toLowerCase()
  const find = (themes: Array<[ModTheme, RegExp]>) => themes.find(([, pattern]) => pattern.test(lower))?.[0]
  const first = find(TEXT_THEMES)
  if (first) return first
  const elements = ELEMENTS.filter(([, pattern]) => pattern.test(lower))
  if (elements.length > 1 || (!elements.length && /\belemental\b/.test(lower))) return 'elemental'
  return elements[0]?.[0] ?? find(LATER_TEXT_THEMES) ?? 'other'
}

export function labelTheme(label: EditorRowLabel): ModTheme {
  return LABEL_THEMES[label]
}

export function rowTheme({ label, statText, text, kind }: ItemEditorRow): ModTheme {
  return label ? labelTheme(label) : modTheme(statText ?? text ?? '', kind)
}

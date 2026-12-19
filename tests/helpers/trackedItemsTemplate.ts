import { readFileSync } from 'node:fs'
import { join } from 'node:path'

interface TemplateItem {
  id: string
  baseType?: string
}

export function readTrackedItemsTemplate(): TemplateItem[] {
  const raw = readFileSync(join(process.cwd(), 'config', 'tracked-items.json'), 'utf8')
  return (JSON.parse(raw) as { items: TemplateItem[] }).items
}

export function trackedItemsTemplateIds(): string[] {
  return readTrackedItemsTemplate().map(item => item.id)
}

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { serverLog } from '~~/server/utils/serverLog'

/**
 * Path of an admin-editable JSON config file: the explicitly configured path, else the
 * file name next to `POE2_DATABASE_PATH` (also used with Postgres), else the data dir.
 */
export function resolveDataConfigPath(configured: string, fileName: string): string {
  if (configured) return resolve(process.cwd(), configured)
  const dbConfigured = process.env.NUXT_DATABASE_PATH?.trim()
  if (dbConfigured) return join(dirname(resolve(process.cwd(), dbConfigured)), fileName)
  const dataDir = process.env.NUXT_DATA_DIR || process.env.NITRO_DATA_DIR || '.data'
  return resolve(process.cwd(), dataDir, fileName)
}

function isValidJson(content: string): boolean {
  try {
    JSON.parse(content)
    return true
  } catch {
    return false
  }
}

function ensureTrailingNewline(content: string): string {
  return content.endsWith('\n') ? content : `${content}\n`
}

/** Creates the config file from the bundled template (`config/<file>`) once; never overwrites. */
export async function ensureDataConfigFile(options: {
  path: string
  templatePath: string
  label: string
  logTag: string
}): Promise<{ path: string, created: boolean }> {
  const { path, templatePath, label, logTag } = options
  await mkdir(dirname(path), { recursive: true })
  try {
    await readFile(path, 'utf8')
    return { path, created: false }
  } catch {
    let template: string
    try {
      template = await readFile(templatePath, 'utf8')
    } catch (err) {
      throw new Error(`${label} template not found at ${templatePath}`, { cause: err })
    }
    if (!isValidJson(template)) throw new Error(`${label} template at ${templatePath} is not valid JSON`)
    try {
      await writeFile(path, ensureTrailingNewline(template), { encoding: 'utf8', flag: 'wx' })
      serverLog.info(`[${logTag}] created ${label.toLowerCase()} config at ${path} from bundled template ${templatePath}`)
      return { path, created: true }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'EEXIST') return { path, created: false }
      throw err
    }
  }
}

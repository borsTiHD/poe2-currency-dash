import { execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline/promises'

const USAGE = 'Usage: pnpm release <patch|minor|major|X.Y.Z> [--yes] [--dry-run]'
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const fail = (message) => {
  console.error(`Error: ${message}`)
  process.exit(1)
}

const args = process.argv.slice(2)
const flags = new Set(args.filter(arg => arg.startsWith('--')))
const [bump] = args.filter(arg => !arg.startsWith('--'))
if (!bump) fail(USAGE)

const parse = (tag) => {
  const match = SEMVER.exec(tag.replace(/^v/, ''))
  return match ? match.slice(1).map(Number) : null
}

const latest = git('tag', '--list')
  .split('\n')
  .map(parse)
  .filter(Boolean)
  .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
  .at(-1) ?? [0, 0, 0]

let next
if (bump === 'patch') next = [latest[0], latest[1], latest[2] + 1]
else if (bump === 'minor') next = [latest[0], latest[1] + 1, 0]
else if (bump === 'major') next = [latest[0] + 1, 0, 0]
else next = parse(bump)
if (!next) fail(USAGE)

const version = next.join('.')
const current = latest.join('.')

const branch = git('rev-parse', '--abbrev-ref', 'HEAD')
const defaultBranch = git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '')
if (branch !== defaultBranch) fail(`must be on ${defaultBranch} (currently on ${branch})`)
if (git('status', '--porcelain')) fail('working tree is not clean')

git('fetch', 'origin', '--tags', '--quiet')
if (git('rev-parse', 'HEAD') !== git('rev-parse', `origin/${defaultBranch}`)) {
  fail(`local ${defaultBranch} differs from origin/${defaultBranch} (pull or push first)`)
}
if (git('tag', '--list', version, `v${version}`)) fail(`tag ${version} already exists`)

const log = git('log', '--oneline', `${current === '0.0.0' ? '' : `${current}..`}HEAD`)
console.log(`Release ${current} -> ${version} on ${defaultBranch} (${git('rev-parse', '--short', 'HEAD')})\n`)
console.log(log || '(no new commits)', '\n')

if (flags.has('--dry-run')) process.exit(0)

if (!flags.has('--yes')) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(`Create and push tag ${version}? [y/N] `)
  rl.close()
  if (answer.trim().toLowerCase() !== 'y') fail('aborted')
}

git('tag', '-a', version, '-m', `Release ${version}`)
try {
  git('push', 'origin', version)
} catch (error) {
  git('tag', '-d', version)
  fail(`push failed, local tag removed: ${error.message}`)
}
console.log(`Tag ${version} pushed. The release workflow is running.`)

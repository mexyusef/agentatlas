import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(process.cwd())
const requiredFiles = ['LICENSE', 'README.md', 'package.json', 'docs/release-checklist.md']
const missing = requiredFiles.filter(file => !existsSync(resolve(root, file)))

if (missing.length > 0) {
  console.error(`Missing required release files: ${missing.join(', ')}`)
  process.exit(1)
}

const packageJson = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const requiredPackageFields = ['name', 'version', 'license', 'author', 'repository', 'homepage', 'bugs', 'build']
const missingPackageFields = requiredPackageFields.filter(field => !packageJson[field])

if (missingPackageFields.length > 0) {
  console.error(`Missing required package.json fields: ${missingPackageFields.join(', ')}`)
  process.exit(1)
}

const requiredScripts = ['check', 'test', 'build', 'package:dir', 'release:audit', 'release:check']
const missingScripts = requiredScripts.filter(field => !packageJson.scripts?.[field])

if (missingScripts.length > 0) {
  console.error(`Missing required package.json scripts: ${missingScripts.join(', ')}`)
  process.exit(1)
}

console.log('Release audit passed.')

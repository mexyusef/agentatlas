import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { RemoteHost } from '../../../shared/types/app'

export class RemoteHostService {
  listHosts(): RemoteHost[] {
    const configPath = join(homedir(), '.ssh', 'config')
    if (!existsSync(configPath)) return []

    const content = readFileSync(configPath, 'utf8')
    const hosts: RemoteHost[] = []
    let currentAliases: string[] = []
    let currentHostName: string | null = null
    let currentUser: string | null = null

    const flush = (): void => {
      for (const alias of currentAliases) {
        if (alias.includes('*') || alias.includes('?')) continue
        hosts.push({
          id: `ssh:${alias}`,
          label: alias,
          host: currentHostName ?? alias,
          user: currentUser,
          source: 'ssh-config',
          status: 'unknown',
        })
      }
    }

    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line || line.startsWith('#')) continue
      const lower = line.toLowerCase()
      if (lower.startsWith('host ')) {
        if (currentAliases.length > 0) flush()
        currentAliases = line.slice(5).trim().split(/\s+/)
        currentHostName = null
        currentUser = null
        continue
      }
      if (lower.startsWith('hostname ')) {
        currentHostName = line.slice(9).trim()
        continue
      }
      if (lower.startsWith('user ')) {
        currentUser = line.slice(5).trim()
      }
    }
    if (currentAliases.length > 0) flush()

    return hosts.sort((left, right) => left.label.localeCompare(right.label))
  }
}

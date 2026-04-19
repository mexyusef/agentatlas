import { execFile } from 'node:child_process'
import type { ProviderInfo } from '../../../shared/types/app'

export interface LaunchSpec {
  command: string
  args: string[]
}

export function resolveDefaultShellCommand(): { command: string; args: string[] } {
  if (process.platform !== 'win32') {
    return { command: '/bin/sh', args: ['-i'] }
  }

  return { command: 'cmd.exe', args: [] }
}

const PROVIDER_CATALOG: Array<{
  id: ProviderInfo['id']
  label: string
  command: string | null
  launchSupport: ProviderInfo['launchSupport']
}> = [
  { id: 'demo', label: 'Demo Agent', command: process.execPath, launchSupport: 'native' },
  { id: 'shell', label: 'Shell Terminal', command: resolveDefaultShellCommand().command, launchSupport: 'native' },
  { id: 'claude-code', label: 'Claude Code', command: 'claude', launchSupport: 'native' },
  { id: 'codex', label: 'Codex', command: 'codex', launchSupport: 'native' },
  { id: 'opencode', label: 'OpenCode', command: 'opencode', launchSupport: 'native' },
]

function resolveCommandAvailability(command: string): Promise<boolean> {
  return new Promise(resolve => {
    const locator = process.platform === 'win32' ? 'where' : 'which'
    execFile(locator, [command], error => resolve(!error))
  })
}

export async function listProviders(): Promise<ProviderInfo[]> {
  const results: ProviderInfo[] = []
  for (const provider of PROVIDER_CATALOG) {
    if (provider.id === 'demo') {
      results.push({
        id: provider.id,
        label: provider.label,
        command: provider.command,
        available: true,
        launchSupport: provider.launchSupport,
      })
      continue
    }

    const available = provider.command ? await resolveCommandAvailability(provider.command) : false
    results.push({
      id: provider.id,
      label: provider.label,
      command: provider.command,
      available,
      launchSupport: provider.launchSupport,
    })
  }

  return results
}

export function buildLaunchSpec(providerId: ProviderInfo['id'], prompt: string): LaunchSpec {
  const normalizedPrompt = prompt.trim() || 'Describe the next coding task.'
  if (providerId === 'claude-code') {
    return {
      command: 'claude',
      args: ['-p', '--output-format', 'text', normalizedPrompt],
    }
  }

  if (providerId === 'codex') {
    return {
      command: 'codex',
      args: ['exec', normalizedPrompt],
    }
  }

  if (providerId === 'opencode') {
    return {
      command: 'opencode',
      args: ['run', normalizedPrompt],
    }
  }

  if (providerId === 'shell') {
    return resolveDefaultShellCommand()
  }

  const script = [
    "const prompt = process.argv[1] ?? '';",
    "const lines = [",
    "  'AgentAtlas demo runtime booting...',",
    "  `Received prompt: ${prompt}`,",
    "  'Planning workspace actions...',",
    "  'Creating execution notes...',",
    "  'Session finished successfully.'",
    "];",
    "let index = 0;",
    "const timer = setInterval(() => {",
    "  if (index >= lines.length) { clearInterval(timer); process.exit(0); }",
    "  process.stdout.write(lines[index] + '\\n');",
    "  index += 1;",
    "}, 550);",
  ].join('')

  return {
    command: process.execPath,
    args: ['-e', script, normalizedPrompt],
  }
}

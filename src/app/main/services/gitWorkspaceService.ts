import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { GitFileChange, GitFileDiff, GitDiffHunk, GitDiffLine, GitWorkspaceStatus } from '../../../shared/types/app'

const execFileAsync = promisify(execFile)

function parseAheadBehind(branchLine: string): { branch: string | null; aheadBy: number; behindBy: number } {
  const line = branchLine.replace(/^##\s*/, '').trim()
  const [branchPart, trackingPart] = line.split('...')
  const branch = branchPart?.trim() || null
  const extras = trackingPart?.match(/\[(.+)\]/)?.[1] ?? ''
  const aheadBy = Number(extras.match(/ahead\s+(\d+)/)?.[1] ?? 0)
  const behindBy = Number(extras.match(/behind\s+(\d+)/)?.[1] ?? 0)
  return { branch, aheadBy, behindBy }
}

function parseNumstat(stdout: string, statusMap: Map<string, string>): GitFileChange[] {
  return stdout
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const [insertionsRaw, deletionsRaw, ...pathParts] = line.split(/\s+/)
      const path = pathParts.join(' ')
      return {
        path,
        status: statusMap.get(path) ?? 'M',
        insertions: Number(insertionsRaw) || 0,
        deletions: Number(deletionsRaw) || 0,
      }
    })
}

function parsePorcelain(stdout: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const line of stdout.split(/\r?\n/)) {
    if (!line || line.startsWith('##')) continue
    const status = line.slice(0, 2).trim() || 'M'
    const path = line.slice(3).trim().split(' -> ').at(-1) ?? ''
    if (path) map.set(path, status)
  }
  return map
}

function parseNameStatus(stdout: string): { status: string; path: string; oldPath: string | null } | null {
  const line = stdout
    .split(/\r?\n/)
    .map(item => item.trim())
    .find(Boolean)
  if (!line) return null
  const parts = line.split(/\t+/)
  const status = parts[0] ?? 'M'
  if (status.startsWith('R')) {
    return {
      status,
      oldPath: parts[1] ?? null,
      path: parts[2] ?? parts[1] ?? '',
    }
  }
  return { status, oldPath: null, path: parts[1] ?? '' }
}

function parseHunkHeader(line: string): { oldLine: number; newLine: number } {
  const match = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
  return {
    oldLine: Number(match?.[1] ?? 0),
    newLine: Number(match?.[2] ?? 0),
  }
}

function parseDiff(stdout: string): { hunks: GitDiffHunk[]; truncated: boolean } {
  const lines = stdout.split(/\r?\n/)
  const hunks: GitDiffHunk[] = []
  let current: GitDiffHunk | null = null
  let oldLine = 0
  let newLine = 0
  let truncated = false

  for (const line of lines) {
    if (line.startsWith('@@')) {
      const position = parseHunkHeader(line)
      oldLine = position.oldLine
      newLine = position.newLine
      current = { header: line, lines: [] }
      hunks.push(current)
      continue
    }
    if (!current) continue
    if (line.startsWith('\\')) continue
    let entry: GitDiffLine | null = null
    if (line.startsWith('+')) {
      entry = { type: 'add', oldNumber: null, newNumber: newLine, text: line.slice(1) }
      newLine += 1
    } else if (line.startsWith('-')) {
      entry = { type: 'delete', oldNumber: oldLine, newNumber: null, text: line.slice(1) }
      oldLine += 1
    } else {
      const text = line.startsWith(' ') ? line.slice(1) : line
      entry = { type: 'context', oldNumber: oldLine, newNumber: newLine, text }
      oldLine += 1
      newLine += 1
    }
    current.lines.push(entry)
    if (current.lines.length >= 240) {
      truncated = true
      break
    }
  }

  return { hunks, truncated }
}

export class GitWorkspaceService {
  async getStatus(cwd: string): Promise<GitWorkspaceStatus | null> {
    try {
      const [{ stdout: rootStdout }, { stdout: porcelainStdout }, { stdout: numstatStdout }] = await Promise.all([
        execFileAsync('git', ['rev-parse', '--show-toplevel'], { cwd }),
        execFileAsync('git', ['status', '--short', '--branch'], { cwd }),
        execFileAsync('git', ['diff', '--numstat', 'HEAD'], { cwd }),
      ])
      const rootPath = rootStdout.trim() || null
      const lines = porcelainStdout.split(/\r?\n/).filter(Boolean)
      const { branch, aheadBy, behindBy } = parseAheadBehind(lines[0] ?? '')
      const statusMap = parsePorcelain(porcelainStdout)
      const numstat = parseNumstat(numstatStdout, statusMap)
      const changedFiles = [...statusMap.entries()]
        .map(([path, status]) => numstat.find(item => item.path === path) ?? { path, status, insertions: 0, deletions: 0 })
        .sort((left, right) => left.path.localeCompare(right.path))

      return {
        rootPath,
        branch,
        aheadBy,
        behindBy,
        changedFiles,
        refreshedAt: new Date().toISOString(),
      }
    } catch {
      return null
    }
  }

  async getDiff(cwd: string, path: string): Promise<GitFileDiff | null> {
    try {
      const [{ stdout: nameStatusStdout }, { stdout: diffStdout }] = await Promise.all([
        execFileAsync('git', ['diff', '--name-status', '--find-renames', 'HEAD', '--', path], { cwd }),
        execFileAsync('git', ['diff', '--find-renames', '--unified=80', 'HEAD', '--', path], { cwd, maxBuffer: 1024 * 1024 * 8 }),
      ])
      const statusEntry = parseNameStatus(nameStatusStdout) ?? { status: 'M', oldPath: null, path }
      const parsed = parseDiff(diffStdout)
      return {
        path: statusEntry.path || path,
        oldPath: statusEntry.oldPath,
        status: statusEntry.status,
        hunks: parsed.hunks,
        truncated: parsed.truncated,
        generatedAt: new Date().toISOString(),
      }
    } catch {
      return null
    }
  }
}

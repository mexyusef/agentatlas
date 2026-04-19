import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { AtlasStore } from '../../../platform/persistence/sqlite/store'
import type { ExtensionCapability, ExtensionManifest, ExtensionPermission, ExtensionSummary } from '../../../shared/types/app'
import { VmExtensionRunner, type ExtensionRunner } from './extensionRunner'

type ManifestEntry = {
  manifest: ExtensionManifest
  dir: string
  mainPath: string | null
  source: string | null
  valid: boolean
  errors: string[]
}

const ALLOWED_PERMISSIONS: ExtensionPermission[] = ['workspace.read', 'workspace.write', 'control.invoke']
const DISALLOWED_SOURCE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\brequire\s*\(/g, reason: 'require is not allowed in extensions' },
  { pattern: /\bimport\s+.+\s+from\s+/g, reason: 'imports are not allowed in sandboxed extensions' },
  { pattern: /\bprocess\b/g, reason: 'process is not allowed in extensions' },
  { pattern: /\bglobal\b/g, reason: 'global is not allowed in extensions' },
  { pattern: /\bglobalThis\b/g, reason: 'globalThis is not allowed in extensions' },
  { pattern: /\bFunction\s*\(/g, reason: 'Function constructor is not allowed in extensions' },
  { pattern: /\beval\s*\(/g, reason: 'eval is not allowed in extensions' },
  { pattern: /\bWebAssembly\b/g, reason: 'WebAssembly is not allowed in extensions' },
  { pattern: /\bSharedArrayBuffer\b/g, reason: 'SharedArrayBuffer is not allowed in extensions' },
]

function detectCapabilities(manifest: ExtensionManifest): ExtensionCapability[] {
  const capabilities = new Set<ExtensionCapability>()
  if ((manifest.contributes?.nodes?.length ?? 0) > 0) capabilities.add('canvas-node')
  if ((manifest.permissions ?? []).includes('workspace.read')) capabilities.add('workspace-read')
  if ((manifest.permissions ?? []).includes('workspace.write')) capabilities.add('workspace-write')
  if ((manifest.permissions ?? []).includes('control.invoke')) capabilities.add('control-invoke')
  if ((manifest.contributes?.actions?.length ?? 0) > 0 || manifest.tier === 'power') capabilities.add('power-command')
  return [...capabilities]
}

function validateManifest(manifest: ExtensionManifest, mainPath: string | null, source: string | null): { valid: boolean; errors: string[] } {
  const errors: string[] = []
  const permissions = manifest.permissions ?? []
  if (!manifest.id?.trim()) errors.push('Manifest must include a non-empty id.')
  if (!manifest.name?.trim()) errors.push('Manifest must include a non-empty name.')
  if (!manifest.version?.trim()) errors.push('Manifest must include a semantic version string.')
  if (![1, undefined].includes(manifest.sdkVersion)) errors.push(`Unsupported sdkVersion: ${String(manifest.sdkVersion)}. Supported value: 1.`)
  const unknown = permissions.find(permission => !ALLOWED_PERMISSIONS.includes(permission))
  if (unknown) errors.push(`Unknown extension permission: ${unknown}`)

  if (manifest.tier === 'safe' && manifest.main) errors.push('Safe extensions cannot execute code.')

  if (manifest.tier !== 'safe' && !manifest.main) errors.push('Trusted or power extensions require a main entry.')

  if (mainPath && !existsSync(mainPath)) errors.push('Extension main entry does not exist.')

  if (source) {
    for (const rule of DISALLOWED_SOURCE_PATTERNS) {
      if (rule.pattern.test(source)) {
        errors.push(rule.reason)
      }
    }
  }

  return { valid: errors.length === 0, errors }
}

export class ExtensionRegistry {
  private readonly manifests = new Map<string, ManifestEntry>()
  private readonly extensionsRoot: string
  private readonly runner: ExtensionRunner

  constructor(rootDir: string, private readonly store: AtlasStore) {
    this.extensionsRoot = resolve(rootDir, 'extensions')
    this.runner = new VmExtensionRunner()
    this.rescan()
  }

  rescan(): void {
    this.manifests.clear()
    if (!existsSync(this.extensionsRoot)) return

    for (const entry of readdirSync(this.extensionsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const extDir = resolve(this.extensionsRoot, entry.name)
      const manifestPath = resolve(extDir, 'extension.json')
      if (!existsSync(manifestPath)) continue

      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ExtensionManifest
      const mainPath = manifest.main ? resolve(extDir, manifest.main) : null
      if (mainPath && !mainPath.startsWith(extDir)) {
        this.manifests.set(manifest.id, {
          manifest,
          dir: extDir,
          mainPath,
          source: null,
          valid: false,
          errors: ['Extension main entry must stay inside the extension directory.'],
        })
        continue
      }

      const source = mainPath && existsSync(mainPath) ? readFileSync(mainPath, 'utf8') : null
      const validation = validateManifest(manifest, mainPath, source)
      this.manifests.set(manifest.id, {
        manifest,
        dir: extDir,
        mainPath,
        source,
        valid: validation.valid,
        errors: validation.errors,
      })
    }
  }

  list(): ExtensionSummary[] {
    return [...this.manifests.values()].map(({ manifest, valid, errors }) => {
      const state = this.store.getExtensionState(manifest.id)
      const approved = state.approved || manifest.tier === 'safe'
      const capabilities = detectCapabilities(manifest)
      const status = !valid ? 'blocked' : !state.enabled ? 'disabled' : !approved ? 'approval-required' : 'ready'
      return {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        sdkVersion: manifest.sdkVersion ?? 1,
        tier: manifest.tier,
        description: manifest.description,
        enabled: state.enabled,
        approved,
        permissions: manifest.permissions ?? [],
        capabilities,
        status,
        valid,
        invalidReason: errors[0],
        errors,
        contributedNodes: (manifest.contributes?.nodes ?? []).map(node => ({
          type: node.type,
          title: node.title,
          description: node.description,
        })),
      }
    })
  }

  setState(extensionId: string, input: { enabled?: boolean; approved?: boolean }): void {
    this.store.setExtensionState(extensionId, input)
  }

  private getEntryOrThrow(extensionId: string): ManifestEntry {
    const entry = this.manifests.get(extensionId)
    if (!entry) throw new Error(`Extension not found: ${extensionId}`)
    if (!entry.valid) throw new Error(entry.errors.join(' ') || `Extension is invalid: ${extensionId}`)
    return entry
  }

  private assertAccessible(entry: ManifestEntry): void {
    const state = this.store.getExtensionState(entry.manifest.id)
    if (!state.enabled) {
      throw new Error(`Extension is disabled: ${entry.manifest.id}`)
    }
    if (entry.manifest.tier !== 'safe' && !state.approved) {
      throw new Error(`Extension requires approval: ${entry.manifest.id}`)
    }
  }

  getManifest(id: string): ExtensionManifest | null {
    const entry = this.getEntryOrThrow(id)
    this.assertAccessible(entry)
    return entry.manifest
  }

  runPowerCommand(extensionId: string, commandId: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const entry = this.getEntryOrThrow(extensionId)
    this.assertAccessible(entry)
    if (entry.manifest.tier !== 'power') {
      throw new Error(`Extension is not a power extension: ${extensionId}`)
    }
    if (!entry.mainPath || !entry.source) {
      throw new Error(`Extension main entry missing: ${extensionId}`)
    }

    return this.runner.run({
      extensionId,
      sourcePath: entry.mainPath,
      commandId,
      payload,
      permissions: entry.manifest.permissions ?? [],
    })
  }
}

import Database from 'better-sqlite3'
import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { resolveDefaultShellCommand } from '../../../app/main/services/providerService'
import type {
  AtlasNode,
  AtlasWorkspace,
  BootstrapPayload,
  CreateArchiveInput,
  DeleteArchiveInput,
  DeleteWorkspaceTemplateInput,
  RestoreArchiveInput,
  ApplyWorkspaceTemplateInput,
  ApplyLayoutPresetInput,
  CreateNodeInput,
  CreateSpaceInput,
  CreateWorkspaceInput,
  LinkKind,
  NodeLink,
  ProviderInfo,
  SaveWorkspaceTemplateInput,
  SessionCheckpointSummary,
  SessionRecoverability,
  SessionRecord,
  SessionInventoryEntry,
  SessionResumeStrategy,
  SessionStatus,
  SpaceSummary,
  ThemeId,
  TransportStatus,
  UiPreferences,
  WorkspaceArchive,
  WorkspaceTemplate,
  WorkspaceSummary,
} from '../../../shared/types/app'

function nowIso(): string {
  return new Date().toISOString()
}

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function clampOutput(value: string): string {
  return value.slice(-100000)
}

function summarizeOutput(output: string): string {
  const lines = output
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
  return lines.slice(-3).join(' ').slice(0, 220)
}

function buildCheckpoint(output: string, updatedAt: string): SessionCheckpointSummary {
  return {
    outputChars: output.length,
    lineCount: output ? output.split(/\r?\n/).length : 0,
    lastSummary: summarizeOutput(output),
    updatedAt,
  }
}

function deriveRecoverability(status: SessionStatus, command: string, hasCheckpoint: boolean): SessionRecoverability {
  if (status === 'queued' || status === 'running') return 'live'
  if (status === 'interrupted' && command.trim()) return hasCheckpoint ? 'recoverable' : 'relaunchable'
  if (command.trim()) return 'relaunchable'
  return 'terminal'
}

function buildRecoveryNotes(
  status: SessionStatus,
  resumeStrategy: SessionResumeStrategy,
  recoverability: SessionRecoverability,
  resumeCount: number,
): string[] {
  const notes: string[] = []
  if (resumeStrategy === 'resume-fork') notes.push('Forked from a previous session state.')
  if (resumeStrategy === 'recover-interrupted') notes.push('Spawned from an interrupted session checkpoint.')
  if (recoverability === 'recoverable') notes.push('Interrupted output checkpoint is available.')
  if (recoverability === 'relaunchable') notes.push('Prompt and command can be relaunched.')
  if (recoverability === 'terminal') notes.push('No resume command metadata is available.')
  if (status === 'failed') notes.push('Previous execution exited with failure.')
  if (resumeCount > 0) notes.push(`Resume chain depth: ${resumeCount}.`)
  return notes
}

export class AtlasStore {
  private readonly db: Database.Database

  constructor() {
    const userDataPath = app.getPath('userData')
    mkdirSync(userDataPath, { recursive: true })
    this.db = new Database(join(userDataPath, 'agentatlas.db'))
    this.db.pragma('journal_mode = WAL')
    this.migrate()
    this.ensureDefaultWorkspace()
    this.markInterruptedSessions()
  }

  private columnExists(tableName: string, columnName: string): boolean {
    const rows = this.db.prepare(`pragma table_info(${tableName})`).all() as Array<{ name: string }>
    return rows.some(row => row.name === columnName)
  }

  private migrate(): void {
    this.db.exec(`
      create table if not exists workspaces (
        id text primary key,
        name text not null,
        root_path text,
        is_active integer not null default 0,
        active_space_id text,
        created_at text not null,
        updated_at text not null
      );

      create table if not exists nodes (
        id text primary key,
        workspace_id text not null,
        space_id text,
        kind text not null,
        title text not null,
        pos_x real not null,
        pos_y real not null,
        width real not null,
        height real not null,
        data_json text,
        created_at text not null,
        updated_at text not null
      );

      create table if not exists sessions (
        id text primary key,
        workspace_id text not null,
        space_id text,
        agent_node_id text not null,
        terminal_node_id text not null,
        provider_id text not null,
        command text,
        args_json text,
        prompt text not null,
        status text not null,
        output text not null default '',
        started_at text not null,
        updated_at text not null,
        ended_at text,
        pid integer,
        last_summary text not null default '',
        resume_count integer not null default 0,
        context_node_ids_json text,
        parent_session_id text,
        origin_session_id text,
        resume_strategy text not null default 'fresh-launch',
        recoverability text not null default 'relaunchable',
        checkpoint_json text,
        recovery_notes_json text
      );

      create table if not exists node_links (
        id text primary key,
        workspace_id text not null,
        source_node_id text not null,
        target_node_id text not null,
        kind text not null,
        label text,
        created_at text not null
      );

      create table if not exists workspace_archives (
        id text primary key,
        workspace_id text not null,
        name text not null,
        payload_json text not null,
        created_at text not null
      );

      create table if not exists workspace_templates (
        id text primary key,
        workspace_id text not null,
        name text not null,
        payload_json text not null,
        created_at text not null
      );

      create table if not exists extension_state (
        extension_id text primary key,
        enabled integer not null default 1,
        approved integer not null default 0,
        updated_at text not null
      );

      create table if not exists app_preferences (
        id integer primary key check (id = 1),
        theme_id text not null,
        layout_mode text not null,
        smart_layout_enabled integer not null default 0,
        left_sidebar_collapsed integer not null default 0,
        right_sidebar_collapsed integer not null default 0,
        onboarding_dismissed integer not null default 0,
        transport_url text,
        transport_token text,
        updated_at text not null
      );
    `)

    if (!this.columnExists('workspaces', 'root_path')) this.db.exec(`alter table workspaces add column root_path text`)
    if (!this.columnExists('workspaces', 'is_active')) this.db.exec(`alter table workspaces add column is_active integer not null default 0`)
    if (!this.columnExists('workspaces', 'active_space_id')) this.db.exec(`alter table workspaces add column active_space_id text`)
    if (!this.columnExists('workspaces', 'updated_at')) this.db.exec(`alter table workspaces add column updated_at text not null default ''`)
    if (!this.columnExists('nodes', 'space_id')) this.db.exec(`alter table nodes add column space_id text`)
    if (!this.columnExists('sessions', 'space_id')) this.db.exec(`alter table sessions add column space_id text`)
    if (!this.columnExists('sessions', 'command')) this.db.exec(`alter table sessions add column command text`)
    if (!this.columnExists('sessions', 'args_json')) this.db.exec(`alter table sessions add column args_json text`)
    if (!this.columnExists('sessions', 'pid')) this.db.exec(`alter table sessions add column pid integer`)
    if (!this.columnExists('sessions', 'last_summary')) this.db.exec(`alter table sessions add column last_summary text not null default ''`)
    if (!this.columnExists('sessions', 'resume_count')) this.db.exec(`alter table sessions add column resume_count integer not null default 0`)
    if (!this.columnExists('sessions', 'context_node_ids_json')) this.db.exec(`alter table sessions add column context_node_ids_json text`)
    if (!this.columnExists('sessions', 'parent_session_id')) this.db.exec(`alter table sessions add column parent_session_id text`)
    if (!this.columnExists('sessions', 'origin_session_id')) this.db.exec(`alter table sessions add column origin_session_id text`)
    if (!this.columnExists('sessions', 'resume_strategy')) this.db.exec(`alter table sessions add column resume_strategy text not null default 'fresh-launch'`)
    if (!this.columnExists('sessions', 'recoverability')) this.db.exec(`alter table sessions add column recoverability text not null default 'relaunchable'`)
    if (!this.columnExists('sessions', 'checkpoint_json')) this.db.exec(`alter table sessions add column checkpoint_json text`)
    if (!this.columnExists('sessions', 'recovery_notes_json')) this.db.exec(`alter table sessions add column recovery_notes_json text`)
    if (!this.columnExists('app_preferences', 'smart_layout_enabled')) this.db.exec(`alter table app_preferences add column smart_layout_enabled integer not null default 0`)
    if (!this.columnExists('app_preferences', 'left_sidebar_collapsed')) this.db.exec(`alter table app_preferences add column left_sidebar_collapsed integer not null default 0`)
    if (!this.columnExists('app_preferences', 'right_sidebar_collapsed')) this.db.exec(`alter table app_preferences add column right_sidebar_collapsed integer not null default 0`)
    if (!this.columnExists('app_preferences', 'onboarding_dismissed')) this.db.exec(`alter table app_preferences add column onboarding_dismissed integer not null default 0`)
    if (!this.columnExists('app_preferences', 'transport_url')) this.db.exec(`alter table app_preferences add column transport_url text`)
    if (!this.columnExists('app_preferences', 'transport_token')) this.db.exec(`alter table app_preferences add column transport_token text`)
  }

  private ensureDefaultWorkspace(): void {
    const existing = this.db.prepare('select id from workspaces limit 1').get() as { id: string } | undefined
    if (existing) {
      const active = this.db.prepare('select id from workspaces where is_active = 1 limit 1').get() as { id: string } | undefined
      if (!active) {
        this.db.prepare('update workspaces set is_active = case when id = ? then 1 else 0 end').run(existing.id)
      }
      return
    }

    const timestamp = nowIso()
    const rootPath = resolve(process.cwd())
    const workspaceId = randomUUID()
    const spaceId = randomUUID()

    this.db
      .prepare(
        'insert into workspaces (id, name, root_path, is_active, active_space_id, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(workspaceId, 'Main Workspace', rootPath, 1, spaceId, timestamp, timestamp)

    this.insertNode(
      {
        id: spaceId,
        workspaceId,
        spaceId: null,
        kind: 'space',
        title: 'Main Space',
        x: -340,
        y: -220,
        width: 1600,
        height: 1040,
        data: {
          rootPath,
          subtitle: rootPath,
        },
      },
      timestamp,
    )

    this.createNode({
      workspaceId,
      spaceId,
      kind: 'note',
      title: 'Mission Brief',
      data: { body: 'Define the next operational goal, attach context, then launch an agent.' },
    })

    this.db
      .prepare('insert or ignore into app_preferences (id, theme_id, layout_mode, smart_layout_enabled, left_sidebar_collapsed, right_sidebar_collapsed, onboarding_dismissed, transport_url, transport_token, updated_at) values (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('azure-glass', 'canvas', 0, 0, 0, 0, null, null, timestamp)
  }

  private markInterruptedSessions(): void {
    const timestamp = nowIso()
    this.db
      .prepare(
        `update sessions
         set status = ?, updated_at = ?, ended_at = coalesce(ended_at, ?), recoverability = ?, recovery_notes_json = ?
         where status in ('queued', 'running')`,
      )
      .run('interrupted', timestamp, timestamp, 'recoverable', JSON.stringify(['Process ended unexpectedly before graceful shutdown.']))

    const rows = this.db
      .prepare(`select id, agent_node_id, terminal_node_id, provider_id, prompt, output, command from sessions where status = 'interrupted'`)
      .all() as Array<Record<string, unknown>>

    for (const row of rows) {
      const output = String(row.output ?? '')
      const checkpoint = buildCheckpoint(output, timestamp)
      const recoverability = deriveRecoverability('interrupted', String(row.command ?? ''), true)
      this.db
        .prepare('update sessions set checkpoint_json = ?, recoverability = ? where id = ?')
        .run(JSON.stringify(checkpoint), recoverability, String(row.id))
      this.db
        .prepare('update nodes set data_json = ?, updated_at = ? where id = ?')
        .run(
          JSON.stringify({
            providerId: String(row.provider_id),
            prompt: String(row.prompt),
            status: 'interrupted',
            sessionId: String(row.id),
            recoverability,
          }),
          timestamp,
          String(row.agent_node_id),
        )
      this.db
        .prepare('update nodes set data_json = ?, updated_at = ? where id = ?')
        .run(
          JSON.stringify({
            sessionId: String(row.id),
            output,
            status: 'interrupted',
            recoverability,
          }),
          timestamp,
          String(row.terminal_node_id),
        )
    }
  }

  private insertNode(node: AtlasNode, timestamp: string): void {
    this.db
      .prepare(
        `
        insert into nodes (
          id, workspace_id, space_id, kind, title, pos_x, pos_y, width, height, data_json, created_at, updated_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      )
      .run(
        node.id,
        node.workspaceId,
        node.spaceId,
        node.kind,
        node.title,
        node.x,
        node.y,
        node.width,
        node.height,
        JSON.stringify(node.data),
        timestamp,
        timestamp,
      )
  }

  private mapNode(row: Record<string, unknown>): AtlasNode {
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      spaceId: row.space_id ? String(row.space_id) : null,
      kind: row.kind as AtlasNode['kind'],
      title: String(row.title),
      x: Number(row.pos_x),
      y: Number(row.pos_y),
      width: Number(row.width),
      height: Number(row.height),
      data: parseJson<Record<string, unknown>>((row.data_json as string | null) ?? null, {}),
    }
  }

  private mapSession(row: Record<string, unknown>): SessionRecord {
    const output = String(row.output ?? '')
    const updatedAt = String(row.updated_at)
    const checkpoint = parseJson<SessionCheckpointSummary | null>(row.checkpoint_json ? String(row.checkpoint_json) : null, null)
    const resumeStrategy = (row.resume_strategy as SessionResumeStrategy | undefined) ?? 'fresh-launch'
    const resumeCount = Number(row.resume_count ?? 0)
    const recoverability =
      (row.recoverability as SessionRecoverability | undefined) ??
      deriveRecoverability(row.status as SessionStatus, String(row.command ?? ''), Boolean(checkpoint))
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      spaceId: row.space_id ? String(row.space_id) : null,
      agentNodeId: row.agent_node_id ? String(row.agent_node_id) : null,
      terminalNodeId: String(row.terminal_node_id),
      providerId: row.provider_id as ProviderInfo['id'],
      command: row.command ? String(row.command) : '',
      args: parseJson<string[]>(row.args_json ? String(row.args_json) : null, []),
      prompt: String(row.prompt),
      status: row.status as SessionStatus,
      output,
      startedAt: String(row.started_at),
      updatedAt,
      endedAt: row.ended_at ? String(row.ended_at) : null,
      pid: typeof row.pid === 'number' ? row.pid : row.pid ? Number(row.pid) : null,
      lastSummary: String(row.last_summary ?? ''),
      resumeCount,
      contextNodeIds: parseJson<string[]>(row.context_node_ids_json ? String(row.context_node_ids_json) : null, []),
      parentSessionId: row.parent_session_id ? String(row.parent_session_id) : null,
      originSessionId: row.origin_session_id ? String(row.origin_session_id) : String(row.id),
      resumeStrategy,
      recoverability,
      recoveryNotes: parseJson<string[]>(
        row.recovery_notes_json ? String(row.recovery_notes_json) : null,
        buildRecoveryNotes(row.status as SessionStatus, resumeStrategy, recoverability, resumeCount),
      ),
      checkpoint: checkpoint ?? buildCheckpoint(output, updatedAt),
    }
  }

  private mapLink(row: Record<string, unknown>): NodeLink {
    return {
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      sourceNodeId: String(row.source_node_id),
      targetNodeId: String(row.target_node_id),
      kind: row.kind as LinkKind,
      label: row.label ? String(row.label) : null,
    }
  }

  private getWorkspaceRow(workspaceId?: string): { id: string; name: string; root_path: string | null; active_space_id: string | null } {
    const row = workspaceId
      ? (this.db.prepare('select * from workspaces where id = ?').get(workspaceId) as
          | { id: string; name: string; root_path: string | null; active_space_id: string | null }
          | undefined)
      : (this.db.prepare('select * from workspaces where is_active = 1 order by created_at asc limit 1').get() as
          | { id: string; name: string; root_path: string | null; active_space_id: string | null }
          | undefined)

    if (!row) {
      throw new Error(`Workspace not found${workspaceId ? `: ${workspaceId}` : ''}`)
    }

    return row
  }

  listWorkspaces(): WorkspaceSummary[] {
    const rows = this.db.prepare('select * from workspaces order by created_at asc').all() as Array<Record<string, unknown>>
    return rows.map(row => ({
      id: String(row.id),
      name: String(row.name),
      rootPath: row.root_path ? resolve(String(row.root_path)) : resolve(process.cwd()),
      activeSpaceId: row.active_space_id ? String(row.active_space_id) : null,
    }))
  }

  getWorkspaceRoot(workspaceId: string): string {
    const row = this.db.prepare('select root_path from workspaces where id = ?').get(workspaceId) as { root_path: string | null } | undefined
    return row?.root_path ? resolve(row.root_path) : resolve(process.cwd())
  }

  getWorkspace(workspaceId?: string): AtlasWorkspace {
    const row = this.getWorkspaceRow(workspaceId)
    const nodes = this.db
      .prepare('select * from nodes where workspace_id = ? order by created_at asc')
      .all(row.id) as Array<Record<string, unknown>>
    return {
      id: String(row.id),
      name: String(row.name),
      rootPath: this.getWorkspaceRoot(String(row.id)),
      activeSpaceId: row.active_space_id ? String(row.active_space_id) : null,
      nodes: nodes.map(item => this.mapNode(item)),
    }
  }

  getLinks(workspaceId: string): NodeLink[] {
    const rows = this.db
      .prepare('select * from node_links where workspace_id = ? order by created_at asc')
      .all(workspaceId) as Array<Record<string, unknown>>
    return rows.map(row => this.mapLink(row))
  }

  getSpaces(workspaceId: string): SpaceSummary[] {
    const nodes = this.getWorkspace(workspaceId).nodes
    const sessions = this.getSessions(workspaceId)
    return nodes
      .filter(node => node.kind === 'space')
      .map(space => {
        const assigned = nodes.filter(node => node.spaceId === space.id)
        const activeAgentCount = sessions.filter(
          session =>
            session.spaceId === space.id && (session.status === 'queued' || session.status === 'running' || session.status === 'interrupted'),
        ).length
        const taskCount = assigned.filter(node => node.kind === 'task').length
        const rootPath = typeof space.data.rootPath === 'string' ? space.data.rootPath : this.getWorkspaceRoot(workspaceId)
        return {
          id: space.id,
          workspaceId,
          title: space.title,
          rootPath,
          x: space.x,
          y: space.y,
          width: space.width,
          height: space.height,
          nodeCount: assigned.length,
          activeAgentCount,
          taskCount,
          warningState: rootPath.startsWith(this.getWorkspaceRoot(workspaceId)) ? 'healthy' : 'warning',
        }
      })
  }

  getSessions(workspaceId: string): SessionRecord[] {
    const rows = this.db
      .prepare('select * from sessions where workspace_id = ? order by started_at desc')
      .all(workspaceId) as Array<Record<string, unknown>>
    return rows.map(row => this.mapSession(row))
  }

  getSession(workspaceId: string, sessionId: string): SessionRecord | null {
    const row = this.db.prepare('select * from sessions where workspace_id = ? and id = ?').get(workspaceId, sessionId) as Record<string, unknown> | undefined
    return row ? this.mapSession(row) : null
  }

  getSessionInventory(workspaceId?: string): SessionInventoryEntry[] {
    const rows = workspaceId
      ? (this.db.prepare('select * from sessions where workspace_id = ? order by updated_at desc').all(workspaceId) as Array<Record<string, unknown>>)
      : (this.db.prepare('select * from sessions order by updated_at desc').all() as Array<Record<string, unknown>>)
    return rows.map(row => {
      const session = this.mapSession(row)
      return {
        id: session.id,
        workspaceId: session.workspaceId,
        providerId: session.providerId,
        prompt: session.prompt,
        status: session.status,
        startedAt: session.startedAt,
        updatedAt: session.updatedAt,
        endedAt: session.endedAt,
        lastSummary: session.lastSummary,
        resumeCount: session.resumeCount,
        agentNodeId: session.agentNodeId,
        terminalNodeId: session.terminalNodeId,
        spaceId: session.spaceId,
        parentSessionId: session.parentSessionId,
        originSessionId: session.originSessionId,
        resumeStrategy: session.resumeStrategy,
        recoverability: session.recoverability,
        recoveryNotes: session.recoveryNotes,
        checkpoint: session.checkpoint,
        canResume: session.recoverability === 'recoverable' || session.recoverability === 'relaunchable',
      }
    })
  }

  getSessionInventoryEntry(workspaceId: string, sessionId: string): SessionInventoryEntry | null {
    return this.getSessionInventory(workspaceId).find(entry => entry.id === sessionId) ?? null
  }

  getNode(workspaceId: string, nodeId: string): AtlasNode | null {
    const row = this.db.prepare('select * from nodes where workspace_id = ? and id = ?').get(workspaceId, nodeId) as Record<string, unknown> | undefined
    return row ? this.mapNode(row) : null
  }

  getArchives(workspaceId: string): WorkspaceArchive[] {
    const rows = this.db
      .prepare('select * from workspace_archives where workspace_id = ? order by created_at desc limit 10')
      .all(workspaceId) as Array<Record<string, unknown>>
    return rows.map(row => ({
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      name: String(row.name),
      createdAt: String(row.created_at),
    }))
  }

  getTemplates(workspaceId: string): WorkspaceTemplate[] {
    const rows = this.db
      .prepare('select * from workspace_templates where workspace_id = ? order by created_at desc limit 20')
      .all(workspaceId) as Array<Record<string, unknown>>
    return rows.map(row => ({
      id: String(row.id),
      workspaceId: String(row.workspace_id),
      name: String(row.name),
      createdAt: String(row.created_at),
    }))
  }

  getPreferences(): UiPreferences {
    const row = this.db.prepare('select theme_id, layout_mode, smart_layout_enabled, left_sidebar_collapsed, right_sidebar_collapsed, onboarding_dismissed from app_preferences where id = 1').get() as
      | {
          theme_id: ThemeId
          layout_mode: UiPreferences['layoutMode']
          smart_layout_enabled: number
          left_sidebar_collapsed: number
          right_sidebar_collapsed: number
          onboarding_dismissed: number
        }
      | undefined
    return {
      themeId: row?.theme_id ?? 'azure-glass',
      layoutMode: row?.layout_mode ?? 'canvas',
      smartLayoutEnabled: row ? row.smart_layout_enabled === 1 : false,
      leftSidebarCollapsed: row ? row.left_sidebar_collapsed === 1 : false,
      rightSidebarCollapsed: row ? row.right_sidebar_collapsed === 1 : false,
      onboardingDismissed: row ? row.onboarding_dismissed === 1 : false,
    }
  }

  setPreferences(input: Partial<UiPreferences>): void {
    const current = this.getPreferences()
    const transport = this.getTransportStatus()
    this.db
      .prepare(
        'insert into app_preferences (id, theme_id, layout_mode, smart_layout_enabled, left_sidebar_collapsed, right_sidebar_collapsed, onboarding_dismissed, transport_url, transport_token, updated_at) values (1, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict(id) do update set theme_id = excluded.theme_id, layout_mode = excluded.layout_mode, smart_layout_enabled = excluded.smart_layout_enabled, left_sidebar_collapsed = excluded.left_sidebar_collapsed, right_sidebar_collapsed = excluded.right_sidebar_collapsed, onboarding_dismissed = excluded.onboarding_dismissed, transport_url = excluded.transport_url, transport_token = excluded.transport_token, updated_at = excluded.updated_at',
      )
      .run(
        input.themeId ?? current.themeId,
        input.layoutMode ?? current.layoutMode,
        (input.smartLayoutEnabled ?? current.smartLayoutEnabled) ? 1 : 0,
        (input.leftSidebarCollapsed ?? current.leftSidebarCollapsed) ? 1 : 0,
        (input.rightSidebarCollapsed ?? current.rightSidebarCollapsed) ? 1 : 0,
        (input.onboardingDismissed ?? current.onboardingDismissed) ? 1 : 0,
        transport?.url ?? null,
        transport?.token ?? null,
        nowIso(),
      )
  }

  setTransportStatus(status: TransportStatus | null): void {
    this.db
      .prepare(
        'insert into app_preferences (id, theme_id, layout_mode, smart_layout_enabled, left_sidebar_collapsed, right_sidebar_collapsed, onboarding_dismissed, transport_url, transport_token, updated_at) values (1, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict(id) do update set transport_url = excluded.transport_url, transport_token = excluded.transport_token, updated_at = excluded.updated_at',
      )
      .run(
        this.getPreferences().themeId,
        this.getPreferences().layoutMode,
        this.getPreferences().smartLayoutEnabled ? 1 : 0,
        this.getPreferences().leftSidebarCollapsed ? 1 : 0,
        this.getPreferences().rightSidebarCollapsed ? 1 : 0,
        this.getPreferences().onboardingDismissed ? 1 : 0,
        status?.url ?? null,
        status?.token ?? null,
        nowIso(),
      )
  }

  getTransportStatus(): TransportStatus | null {
    const row = this.db.prepare('select transport_url, transport_token from app_preferences where id = 1').get() as
      | { transport_url: string | null; transport_token: string | null }
      | undefined
    if (!row?.transport_url || !row.transport_token) return null
    return { url: row.transport_url, browserUrl: `${row.transport_url}/?token=${row.transport_token}`, token: row.transport_token }
  }

  getExtensionState(extensionId: string): { enabled: boolean; approved: boolean } {
    const row = this.db.prepare('select enabled, approved from extension_state where extension_id = ?').get(extensionId) as
      | { enabled: number; approved: number }
      | undefined
    return {
      enabled: row ? row.enabled === 1 : true,
      approved: row ? row.approved === 1 : false,
    }
  }

  setExtensionState(extensionId: string, input: { enabled?: boolean; approved?: boolean }): void {
    const current = this.getExtensionState(extensionId)
    this.db
      .prepare(
        'insert into extension_state (extension_id, enabled, approved, updated_at) values (?, ?, ?, ?) on conflict(extension_id) do update set enabled = excluded.enabled, approved = excluded.approved, updated_at = excluded.updated_at',
      )
      .run(extensionId, (input.enabled ?? current.enabled) ? 1 : 0, (input.approved ?? current.approved) ? 1 : 0, nowIso())
  }

  getBootstrap(providers: ProviderInfo[]): BootstrapPayload {
    const workspace = this.getWorkspace()
    return {
      workspaces: this.listWorkspaces(),
      workspace,
      spaces: this.getSpaces(workspace.id),
      links: this.getLinks(workspace.id),
      providers,
      sessions: this.getSessions(workspace.id),
      sessionInventory: this.getSessionInventory(),
      archives: this.getArchives(workspace.id),
      templates: this.getTemplates(workspace.id),
      preferences: this.getPreferences(),
      transport: this.getTransportStatus(),
      usage: {
        refreshedAt: nowIso(),
        totalSessions: 0,
        runningSessions: 0,
        outputChars: 0,
        providers: [],
      },
      git: null,
      health: {
        attention: [],
        spaces: [],
      },
      remoteHosts: [],
    }
  }

  createWorkspace(input: CreateWorkspaceInput): string {
    const timestamp = nowIso()
    const workspaceId = randomUUID()
    const spaceId = randomUUID()
    const rootPath = resolve(input.rootPath?.trim() || process.cwd())

    this.db.prepare('update workspaces set is_active = 0').run()
    this.db
      .prepare(
        'insert into workspaces (id, name, root_path, is_active, active_space_id, created_at, updated_at) values (?, ?, ?, 1, ?, ?, ?)',
      )
      .run(workspaceId, input.name?.trim() || 'Workspace', rootPath, spaceId, timestamp, timestamp)

    this.insertNode(
      {
        id: spaceId,
        workspaceId,
        spaceId: null,
        kind: 'space',
        title: 'Main Space',
        x: -340,
        y: -220,
        width: 1600,
        height: 1040,
        data: { rootPath, subtitle: rootPath },
      },
      timestamp,
    )
    return workspaceId
  }

  switchWorkspace(workspaceId: string): void {
    this.db.prepare('update workspaces set is_active = case when id = ? then 1 else 0 end, updated_at = ?').run(workspaceId, nowIso())
  }

  setActiveSpace(workspaceId: string, spaceId: string | null): void {
    this.db.prepare('update workspaces set active_space_id = ?, updated_at = ? where id = ?').run(spaceId, nowIso(), workspaceId)
  }

  createSpace(input: CreateSpaceInput): AtlasNode {
    const timestamp = nowIso()
    const count = this.getSpaces(input.workspaceId).length
    const rootPath = resolve(input.rootPath?.trim() || this.getWorkspaceRoot(input.workspaceId))
    const node: AtlasNode = {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      spaceId: null,
      kind: 'space',
      title: input.title?.trim() || `Space ${count + 1}`,
      x: -340 + count * 120,
      y: -220 + count * 120,
      width: 1600,
      height: 1040,
      data: {
        rootPath,
        subtitle: rootPath,
      },
    }
    this.insertNode(node, timestamp)
    this.setActiveSpace(input.workspaceId, node.id)
    return node
  }

  private getActiveSpaceId(workspaceId: string): string | null {
    const row = this.db.prepare('select active_space_id from workspaces where id = ?').get(workspaceId) as
      | { active_space_id: string | null }
      | undefined
    return row?.active_space_id ? String(row.active_space_id) : null
  }

  private nextNodePlacement(workspaceId: string, spaceId: string | null): { x: number; y: number } {
    const count = this.db
      .prepare('select count(*) as total from nodes where workspace_id = ? and ifnull(space_id, \'\') = ifnull(?, \'\') and kind != ?')
      .get(workspaceId, spaceId, 'space') as { total: number }
    const offset = count.total * 36
    return { x: 80 + offset, y: 60 + offset }
  }

  createNode(input: CreateNodeInput): AtlasNode {
    const timestamp = nowIso()
    const spaceId = input.spaceId === undefined ? this.getActiveSpaceId(input.workspaceId) : input.spaceId
    const { x, y } = this.nextNodePlacement(input.workspaceId, spaceId)
    const title = input.title?.trim()
    const id = randomUUID()

    const node: AtlasNode = (() => {
      if (input.kind === 'task') {
        return {
          id,
          workspaceId: input.workspaceId,
          spaceId,
          kind: 'task',
          title: title || 'New Task',
          x,
          y,
          width: 340,
          height: 300,
          data: {
            body: 'Define the task outcome.',
            status: 'todo',
            priority: 'medium',
            summary: 'Capture the operator intent for this task.',
            outcome: '',
            acceptance: '',
            linkedAgentNodeId: null,
            ...input.data,
          },
        }
      }

      if (input.kind === 'website') {
        return {
          id,
          workspaceId: input.workspaceId,
          spaceId,
          kind: 'website',
          title: title || 'Research Browser',
          x,
          y,
          width: 680,
          height: 420,
          data: {
            url: 'https://example.com',
            notes: '',
            currentUrl: 'https://example.com',
            pageTitle: title || 'Research Browser',
            ...input.data,
          },
        }
      }

      if (input.kind === 'extension') {
        return {
          id,
          workspaceId: input.workspaceId,
          spaceId,
          kind: 'extension',
          title: title || 'Extension Node',
          x,
          y,
          width: Number(input.data?.width ?? 320),
          height: Number(input.data?.height ?? 220),
          data: { ...input.data },
        }
      }

      return {
        id,
        workspaceId: input.workspaceId,
        spaceId,
        kind: 'note',
        title: title || 'New Note',
        x,
        y,
        width: 320,
        height: 260,
        data: {
          body: 'Capture working context.',
          ...input.data,
        },
      }
    })()

    this.insertNode(node, timestamp)
    return node
  }

  openDocument(workspaceId: string, spaceId: string | null, absolutePath: string): AtlasNode {
    const workspaceRoot = this.getWorkspaceRoot(workspaceId)
    const resolvedPath = resolve(absolutePath)
    if (!resolvedPath.startsWith(workspaceRoot)) {
      throw new Error(`Path is outside approved workspace root: ${resolvedPath}`)
    }

    const timestamp = nowIso()
    const { x, y } = this.nextNodePlacement(workspaceId, spaceId)
    const node: AtlasNode = {
      id: randomUUID(),
      workspaceId,
      spaceId,
      kind: 'document',
      title: resolvedPath.split(/[\\/]/).pop() || resolvedPath,
      x,
      y,
      width: 560,
      height: 380,
      data: {
        path: resolvedPath,
        content: readFileSync(resolvedPath, 'utf8'),
      },
    }
    this.insertNode(node, timestamp)
    return node
  }

  saveDocument(workspaceId: string, nodeId: string, content: string): void {
    const row = this.db
      .prepare('select data_json from nodes where id = ? and workspace_id = ? and kind = ?')
      .get(nodeId, workspaceId, 'document') as { data_json: string | null } | undefined
    if (!row) throw new Error(`Document node not found: ${nodeId}`)

    const data = parseJson<Record<string, unknown>>(row.data_json, {})
    const filePath = typeof data.path === 'string' ? resolve(data.path) : null
    if (!filePath) throw new Error('Document node is missing file path')
    if (!filePath.startsWith(this.getWorkspaceRoot(workspaceId))) {
      throw new Error(`Path is outside approved workspace root: ${filePath}`)
    }

    writeFileSync(filePath, content, 'utf8')
    this.updateNodeContent(workspaceId, nodeId, undefined, { content })
  }

  updateNodeFrame(workspaceId: string, nodeId: string, x: number, y: number, width: number, height: number): void {
    this.db
      .prepare('update nodes set pos_x = ?, pos_y = ?, width = ?, height = ?, updated_at = ? where id = ? and workspace_id = ?')
      .run(x, y, width, height, nowIso(), nodeId, workspaceId)
  }

  updateNodeContent(workspaceId: string, nodeId: string, title: string | undefined, data: Record<string, unknown> | undefined): void {
    const row = this.db
      .prepare('select title, data_json from nodes where id = ? and workspace_id = ?')
      .get(nodeId, workspaceId) as { title: string; data_json: string | null } | undefined
    if (!row) throw new Error(`Node not found: ${nodeId}`)

    const nextTitle = title?.trim() || row.title
    const nextData = data ? { ...parseJson<Record<string, unknown>>(row.data_json, {}), ...data } : parseJson<Record<string, unknown>>(row.data_json, {})
    this.db
      .prepare('update nodes set title = ?, data_json = ?, updated_at = ? where id = ? and workspace_id = ?')
      .run(nextTitle, JSON.stringify(nextData), nowIso(), nodeId, workspaceId)
  }

  removeNode(workspaceId: string, nodeId: string): void {
    const row = this.db
      .prepare('select id, kind from nodes where id = ? and workspace_id = ?')
      .get(nodeId, workspaceId) as { id: string; kind: AtlasNode['kind'] } | undefined
    if (!row) throw new Error(`Node not found: ${nodeId}`)
    if (row.kind === 'space') throw new Error('Removing space nodes is not supported from the canvas remove action.')

    const session = this.db
      .prepare('select id from sessions where workspace_id = ? and (agent_node_id = ? or terminal_node_id = ?)')
      .get(workspaceId, nodeId, nodeId) as { id: string } | undefined
    if (session) {
      this.removeSession(workspaceId, session.id)
      return
    }

    this.db.prepare('delete from node_links where workspace_id = ? and (source_node_id = ? or target_node_id = ?)').run(workspaceId, nodeId, nodeId)
    this.db.prepare('delete from nodes where workspace_id = ? and id = ?').run(workspaceId, nodeId)
  }

  private upsertLink(workspaceId: string, sourceNodeId: string, targetNodeId: string, kind: LinkKind, label: string | null): void {
    const existing = this.db
      .prepare('select id from node_links where workspace_id = ? and source_node_id = ? and kind = ?')
      .get(workspaceId, sourceNodeId, kind) as { id: string } | undefined

    if (existing) {
      this.db.prepare('update node_links set target_node_id = ?, label = ? where id = ?').run(targetNodeId, label, existing.id)
      return
    }

    this.db
      .prepare('insert into node_links (id, workspace_id, source_node_id, target_node_id, kind, label, created_at) values (?, ?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), workspaceId, sourceNodeId, targetNodeId, kind, label, nowIso())
  }

  private deleteLink(workspaceId: string, sourceNodeId: string, kind: LinkKind): void {
    this.db.prepare('delete from node_links where workspace_id = ? and source_node_id = ? and kind = ?').run(workspaceId, sourceNodeId, kind)
  }

  linkTaskToAgent(workspaceId: string, taskNodeId: string, agentNodeId: string | null): void {
    this.updateNodeContent(workspaceId, taskNodeId, undefined, { linkedAgentNodeId: agentNodeId })
    if (agentNodeId) {
      this.upsertLink(workspaceId, taskNodeId, agentNodeId, 'task-assignment', 'assigned')
    } else {
      this.deleteLink(workspaceId, taskNodeId, 'task-assignment')
    }
  }

  attachContextToAgent(workspaceId: string, sourceNodeId: string, targetAgentNodeId: string | null): void {
    if (targetAgentNodeId) {
      this.upsertLink(workspaceId, sourceNodeId, targetAgentNodeId, 'context', 'context')
    } else {
      this.deleteLink(workspaceId, sourceNodeId, 'context')
    }
  }

  getNodeContextBlock(workspaceId: string, nodeIds: string[]): string {
    if (nodeIds.length === 0) return ''
    const placeholders = nodeIds.map(() => '?').join(', ')
    const rows = this.db
      .prepare(`select id, kind, title, data_json from nodes where workspace_id = ? and id in (${placeholders})`)
      .all(workspaceId, ...nodeIds) as Array<Record<string, unknown>>

    const sections = rows.map(row => {
      const data = parseJson<Record<string, unknown>>(String(row.data_json ?? ''), {})
      const content = typeof data.body === 'string'
        ? data.body
        : typeof data.content === 'string'
          ? data.content
          : typeof data.notes === 'string'
            ? data.notes
            : typeof data.url === 'string'
              ? data.url
              : JSON.stringify(data)
      return `[${String(row.kind)}] ${String(row.title)}\n${content}`
    })

    return sections.join('\n\n')
  }

  createSessionSeed(
    workspaceId: string,
    providerId: ProviderInfo['id'],
    prompt: string,
    command: string,
    args: string[],
    spaceId: string | null,
    contextNodeIds: string[],
    requestedPrompt: string,
  ): SessionRecord {
    const timestamp = nowIso()
    const sessionIndex = this.getSessions(workspaceId).length
    const x = 120 + sessionIndex * 64
    const y = 120 + sessionIndex * 48
    const sessionId = randomUUID()
    const agentNodeId = randomUUID()
    const terminalNodeId = randomUUID()

    this.insertNode(
      {
        id: agentNodeId,
        workspaceId,
        spaceId,
        kind: 'agent',
        title: `${providerId} agent`,
        x,
        y,
        width: 340,
        height: 240,
        data: {
          providerId,
          prompt: requestedPrompt,
          status: 'queued',
          sessionId,
          recoverability: 'live',
          contextNodeIds,
        },
      },
      timestamp,
    )

    this.insertNode(
      {
        id: terminalNodeId,
        workspaceId,
        spaceId,
        kind: 'terminal',
        title: `${providerId} terminal`,
        x: x + 380,
        y,
        width: 560,
        height: 320,
        data: {
          sessionId,
          output: '',
          status: 'queued',
          recoverability: 'live',
        },
      },
      timestamp,
    )

    for (const contextNodeId of contextNodeIds) {
      this.upsertLink(workspaceId, contextNodeId, agentNodeId, 'context', 'launch context')
    }

    this.db
      .prepare(
        `
        insert into sessions (
          id, workspace_id, space_id, agent_node_id, terminal_node_id, provider_id, command, args_json, prompt,
          status, output, started_at, updated_at, ended_at, pid, last_summary, resume_count, context_node_ids_json,
          parent_session_id, origin_session_id, resume_strategy, recoverability, checkpoint_json, recovery_notes_json
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      )
      .run(
        sessionId,
        workspaceId,
        spaceId,
        agentNodeId,
        terminalNodeId,
        providerId,
        command,
        JSON.stringify(args),
        prompt,
        'queued',
        '',
        timestamp,
        timestamp,
        null,
        null,
        '',
        0,
        JSON.stringify(contextNodeIds),
        null,
        sessionId,
        'fresh-launch',
        'live',
        JSON.stringify(buildCheckpoint('', timestamp)),
        JSON.stringify(['Fresh launch seed created.']),
      )

    return this.getSessions(workspaceId).find(session => session.id === sessionId) as SessionRecord
  }

  createStandaloneTerminalSessionSeed(workspaceId: string, spaceId: string | null, cwd?: string): SessionRecord {
    const timestamp = nowIso()
    const sessionIndex = this.getSessions(workspaceId).length
    const x = 120 + sessionIndex * 64
    const y = 120 + sessionIndex * 48
    const sessionId = randomUUID()
    const terminalNodeId = randomUUID()
    const rootPath = cwd?.trim() ? resolve(cwd) : this.getWorkspaceRoot(workspaceId)
    const shellLaunch = resolveDefaultShellCommand()

    this.insertNode(
      {
        id: terminalNodeId,
        workspaceId,
        spaceId,
        kind: 'terminal',
        title: 'Shell Terminal',
        x,
        y,
        width: 640,
        height: 380,
        data: {
          sessionId,
          output: '',
          status: 'queued',
          recoverability: 'live',
          rootPath,
          standalone: true,
        },
      },
      timestamp,
    )

    this.db
      .prepare(
        `
        insert into sessions (
          id, workspace_id, space_id, agent_node_id, terminal_node_id, provider_id, command, args_json, prompt,
          status, output, started_at, updated_at, ended_at, pid, last_summary, resume_count, context_node_ids_json,
          parent_session_id, origin_session_id, resume_strategy, recoverability, checkpoint_json, recovery_notes_json
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      )
      .run(
        sessionId,
        workspaceId,
        spaceId,
        '',
        terminalNodeId,
        'shell',
        shellLaunch.command,
        JSON.stringify(shellLaunch.args),
        `Interactive shell at ${rootPath}`,
        'queued',
        '',
        timestamp,
        timestamp,
        null,
        null,
        '',
        0,
        JSON.stringify([]),
        null,
        sessionId,
        'fresh-launch',
        'live',
        JSON.stringify(buildCheckpoint('', timestamp)),
        JSON.stringify(['Standalone shell terminal created.']),
      )

    return this.getSessions(workspaceId).find(session => session.id === sessionId) as SessionRecord
  }

  createResumeSessionSeed(workspaceId: string, sessionId: string): SessionRecord {
    const row = this.db.prepare('select * from sessions where id = ? and workspace_id = ?').get(sessionId, workspaceId) as
      | Record<string, unknown>
      | undefined
    if (!row) throw new Error(`Session not found: ${sessionId}`)
    const current = this.mapSession(row)
    const next =
      current.providerId === 'shell' && !current.agentNodeId
        ? this.createStandaloneTerminalSessionSeed(workspaceId, current.spaceId, this.getWorkspaceRoot(workspaceId))
        : this.createSessionSeed(
            workspaceId,
            current.providerId,
            current.prompt,
            current.command,
            current.args,
            current.spaceId,
            current.contextNodeIds,
            current.prompt,
          )
    const nextResumeStrategy: SessionResumeStrategy = current.status === 'interrupted' ? 'recover-interrupted' : 'resume-fork'
    this.db
      .prepare(
        'update sessions set resume_count = ?, parent_session_id = ?, origin_session_id = ?, resume_strategy = ?, recoverability = ?, checkpoint_json = ?, recovery_notes_json = ? where id = ?',
      )
      .run(
        current.resumeCount + 1,
        current.id,
        current.originSessionId,
        nextResumeStrategy,
        'live',
        JSON.stringify(current.checkpoint ?? buildCheckpoint(current.output, current.updatedAt)),
        JSON.stringify(
          buildRecoveryNotes(
            current.status,
            nextResumeStrategy,
            current.status === 'interrupted' ? 'recoverable' : 'relaunchable',
            current.resumeCount + 1,
          ),
        ),
        next.id,
      )
    return this.getSessions(workspaceId).find(session => session.id === next.id) as SessionRecord
  }

  setSessionRunning(sessionId: string, pid: number | null): void {
    const row = this.db.prepare('select * from sessions where id = ?').get(sessionId) as Record<string, unknown> | undefined
    if (!row) return
    const timestamp = nowIso()
    const output = String(row.output ?? '')
    this.db
      .prepare('update sessions set status = ?, pid = ?, updated_at = ?, recoverability = ?, checkpoint_json = ?, recovery_notes_json = ? where id = ?')
      .run('running', pid, timestamp, 'live', JSON.stringify(buildCheckpoint(output, timestamp)), JSON.stringify(['Session process is currently running.']), sessionId)
    this.db
      .prepare('update nodes set data_json = ?, updated_at = ? where id = ?')
      .run(
        JSON.stringify({
          providerId: String(row.provider_id),
          prompt: String(row.prompt),
          status: 'running',
          sessionId,
          recoverability: 'live',
          contextNodeIds: parseJson<string[]>(row.context_node_ids_json ? String(row.context_node_ids_json) : null, []),
        }),
        timestamp,
        String(row.agent_node_id),
      )
  }

  appendSessionOutput(sessionId: string, chunk: string): void {
    const row = this.db.prepare('select * from sessions where id = ?').get(sessionId) as Record<string, unknown> | undefined
    if (!row) return

    const output = clampOutput(`${String(row.output ?? '')}${chunk}`)
    const timestamp = nowIso()
    const lastSummary = summarizeOutput(output)
    const checkpoint = buildCheckpoint(output, timestamp)

    this.db
      .prepare('update sessions set output = ?, updated_at = ?, status = ?, last_summary = ?, checkpoint_json = ?, recoverability = ? where id = ?')
      .run(output, timestamp, 'running', lastSummary, JSON.stringify(checkpoint), 'live', sessionId)

    this.db
      .prepare('update nodes set data_json = ?, updated_at = ? where id = ?')
      .run(JSON.stringify({ sessionId, output, status: 'running', recoverability: 'live' }), timestamp, String(row.terminal_node_id))
    this.db
      .prepare('update nodes set data_json = ?, updated_at = ? where id = ?')
      .run(
        JSON.stringify({
          providerId: String(row.provider_id),
          prompt: String(row.prompt),
          status: 'running',
          sessionId,
          lastSummary,
          recoverability: 'live',
          contextNodeIds: parseJson<string[]>(row.context_node_ids_json ? String(row.context_node_ids_json) : null, []),
        }),
        timestamp,
        String(row.agent_node_id),
      )
  }

  completeSession(sessionId: string, status: Extract<SessionStatus, 'completed' | 'failed' | 'stopped' | 'interrupted'>): void {
    const row = this.db.prepare('select * from sessions where id = ?').get(sessionId) as Record<string, unknown> | undefined
    if (!row) return

    const timestamp = nowIso()
    const output = String(row.output ?? '')
    const lastSummary = summarizeOutput(output)
    const checkpoint = buildCheckpoint(output, timestamp)
    const resumeStrategy = (row.resume_strategy as SessionResumeStrategy | undefined) ?? 'fresh-launch'
    const resumeCount = Number(row.resume_count ?? 0)
    const recoverability = deriveRecoverability(status, String(row.command ?? ''), true)
    this.db
      .prepare('update sessions set status = ?, updated_at = ?, ended_at = ?, pid = null, last_summary = ?, recoverability = ?, checkpoint_json = ?, recovery_notes_json = ? where id = ?')
      .run(
        status,
        timestamp,
        timestamp,
        lastSummary,
        recoverability,
        JSON.stringify(checkpoint),
        JSON.stringify(buildRecoveryNotes(status, resumeStrategy, recoverability, resumeCount)),
        sessionId,
      )

    this.db
      .prepare('update nodes set data_json = ?, updated_at = ? where id = ?')
      .run(JSON.stringify({ sessionId, output, status, recoverability }), timestamp, String(row.terminal_node_id))
    this.db
      .prepare('update nodes set data_json = ?, updated_at = ? where id = ?')
      .run(
        JSON.stringify({
          providerId: String(row.provider_id),
          prompt: String(row.prompt),
          status,
          sessionId,
          lastSummary,
          recoverability,
          contextNodeIds: parseJson<string[]>(row.context_node_ids_json ? String(row.context_node_ids_json) : null, []),
        }),
        timestamp,
        String(row.agent_node_id),
      )
  }

  appendSessionCommandEcho(sessionId: string, command: string): void {
    this.appendSessionOutput(sessionId, `${command}\n`)
  }

  removeSession(workspaceId: string, sessionId: string): void {
    const session = this.db.prepare('select * from sessions where id = ? and workspace_id = ?').get(sessionId, workspaceId) as
      | Record<string, unknown>
      | undefined
    if (!session) throw new Error(`Session not found: ${sessionId}`)

    const agentNodeId = session.agent_node_id ? String(session.agent_node_id) : null
    const terminalNodeId = String(session.terminal_node_id)

    if (agentNodeId) {
      this.db.prepare('delete from node_links where workspace_id = ? and (source_node_id = ? or target_node_id = ? or source_node_id = ? or target_node_id = ?)').run(
        workspaceId,
        agentNodeId,
        agentNodeId,
        terminalNodeId,
        terminalNodeId,
      )
      this.db.prepare('delete from nodes where workspace_id = ? and id in (?, ?)').run(workspaceId, agentNodeId, terminalNodeId)
    } else {
      this.db.prepare('delete from node_links where workspace_id = ? and (source_node_id = ? or target_node_id = ?)').run(workspaceId, terminalNodeId, terminalNodeId)
      this.db.prepare('delete from nodes where workspace_id = ? and id = ?').run(workspaceId, terminalNodeId)
    }
    this.db.prepare('delete from sessions where workspace_id = ? and id = ?').run(workspaceId, sessionId)
  }

  removeSessions(workspaceId: string, sessionIds: string[]): void {
    for (const sessionId of sessionIds) {
      this.removeSession(workspaceId, sessionId)
    }
  }

  createArchive(input: CreateArchiveInput): void {
    const payload = JSON.stringify({
      workspace: this.getWorkspace(input.workspaceId),
      sessions: this.getSessions(input.workspaceId),
      links: this.getLinks(input.workspaceId),
    })
    this.db
      .prepare('insert into workspace_archives (id, workspace_id, name, payload_json, created_at) values (?, ?, ?, ?, ?)')
      .run(randomUUID(), input.workspaceId, input.name?.trim() || `Archive ${new Date().toLocaleString()}`, payload, nowIso())
  }

  restoreArchive(input: RestoreArchiveInput): void {
    const row = this.db
      .prepare('select payload_json from workspace_archives where workspace_id = ? and id = ?')
      .get(input.workspaceId, input.archiveId) as { payload_json: string } | undefined
    if (!row) throw new Error(`Archive not found: ${input.archiveId}`)

    const payload = parseJson<{
      workspace: AtlasWorkspace
      sessions: SessionRecord[]
      links: NodeLink[]
    }>(row.payload_json, {
      workspace: this.getWorkspace(input.workspaceId),
      sessions: [],
      links: [],
    })

    const timestamp = nowIso()
    this.db.prepare('delete from node_links where workspace_id = ?').run(input.workspaceId)
    this.db.prepare('delete from sessions where workspace_id = ?').run(input.workspaceId)
    this.db.prepare('delete from nodes where workspace_id = ?').run(input.workspaceId)

    for (const node of payload.workspace.nodes) {
      this.insertNode(node, timestamp)
    }

    for (const session of payload.sessions) {
      this.db
        .prepare(
          `
          insert into sessions (
            id, workspace_id, space_id, agent_node_id, terminal_node_id, provider_id, command, args_json, prompt,
            status, output, started_at, updated_at, ended_at, pid, last_summary, resume_count, context_node_ids_json,
            parent_session_id, origin_session_id, resume_strategy, recoverability, checkpoint_json, recovery_notes_json
          ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        )
        .run(
          session.id,
          session.workspaceId,
          session.spaceId,
          session.agentNodeId ?? '',
          session.terminalNodeId,
          session.providerId,
          session.command,
          JSON.stringify(session.args),
          session.prompt,
          session.status,
          session.output,
          session.startedAt,
          session.updatedAt,
          session.endedAt,
          session.pid,
          session.lastSummary,
          session.resumeCount,
          JSON.stringify(session.contextNodeIds),
          session.parentSessionId,
          session.originSessionId,
          session.resumeStrategy,
          session.recoverability,
          JSON.stringify(session.checkpoint),
          JSON.stringify(session.recoveryNotes),
        )
    }

    for (const link of payload.links) {
      this.db
        .prepare('insert into node_links (id, workspace_id, source_node_id, target_node_id, kind, label, created_at) values (?, ?, ?, ?, ?, ?, ?)')
        .run(link.id, link.workspaceId, link.sourceNodeId, link.targetNodeId, link.kind, link.label, timestamp)
    }

    this.db
      .prepare('update workspaces set active_space_id = ?, updated_at = ? where id = ?')
      .run(payload.workspace.activeSpaceId, timestamp, input.workspaceId)
  }

  deleteArchive(input: DeleteArchiveInput): void {
    this.db.prepare('delete from workspace_archives where workspace_id = ? and id = ?').run(input.workspaceId, input.archiveId)
  }

  saveWorkspaceTemplate(input: SaveWorkspaceTemplateInput): void {
    const workspace = this.getWorkspace(input.workspaceId)
    const activeSpaceId = workspace.activeSpaceId
    const scoped = workspace.nodes
      .filter(node => node.kind !== 'space' && node.spaceId === activeSpaceId)
      .map(node => ({
        kind: node.kind,
        title: node.title,
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
      }))

    this.db
      .prepare('insert into workspace_templates (id, workspace_id, name, payload_json, created_at) values (?, ?, ?, ?, ?)')
      .run(
        randomUUID(),
        input.workspaceId,
        input.name?.trim() || `Template ${new Date().toLocaleString()}`,
        JSON.stringify({ activeSpaceId, nodes: scoped }),
        nowIso(),
      )
  }

  applyWorkspaceTemplate(input: ApplyWorkspaceTemplateInput): void {
    const row = this.db
      .prepare('select payload_json from workspace_templates where id = ? and workspace_id = ?')
      .get(input.templateId, input.workspaceId) as { payload_json: string } | undefined
    if (!row) throw new Error(`Template not found: ${input.templateId}`)

    const payload = parseJson<{ activeSpaceId: string | null; nodes: Array<{ kind: AtlasNode['kind']; title: string; x: number; y: number; width: number; height: number }> }>(row.payload_json, { activeSpaceId: null, nodes: [] })
    const workspace = this.getWorkspace(input.workspaceId)
    const activeSpaceId = workspace.activeSpaceId
    const scoped = workspace.nodes.filter(node => node.kind !== 'space' && node.spaceId === activeSpaceId)

    const byKind = new Map<AtlasNode['kind'], AtlasNode[]>()
    for (const node of scoped) {
      const list = byKind.get(node.kind) ?? []
      list.push(node)
      byKind.set(node.kind, list)
    }

    const consumed = new Map<AtlasNode['kind'], number>()
    for (const templateNode of payload.nodes) {
      const candidates = byKind.get(templateNode.kind) ?? []
      const nextIndex = consumed.get(templateNode.kind) ?? 0
      const target = candidates[nextIndex]
      if (!target) continue
      consumed.set(templateNode.kind, nextIndex + 1)
      this.updateNodeFrame(input.workspaceId, target.id, templateNode.x, templateNode.y, templateNode.width, templateNode.height)
    }
  }

  deleteWorkspaceTemplate(input: DeleteWorkspaceTemplateInput): void {
    this.db.prepare('delete from workspace_templates where workspace_id = ? and id = ?').run(input.workspaceId, input.templateId)
  }

  applyLayoutPreset(input: ApplyLayoutPresetInput): void {
    const nodes = this.getWorkspace(input.workspaceId).nodes.filter(node => node.kind !== 'space')
    const activeSpaceId = this.getWorkspace(input.workspaceId).activeSpaceId
    const scoped = nodes.filter(node => node.spaceId === activeSpaceId)
    const apply = (nodeId: string, x: number, y: number, width?: number, height?: number): void => {
      const node = scoped.find(item => item.id === nodeId)
      if (!node) return
      this.updateNodeFrame(input.workspaceId, nodeId, x, y, width ?? node.width, height ?? node.height)
    }

    if (input.presetId === 'solo-agent') {
      const agent = scoped.find(node => node.kind === 'agent')
      const terminal = scoped.find(node => node.kind === 'terminal')
      const task = scoped.find(node => node.kind === 'task')
      const note = scoped.find(node => node.kind === 'note')
      if (agent) apply(agent.id, 80, 80, 360, 240)
      if (terminal) apply(terminal.id, 480, 80, 640, 360)
      if (task) apply(task.id, 80, 360, 360, 240)
      if (note) apply(note.id, 480, 470, 420, 250)
      return
    }

    if (input.presetId === 'parallel-agents') {
      const agents = scoped.filter(node => node.kind === 'agent')
      const terminals = scoped.filter(node => node.kind === 'terminal')
      agents.forEach((node, index) => apply(node.id, 80 + index * 420, 80, 340, 220))
      terminals.forEach((node, index) => apply(node.id, 80 + index * 420, 330, 380, 280))
      return
    }

    if (input.presetId === 'stacked-board') {
      scoped.filter(node => node.kind === 'task').forEach((node, index) => apply(node.id, 80, 80 + index * 320, 360, 280))
      scoped.filter(node => node.kind === 'note').forEach((node, index) => apply(node.id, 500, 80 + index * 280, 360, 240))
      scoped.filter(node => node.kind === 'document' || node.kind === 'website').forEach((node, index) => apply(node.id, 920, 80 + index * 360, 620, 320))
      scoped.filter(node => node.kind === 'agent').forEach((node, index) => apply(node.id, 1580, 80 + index * 260, 320, 220))
      scoped.filter(node => node.kind === 'terminal').forEach((node, index) => apply(node.id, 1580, 330 + index * 280, 460, 260))
      return
    }

    const tasks = scoped.filter(node => node.kind === 'task')
    const docs = scoped.filter(node => node.kind === 'document' || node.kind === 'website' || node.kind === 'note')
    tasks.forEach((node, index) => apply(node.id, 80, 80 + index * 260, 340, 220))
    docs.forEach((node, index) => apply(node.id, 460, 80 + index * 250, 520, 220))
    scoped.filter(node => node.kind === 'agent').forEach((node, index) => apply(node.id, 1020, 80 + index * 280, 320, 220))
    scoped.filter(node => node.kind === 'terminal').forEach((node, index) => apply(node.id, 1360, 80 + index * 280, 520, 250))
  }

  applySmartLayout(workspaceId: string): void {
    const nodes = this.getWorkspace(workspaceId).nodes.filter(node => node.kind !== 'space')
    const activeSpaceId = this.getWorkspace(workspaceId).activeSpaceId
    const scoped = nodes.filter(node => node.spaceId === activeSpaceId)
    const tasks = scoped.filter(node => node.kind === 'task')
    const notes = scoped.filter(node => node.kind === 'note' || node.kind === 'document' || node.kind === 'website')
    const agents = scoped.filter(node => node.kind === 'agent')
    const terminals = scoped.filter(node => node.kind === 'terminal')
    const extensions = scoped.filter(node => node.kind === 'extension')

    const placeColumn = (items: AtlasNode[], x: number, y: number, width: number, height: number, gap: number): void => {
      items.forEach((node, index) => this.updateNodeFrame(workspaceId, node.id, x, y + index * gap, width, height))
    }

    placeColumn(tasks, 80, 80, 340, 240, 270)
    placeColumn(notes, 460, 80, 460, 240, 270)
    placeColumn(agents, 960, 80, 320, 220, 250)
    placeColumn(terminals, 1320, 80, 560, 260, 290)
    placeColumn(extensions, 960, 360 + agents.length * 20, 320, 220, 250)
  }
}

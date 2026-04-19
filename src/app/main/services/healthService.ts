import type { AtlasNode, AttentionItem, SessionRecord, SpaceSummary, WorkspaceHealthSummary } from '../../../shared/types/app'

function makeId(prefix: string, value: string): string {
  return `${prefix}:${value}`
}

export class HealthService {
  build(spaces: SpaceSummary[], sessions: SessionRecord[], nodes: AtlasNode[]): WorkspaceHealthSummary {
    const attention: AttentionItem[] = []

    for (const session of sessions) {
      if (session.status === 'failed') {
        attention.push({
          id: makeId('session-failed', session.id),
          scope: 'session',
          severity: 'critical',
          title: `${session.providerId} session failed`,
          detail: session.lastSummary || session.prompt.slice(0, 120),
          sessionId: session.id,
          spaceId: session.spaceId ?? undefined,
        })
      } else if (session.status === 'interrupted') {
        attention.push({
          id: makeId('session-interrupted', session.id),
          scope: 'session',
          severity: 'warning',
          title: `${session.providerId} session interrupted`,
          detail: session.lastSummary || 'Session ended unexpectedly and may need resume or relaunch.',
          sessionId: session.id,
          spaceId: session.spaceId ?? undefined,
        })
      }
    }

    for (const node of nodes) {
      if (node.kind === 'task' && String(node.data.status ?? 'todo') === 'blocked') {
        attention.push({
          id: makeId('task-blocked', node.id),
          scope: 'space',
          severity: 'warning',
          title: `${node.title} is blocked`,
          detail: String(node.data.summary ?? node.data.body ?? 'Blocked task needs attention.'),
          spaceId: node.spaceId ?? undefined,
        })
      }
    }

    for (const space of spaces) {
      if (space.warningState === 'warning') {
        attention.push({
          id: makeId('space-warning', space.id),
          scope: 'space',
          severity: 'warning',
          title: `${space.title} has a path warning`,
          detail: `${space.rootPath} is outside the main workspace root.`,
          spaceId: space.id,
        })
      }
    }

    return {
      attention,
      spaces: spaces.map(space => {
        const items = attention.filter(item => item.spaceId === space.id)
        const highestSeverity = items.some(item => item.severity === 'critical')
          ? 'critical'
          : items.some(item => item.severity === 'warning')
            ? 'warning'
            : items.some(item => item.severity === 'info')
              ? 'info'
              : null
        return {
          spaceId: space.id,
          attentionCount: items.length,
          highestSeverity,
        }
      }),
    }
  }
}

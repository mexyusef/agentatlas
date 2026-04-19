import type { ProviderInfo, SessionRecord, UsageSnapshot } from '../../../shared/types/app'

export class UsageService {
  buildSnapshot(sessions: SessionRecord[], providers: ProviderInfo[]): UsageSnapshot {
    const providerMap = new Map(providers.map(provider => [provider.id, provider]))
    const grouped = new Map<ProviderInfo['id'], UsageSnapshot['providers'][number]>()

    for (const session of sessions) {
      if (!providerMap.has(session.providerId)) continue
      const current = grouped.get(session.providerId) ?? {
        providerId: session.providerId,
        sessionCount: 0,
        runningCount: 0,
        completedCount: 0,
        interruptedCount: 0,
        outputChars: 0,
      }
      current.sessionCount += 1
      current.outputChars += session.output.length
      if (session.status === 'running') current.runningCount += 1
      if (session.status === 'completed') current.completedCount += 1
      if (session.status === 'interrupted') current.interruptedCount += 1
      grouped.set(session.providerId, current)
    }

    const providerUsage = providers.map(provider => grouped.get(provider.id) ?? {
      providerId: provider.id,
      sessionCount: 0,
      runningCount: 0,
      completedCount: 0,
      interruptedCount: 0,
      outputChars: 0,
    })

    return {
      refreshedAt: new Date().toISOString(),
      totalSessions: sessions.length,
      runningSessions: sessions.filter(session => session.status === 'running').length,
      outputChars: sessions.reduce((sum, session) => sum + session.output.length, 0),
      providers: providerUsage,
    }
  }
}

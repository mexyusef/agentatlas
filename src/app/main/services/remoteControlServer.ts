import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ControlSurface } from '../controlSurface/controlSurface'
import type { ControlSurfaceRequest } from '../../../shared/contracts/controlSurface'
import type { BootstrapPayload, TransportStatus } from '../../../shared/types/app'

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString('utf8')
}

function renderRemoteApp(): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>AgentAtlas Remote</title>
    <style>
      :root{color-scheme:dark}
      body{margin:0;font-family:"IBM Plex Sans","Segoe UI",system-ui,sans-serif;background:linear-gradient(180deg,#07111b,#0d1824);color:#ebf1ff}
      .shell{display:grid;grid-template-columns:330px minmax(0,1fr);min-height:100vh}
      .sidebar{padding:18px;border-right:1px solid rgba(159,183,255,.12);background:rgba(11,18,28,.92);display:grid;gap:14px;align-content:start}
      .main{padding:18px;display:grid;gap:14px}
      .card{border:1px solid rgba(159,183,255,.14);border-radius:18px;background:rgba(17,26,38,.86);padding:14px;box-shadow:0 14px 40px rgba(0,0,0,.18)}
      .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
      .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
      .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .stack{display:grid;gap:8px}
      .two{display:grid;grid-template-columns:1.2fr .8fr;gap:14px}
      input,textarea,button,select{font:inherit}
      input,textarea,select{width:100%;padding:10px;border-radius:10px;border:1px solid rgba(159,183,255,.14);background:#0d1218;color:#ebf1ff}
      button{padding:10px 12px;border-radius:10px;border:1px solid rgba(159,183,255,.18);background:#1c2636;color:#ebf1ff;cursor:pointer}
      button.active{border-color:#8fd7ff;background:#20354f}
      small,.muted{color:#92a2c2}
      pre,code{font-family:"IBM Plex Mono","Consolas",monospace}
      pre{white-space:pre-wrap;max-height:220px;overflow:auto}
      .pill{display:inline-flex;padding:4px 8px;border-radius:999px;border:1px solid rgba(159,183,255,.14);font-size:11px;text-transform:uppercase;color:#9dc4ff}
      .list{display:grid;gap:8px;max-height:460px;overflow:auto}
      .mini{padding:10px;border-radius:12px;border:1px solid rgba(159,183,255,.1);background:rgba(8,13,19,.55)}
      .workspace-switch{width:100%;text-align:left}
      .diff-line{display:grid;grid-template-columns:48px 48px 1fr;gap:10px;padding:2px 0}
      .diff-line.add{background:rgba(45,108,72,.28)}
      .diff-line.delete{background:rgba(122,41,41,.26)}
      .diff-line.context{background:rgba(255,255,255,.01)}
      .diff-head{padding:8px 10px;border-radius:10px;background:rgba(36,55,80,.46);margin:8px 0}
      @media (max-width: 1100px){.shell{grid-template-columns:1fr}.two,.stats{grid-template-columns:1fr}.sidebar{border-right:0;border-bottom:1px solid rgba(159,183,255,.12)}}
    </style>
  </head>
  <body>
    <div class="shell">
      <aside class="sidebar">
        <div class="card">
          <h2 style="margin:0 0 8px">AgentAtlas Remote</h2>
          <small id="status">Connecting...</small>
        </div>
        <div class="card stack">
          <label>Prompt</label>
          <textarea id="prompt" rows="5">Summarize the workspace and suggest the next step.</textarea>
          <label>Template Name</label>
          <input id="templateName" value="Remote Saved Template" />
          <div class="row">
            <button id="launch">Launch Demo</button>
            <button id="preset">Parallel Preset</button>
            <button id="smartLayout">Smart Layout</button>
            <button id="saveTemplate">Save Template</button>
            <button id="refresh">Refresh</button>
          </div>
        </div>
        <div class="card">
          <div class="row" style="justify-content:space-between">
            <h3 style="margin:0">Session Inventory</h3>
            <select id="sessionFilter" style="max-width:160px">
              <option value="all">All</option>
              <option value="live">Live</option>
              <option value="recoverable">Recoverable</option>
              <option value="relaunchable">Relaunchable</option>
              <option value="terminal">Terminal</option>
            </select>
          </div>
          <div id="sessionList" class="list"></div>
        </div>
      </aside>
      <main class="main">
        <div class="card">
          <div class="row" style="justify-content:space-between">
            <div>
              <h3 style="margin:0 0 6px">Workspace</h3>
              <div id="workspace"></div>
            </div>
            <div id="activeSpace" class="muted"></div>
          </div>
        </div>
        <div class="stats" id="stats"></div>
        <div class="two">
          <section class="card">
            <h3 style="margin-top:0">Git Review</h3>
            <div id="git"></div>
            <div id="diff" class="stack"></div>
          </section>
          <section class="card">
            <h3 style="margin-top:0">Attention</h3>
            <div id="attention" class="list"></div>
          </section>
        </div>
        <div class="grid">
          <section class="card">
            <h3 style="margin-top:0">Usage</h3>
            <div id="usage" class="list"></div>
          </section>
          <section class="card">
            <h3 style="margin-top:0">Remote Hosts</h3>
            <div id="remoteHosts" class="list"></div>
          </section>
          <section class="card">
            <h3 style="margin-top:0">Templates</h3>
            <div id="templates" class="list"></div>
          </section>
          <section class="card">
            <h3 style="margin-top:0">Archives</h3>
            <div id="archives" class="list"></div>
          </section>
        </div>
        <div class="grid" id="cards"></div>
      </main>
    </div>
    <script>
      const token = new URLSearchParams(location.search).get('token') || '';
      const headers = { 'content-type': 'application/json', 'x-agentatlas-token': token };
      let selectedGitPath = null;
      async function invoke(id, kind, payload) {
        const response = await fetch('/control-surface', { method:'POST', headers, body: JSON.stringify({ id, kind, payload }) });
        return response.json();
      }
      function card(html) {
        const el = document.createElement('div');
        el.className = 'mini';
        el.innerHTML = html;
        return el;
      }
      async function load() {
        const result = await invoke('workspace.bootstrap','query',undefined);
        if (!result.ok) throw new Error(result.error.message);
        const snapshot = result.value;
        document.getElementById('status').textContent = snapshot.transport ? snapshot.transport.browserUrl : 'no transport';
        document.getElementById('workspace').textContent = snapshot.workspace.name + ' · ' + snapshot.workspace.rootPath;
        const activeSpace = snapshot.spaces.find(space => space.id === snapshot.workspace.activeSpaceId);
        document.getElementById('activeSpace').textContent = activeSpace ? activeSpace.title + ' · ' + activeSpace.activeAgentCount + ' agents · ' + activeSpace.taskCount + ' tasks' : 'No active space';
        document.getElementById('stats').innerHTML = [
          '<div class="card"><strong>Sessions</strong><br/><small>' + snapshot.usage.totalSessions + '</small></div>',
          '<div class="card"><strong>Running</strong><br/><small>' + snapshot.usage.runningSessions + '</small></div>',
          '<div class="card"><strong>Git Files</strong><br/><small>' + ((snapshot.git && snapshot.git.changedFiles) ? snapshot.git.changedFiles.length : 0) + '</small></div>',
          '<div class="card"><strong>Attention</strong><br/><small>' + snapshot.health.attention.length + '</small></div>'
        ].join('');

        const sessionFilter = document.getElementById('sessionFilter').value;
        const sessionList = document.getElementById('sessionList');
        sessionList.innerHTML = '';
        snapshot.sessionInventory
          .filter(session => sessionFilter === 'all' || session.recoverability === sessionFilter)
          .slice(0, 20)
          .forEach(session => {
            const row = card(
              '<div class="row"><strong>' + session.providerId + '</strong><span class="pill">' + session.status + '</span><span class="pill">' + session.recoverability + '</span></div>' +
              '<small>' + (session.lastSummary || session.prompt.slice(0, 140)) + '</small>' +
              '<div class="row"><span class="pill">' + session.resumeStrategy + '</span><span class="pill">' + (session.checkpoint ? session.checkpoint.lineCount + ' lines' : 'no checkpoint') + '</span></div>'
            );
            const actions = document.createElement('div');
            actions.className = 'row';
            if (session.canResume) {
              const resume = document.createElement('button');
              resume.textContent = 'Resume';
              resume.onclick = async () => { await invoke('session.resume','command',{ workspaceId: snapshot.workspace.id, sessionId: session.id }); await load(); };
              actions.appendChild(resume);
            }
            if (session.status === 'running' || session.status === 'queued') {
              const stop = document.createElement('button');
              stop.textContent = 'Stop';
              stop.onclick = async () => { await invoke('session.stop','command',{ workspaceId: snapshot.workspace.id, sessionId: session.id }); await load(); };
              actions.appendChild(stop);
            }
            const remove = document.createElement('button');
            remove.textContent = 'Remove';
            remove.onclick = async () => { await invoke('session.remove','command',{ workspaceId: snapshot.workspace.id, sessionId: session.id }); await load(); };
            actions.appendChild(remove);
            row.appendChild(actions);
            sessionList.appendChild(row);
          });
        if (!sessionList.children.length) sessionList.innerHTML = '<small>No sessions match the current filter.</small>';

        const attention = document.getElementById('attention');
        attention.innerHTML = '';
        snapshot.health.attention.slice(0, 8).forEach(item => attention.appendChild(card('<strong>' + item.title + '</strong><br/><small>' + item.severity + '</small><pre>' + item.detail + '</pre>')));
        if (snapshot.health.attention.length === 0) attention.innerHTML = '<small>No active attention items.</small>';

        const git = document.getElementById('git');
        git.innerHTML = '';
        const diff = document.getElementById('diff');
        diff.innerHTML = '';
        if (snapshot.git) {
          git.appendChild(card('<strong>' + (snapshot.git.branch || 'detached') + '</strong><br/><small>ahead ' + snapshot.git.aheadBy + ' / behind ' + snapshot.git.behindBy + '</small>'));
          if (!selectedGitPath || !snapshot.git.changedFiles.some(file => file.path === selectedGitPath)) {
            selectedGitPath = snapshot.git.changedFiles[0] ? snapshot.git.changedFiles[0].path : null;
          }
          snapshot.git.changedFiles.slice(0, 10).forEach(file => {
            const button = document.createElement('button');
            button.className = selectedGitPath === file.path ? 'active workspace-switch' : 'workspace-switch';
            button.innerHTML = '<strong>' + file.path + '</strong><br/><small>' + file.status + ' · +' + file.insertions + ' / -' + file.deletions + '</small>';
            button.onclick = async () => { selectedGitPath = file.path; await load(); };
            git.appendChild(button);
          });
          if (selectedGitPath) {
            const diffResult = await invoke('git.diff', 'query', { workspaceId: snapshot.workspace.id, path: selectedGitPath });
            if (diffResult.ok && diffResult.value) {
              const value = diffResult.value;
              diff.appendChild(card('<strong>' + value.path + '</strong><br/><small>' + value.status + (value.oldPath ? ' · from ' + value.oldPath : '') + '</small>'));
              value.hunks.forEach(hunk => {
                const hunkEl = document.createElement('div');
                hunkEl.className = 'mini';
                const head = document.createElement('div');
                head.className = 'diff-head';
                head.textContent = hunk.header;
                hunkEl.appendChild(head);
                hunk.lines.slice(0, 120).forEach(line => {
                  const row = document.createElement('div');
                  row.className = 'diff-line ' + line.type;
                  row.innerHTML = '<small>' + (line.oldNumber || '') + '</small><small>' + (line.newNumber || '') + '</small><code>' + (line.text || ' ') + '</code>';
                  hunkEl.appendChild(row);
                });
                diff.appendChild(hunkEl);
              });
              if (value.truncated) diff.appendChild(card('<small>Diff truncated for remote readability.</small>'));
            }
          }
        } else {
          git.innerHTML = '<small>No repository detected.</small>';
        }

        const usage = document.getElementById('usage');
        usage.innerHTML = '';
        snapshot.usage.providers.forEach(provider => usage.appendChild(card('<strong>' + provider.providerId + '</strong><br/><small>' + provider.sessionCount + ' sessions · ' + provider.runningCount + ' running · ' + provider.outputChars + ' chars</small>')));

        const remoteHosts = document.getElementById('remoteHosts');
        remoteHosts.innerHTML = '';
        snapshot.remoteHosts.slice(0, 8).forEach(host => remoteHosts.appendChild(card('<strong>' + host.label + '</strong><br/><small>' + (host.user ? host.user + '@' + host.host : host.host) + '</small>')));
        if (snapshot.remoteHosts.length === 0) remoteHosts.innerHTML = '<small>No SSH config hosts found.</small>';

        const templates = document.getElementById('templates');
        templates.innerHTML = '';
        snapshot.templates.forEach(template => {
          const row = card('<strong>' + template.name + '</strong><br/><small>' + new Date(template.createdAt).toLocaleString() + '</small>');
          const actions = document.createElement('div');
          actions.className = 'row';
          const apply = document.createElement('button');
          apply.textContent = 'Apply';
          apply.onclick = async () => { await invoke('workspace.applyTemplate','command',{ workspaceId: snapshot.workspace.id, templateId: template.id }); await load(); };
          const remove = document.createElement('button');
          remove.textContent = 'Delete';
          remove.onclick = async () => { await invoke('workspace.deleteTemplate','command',{ workspaceId: snapshot.workspace.id, templateId: template.id }); await load(); };
          actions.appendChild(apply);
          actions.appendChild(remove);
          row.appendChild(actions);
          templates.appendChild(row);
        });
        if (snapshot.templates.length === 0) templates.innerHTML = '<small>No saved templates.</small>';

        const archives = document.getElementById('archives');
        archives.innerHTML = '';
        snapshot.archives.forEach(archive => {
          const row = card('<strong>' + archive.name + '</strong><br/><small>' + new Date(archive.createdAt).toLocaleString() + '</small>');
          const actions = document.createElement('div');
          actions.className = 'row';
          const restore = document.createElement('button');
          restore.textContent = 'Restore';
          restore.onclick = async () => { await invoke('workspace.restoreArchive','command',{ workspaceId: snapshot.workspace.id, archiveId: archive.id }); await load(); };
          const removeArchive = document.createElement('button');
          removeArchive.textContent = 'Delete';
          removeArchive.onclick = async () => { await invoke('workspace.deleteArchive','command',{ workspaceId: snapshot.workspace.id, archiveId: archive.id }); await load(); };
          actions.appendChild(restore);
          actions.appendChild(removeArchive);
          row.appendChild(actions);
          archives.appendChild(row);
        });
        if (snapshot.archives.length === 0) archives.innerHTML = '<small>No archives.</small>';

        const cards = document.getElementById('cards');
        cards.innerHTML = '';
        snapshot.workspace.nodes.filter(node => node.kind !== 'space').slice(0, 10).forEach(node => cards.appendChild(card('<strong>' + node.title + '</strong><br/><small>' + node.kind + '</small><pre>' + JSON.stringify(node.data, null, 2).slice(0, 320) + '</pre>')));
      }
      document.getElementById('launch').addEventListener('click', async () => {
        const bootstrap = await invoke('workspace.bootstrap','query',undefined);
        if (!bootstrap.ok) return;
        await invoke('session.launch','command', { workspaceId: bootstrap.value.workspace.id, providerId: 'demo', prompt: document.getElementById('prompt').value });
        await load();
      });
      document.getElementById('preset').addEventListener('click', async () => {
        const bootstrap = await invoke('workspace.bootstrap','query',undefined);
        if (!bootstrap.ok) return;
        await invoke('workspace.applyLayoutPreset','command', { workspaceId: bootstrap.value.workspace.id, presetId: 'parallel-agents' });
        await load();
      });
      document.getElementById('smartLayout').addEventListener('click', async () => {
        const bootstrap = await invoke('workspace.bootstrap','query',undefined);
        if (!bootstrap.ok) return;
        await invoke('workspace.applySmartLayout','command', { workspaceId: bootstrap.value.workspace.id });
        await load();
      });
      document.getElementById('saveTemplate').addEventListener('click', async () => {
        const bootstrap = await invoke('workspace.bootstrap','query',undefined);
        if (!bootstrap.ok) return;
        await invoke('workspace.saveTemplate','command', { workspaceId: bootstrap.value.workspace.id, name: document.getElementById('templateName').value });
        await load();
      });
      document.getElementById('refresh').addEventListener('click', load);
      document.getElementById('sessionFilter').addEventListener('change', load);
      load();
      setInterval(load, 3000);
    </script>
  </body>
</html>`
}

export class RemoteControlServer {
  private token = randomUUID()
  private server = createServer(this.handleRequest.bind(this))
  private status: TransportStatus | null = null

  constructor(private readonly controlSurface: ControlSurface) {}

  async start(): Promise<TransportStatus> {
    await new Promise<void>(resolve => {
      this.server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = this.server.address() as AddressInfo
    this.status = {
      url: `http://127.0.0.1:${address.port}`,
      browserUrl: `http://127.0.0.1:${address.port}/?token=${this.token}`,
      token: this.token,
    }
    return this.status
  }

  private isAuthorized(request: IncomingMessage): boolean {
    return request.headers['x-agentatlas-token'] === this.token
  }

  private async handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!this.status) {
      response.writeHead(503).end('not ready')
      return
    }

    if (request.method === 'GET' && request.url?.startsWith('/?')) {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(renderRemoteApp())
      return
    }

    if (request.method === 'GET' && request.url === '/') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(renderRemoteApp())
      return
    }

    if (!this.isAuthorized(request)) {
      response.writeHead(401).end('unauthorized')
      return
    }

    if (request.method === 'GET' && request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true }))
      return
    }

    if (request.method === 'GET' && request.url === '/bootstrap') {
      const result = await this.controlSurface.invoke<BootstrapPayload>({
        id: 'workspace.bootstrap',
        kind: 'query',
        payload: undefined,
      } as ControlSurfaceRequest)
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result))
      return
    }

    if (request.method === 'POST' && request.url === '/control-surface') {
      const raw = await readBody(request)
      const payload = JSON.parse(raw || '{}') as ControlSurfaceRequest
      const result = await this.controlSurface.invoke(payload)
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result))
      return
    }

    response.writeHead(404).end('not found')
  }

  stop(): void {
    this.server.close()
  }
}

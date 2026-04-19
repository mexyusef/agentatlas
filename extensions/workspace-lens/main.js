exports.commands = {
  createArchitectureNote(payload) {
    const workspaceName = typeof payload.workspaceName === 'string' ? payload.workspaceName : 'Workspace'
    return {
      kind: 'note',
      title: 'Architecture Lens',
      body: [
        `Workspace: ${workspaceName}`,
        '',
        'Questions:',
        '- What is the primary runtime risk?',
        '- What state must remain durable?',
        '- Which next milestone should be decomposed?',
      ].join('\n'),
    }
  },
}

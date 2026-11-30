export function createMermaidOracleMock() {
  const oracle = jest.requireActual<typeof import('./MermaidOracle')>('./MermaidOracle')
  // The installed Mermaid renderer is exercised in MermaidFlowEditsContract.
  // Here the local reader lets the Lexical test exercise the same edit and verification pipeline.
  const reader: import('./MermaidOracle').MermaidFlowReader = async (source) => {
    const grammar = jest.requireActual<typeof import('./MermaidFlowDoc')>('./MermaidFlowDoc')
    await grammar.loadMermaidFlowGrammar()
    const parsed = grammar.parseMermaidFlowSource(source)
    return parsed.reading
      ? { ok: true, reading: parsed.reading }
      : { ok: false, kind: 'rejected', message: parsed.problem?.message ?? 'Invalid flowchart' }
  }
  return {
    ...oracle,
    inspectMermaidFlowchart: (source: string) => oracle.inspectMermaidFlowchart(source, reader),
    applyMermaidFlowEdit: (
      source: string,
      edit: import('./MermaidOracle').MermaidFlowEdit,
      _reader: undefined,
      known?: import('./MermaidOracle').MermaidFlowInspection,
    ) => oracle.applyMermaidFlowEdit(source, edit, reader, known),
  }
}

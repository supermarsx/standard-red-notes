const sandboxEditor = {
  sandboxIsolated: 'Isolated sandbox',
  sandboxIsolationHelp:
    'Your code runs in an isolated sandboxed iframe in your browser. It cannot reach this app, your cookies, or storage.',
  sandboxRunCode: 'Run code',
  sandboxRun: 'Run',
  sandboxStopReset: 'Stop and reset sandbox',
  sandboxStop: 'Stop',
  sandboxRunPayloadLimit: 'Sandbox is too large to run. HTML, CSS, and JavaScript must total 1 MiB or less.',
  sandboxRecovery:
    'This note’s content was not recognized as a sandbox. A blank sandbox opened. Your original text is preserved until you make a change.',
  sandboxCodePane: '{{language}} code',
  sandboxConsole: 'Console',
  sandboxConsoleEmpty: 'Press Run to execute your JavaScript and see console output here.',
  sandboxPreview: 'Preview',
  sandboxPreviewFrame: 'Web App Sandbox preview',
  sandboxPreviewEmpty: 'Press Run to render this sandbox. Opening and editing it never executes code automatically.',
  sandboxRunnerFrame: 'JS Sandbox runner',
  sandboxConsoleLimit: 'Console output limit reached. Further messages were dropped.',
  sandboxConsoleTruncated: '… [truncated]',
  sandboxWorkerFailed: 'Sandbox worker failed.',
  sandboxExecutionFailed: 'Sandbox execution failed.',
  sandboxNetworkUnavailable: 'Network and child workers are unavailable in this sandbox.',
  sandboxExecutionTimedOut: 'Execution timed out.',
  sandboxExecutionTimeoutDuration: 'Execution timed out after {{duration, number}} ms.',
  sandboxNotePreviewJs: '{{name}} · JS characters: {{count, number}}',
  sandboxNotePreviewWeb: '{{name}} · Characters: {{count, number}}',
}

export default sandboxEditor

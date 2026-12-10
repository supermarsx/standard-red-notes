const sandboxEditor = {
  sandboxIsolated: 'Ambiente isolado',
  sandboxIsolationHelp:
    'O código é executado num iframe isolado no teu navegador. Não pode aceder a esta aplicação, aos teus cookies nem ao armazenamento.',
  sandboxRunCode: 'Executar código',
  sandboxRun: 'Executar',
  sandboxStopReset: 'Parar e repor o ambiente isolado',
  sandboxStop: 'Parar',
  sandboxRunPayloadLimit:
    'O ambiente isolado é demasiado grande para ser executado. O HTML, o CSS e o JavaScript não podem ultrapassar 1 MiB no total.',
  sandboxRecovery:
    'O conteúdo desta nota não foi reconhecido como um ambiente isolado. Foi aberto um ambiente vazio. O texto original é preservado até fazeres uma alteração.',
  sandboxCodePane: 'Código {{language}}',
  sandboxConsole: 'Consola',
  sandboxConsoleEmpty: 'Carrega em Executar para correr o JavaScript e ver aqui a saída da consola.',
  sandboxPreview: 'Pré-visualização',
  sandboxPreviewFrame: 'Pré-visualização do ambiente isolado de aplicações Web',
  sandboxPreviewEmpty:
    'Carrega em Executar para apresentar o ambiente isolado. Abrir ou editar a nota nunca executa código automaticamente.',
  sandboxRunnerFrame: 'Executor do ambiente isolado de JavaScript',
  sandboxConsoleLimit: 'Foi atingido o limite de saída da consola. As mensagens seguintes foram descartadas.',
  sandboxConsoleTruncated: '… [truncado]',
  sandboxWorkerFailed: 'O processo do ambiente isolado falhou.',
  sandboxExecutionFailed: 'A execução no ambiente isolado falhou.',
  sandboxNetworkUnavailable:
    'O acesso à rede e a criação de processos subordinados estão indisponíveis neste ambiente isolado.',
  sandboxExecutionTimedOut: 'O tempo de execução expirou.',
  sandboxExecutionTimeoutDuration: 'O tempo de execução expirou após {{duration, number}} ms.',
  sandboxNotePreviewJs: '{{name}} · Caracteres de JavaScript: {{count, number}}',
  sandboxStarterWebHeading: 'Olá, ambiente isolado',
  sandboxStarterWebInstructions: 'Edita os painéis de HTML, CSS e JavaScript.',
  sandboxStarterWebReady: 'O ambiente isolado de aplicações Web está pronto',
  sandboxStarterJsInstructions: 'Escreve JavaScript e carrega em Executar.',
  sandboxStarterJsGreeting: 'Olá do ambiente isolado de JavaScript',
  sandboxStarterJsCount: 'contagem',
  sandboxNotePreviewWeb: '{{name}} · Caracteres: {{count, number}}',
}

export default sandboxEditor

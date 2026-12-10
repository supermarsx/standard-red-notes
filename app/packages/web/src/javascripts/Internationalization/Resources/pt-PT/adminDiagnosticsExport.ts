export default {
  adminDiagExportGenerated: 'Gerado em',
  adminDiagExportCaptured: 'Registado no servidor em',
  adminDiagExportBuild: 'Compilação — revisão {{revision}}, versão {{version}}, identificada {{stamped}}',
  adminDiagExportTransport: 'Transporte em uso',
  adminDiagExportSection: 'Secção',
  adminDiagExportStatus: 'Estado',
  adminDiagExportDeployment: 'Implementação',
  adminDiagExportTopology: 'Topologia',
  adminDiagExportBoot: 'Condições de arranque',
  adminDiagExportCapabilities: 'Funcionalidades',
  adminDiagExportPresence: 'Presença da configuração',
  adminDiagExportChecksPassed: '{{passed}} de {{total}} verificações passaram',
  adminDiagExportChecksNotRun: 'Por executar: {{count}}',
  adminDiagExportChecksFailed: 'Falharam: {{count}}',
  adminDiagExportChecksSkipped: 'Sem dados para testar: {{count}}',
  adminDiagExportSummaryOnly:
    'Este é o resumo. O relatório completo inclui a identificação da implementação, a topologia, as condições de arranque, a matriz de funcionalidades, a presença da configuração, as verificações do operador e as cinco secções temáticas em áreas recolhíveis.',
  adminDiagExportAction: 'Ação ({{effort}}): {{summary}}',
  adminDiagExportBecause: 'Motivo: {{fact}}',
  adminDiagExportNoFix:
    'Esta versão do cliente não tem uma correção registada para esta ocorrência. Consulte a secção acima para obter a explicação completa.',
  adminDiagExportFirst: 'Primeira ação: {{code}}, detetado em {{sources}}. É a primeira entrada em «{{heading}}».',
  adminDiagExportFirstNone: 'Nenhuma ocorrência exige ação imediata.',
  adminDiagExportContext: 'Contexto — ocorrências que não são falhas: {{count}}',
  adminDiagExportActionIntro:
    'As ocorrências estão ordenadas por gravidade. Cada entrada indica o estado, onde foi detetada e uma ação. Abra-a para ver os passos e a justificação.',
  adminDiagExportNoSections:
    'Os dados fornecidos não continham ocorrências que exigissem ação. As cinco secções temáticas estão em falta, pelo que o seu estado é desconhecido.',
  adminDiagCheckResultSyncUnobserved: 'não foi possível observar a ronda',
  adminDiagCheckResultSyncSocket: 'concluída através do socket',
  adminDiagCheckResultSyncFallback: 'concluída por HTTP, embora este socket tenha negociado SYNC_ITEMS',
  adminDiagCheckResultSyncHttp: 'concluída por HTTP',
  adminDiagCheckResultSyncFailed: 'a sincronização não terminou',
  adminDiagCheckResultSyncNever: 'nenhuma sincronização terminou desde que esta página foi carregada',
  adminDiagCheckResultSyncLastFailed: 'a última sincronização falhou e esta não terminou',
  adminDiagCheckResultSyncUnsettled: 'nenhuma ronda de sincronização chegou ao fim',
  adminDiagCheckResultTicketRefused: 'recusado com HTTP {{status}}',
  adminDiagExportVersion: 'Versão',
  adminDiagExportStamped: 'Com identificação de compilação',
  adminDiagExportNote: 'Nota',
  adminDiagExportRanked: 'Consulte {{code}} em «{{heading}}» para ver a ação recomendada.',
  adminDiagExportTopologyCount: '{{heading}} — dados: {{count}}',
  adminDiagExportPresenceCount: '{{heading}} — variáveis: {{total}}, não reconhecidas: {{unknown}}',
  adminDiagExportGrpcBound: 'Proxy gRPC de sincronização associado',
  adminDiagExportGrpcUnavailable:
    'Este modo de implementação não permite associar o proxy gRPC de sincronização através de uma variável de ambiente.',
  adminDiagExportGrpcBindingCondition:
    'O proxy gRPC de sincronização só é associado quando SERVICE_PROXY_TYPE é exatamente "grpc".',
  adminDiagExportMarkerUnstamped:
    'Esta compilação não registou SRN_DEPLOY_REVISION. O relatório não pode confirmar se a compilação em execução é a atual.',
  adminDiagExportMarkerBlank: 'O marcador está vazio. A revisão da compilação é desconhecida.',
  adminDiagExportSyncEnabled: 'Via de sincronização ativa',
  adminDiagExportMeaning: 'O que isto significa',
  adminDiagExportBootCounts:
    '{{heading}} — condições por cumprir: {{conditions}}, motivos de recusa em tempo real: {{refusals}}',
  adminDiagExportRefusalsUnknown: 'Motivos de recusa que esta compilação não reconhece',
  adminDiagExportConditionsRanked: 'Consulte «{{heading}}» para ver as ações recomendadas para esta implementação.',
  adminDiagExportOperation: 'Operação',
  adminDiagExportServer: 'Servidor',
  adminDiagExportClient: 'Cliente',
  adminDiagExportNegotiated: 'Negociada',
  adminDiagExportCapabilityCount: '{{heading}} — operações identificadas: {{named}}, não reconhecidas: {{unknown}}',
  adminDiagExportAnswered: 'com resposta',
  adminDiagExportRows: 'Linhas: {{count}} ({{readings}})',
  adminDiagExportFinding: 'Constatação',
  adminDiagExportNoChecks: 'O gerador do relatório não forneceu os resultados das verificações.',
  adminDiagExportSectionsMissing: 'O gerador do relatório não forneceu as cinco secções temáticas.',
  adminDiagExportSectionGuide:
    'Cada secção temática indica o seu estado geral e o estado de cada linha. Os valores limitam-se a nomes de variáveis, valores booleanos, códigos conhecidos, contagens limitadas, durações e categorias predefinidas.',
  adminDiagExportLegendStatuses:
    'Os estados, por ordem decrescente de gravidade, aplicam-se a cada linha, constatação e secção, bem como ao resultado geral: {{statuses}}. Os estados «{{unknown}}» e «{{untested}}» impedem o estado geral «{{healthy}}». Os estados «{{notApplicable}}» e «{{info}}» não o afetam.',
  adminDiagExportLegendMissing: 'Uma linha sem valor indica o motivo da ausência: {{readings}}.',
  adminDiagExportLegendCollapsed:
    'As secções recolhidas mantêm todos os pormenores, mesmo quando coladas numa aplicação de texto simples.',
  adminDiagExportLegendPresence:
    'O relatório indica se as variáveis de configuração estão definidas. Omite URLs, anfitriões, portas, tokens e chaves. Os valores são nomes de variáveis, valores booleanos, códigos conhecidos, contagens limitadas, durações ou categorias predefinidas. Os tamanhos são apresentados em megabytes inteiros ou intervalos.',
  adminDiagExportFootnoteOrigins:
    'Origens permitidas: o relatório indica se a origem deste cliente é aceite e quantas entradas existem. A lista não é recolhida.',
  adminDiagExportFootnoteCredential:
    'Credencial de sessão do socket: o relatório regista apenas o número de recusas por estado conhecido e omite a credencial.',
  adminDiagExportFootnoteSyncVerdict:
    'Origem do estado de SYNC_ITEMS: é usado o resultado estruturado das condições de arranque. O indicador booleano antigo não é lido.',
  adminDiagExportFootnoteUserAgent: 'Identificação do navegador (user agent): omitida neste relatório.',
  adminDiagExportFootnoteDatabaseOpen:
    'Teste de abertura da base de dados local: a linha IndexedDB confirma que a base de dados da aplicação foi carregada. Não é executado um teste separado.',
  adminDiagExportFootnoteConfiguredValues:
    'Valores de configuração: esta secção recolhe apenas nomes, valores booleanos e códigos conhecidos.',
  adminDiagExportFootnoteSecretLengths:
    'Comprimento dos segredos: o relatório indica apenas se o comprimento cumpre o valor mínimo.',
  adminDiagExportFootnoteBuildVersion:
    'Versão da compilação: aparece na secção de implementação do relatório. A revisão aparece nesta secção. Ambas são verificadas pelo formato.',
  adminDiagExportFootnoteAccountIdentifiers:
    'Identificadores da conta: esta secção não recolhe endereços de e-mail, identificadores de conta, sessão, dispositivo ou subscrição, nem endereços IP do cliente.',
  adminDiagExportFootnoteByteFigures: 'Tamanhos: apresentados em megabytes inteiros ou intervalos predefinidos.',
  adminDiagExportFootnoteUploadedFiles:
    'Ficheiros carregados: o relatório indica se existem ficheiros, se não existem ou se a informação ainda não foi carregada. Omite quantidades e nomes.',
  adminDiagExportFootnoteStoredItems:
    'Itens armazenados: o relatório mostra o tamanho em megabytes inteiros e indica se o total é completo. Omite quantidades e nomes.',
  adminDiagExportFootnoteAccountFlags:
    'Funcionalidades por conta: o ponto de acesso administrativo devolve os valores booleanos efetivos para a sessão que fez o pedido. Para sessões sem acesso administrativo, as opções surgem como indisponíveis.',
  adminDiagExportFootnoteBackendAddresses:
    'Endereços: esta secção recolhe apenas estados de disponibilidade, códigos conhecidos, contagens, durações e categorias predefinidas.',
  adminDiagExportFootnoteServiceFailure:
    'Detalhes de falhas por serviço: omitidos do relatório, pois o texto do servidor pode conter endereços.',
  adminDiagExportFootnoteStatusReadError:
    'Erros ao ler o estado: representados por um de cinco códigos. O texto original não é guardado nem apresentado.',
  adminDiagExportFootnoteServiceNames:
    'Nomes de serviços: o relatório utiliza os nomes conhecidos por esta versão. Os restantes serviços são apenas contabilizados.',
  adminDiagExportFootnoteQueueIdentity:
    'Identificação das filas: é indicado apenas se as filas estão separadas. Não são lidos endereços, pontos de acesso ou credenciais.',
  adminDiagExportFootnoteDeadOutbox:
    'Registos não processáveis da caixa de saída: o painel não dispõe de um ponto de acesso para os contar. Não existe uma linha no relatório nem uma opção para os voltar a colocar na fila.',
  adminDiagExportActionCensus: 'Constatações que requerem ação: {{count}} ({{breakdown}})',
  adminDiagExportEvidence: 'Dados de diagnóstico abaixo',
  adminDiagExportWithoutFix: 'Constatações classificadas sem correção nesta versão: {{count}}',
  adminDiagExportEndpoint: 'Ponto de acesso do diagnóstico',
  adminDiagExportIncompleteCoverage: 'Cobertura: o gerador do relatório não recebeu as cinco secções temáticas.',
} as const

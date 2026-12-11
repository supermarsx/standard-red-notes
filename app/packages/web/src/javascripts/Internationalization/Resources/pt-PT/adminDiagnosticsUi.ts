import adminAccountDiagnostics from './adminAccountDiagnostics'
import adminDiagnosticsEnvironment from './adminDiagnosticsEnvironment'
import adminBackendDiagnostics from './adminBackendDiagnostics'
import adminDiagnosticsExport from './adminDiagnosticsExport'
const adminDiagnosticsUi = {
  ...adminDiagnosticsEnvironment,
  ...adminBackendDiagnostics,
  adminDiagLiveSocketAbsent: 'transporte em tempo real indisponível · sincronização por HTTP',
  adminDiagLiveSocketAbsentDetail:
    'Este cliente sincroniza por HTTP porque o transporte em tempo real está indisponível.',
  adminDiagLiveSocketReadyOne: 'READY · 1 operação negociada',
  adminDiagLiveSocketReadyCount: 'READY · operações negociadas: {{operationCount}}',
  adminDiagLiveSocketReadyDetail: 'O WebSocket deste separador está ativo e negociou: {{operations}}.',
  adminDiagLiveSocketReadyEmpty: 'O WebSocket deste separador está ativo e não negociou operações.',
  adminDiagLiveSocketRetry: 'por HTTP · a tentar restabelecer a ligação, sem sucesso até agora',
  adminDiagLiveSocketRetryDetail:
    'Este separador está entre tentativas de ligação ({{state}}) e ainda não se ligou desde o início do registo. A sincronização continua por HTTP. O registo indica o que terminou cada tentativa.',
  adminDiagLiveSocketDial: 'a estabelecer ligação: {{state}}',
  adminDiagLiveSocketDialDetail:
    'Está em curso uma tentativa de ligação ({{state}}). Esta indicação atualiza-se automaticamente quando o estado da ligação muda.',
  adminDiagLiveSocketHttp: 'por HTTP: {{status}}',
  adminDiagLiveSocketHttpDetail:
    'O WebSocket está indisponível neste separador ({{state}}). A aplicação continua a sincronizar por HTTP.',
  'adminDiagSyncFallback-http-only': 'Este cliente está configurado para usar apenas HTTP.',
  'adminDiagSyncFallback-unsupported-browser':
    'O navegador não disponibiliza um worker ou um WebSocket que o transporte possa usar.',
  'adminDiagSyncFallback-capability-unavailable': 'O servidor respondeu que não anuncia a sincronização por WebSocket.',
  'adminDiagSyncFallback-ticket-unavailable':
    'Não foi possível obter um bilhete. Volte a tentar após a falha de rede ou o reinício do gateway.',
  'adminDiagSyncFallback-ticket-expired': 'O bilhete expirou antes de ser usado.',
  'adminDiagSyncFallback-auth-failed': 'O gateway rejeitou o bilhete ao estabelecer a ligação.',
  'adminDiagSyncFallback-proxy-failed':
    'A ligação foi recusada ou interrompida antes da autenticação. Um proxy pode estar a impedir a atualização para WebSocket.',
  'adminDiagSyncFallback-frame-too-large': 'O pedido excedeu o limite de trama do WebSocket e foi repetido por HTTP.',
  'adminDiagSyncFallback-result-too-large': 'O resultado já guardado excedeu o limite de trama e foi obtido por HTTP.',
  'adminDiagSyncFallback-ack-timeout': 'O gateway não confirmou a receção a tempo.',
  'adminDiagSyncFallback-server-kill': 'O gateway fechou deliberadamente a ligação.',
  'adminDiagSyncFallback-reconnect-gap': 'A ligação de sincronização foi interrompida e tem de ser restabelecida.',
  'adminDiagSyncFallback-backpressure': 'O buffer de envio ou a fila do gateway atingiu o limite.',
  'adminDiagSyncFallback-outbox-unavailable':
    'O navegador não conseguiu usar o diário local de sincronização. As gravações pendentes ficam guardadas para recuperação.',
  'adminDiagSyncFallback-multi-tab-not-owner':
    'Outro separador desta conta detém a ligação. É o funcionamento esperado.',
  'adminDiagSyncFallback-worker-error': 'O worker de sincronização falhou.',
  'adminDiagSyncFallback-operation-unavailable':
    'A ligação está ativa, mas a operação necessária ao pedido não foi negociada.',
  'adminDiagSyncFallback-live-sync-disabled':
    'Um administrador desativou a sincronização em tempo real (LIVE_SYNC_ENABLED) para esta conta. As notas continuam a sincronizar por HTTP. Convites, API RPC, colaboração e ficheiros mantêm-se disponíveis.',
  'adminDiagSyncFallback-rate-limited':
    'O gateway fechou a ligação porque o cliente excedeu o limite de tramas recebidas. Pode tentar novamente após uma pausa.',
  'adminDiagSyncFallback-server-policy':
    'O gateway recusou a ligação devido a uma política, sem indicar um motivo mais específico. Consulte o diagnóstico antes de alterar as origens permitidas.',
  'adminDiagSyncFallback-frame-out-of-order':
    'O gateway rejeitou uma trama fora de ordem. A ligação será restabelecida antes de repetir as gravações pendentes.',
  'adminDiagSyncFallback-invalid-envelope':
    'O gateway rejeitou uma trama de protocolo inválida. Verifique se as versões do cliente e do servidor correspondem.',
  'adminDiagSyncFallback-sequence-exhausted':
    'A sequência do protocolo atingiu o limite. É necessária uma nova ligação.',
  'adminDiagSyncFallback-invite-ack-invalid':
    'O gateway rejeitou uma confirmação de convite que não correspondia ao lote pendente.',
  'adminDiagSyncFallback-server-unavailable':
    'O gateway está a reiniciar ou a terminar ligações, ou um serviço de armazenamento necessário ainda não está pronto. Tente novamente em breve.',
  'adminDiagSyncFallback-socket-limit':
    'A conta atingiu o limite de ligações de sincronização, incluindo noutros dispositivos, ou esta ligação perdeu a reserva.',
  'adminDiagSyncFallback-save-refused':
    'O gateway recusou a gravação antes de a executar. Pode dever-se a permissões, ao modo só de leitura, ao limite de conteúdo ou à indisponibilidade. A ligação manteve-se ativa e as gravações recorrem temporariamente a HTTP.',
  adminDiagSocketTransportNoStatus:
    'O estado do transporte não foi comunicado. Sem essa informação, o painel não pode determinar se há uma ligação em tempo real disponível.',
  adminDiagSocketTransportReadyEvidence:
    'O WebSocket está pronto. Este separador não tem um motivo de recurso a HTTP a comunicar.',
  adminDiagSocketTransportNoReason:
    'Não foi comunicado um motivo de recurso a HTTP. Isto é esperado quando o WebSocket está pronto. Se faltar o estado do transporte, o motivo é desconhecido.',
  adminDiagSocketTransportDispositionNote:
    'Permanente significa que as capacidades do servidor, o suporte do cliente ou a configuração impedem o uso do WebSocket. Repetir a tentativa não resolve. Repetível indica que outra tentativa pode resultar. Adiado indica que outro separador detém a ligação e que este aguarda que fique disponível.',
  adminDiagSocketTransportOperationsNote:
    'A contagem vem da negociação deste cliente. Consulte as capacidades negociadas para ver os nomes das operações e o efeito das que estiverem em falta.',
  adminDiagSocketDescriptorRefusedTitle: 'O servidor não anuncia sincronização por WebSocket',
  adminDiagSocketDescriptorRefusedDetail:
    'A verificação de capacidades respondeu sem oferecer sincronização por WebSocket. Consulte abaixo as condições de arranque para saber o que impediu o gateway de a ativar.',
  adminDiagSocketDescriptorRefusedRemedy:
    'Reveja as condições de arranque e o interruptor de sincronização por WebSocket para saber por que razão o gateway não ofereceu a capacidade.',
  adminDiagSocketDescriptorRefusedBootStep:
    'Verifique as condições de arranque abaixo. Cada condição por cumprir descreve o que precisa de mudar nesta instalação.',
  adminDiagSocketDescriptorRefusedSwitchStep:
    'Se as condições de arranque não indicarem uma causa, verifique o interruptor de sincronização em tempo real nas definições do ambiente. O valor exato "false" desativa a sincronização por WebSocket.',
  adminDiagSocketDescriptorRefusedBootEvidence:
    'O servidor respondeu ao pedido de capacidades. O gateway escolhe as capacidades a oferecer quando arranca.',
  adminDiagSocketDescriptorRefusedRetryEvidence:
    'O cliente deixou de insistir quando o servidor não ofereceu sincronização. Novas tentativas só acrescentariam carga até a configuração mudar.',
  adminDiagLedgerSocketUp: 'WebSocket ativo',
  adminDiagLedgerSocketDialling: 'ainda sem WebSocket',
  adminDiagLedgerSocketKept: 'WebSocket mantido',
  adminDiagLedgerSocketClosed: 'WebSocket fechado',
  adminDiagLedgerSocketUnreported: 'estado do WebSocket não comunicado',
  adminDiagLedgerUnderSecond: 'menos de 1 s',
  adminDiagLedgerSeconds: '{{seconds}} s',
  adminDiagLedgerMinutes: '{{minutes}} min {{seconds}} s',
  adminDiagLedgerHours: '{{hours}} h {{minutes}} min',
  adminDiagLedgerDays: '{{days}} d {{hours}} h',
  adminDiagLedgerUnderSecondAgo: 'há menos de 1 s',
  adminDiagLedgerSecondsAgo: 'há {{seconds}} s',
  adminDiagLedgerMinutesAgo: 'há {{minutes}} min {{seconds}} s',
  adminDiagLedgerHoursAgo: 'há {{hours}} h {{minutes}} min',
  adminDiagLedgerDaysAgo: 'há {{days}} d {{hours}} h',
  adminDiagLedgerUptime: 'Duração da ligação WebSocket atual',
  adminDiagLedgerUptimeNote:
    'Tempo desde o estabelecimento da ligação WebSocket atual. Uma duração curta com várias recuperações pode indicar que um proxy fecha ligações inativas.',
  adminDiagLedgerUptimeUnavailable:
    'A mudança mais recente não estabeleceu uma ligação WebSocket, por isso não há uma duração a comunicar.',
  adminDiagLedgerLatest: 'Mudança mais recente',
  adminDiagLedgerLatestNote: 'Último estado de transporte registado e o respetivo motivo, se comunicado.',
  adminDiagLedgerSocketAfter: 'WebSocket após essa mudança',
  adminDiagLedgerSocketAfterNote:
    'Indica se o WebSocket estava ativo, em ligação, se foi mantido ao passar para HTTP ou se foi fechado. Uma ligação mantida conserva as salas de colaboração e as transferências em curso.',
  adminDiagLedgerLatestAge: 'Tempo desde a mudança mais recente',
  adminDiagLedgerLatestAgeNote: 'Tempo decorrido desde a última mudança de transporte registada.',
  adminDiagLedgerHistoryEntry: 'Mudança {{number}}',
  adminDiagLedgerHistoryEntryNote:
    'Mudança registada por ordem de ocorrência, com o novo estado, motivo, estado do WebSocket e tempo decorrido quando disponíveis.',
  adminDiagProbeHttpResponse: 'HTTP {{status}}',
  adminDiagProbeCapabilitiesHttp: 'O descritor de capacidades devolveu HTTP {{status}}.',
  adminDiagProbeCapabilitiesEmpty: 'Nenhuma capacidade anunciada',
  adminDiagProbeCapabilitiesEmptyDetail:
    'É possível aceder ao ponto de acesso, mas a lista de capacidades está vazia. O cliente continuará a usar HTTP.',
  adminDiagProbeCapabilitiesCount: 'Capacidades anunciadas: {{total}}',
  adminDiagProbeCapabilitiesListed: 'O servidor publicou capacidades para o cliente avaliar.',
  adminDiagProbeTicketIssued: 'Bilhete emitido',
  adminDiagProbeTicketIssuedDetail:
    'O servidor emitiu um bilhete de utilização única e de curta duração. O teste deixa-o expirar sem ser utilizado.',
  adminDiagProbeTicketDisabled: 'Bilhete recusado (SYNC_DISABLED)',
  adminDiagProbeTicketDisabledDetail:
    'O transporte de sincronização não arrancou. Consulte as condições de arranque nesta secção.',
  adminDiagProbeTicketHttp: 'O pedido de bilhete foi recusado com HTTP {{status}}.',
  adminDiagProbeControlUnreadable:
    'O ponto de acesso de administração devolveu HTTP {{status}}. Esta sessão não tem acesso, pelo que a disponibilidade é desconhecida.',
  adminDiagProbeControlError: 'O ponto de acesso de administração devolveu HTTP {{status}}.',
  adminDiagProbeControlSocket: 'resposta pelo canal de controlo do WebSocket',
  adminDiagProbeControlSocketTimed: 'resposta pelo canal de controlo do WebSocket · {{milliseconds}} ms',
  adminDiagProbeControlSocketDetail: 'A leitura foi concluída pelo canal API_RPC do WebSocket.',
  adminDiagProbeControlRoundTrip: 'A ida e volta entre este navegador e o gateway demorou {{milliseconds}} ms.',
  adminDiagProbeControlFallback: 'resposta por HTTP após negociação de API_RPC',
  adminDiagProbeControlFallbackDetail:
    'A leitura recorreu a HTTP. O registo nesta secção indica por que motivo os pedidos saem do canal API_RPC.',
  adminDiagProbeControlHttp: 'resposta por HTTP',
  adminDiagProbeControlHttpDetail:
    'A leitura foi concluída por HTTP. Este separador não dispõe de um canal API_RPC negociado.',
  adminDiagProbeDeadline: 'sem resposta em {{seconds}} s',
  adminDiagProbeDeadlineDetail: 'O tempo de espera por uma resposta terminou.',
  adminDiagProbeSyncDeadline: 'verificação de sincronização por concluir após {{seconds}} s',
  adminDiagProbeSyncDeadlineDetail:
    'A sincronização pode estar em fila, a recuperar operações anteriores ou a aguardar o transporte. O envio pela rede e a aceitação continuam por confirmar.',
  adminDiagProbeRequestFailed: 'o pedido não foi concluído',
  adminDiagProbeRequestFailedDetail: 'A verificação terminou sem uma resposta utilizável.',
  adminDiagProbeRevisionNoNote:
    'Esta conta não tem notas. A verificação não enviou qualquer pedido de histórico de revisões.',
  adminDiagProbeRevisionAnswered: 'respondeu',
  adminDiagProbeRevisionAnsweredDetail: 'O serviço de revisões apresentou o histórico de uma nota através do gateway.',
  adminDiagProbeRevisionUnavailable:
    'O pedido de histórico de revisões devolveu HTTP {{status}}. A verificação não conseguiu determinar se o serviço está disponível.',
  adminDiagProbeRevisionError: 'O pedido de histórico de revisões falhou com HTTP {{status}}.',
  adminDiagFileCheckUploadAuth: 'o servidor recusou autorizar o carregamento',
  adminDiagFileCheckUploadAuthDetail:
    'O serviço de autenticação não emitiu um token de carregamento para esta conta. Verifique as permissões de ficheiros e o estado do serviço.',
  adminDiagFileCheckOpen: 'o serviço de ficheiros recusou o carregamento',
  adminDiagFileCheckOpenDetail:
    'Foi emitido um token de carregamento. Verifique se o serviço de ficheiros está acessível e se ambos os serviços partilham o mesmo segredo de token.',
  adminDiagFileCheckSend: 'o carregamento falhou',
  adminDiagFileCheckSendDetail:
    'O serviço de ficheiros iniciou o carregamento e deixou de aceitar dados. Verifique o armazenamento e os limites de pedidos do proxy.',
  adminDiagFileCheckClose: 'não foi possível concluir o carregamento',
  adminDiagFileCheckCloseDetail:
    'Os dados foram enviados. O serviço de ficheiros não conseguiu finalizar o objeto armazenado.',
  adminDiagFileCheckReadAuth: 'o servidor recusou autorizar a leitura',
  adminDiagFileCheckReadAuthDetail:
    'O objeto foi armazenado. O serviço de autenticação recusou emitir um token de leitura para esta conta.',
  adminDiagFileCheckRead: 'não foi possível ler o objeto armazenado',
  adminDiagFileCheckReadDetail:
    'A leitura por intervalos falhou. Verifique o serviço de ficheiros e se o proxy encaminha pedidos Range.',
  adminDiagFileCheckCompare: 'os dados lidos diferem dos armazenados',
  adminDiagFileCheckCompareDetail:
    'Os dados armazenados e recuperados diferem. Verifique se o serviço de ficheiros ou o proxy alterou ou truncou a resposta.',
  adminDiagFileCheckDeleted: 'eliminado',
  adminDiagFileCheckDeletedDetail: 'O objeto de teste foi eliminado.',
  adminDiagFileCheckNothingStored: 'nenhum dado armazenado',
  adminDiagFileCheckNothingStoredDetail: 'Não há um objeto de teste para eliminar.',
  adminDiagFileCheckCleanupFailed: 'não foi possível eliminar o objeto de teste',
  adminDiagFileCheckCleanupDetail:
    'Podem restar até {{kib}} KiB de dados de teste sem referência. Contam para a quota da conta até um administrador os eliminar.',
  adminDiagFileCheckStoredHttp: 'armazenado e lido sem alterações por HTTP',
  adminDiagFileCheckStoredBoth: 'armazenado e lido sem alterações por HTTP e WebSocket',
  adminDiagFileCheckStoredDetail:
    'O teste carregou {{kib}} KiB por HTTP e verificou cada byte em duas leituras por intervalos.',
  adminDiagFileCheckSocketFailed: 'o WebSocket não devolveu o objeto',
  adminDiagFileCheckSocketReadFailed:
    'O canal FILES_V1 não concluiu a leitura. A transferência de ficheiros por HTTP continua disponível.',
  adminDiagFileCheckSocketMismatch:
    'O canal FILES_V1 devolveu dados diferentes. A transferência de ficheiros por HTTP continua disponível.',
  adminDiagFileCheckSocketMatched: 'O canal FILES_V1 devolveu os mesmos dados.',
  adminDiagFileCheckSocketSkipped: 'O separador não tinha um canal FILES_V1 negociado e o teste usou apenas HTTP.',
  adminDiagFileCheckUsagePending: 'o contador de utilização não voltou ao valor inicial',
  adminDiagFileCheckUsagePendingDetail:
    'A utilização da conta pode diferir até {{kib}} KiB até o servidor voltar a calculá-la.',
  adminDiagFileCheckUsageRestored: 'A utilização de ficheiros da conta voltou ao valor original.',
  adminDiagCheckCardShellTitle:
    'Este separador está a executar uma compilação anterior à disponibilizada pelo servidor',
  adminDiagCheckCardShellAction:
    'Recarregue todos os separadores da aplicação. Se a compilação continuar desatualizada, use a opção para recarregar a aplicação e limpar os ficheiros em cache nas preferências gerais.',
  adminDiagCheckCardWorkerTitle: 'A página e o processo de sincronização pertencem a compilações diferentes',
  adminDiagCheckCardWorkerAction:
    'Recarregue este separador. Se a diferença persistir, recompile a imagem web sem a cache de compilação, volte a implementá-la e recarregue todos os separadores da aplicação.',
  adminDiagCheckCardServerBuildTitle: 'A aplicação web e o servidor da API pertencem a compilações diferentes',
  adminDiagCheckCardServerBuildAction:
    'Implemente a aplicação web e o servidor da API a partir do mesmo commit para que os pontos de acesso e as funcionalidades coincidam.',
  adminDiagCheckCardSyncFailedTitle: 'Uma sincronização deste separador não foi concluída',
  adminDiagCheckCardSyncFailedAction:
    'Recarregue e repita o teste. Se voltar a falhar, consulte as linhas do servidor de sincronização e da base de dados. Se o registo WebSocket indicar fechos repetidos com o motivo server-kill durante a sincronização, confirme que ambos os serviços usam o mesmo SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET de pelo menos 32 bytes.',
  adminDiagCheckCardSyncFallbackTitle: 'A sincronização funciona, mas não pelo WebSocket que a negociou',
  adminDiagCheckCardSyncFallbackAction:
    'Repita o teste. Uma primeira sincronização de grande volume pode usar HTTP. Se continuar a acontecer, consulte o motivo no registo WebSocket.',
  adminDiagCheckCardRevisionsTitle: 'O serviço de revisões não respondeu',
  adminDiagCheckCardRevisionsAction:
    'Verifique se o serviço de revisões está em execução e se o gateway lhe consegue aceder. A linha da sonda indica se responde.',
  adminDiagCheckCardFilesFailedTitle: 'Não foi possível guardar e voltar a ler um ficheiro',
  adminDiagCheckCardFilesFailedAction:
    'Consulte a etapa que falhou. A autorização depende do serviço de autenticação, o carregamento do serviço de ficheiros e a leitura do percurso de transferência e do respetivo proxy.',
  adminDiagCheckCardFilesDegradedTitle: 'As transferências por HTTP funcionam com limitações',
  adminDiagCheckCardFilesDegradedAction:
    'Consulte o resultado para verificar se falhou uma leitura por WebSocket, se ficou um objeto de teste ou se é preciso recalcular a utilização.',
  adminDiagCheckCardObserved: 'O teste foi executado neste painel e devolveu o resultado acima.',
  adminDiagCheckCardSectionHelp:
    'Cada linha apresenta o resultado de um teste. Abra o separador de testes para consultar o que faz ou executá-lo individualmente.',
  adminDiagTimeoutRequestTitle: 'Um teste ao servidor excedeu o tempo limite',
  adminDiagTimeoutRequestDetail:
    'Pelo menos um teste ao servidor ficou sem resposta dentro do prazo. Isto pode ocorrer quando o gateway não consegue aceder a uma dependência ou a ligação de rede fica bloqueada.',
  adminDiagTimeoutRequestAction:
    'Verifique a conectividade e os registos do gateway para identificar onde o pedido ficou bloqueado.',
  adminDiagTimeoutRequestHost:
    'No anfitrião, use docker compose ps para detetar serviços parados ou a reiniciar, incluindo a cache e a base de dados.',
  adminDiagTimeoutRequestLogs:
    'Consulte os registos do gateway para procurar erros de ligação e dependências em espera.',
  adminDiagTimeoutRequestRefresh: 'Atualize o diagnóstico depois de recuperar a ligação ou o serviço afetado.',
  adminDiagTimeoutRequestEvidence:
    'A entrega do pedido e a sua aceitação pelo servidor continuam por confirmar. Este aviso agrupa os testes ao servidor que excederam o tempo limite.',
  adminDiagTimeoutSyncTitle: 'O teste de sincronização não terminou',
  adminDiagTimeoutSyncAction:
    'Identifique onde a sincronização da aplicação está à espera antes de diagnosticar uma falha no servidor.',
  adminDiagTimeoutSyncHistory:
    'Consulte a atividade de sincronização e o estado de recuperação na aplicação. Compare depois o histórico de transporte com os registos do servidor.',
  adminDiagTimeoutSyncOtherProbes:
    'Execute os testes do canal de controlo e da transferência de ficheiros para verificar esses percursos em separado. Consulte a atividade de sincronização para saber se a operação saiu da fila.',
  adminDiagTimeoutSyncRetry:
    'Repita o teste quando a operação pendente terminar. Uma sincronização já enviada pode concluir-se após o cancelamento ou o fim do tempo limite do diagnóstico.',
  adminDiagTimeoutSyncEvidence:
    'O teste de sincronização da aplicação excedeu o prazo. O envio pela rede e a aceitação pelo servidor continuam por confirmar.',
  adminDiagIdentityMarkerUnavailable: 'não foi possível ler o marcador',
  adminDiagIdentityMarkerUnavailableDetail:
    'O pedido a /.well-known/srn-deployment.json não devolveu um marcador de implementação.',
  adminDiagIdentityMarkerUnknown: 'o marcador não contém uma identidade de compilação válida',
  adminDiagIdentityMarkerUnstamped: 'A compilação foi criada sem SRN_DEPLOY_REVISION.',
  adminDiagIdentityMarkerInvalid: 'O marcador de implementação não contém uma revisão válida.',
  adminDiagIdentityRevision: 'revisão {{revision}}',
  adminDiagIdentityMarkerLive: 'O marcador identifica a compilação que o servidor web disponibiliza neste momento.',
  adminDiagIdentityShellNoMarker:
    'O servidor não publica uma identidade de compilação válida. Consulte o resultado do marcador de implementação.',
  adminDiagIdentityShellUnstamped: 'o código deste separador não contém uma revisão de compilação',
  adminDiagIdentityShellUnstampedDetail:
    'Defina SRN_DEPLOY_REVISION ao compilar a imagem web para permitir a comparação.',
  adminDiagIdentityShellMatches: 'este separador executa a compilação disponibilizada pelo servidor',
  adminDiagIdentitySameRevision: 'Ambos indicam a revisão {{revision}}.',
  adminDiagIdentityShellStale: 'desatualizado: separador {{tab}} · servidor {{served}}',
  adminDiagIdentityShellStaleDetail:
    'O separador pode ter sido aberto antes da implementação ou ter carregado uma compilação antiga da cache do navegador.',
  adminDiagIdentityNoWorker: 'Este separador ainda não iniciou um processo de sincronização.',
  adminDiagIdentityNoWorkerComparison:
    'A página precisa de uma revisão registada para ser comparada com o processo de sincronização.',
  adminDiagIdentityWorkerStarting: 'o processo de sincronização acabou de arrancar',
  adminDiagIdentityWorkerStartingDetail: 'O processo indica a compilação quando arranca.',
  adminDiagIdentityWorkerSilent: 'página {{page}} · o processo de sincronização não indicou a compilação',
  adminDiagIdentityWorkerSilentDetail:
    'O processo não respondeu durante {{seconds}} s. Pode pertencer a uma compilação anterior.',
  adminDiagIdentityWorkerMatches: 'o processo de sincronização e a página têm a mesma compilação',
  adminDiagIdentityWorkerUnstamped: 'página {{page}} · processo de sincronização sem revisão',
  adminDiagIdentityWorkerUnstampedDetail:
    'O processo não indicou uma revisão válida. O teste não consegue compará-lo com a página.',
  adminDiagIdentityWorkerMismatch: 'compilações distintas: página {{page}} · processo de sincronização {{worker}}',
  adminDiagIdentityWorkerMismatchDetail:
    'O processo gere a sincronização em tempo real e a transferência de ficheiros. Este separador usa o código do processo da revisão acima.',
  adminDiagIdentityServerUnstamped: 'o servidor não indicou uma compilação',
  adminDiagIdentityServerHttp: 'o ponto de acesso de prontidão devolveu HTTP {{status}} sem indicar uma compilação',
  adminDiagIdentityServerUnstampedDetail:
    'A resposta da verificação de prontidão não continha uma revisão válida. Compile a imagem do servidor com SRN_DEPLOY_REVISION para a publicar.',
  adminDiagIdentityServerNoWeb:
    'O servidor da API indica a revisão. Consulte o resultado do marcador para saber por que motivo falta a identidade da aplicação web.',
  adminDiagIdentityServerMatches: 'mesma compilação',
  adminDiagIdentityServerMismatch: 'compilações distintas: aplicação web {{web}} · servidor {{server}}',
  adminDiagIdentityServerMismatchDetail: 'A aplicação web e o servidor da API indicam revisões diferentes.',
  adminDiagSyncObservationNeverProbed:
    'Consulte as condições de arranque do WebSocket para saber se o gateway não foi associado. Atualize o diagnóstico após o gateway arrancar para ver o resultado de prontidão registado.',
  adminDiagSyncObservationProbeFailed:
    'Consulte a secção da base de dados e comunicações internas para procurar falhas de prontidão. Procure depois o erro do teste de arranque no registo do gateway.',
  adminDiagSyncObservationGateMissing:
    'Use a verificação do WebSocket ativo para ver as operações negociadas neste separador. Se esta versão do servidor não tiver diagnóstico de arranque, atualize para uma versão que o forneça.',
  adminDiagSyncProbeNotRun: 'Sem verificação de prontidão registada (NEVER_PROBED)',
  adminDiagSyncProbeReady: 'Pronto (READY)',
  adminDiagSyncProbeNotReady: 'A verificação indicou falta de prontidão (NOT_READY)',
  adminDiagSyncProbeNoLane: 'Canal WebSocket indisponível (NO_LANE)',
  adminDiagSyncProbeFailed: 'A verificação de prontidão não terminou (PROBE_FAILED)',
  adminDiagSyncRemedyReadySummary:
    'A porta de comandos duráveis está associada e falhou a verificação de prontidão. O WebSocket não oferece sincronização de notas. Verifique as duas variáveis e reinicie o serviço.',
  adminDiagSyncRemedyReadyStepAuth:
    'Defina AUTH_JWT_SECRET com o valor usado pelo servidor de autenticação. Um valor diferente impede a revalidação da sessão. Um valor vazio impede o gateway de arrancar.',
  adminDiagSyncRemedyReadyStepGrpc:
    'Para gRPC, defina SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET com pelo menos 32 bytes e o mesmo valor no gateway e no servidor de sincronização.',
  adminDiagSyncRemedyReadyStepConditions:
    'A lista de condições pode estar vazia quando a porta está associada e ainda falha a verificação de prontidão.',
  adminDiagSyncRemedyReadyStepRestart:
    'Reinicie o serviço e atualize o diagnóstico. A verificação devolve um único resultado, pelo que deve verificar ambas as variáveis.',
  adminDiagSyncRemedyReadyEvidenceResult:
    'A verificação de prontidão da negociação falhou na porta de comandos duráveis associada.',
  adminDiagSyncRemedyReadyEvidenceHttp:
    'As notas sincronizam por HTTP. A colaboração, a API RPC, os convites e os ficheiros continuam a usar o WebSocket.',
  adminDiagSyncRemedyPreconditionSummary:
    'O canal WebSocket não arrancou e não chegou a oferecer SYNC_ITEMS. As condições de arranque indicam a causa.',
  adminDiagSyncRemedyPreconditionStepConditions:
    'Siga as instruções das condições de arranque por cumprir neste relatório. Cada uma tem orientações específicas para a instalação.',
  adminDiagSyncRemedyPreconditionStepBackend:
    'Resolva primeiro o arranque do canal WebSocket. A verificação do serviço de sincronização durável depende desse canal.',
  adminDiagSyncRemedyPreconditionEvidenceResult:
    'O diagnóstico indica pelo menos uma condição de arranque do WebSocket por cumprir.',
  adminDiagSyncRemedyNotBuiltSummary:
    'O canal de sincronização não foi criado no arranque. Consulte o diagnóstico das condições de arranque para identificar a causa.',
  adminDiagSyncRemedyNotBuiltStepConditions:
    'Na secção WebSocket, consulte as condições de arranque e aplique as orientações apresentadas no relatório.',
  adminDiagSyncRemedyNotBuiltStepSwitch:
    'Verifique a opção de sincronização em tempo real nas definições do ambiente. Desativá-la por configuração produz este resultado.',
  adminDiagSyncRemedyNotBuiltEvidenceResult:
    'O diagnóstico indica que a decisão de não criar o canal ocorreu no arranque.',
  adminDiagSyncRemedyUnboundSummary:
    'Não há uma porta de comandos duráveis associada para a sincronização de notas. Consulte a condição indicada no diagnóstico de arranque.',
  adminDiagSyncRemedyUnboundStepProxy:
    'Siga as instruções da condição de arranque não cumprida. Em instalações com vários contentores, SERVICE_PROXY_TYPE controla se o gateway consulta o URL gRPC.',
  adminDiagSyncRemedyUnboundStepSecret:
    'SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET só é verificada depois de a porta estar associada e poder autenticar uma ligação.',
  adminDiagSyncRemedyUnboundStepHttp:
    'As notas continuam a sincronizar por HTTP. A colaboração, a API RPC, os convites e os ficheiros continuam disponíveis no WebSocket.',
  adminDiagSyncRemedyUnboundEvidenceResult:
    'O diagnóstico indica que a porta durável ainda não está associada, pelo que a verificação de prontidão não se aplica.',
  adminDiagSyncRemedyUnboundEvidenceImpact: 'O cliente continua a sincronizar notas por HTTP automaticamente.',
  adminDiagLedgerCredentials401Title: 'O WebSocket recusou pedidos administrativos com 401',
  adminDiagLedgerCredentials498Title: 'O WebSocket recusou pedidos administrativos com credenciais expiradas',
  adminDiagLedgerCredentials401Detail:
    'Pelo menos uma recusa 401 persistiu além da janela de renovação ou após uma tentativa de renovar a credencial. Esses pedidos foram atendidos por HTTP. A sincronização de notas continuou disponível.',
  adminDiagLedgerCredentials498Detail:
    'O WebSocket devolveu 498 para credenciais expiradas dentro da janela de renovação. O worker pode atualizar a credencial na ligação atual e repetir o pedido quando for seguro.',
  adminDiagLedgerCredentials401Advice:
    'O WebSocket devolveu 401 e os pedidos afetados usaram HTTP. Recarregue a página para obter um novo bilhete com a credencial atual.',
  adminDiagLedgerCredentials498Advice:
    'O WebSocket devolveu 498 para uma credencial expirada que pode ser renovada na ligação atual. A recuperação é automática.',
  adminDiagLedgerCredentialsReload:
    'Recarregue a página ou termine e inicie sessão para obter um novo bilhete com a credencial da sessão atual.',
  adminDiagLedgerCredentialsHttp:
    'Os pedidos administrativos afetados usam HTTP. A sincronização de notas, a colaboração e os convites continuam disponíveis.',
  adminDiagLedgerCredentialsCheckAccount:
    'Se o contador 401 voltar a subir após restabelecer a ligação, verifique a sessão e a função de administrador na secção da conta.',
  adminDiagLedgerCredentialsWait:
    'Aguarde a renovação da credencial pelo worker. O pedido é repetido quando for seguro.',
  adminDiagLedgerCredentialsWatch401: 'Acompanhe o contador 401 para detetar recusas que persistam após a renovação.',
  adminDiagLedgerCredentialsObserved:
    'O cliente registou pedidos administrativos recusados. O contador indica ocorrências que podem não ter produzido um erro visível na aplicação.',
  adminDiagLedgerCredentials401Evidence:
    'Um 401 indica que a credencial não permitiu a autenticação após o fim da janela de renovação ou após uma tentativa de renovação falhada.',
  adminDiagLedgerCredentials498Evidence:
    'Só foram registados códigos 498. Este código identifica uma credencial expirada que pode ser renovada.',
  adminDiagLedgerDegradationByReason: 'Passagens para HTTP com o motivo {{reason}}',
  adminDiagLedgerDegradationOther: 'Passagens para HTTP com motivo desconhecido',
  adminDiagLedgerOtherReasonNote:
    'Motivo fora do conjunto reconhecido por esta versão. Estas ocorrências são agrupadas num único contador.',
  adminDiagLedgerRequestsSentToHttp: 'Pedidos individuais enviados por HTTP com o WebSocket ativo',
  adminDiagLedgerRequestsSentToHttpNote:
    'Estes pedidos usaram HTTP enquanto o WebSocket permaneceu aberto e o transporte ficou em READY. Por exemplo, um pedido de colaboração pode usar HTTP enquanto o worker está ocupado a sincronizar.',
  adminDiagLedgerRequestByReason: 'Pedidos individuais enviados por HTTP com o motivo {{reason}}',
  adminDiagLedgerRequestOther: 'Pedidos individuais enviados por HTTP com motivo desconhecido',
  adminDiagLedgerHeading: 'Histórico da ligação WebSocket',
  adminDiagLedgerDescription:
    'Histórico das mudanças de estado do WebSocket e dos pedidos administrativos recusados neste separador. Recarregar a página inicia um novo registo.',
  adminDiagLedgerEmpty:
    'Esta versão não fornece um histórico da ligação. As recusas de pedidos administrativos do WebSocket não são observáveis neste painel.',
  adminDiagLedgerRecordingAge: 'Tempo de registo do histórico',
  adminDiagLedgerRecordingAgeNote:
    'Tempo desde o início do registo em memória. Recarregar a página apaga o histórico e reinicia os contadores.',
  adminDiagLedgerRefusals: 'Pedidos administrativos recusados pelo WebSocket',
  adminDiagLedgerRefusalsNote:
    'Pedidos recusados pelo WebSocket e depois atendidos por HTTP. Zero também é possível quando o cliente ainda não fez pedidos.',
  adminDiagLedgerRefusals401: 'Pedidos administrativos recusados com 401',
  adminDiagLedgerRefusals401Note:
    'A credencial continuou inválida após a tentativa de renovação ou esta não pôde ser feita com segurança. O pedido passou por HTTP. Recarregar a página obtém um novo bilhete.',
  adminDiagLedgerRefusals498: 'Pedidos administrativos recusados com 498',
  adminDiagLedgerRefusals498Note:
    'A credencial expirou e pode ser renovada na ligação atual. Os pedidos podem ser repetidos quando for seguro. O contador regista ocorrências passadas.',
  adminDiagLedgerRefusalsUnknown: 'Recusas com estado desconhecido',
  adminDiagLedgerRefusalsUnknownNote:
    'Diferença entre o total de recusas e os estados conhecidos. Se a diferença for negativa, os contadores são inconsistentes e a leitura fica por comunicar.',
  adminDiagLedgerTransitions: 'Mudanças de transporte registadas',
  adminDiagLedgerTransitionsNote:
    'Mudanças de estado, motivo ou retenção da ligação. Repetições idênticas contam uma só vez.',
  adminDiagLedgerTransitionsDropped: 'Mudanças removidas do histórico',
  adminDiagLedgerTransitionsDroppedNote:
    'O espaço é limitado. A ordem das mudanças antigas perde-se, mas os contadores por motivo mantêm-se.',
  adminDiagLedgerTransitionsUnknown: 'Mudanças com estado desconhecido',
  adminDiagLedgerTransitionsUnknownNote:
    'Estados que esta versão não consegue classificar. Quando existem, o resultado global da ligação fica indeterminado.',
  adminDiagLedgerConnections: 'Ligações estabelecidas',
  adminDiagLedgerConnectionsNote: 'Número de vezes que o WebSocket ficou ativo, incluindo a primeira ligação.',
  adminDiagLedgerDegradations: 'Passagens para HTTP registadas',
  adminDiagLedgerDegradationsNote:
    'Passagens para HTTP ainda presentes no histórico. Depois de o WebSocket voltar, estas ocorrências ficam como registo histórico.',
  adminDiagLedgerRecoveries: 'Recuperações registadas',
  adminDiagLedgerRecoveriesNote:
    'Regressos ao WebSocket após uma passagem para HTTP. A ligação inicial e as tentativas em curso não contam.',
  adminDiagLedgerOutcome: 'Estado final da ligação',
  adminDiagLedgerOutcomeNote:
    'never-degraded indica ausência de passagens para HTTP. recovered indica recuperação. still-degraded indica que o cliente continua em HTTP. standing-by indica que outro separador detém a ligação. reconnecting indica uma tentativa em curso.',
  adminDiagLedgerCauses: 'Motivos distintos de passagem para HTTP',
  adminDiagLedgerCausesNote:
    'Número de motivos distintos registados, incluindo os de mudanças já removidas do histórico.',
  adminDiagGatewayOriginDeniedTitle: 'A origem deste navegador seria recusada pelo WebSocket',
  adminDiagGatewayOriginDeniedDetail:
    'O gateway recusou a origem deste pedido administrativo. Uma ligação desta página seria fechada antes da autenticação. Os clientes de origens permitidas continuam a poder ligar-se.',
  adminDiagGatewayOriginEmpty: 'Nenhuma origem é permitida. Atualize a configuração de origens e reinicie o gateway.',
  adminDiagGatewayOriginOmitted:
    'O gateway permite outras origens, mas exclui a deste cliente. Atualize a configuração de origens e reinicie o gateway.',
  adminDiagGatewayOriginUnknown:
    'O gateway recusou a origem deste cliente. Verifique a configuração de origens antes de reiniciar o gateway.',
  adminDiagGatewayOriginAdd:
    'Inclua a origem da aplicação em WEBSOCKET_SYNC_ALLOWED_ORIGINS. Faça corresponder o esquema, o anfitrião e a porta efetiva. HTTPS usa a porta 443 por predefinição.',
  adminDiagGatewayOriginProxy: 'Se usar um proxy inverso, utilize a origem pública que o navegador vê.',
  adminDiagGatewayOriginPublicUrl: 'Defina PUBLIC_URL para derivar automaticamente a regra de mesma origem.',
  adminDiagGatewayOriginEmptyEvidence:
    'O gateway comunica zero regras de origem. O motivo de recusa em tempo real para esta condição é no-allowed-origins.',
  adminDiagGatewayOriginOmittedEvidence:
    'O gateway recusou esta origem e comunicou uma contagem de regras superior a zero.',
  adminDiagGatewayOriginUnknownEvidence: 'O gateway recusou esta origem. O número de regras de origem é desconhecido.',
  adminDiagGatewayOriginPrivacyEvidence:
    'Este painel e o relatório copiado mostram apenas se a origem foi admitida e quantas regras o gateway comunicou.',
  adminDiagGatewayHandshakeHistoryTitle: 'O gateway registou negociações rejeitadas desde o arranque',
  adminDiagGatewayHandshakeHistoryDetail:
    'Os totais incluem bilhetes emitidos e negociações rejeitadas neste gateway. A hora, o cliente e a causa ficam indeterminados. Os resultados positivos das verificações em tempo real mantêm-se válidos.',
  adminDiagGatewayHandshakeAdvice:
    'Use as verificações em tempo real para saber se a falha continua. Se o WebSocket e a ronda de teste da sincronização passarem, nenhuma alteração de configuração é indicada.',
  adminDiagGatewayHandshakeCheck:
    'Execute as verificações em tempo real do WebSocket e da sincronização. Atualize o diagnóstico mais tarde para ver se o número de rejeições aumenta.',
  adminDiagGatewayHandshakeLogs:
    'Se novas recusas coincidirem com falhas de ligação, consulte o registo do gateway. Durante novas ligações, o gateway pode recusar bilhetes expirados ou reutilizados.',
  adminDiagGatewayHandshakeSignature:
    'Em caso de erros de assinatura inválida, confirme que WEB_SOCKET_CONNECTION_TOKEN_SECRET coincide entre quem emite e quem aceita bilhetes. Em caso de expiração, verifique os relógios desses processos.',
  adminDiagGatewayHandshakeRestart:
    'Reinicie os processos afetados após corrigir um problema de configuração confirmado.',
  adminDiagGatewayHandshakeLifetime:
    'Os totais acumulam-se no gateway desde o arranque e podem incluir outros clientes.',
  adminDiagGatewayHandshakeCauseUnknown:
    'Os contadores não identificam o motivo de rejeição nem permitem associar bilhetes emitidos a bilhetes rejeitados.',
  adminDiagGatewayAdmissionHeading: 'Admissão e tráfego no gateway',
  adminDiagGatewayAdmissionDescription:
    'Contadores de ligações e indicação de admissibilidade da origem deste cliente.',
  adminDiagGatewayAdmissionDescriptionCounts:
    'Contadores de ligações e indicação de admissibilidade da origem deste cliente. Os contadores omitidos pelo servidor surgem como «não comunicado».',
  adminDiagGatewayAdmissionNoGateway:
    'Não há gateway associado. Consulte as condições de arranque para saber o motivo. Os contadores aparecem quando houver um gateway ativo.',
  adminDiagGatewayAdmissionNoCounters:
    'O servidor não comunicou os contadores de admissão. Versões anteriores do servidor podem omitir este bloco.',
  adminDiagGatewayOrigin: 'Origem deste cliente admitida',
  adminDiagGatewayOriginNote:
    'O gateway verificou a origem deste pedido administrativo. A admissão é um requisito para a autenticação subsequente. Uma leitura em falta pode indicar que o pedido não identificou a origem.',
  adminDiagGatewayRules: 'Regras de origem do gateway',
  adminDiagGatewayRulesNote:
    'Inclui todas as regras explícitas e a regra de mesma origem quando ativa. Com zero regras, todas as origens são recusadas.',
  adminDiagGatewaySameOrigin: 'Pedidos da mesma origem permitidos',
  adminDiagGatewaySameOriginNote:
    'Indica se o gateway derivou uma regra de mesma origem, normalmente a partir de PUBLIC_URL. Também se pode permitir apenas origens explícitas.',
  adminDiagGatewayLive: 'WebSockets atualmente ligados ao gateway',
  adminDiagGatewayLiveNote:
    'Número de ligações abertas no momento da recolha. Consulte os contadores de recusa para saber se os clientes chegaram ao gateway e foram rejeitados.',
  adminDiagGatewayTickets: 'Bilhetes emitidos desde o arranque',
  adminDiagGatewayTicketsNote: 'Total de bilhetes emitidos por HTTP. O contador reinicia quando o gateway reinicia.',
  adminDiagGatewayTicketsRefused: 'Bilhetes recusados desde o arranque',
  adminDiagGatewayTicketsRefusedNote:
    'Total de pedidos recusados pelo emissor. Um gateway desativado pode devolver 503 antes de o pedido chegar ao emissor. Consulte também as recusas em tempo real.',
  adminDiagGatewayHandshakes: 'Negociações rejeitadas desde o arranque',
  adminDiagGatewayHandshakesNote:
    'Total acumulado de negociações rejeitadas, incluindo bilhetes expirados ou reutilizados. Use as verificações em tempo real para determinar se a falha continua.',
  adminDiagGatewayRejectedOrigin: 'Ligações recusadas por origem não permitida',
  adminDiagGatewayRejectedOriginNote:
    'Total acumulado de recusas com a causa comunicada como origem não permitida. Um componente por inicializar também pode gerar essa causa. Compare com a leitura da origem deste navegador.',
  adminDiagGatewayRejectedQuery: 'Ligações recusadas por parâmetros no URL',
  adminDiagGatewayRejectedQueryNote:
    'Total acumulado de recusas por parâmetros de consulta no URL. Os bilhetes são enviados num cabeçalho. Um proxy pode reescrever o URL e um cliente antigo pode colocar aí o bilhete.',
  adminDiagGatewayRejectedUnavailable: 'Ligações recusadas por indisponibilidade',
  adminDiagGatewayRejectedUnavailableNote:
    'Total acumulado de recusas por indisponibilidade do WebSocket. Consulte as condições de arranque e as recusas em tempo real.',
  adminDiagSocketTransportHeading: 'Transporte deste cliente',
  adminDiagSocketTransportDescription:
    'Transporte usado por este navegador, observado diretamente. Está disponível mesmo quando o servidor não fornece diagnósticos.',
  adminDiagSocketTransportCurrent: 'Transporte atualmente em uso',
  adminDiagSocketTransportReason: 'Motivo indicado para o recurso a HTTP',
  adminDiagSocketTransportDisposition: 'Classificação do motivo',
  adminDiagSocketTransportOperations: 'Operações negociadas neste WebSocket',
  adminDiagSocketRoundSocket: 'Rondas de sincronização por WebSocket',
  adminDiagSocketRoundSocketNote:
    'Desde que a página abriu, o gateway aceitou estes pedidos, o servidor guardou os dados e a resposta regressou pelo WebSocket. Um valor acima de zero confirma o funcionamento de ponta a ponta.',
  adminDiagSocketRoundHttp: 'Rondas de sincronização por HTTP',
  adminDiagSocketRoundHttpNote:
    'Rondas concluídas pelo serviço HTTP. É habitual que a primeira ronda e as que excedem o limite de uma trama WebSocket usem HTTP. Se todas usarem HTTP com a sincronização por WebSocket ativa, o teste de sincronização assinala a falha.',
  adminDiagSocketRoundFailed: 'Rondas de sincronização falhadas',
  adminDiagSocketRoundFailedNote:
    'Rondas que falharam tanto no WebSocket como no HTTP. Se a ronda mais recente falhou, o problema mantém-se. Um sucesso posterior torna estas falhas históricas.',
  adminDiagSocketRoundLast: 'Ronda de sincronização mais recente',
  adminDiagSocketRoundLastNote:
    'Transporte usado na última ronda concluída neste separador e tempo decorrido desde então.',
  adminDiagSocketRoundNoneEvidence:
    'O transporte deste separador conta as rondas, mas nenhuma terminou desde que a página abriu.',
  adminDiagUiTitle: 'Diagnóstico de funcionalidades',
  adminDiagUiCancel: 'Cancelar diagnóstico',
  adminDiagUiRefreshing: 'A atualizar {{section}}: {{done}} de {{total}}',
  adminDiagUiRunAll: 'Executar todas as verificações',
  adminDiagUiRunning: 'A executar {{current}} de {{total}}…',
  adminDiagUiRefresh: 'Atualizar',
  adminDiagUiNowRunning: 'Em execução: {{check}}',
  adminDiagUiRunEffects: 'Executar todas as verificações: {{writes}}. Nenhum dado seu é lido, alterado ou removido.',
  adminDiagUiConsent: 'O que faz «Executar todas as verificações»: {{writes}} de {{total}} verificações escrevem dados',
  adminDiagUiTransport: 'Transporte: {{label}}. {{detail}}',
  adminDiagUiBuild: 'Compilação: {{identity}} · recolha {{captured}}',
  adminDiagUiSectionNoFindingOk: 'Tudo o que esta secção leu está a funcionar.',
  adminDiagUiSectionNoFindingDegraded: 'Pelo menos uma linha desta secção está degradada.',
  adminDiagUiSectionNoFindingBroken: 'Pelo menos uma linha desta secção indica que não está a funcionar.',
  adminDiagUiSectionNoFindingUnknown:
    'Pelo menos uma leitura desta secção não chegou, por isso não é apresentado nenhum veredicto. Isso NÃO é o mesmo que estar tudo bem.',
  adminDiagUiSectionNoFindingUntested:
    'Nada do que foi lido aqui está errado; pelo menos uma verificação desta secção ainda não foi executada.',
  adminDiagUiSectionNoFindingNa: 'Nada nesta secção se aplica aqui.',
  adminDiagUiSectionNoFindingInfo: 'Esta secção contém apenas contexto — nada nela é um veredicto.',
  adminDiagUiSectionReasonRow: '{{status}}: {{row}}',
  adminDiagUiSectionReasonRowsMore: '{{status}}: {{row}} e mais {{more}}',
  adminDiagUiIdentityUnstamped: 'sem identificação (compilação não marcada)',
  adminDiagUiIdentityVersion: '{{revision}} (versão {{version}})',
  adminDiagUiSections: 'Secções do diagnóstico',
  adminDiagUiOverview: 'Visão geral',
  adminDiagUiEnvironment: 'Ambiente e configuração',
  adminDiagUiBackend: 'Base de dados e comunicações internas',
  adminDiagUiAccount: 'Conta, espaço e requisitos',
  adminDiagUiBrowser: 'Navegador',
  adminDiagUiChecks: 'Verificações',
  adminDiagUiReport: 'Relatório para copiar',
  adminDiagUiAttention: 'O que requer atenção',
  adminDiagUiSource: 'Detetado em: {{sources}}',
  adminDiagUiContext: 'Contexto: {{count}} observações que não são falhas',
  adminDiagUiDiagnosis: 'Diagnóstico da ligação em tempo real',
  adminDiagSocketTabsRemedy:
    'Se o estado desaparecer em poucos segundos, não é preciso agir. Se persistir, outro separador pode estar aberto numa versão antiga ou ter fechado sem libertar a ligação. Feche os outros separadores da aplicação ou recarregue este.',
  adminDiagSocketTabsWait:
    'Aguarde cerca de 15 segundos e prima Atualizar. Quando um separador fecha, liberta a ligação ao fim desse prazo e este pode assumi-la.',
  adminDiagSocketTabsOlderTab:
    'Se o estado persistir, procure outro separador ou janela da aplicação neste perfil do navegador. Uma versão anterior à contagem de separadores não responde. Recarregue-a para atualizar a aplicação.',
  adminDiagSocketTabsOwnerEvidence:
    'Este separador usa HTTP porque outro separador da conta está registado como responsável pela ligação.',
  adminDiagSocketTabsSilentEvidence:
    'Nenhum outro separador respondeu. O titular pode estar fechado, suspenso ou numa versão que não responde.',
  adminDiagSocketTabsNoChannelEvidence:
    'Este navegador não disponibiliza BroadcastChannel, que permite consultar os outros separadores. Não é possível contá-los aqui.',
  adminDiagSocketTabsStandingNote:
    'Um separador por conta mantém a ligação em tempo real. Os restantes aguardam e sincronizam por HTTP, pelo que as atualizações chegam um pouco mais tarde. O primeiro bloco mostra o estado do transporte.',
  adminDiagSocketTabsRespondersNote:
    'Número de outros separadores ou janelas da aplicação que responderam neste perfil. É um mínimo. Um separador suspenso ou com uma versão antiga pode não responder a tempo.',
  adminDiagSocketTabsSocketCountNote:
    'Entre os separadores que responderam, quantos indicam que têm uma ligação. Um titular e um separador em espera é normal. Contas diferentes podem manter ligações próprias.',
  adminDiagSocketTabsNoOwnerEvidence:
    'Este separador não está a usar HTTP por causa de outro separador. Não há um titular a procurar.',
  adminDiagSocketTabsHolderNote:
    'Indica se o titular da ligação respondeu. Se não respondeu, pode estar fechado, suspenso ou numa versão antiga. Se tiver sido fechado, a espera costuma terminar em cerca de 15 segundos.',
  adminDiagSocketTabsSilentDetail:
    'Outro separador da conta consta como titular da ligação e nenhum outro o confirmou. Este separador continua a funcionar por HTTP. É esperado nos 15 segundos após fechar o outro separador e também pode ocorrer se ele estiver numa versão antiga.',
  adminDiagSocketTabsDescription:
    'Mostra qual a função deste separador e quantos separadores responderam. São apresentados apenas totais e nenhum separador é identificado.',
  adminDiagSocketTabsStanding: 'Este separador na ligação por socket',
  adminDiagSocketTabsResponders: 'Outros separadores da aplicação que responderam',
  adminDiagSocketTabsSockets: 'Outros separadores com uma ligação por socket',
  adminDiagSocketTabsHolder: 'Separador pelo qual este está a aguardar',
  adminDiagSocketTabsSilentTitle: 'Este separador aguarda outro que não respondeu',
  adminDiagSocketTabsHeading: 'Separadores da aplicação neste navegador',
  adminDiagSocketTabsHolds: 'Mantém a ligação por socket',
  adminDiagSocketTabsWaiting: 'A aguardar outro separador',
  adminDiagSocketTabsHttp: 'Por HTTP',
  adminDiagSocketTabsConnecting: 'A ligar',
  adminDiagSocketTabsAnswered: 'Um separador que respondeu',
  adminDiagSocketTabsUnanswered: 'Nenhum separador respondeu',
  adminDiagSocketConnectAllAttempts:
    'Desde que a página carregou, este separador tentou ligar-se ao socket {{attempts}} vezes sem sucesso.',
  adminDiagSocketConnectRecentAttempts:
    'Nas últimas transições registadas, este separador tentou ligar-se ao socket {{attempts}} vezes sem sucesso.',
  adminDiagSocketConnectHttpEvidence:
    'As verificações que dispensam o socket passaram. O servidor responde por HTTP neste mesmo navegador.',
  adminDiagSocketConnectSummary:
    'A ligação em tempo real não se estabelece e a aplicação continua a funcionar por HTTP. O histórico mostra o motivo de cada tentativa falhada. Comece pela causa mais frequente.',
  adminDiagSocketConnectCounters:
    'Consulte os contadores de degradação por causa no histórico do canal. Cada causa tem uma explicação. Comece pela que tem a contagem mais alta.',
  adminDiagSocketConnectStartupChecks:
    'Consulte as verificações de arranque e de admissão acima. Elas indicam se o servidor não disponibilizou o socket ou não permite esta origem.',
  adminDiagSocketConnectFallback:
    'Cada gravação usa um pedido HTTP. As alterações feitas noutros clientes chegam na próxima sincronização.',
  adminDiagSocketConnectProxySummary:
    'Configure o serviço à frente deste servidor para encaminhar o pedido de atualização para WebSocket. A ligação é recusada ou interrompida antes da autenticação em todas as tentativas, embora o HTTP funcione. Isto é típico de um proxy inverso que não encaminha a atualização.',
  adminDiagSocketConnectNginx:
    'No bloco location do nginx que encaminha para este servidor, defina: proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade". Sem estas diretivas, o pedido chega como um GET normal e não passa a WebSocket.',
  adminDiagSocketConnectOtherProxies:
    'Caddy e Traefik encaminham a atualização por predefinição. No Apache, verifique mod_proxy_wstunnel. Um CDN, túnel ou proxy empresarial pode ter uma opção própria para permitir WebSocket.',
  adminDiagSocketConnectRecheck:
    'Depois de alterar o proxy, recarregue a página e repita as verificações. Consulte a linha do socket ativo deste separador.',
  adminDiagSocketConnectProxyFallback:
    'Até lá, cada gravação usa um pedido HTTP e as alterações feitas noutros clientes chegam na próxima sincronização.',
  adminDiagSocketConnectProxyEvidence:
    'O transporte indicou proxy-failed. O socket foi recusado ou interrompido antes da autenticação.',
  adminDiagSocketConnectDetail:
    'Este separador continua a tentar ligar-se ao socket sem sucesso. A aplicação lê e grava por HTTP e o estado atual pode indicar que está a tentar ligar-se novamente. Atualizações em tempo real, colaboração e convites enviados por socket aguardam a próxima sincronização.',
  adminDiagSocketConnectFlappingDetail:
    'Foram registados vários ciclos recentes de falha e recuperação. A leitura refere-se aos últimos cinco minutos. Compare as causas e o tempo decorrido desde cada transição. Limites de tráfego e filas sobrecarregadas exigem verificações diferentes de cortes e tempos limite. As transições esperadas de cedência do canal ficam excluídas.',
  adminDiagSocketConnectProxyTitle: 'A ligação em tempo real é recusada, mas o HTTP funciona',
  adminDiagSocketConnectTitle: 'A ligação em tempo real não se estabelece',
  adminDiagSocketConnectFlappingTitle:
    'O canal do socket recorreu várias vezes ao transporte alternativo nos últimos cinco minutos',
  adminDiagFilesRemedyInitSummary:
    'A configuração estava presente, mas o transporte de ficheiros não pôde ser criado. O motivo está no registo do servidor deste arranque.',
  adminDiagFilesRemedyInitLog:
    'Consulte o registo do gateway do arranque que produziu este resultado. A falha de criação só é registada aí.',
  adminDiagFilesRemedyInitVariables:
    'Não volte a definir as três variáveis de ficheiros. A verificação avalia-as separadamente e indicou uma falha na criação do transporte.',
  adminDiagFilesRemedyInitRestart: 'Corrija a causa indicada no registo, reinicie e volte a consultar este painel.',
  adminDiagFilesRemedyInitEvidence:
    'A verificação indicou uma falha na criação do transporte. As três condições de presença da configuração foram cumpridas.',
  adminDiagFilesRemedyUnknownSummary:
    'A verificação indicou uma condição que esta versão não reconhece. Atualize o cliente para ver a explicação. A condição continua por resolver. O código e o conselho do servidor não aparecem aqui.',
  adminDiagFilesRemedyUnknownUpdate:
    'Atualize o cliente para consultar a explicação. A atualização não corrige a condição na instalação.',
  adminDiagFilesRemedyUnknownLog:
    'Entretanto, consulte o registo do gateway deste arranque. A condição e a orientação do servidor estão aí.',
  adminDiagFilesRemedyUnknownFallback:
    'Os anexos continuam a funcionar por HTTP. O transporte de ficheiros em tempo real fica indisponível.',
  adminDiagFilesRemedyUnknownEvidence:
    'A condição enviada pelo servidor é contada sem mostrar o seu código. Este ecrã e o relatório podem ser partilhados publicamente.',
  adminDiagSocketFlappingRemedySummary:
    'O canal recorreu ao transporte alternativo pelo menos três vezes e recuperou pelo menos duas nos últimos cinco minutos. Consulte as causas antes de alterar o proxy ou o servidor.',
  adminDiagSocketFlappingRemedyCounters:
    'Consulte os contadores por causa acima. Indicam se a outra extremidade fechou o socket, se o tempo limite foi excedido ou se o canal cedeu a ligação. Ceder a ligação a outro separador da mesma conta é esperado.',
  adminDiagSocketFlappingRemedyFlowControl:
    'Se o tráfego foi limitado ou a fila ficou sobrecarregada, verifique os limites do gateway na área de gestão de abusos. Estas recusas são de controlo de tráfego e não confirmam um bloqueio de IP ou uma falha do proxy.',
  adminDiagSocketFlappingRemedyProxy:
    'Se o socket fechar repetidamente ou exceder o tempo limite, compare os limites de inatividade e leitura do proxy TLS com as mensagens de manutenção da ligação.',
  adminDiagSocketFlappingRemedyGateway:
    'Verifique se o gateway está a reiniciar. Em Ambiente e configuração, o tempo de atividade volta ao início a cada reinício. Nessa altura, todos os sockets são desligados.',
  adminDiagSocketFlappingRemedyFallback:
    'Os utilizadores não devem ver erros. Cada gravação passa a usar um pedido HTTP enquanto o canal estiver indisponível. As salas de colaboração são recriadas e os convites retomam a partir do último ponto registado.',
  adminDiagSocketFlappingRemedyWindow:
    'Só contam as transições dos últimos cinco minutos. Os incidentes mais antigos continuam no histórico e nos contadores, mas não mantêm degradada uma sessão que já recuperou.',
  adminDiagSocketFlappingRemedyEvidence:
    'Uma leitura instantânea pode falhar este padrão, pois o canal funciona na maioria dos instantes. O histórico de transições mostra as interrupções.',
  adminDiagFilesRemedyUrlSummary:
    'Falta o URL interno do serviço de ficheiros. O gateway desativou o transporte em tempo real no arranque. Configure o URL e reinicie. Não é preciso reconstruir.',
  adminDiagFilesRemedyUrlSet:
    'Defina o URL interno que o gateway utiliza para contactar o serviço de ficheiros. Na instalação Compose incluída, o script de arranque define-o. Numa instalação separada, indique o endereço acessível a partir deste contentor.',
  adminDiagFilesRemedyUrlRestart:
    'Reinicie o contentor. O requisito é verificado uma vez, ao criar o canal. Os valores fornecidos depois do arranque não são lidos.',
  adminDiagFilesRemedyUrlFallback:
    'Os anexos continuam a funcionar. As transferências passam para pedidos HTTP normais enquanto o transporte em tempo real está indisponível.',
  adminDiagFilesRemedyUrlEvidence:
    'A verificação de arranque indicou que faltava o URL interno do serviço de ficheiros.',
  adminDiagFilesRemedyAuthSummary:
    'AUTH_JWT_SECRET não está utilizável e o transporte de ficheiros não consegue voltar a validar a sessão. Defina o mesmo valor no gateway e no servidor de autenticação e reinicie. Não é preciso reconstruir.',
  adminDiagFilesRemedyAuthSet:
    'Defina AUTH_JWT_SECRET com o valor utilizado pelo servidor de autenticação. Um segredo diferente falha da mesma forma que um segredo em falta. A verificação não distingue os dois casos.',
  adminDiagFilesRemedyAuthShare:
    'Use o mesmo valor em toda a instalação. Nas imagens incluídas, o script de arranque exporta a variável sem prefixo antes de iniciar o supervisord. Numa instalação separada, mantenha os valores iguais em todos os serviços.',
  adminDiagFilesRemedyAuthRestart:
    'Reinicie e volte a consultar este painel. Entretanto, os anexos continuam a funcionar por HTTP.',
  adminDiagFilesRemedyAuthEvidence:
    'A verificação indicou que a chave de assinatura de sessões não estava utilizável. O serviço de ficheiros volta a validar a sessão antes de cada transferência.',
  adminDiagFilesRemedyValetSummary:
    'VALET_TOKEN_SECRET não está utilizável e o transporte em tempo real não pode emitir tokens de carregamento ou descarregamento. Defina o mesmo valor no serviço de autenticação e no de ficheiros e reinicie.',
  adminDiagFilesRemedyValetSet:
    'Use o mesmo VALET_TOKEN_SECRET no serviço de autenticação que emite o token e no serviço de ficheiros que o aceita. Dois valores diferentes podem passar a verificação de presença e fazer falhar todas as transferências.',
  adminDiagFilesRemedyValetVerify:
    'Reinicie, envie um ficheiro e volte a abri-lo para confirmar que a transferência funciona. Esta linha só indica a verificação de arranque.',
  adminDiagFilesRemedyValetFallback:
    'Enquanto a condição persistir, os anexos continuam a funcionar por HTTP. O transporte em tempo real fica indisponível.',
  adminDiagFilesRemedyValetEvidence:
    'A verificação apontou o segredo dos tokens de transferência, que autoriza cada transferência.',
  adminDiagRealtimeHeading: 'Estado em tempo real',
  adminDiagRealtimeDescription:
    'O estado comunicado pelo gateway ajuda a identificar problemas de ligação e entrega. É informativo. Uma falha breve no Redis não deve provocar o reinício do contentor nem uma interrupção do serviço.',
  adminDiagRealtimeEmpty:
    'O servidor não comunicou o estado em tempo real. O processo pode não ter um gateway WebSocket associado ou a versão pode ser anterior a este diagnóstico. Consulte a verificação de arranque acima. A ausência do estado não permite concluir que há uma falha.',
  adminDiagRealtimeGateway: 'Gateway associado',
  adminDiagRealtimeQueue: 'Processamento da fila em tempo real',
  adminDiagRealtimeRelay: 'Retransmissão de colaboração',
  adminDiagRealtimeAdmission: 'O gateway aceitaria um cliente agora',
  adminDiagRealtimeDelivery: 'Notificações enviadas desde a associação',
  adminDiagRealtimeMissingNote:
    'O servidor não comunicou este campo. A leitura fica por determinar. Consulte a verificação de arranque e as operações negociadas, que não dependem deste estado.',
  adminDiagRealtimeGatewayUpNote:
    'Um gateway WebSocket está associado ao processo. Pode aceitar ligações por socket e emitir bilhetes.',
  adminDiagRealtimeGatewayDownNote:
    'O processo que respondeu não tem um gateway associado. Nenhum evento pode chegar por socket, independentemente da decisão de arranque.',
  adminDiagRealtimeQueueRunningNote: 'O consumidor da fila em tempo real está a processar eventos WebSocket.',
  adminDiagRealtimeQueueIdleNote:
    'O consumidor da fila está parado. É normal quando o envio usa apenas a ponte. Quando existe uma fila para WebSocket, os eventos dessa fila não estão a ser processados.',
  adminDiagRealtimeQueueTopologyNote:
    'Se não houver fila, um consumidor parado é normal. Se a fila estiver configurada, um consumidor parado deixa eventos por processar e o serviço fica degradado. Sem informação sobre a configuração da fila, não é possível determinar qual dos casos se aplica.',
  adminDiagRealtimeRelayUpNote:
    'O tráfego das salas é retransmitido entre réplicas, permitindo a colaboração entre clientes ligados a réplicas diferentes.',
  adminDiagRealtimeRelayDownNote:
    'A subscrição da retransmissão não foi estabelecida. Os clientes ligados à mesma réplica ainda conseguem colaborar, pelo que a falha pode passar despercebida com várias réplicas.',
  adminDiagRealtimeAdmissionUpNote: 'O gateway aceitaria agora um cliente em /sockets/sync.',
  adminDiagRealtimeAdmissionDownNote:
    'O gateway recusaria agora um cliente em /sockets/sync. Veja acima os motivos da recusa.',
  adminDiagRealtimeDeliveryObservedNote:
    'Conta notificações enviadas aos sockets locais desde a associação do gateway. O contador volta a zero a cada reinício. Se uma instalação ativa ficar sempre em zero, a entrega pode não estar a funcionar.',
  adminDiagRealtimeGatewayMissingNote:
    'O servidor não comunicou se há um gateway associado. A leitura fica por determinar. A ausência do campo não indica que o gateway esteja desligado.',
  adminDiagRealtimeDeliveryMissingNote:
    'O servidor não comunicou o contador, pelo que não é possível interpretar o resultado. O valor não corresponde a zero.',
  adminDiagRealtimeDeliveryCounterNote:
    'Um valor de zero é normal quando a conta está inativa, o gateway acabou de reiniciar ou o único socket ativo está noutro separador. Se o contador continuar em zero enquanto dois dispositivos guardam alterações, investigue a entrega.',
  adminDiagRealtimeRunning: 'Em execução',
  adminDiagRealtimeIdle: 'Parado',
  adminDiagRealtimeNoQueue: 'Não aplicável (sem fila configurada)',
  adminDiagRealtimeHealthy: 'Operacional',
  adminDiagRealtimeUnhealthy: 'Com falha',
  adminDiagRealtimeUp: 'Disponível',
  adminDiagRealtimeDown: 'Indisponível',
  adminDiagPushBridgeSummary:
    'O processo precisa de Redis para enviar notificações, mas não consegue estabelecer ligação. Indique uma instância Redis acessível ou use o envio no próprio processo. Basta reiniciar, sem reconstruir.',
  adminDiagPushBridgeSetRedis:
    'Defina REDIS_URL com uma instância Redis acessível deste contentor. Confirme que CACHE_TYPE não seleciona a cache em memória, pois isso impede a ligação. Consulte as linhas de estado partilhado em Ambiente e configuração.',
  adminDiagPushBridgeSingleContainer:
    'Um único contentor pode funcionar corretamente sem Redis. Nesse caso, indica que envia notificações no próprio processo. O estado “none” indica que o envio dependia de Redis e não ficou disponível.',
  adminDiagPushBridgeUpgrade:
    'Se a configuração estiver correta, a versão do servidor pode ser anterior ao envio no próprio processo. Atualize o servidor.',
  adminDiagPushBridgeVerifyDelivery:
    'Reinicie, guarde uma alteração num dispositivo e confirme que chega ao outro. A linha indica o mecanismo de envio. O teste confirma a entrega.',
  adminDiagPushBridgeEvidenceNone:
    'O gateway aceita clientes, mas indica “none” para o envio de notificações. O mecanismo que dependia de Redis não ficou disponível.',
  adminDiagPushBridgeEvidenceDelay:
    'Os clientes mantêm a ligação e sincronizam ao seu ritmo. As alterações demoram a aparecer, normalmente sem erro visível.',
  adminDiagPushBridgeLabel: 'Envio de notificações',
  adminDiagPushBridgeMissingNote:
    'O servidor não comunicou o mecanismo de envio. O estado fica por determinar. “none” só é apresentado quando o servidor o comunica.',
  adminDiagPushBridgeUnboundNote:
    'As alterações guardadas num dispositivo só chegam ao outro quando este sincroniza. Pode faltar uma instância Redis acessível ou o servidor pode ser anterior ao envio no próprio processo. Um único contentor com envio no próprio processo está a funcionar normalmente.',
  adminDiagPushBridgeUnknownReadinessNote:
    'O mecanismo de envio está ligado, mas o servidor não comunicou se está pronto. Esta leitura fica por determinar.',
  adminDiagPushBridgeReconnectNote:
    'O mecanismo de envio está ligado, mas o cliente ainda não está pronto. Deve recuperar automaticamente após a nova ligação.',
  adminDiagPushBridgeLocalNote:
    'Este processo envia notificações diretamente aos sockets que controla, sem precisar de Redis. Uma segunda réplica precisaria de Redis para chegar aos sockets do outro processo.',
  adminDiagPushBridgeRedisNote:
    'O subscritor está ligado. As alterações guardadas noutro processo, incluindo noutra réplica, são entregues aos sockets ativos.',
  adminDiagPushBridgeReadyValue: '{{bridge}} (pronto)',
  adminDiagPushBridgeWaitingValue: '{{bridge}} (indisponível)',
  adminDiagPushBridgeUnknownReadinessValue: '{{bridge}} (disponibilidade não comunicada)',
  adminDiagPushBridgeNoneValue: 'Nenhum',
  adminDiagClientRemedyGeneric:
    'Estas operações precisam de uma atualização do cliente. Nenhuma definição do servidor as ativa.',
  adminDiagClientRemedyCountedAbove:
    'As operações contadas na linha acima precisam de uma atualização do cliente. Nenhuma definição do servidor as ativa.',
  adminDiagClientRemedyNamed:
    'Para utilizar {{operations}}, atualize o cliente. Nenhuma definição do servidor ativa estas operações.',
  adminDiagClientRemedyOne: 'O cliente não reconhece {{count}} operação. Nenhuma definição do servidor a ativa.',
  adminDiagClientRemedyMany: 'O cliente não reconhece {{count}} operações. Nenhuma definição do servidor as ativa.',
  adminDiagClientRemedyMixedOne:
    'O cliente não consegue utilizar {{operations}} e não reconhece {{count}} outra operação. Nenhuma definição do servidor as ativa.',
  adminDiagClientRemedyMixedMany:
    'O cliente não consegue utilizar {{operations}} e não reconhece {{count}} outras operações. Nenhuma definição do servidor as ativa.',
  adminDiagClientRemedyUpdate: 'Atualize o cliente. Alterar o servidor não resolve este problema.',
  adminDiagClientRemedyMismatch:
    'O servidor anuncia a operação, mas o cliente não a implementa. Só uma nova versão do cliente pode resolver a diferença.',
  adminDiagClientRemedyKnownSet:
    'As operações desconhecidas são contadas sem mostrar os nomes que o servidor enviou, pois este ecrã pode ser partilhado publicamente. Esta versão declara {{operations}}. As operações em falta estão fora dessa lista.',
  adminDiagClientRemedyUnconsumed:
    'O cliente aceita a operação na negociação, mas não consegue processá-la. O tráfego continua a usar HTTP mesmo quando o socket parece funcionar. É preciso atualizar o cliente.',
  adminDiagClientRemedyUnconsumedUpdate:
    'Atualize o cliente. A operação é negociada, mas acaba por ser descartada pelo cliente. Alterar o servidor não muda o resultado.',
  adminDiagClientRemedyUnconsumedHandshake:
    'A negociação bem-sucedida confirma apenas que a operação foi acordada. Neste caso, a operação aparece na lista negociada sem transportar tráfego.',
  adminDiagClientRemedyUnconsumedFallback:
    'O tráfego passa automaticamente para HTTP. É mais lento, mas funciona sem erros visíveis para o utilizador.',
  adminDiagClientRemedyUnconsumedEvidence:
    'A operação foi negociada, mas esta versão não tem um componente que a processe. Só uma atualização do cliente resolve a diferença.',
  adminDiagStartupRemedyUnknownOne:
    'A verificação de arranque indica {{count}} condição por cumprir que esta versão não conhece. Atualizar o cliente permite consultar a explicação. A condição continua por resolver e esta versão não sabe que definição a corrige.',
  adminDiagStartupRemedyUnknownMany:
    'A verificação de arranque indica {{count}} condições por cumprir que esta versão não conhece. Atualizar o cliente permite consultar as explicações. As condições continuam por resolver e esta versão não sabe que definições as corrigem.',
  adminDiagStartupRemedyUpdate:
    'Atualize o cliente. Uma versão mais recente reconhece a condição e apresenta instruções adequadas à instalação.',
  adminDiagStartupRemedyReadLog:
    'Até lá, consulte o registo de arranque do servidor para identificar a condição. O nome não aparece neste ecrã.',
  adminDiagStartupRemedyKnownCodes:
    'Esta versão reconhece {{codes}}. Só uma atualização do cliente pode acrescentar as condições introduzidas por um servidor mais recente.',
  adminDiagStartupRemedyPublicReport:
    'O diagnóstico conta a condição e omite o código e o conselho enviados pelo servidor, pois o relatório pode ser partilhado publicamente. O filtro anterior deixava passar valores sem o formato de endereço.',
  adminDiagStartupRemedyUnstamped:
    'A imagem em execução foi criada sem uma revisão. É preciso reconstruí-la. Definir a variável no contentor em execução não resolve o problema.',
  adminDiagStartupRemedyRebuild:
    'Reconstrua e reinicie com a revisão disponível para todo o comando: SRN_DEPLOY_REVISION=$(git rev-parse HEAD) docker compose up -d --build. Indique exatamente 40 caracteres hexadecimais em minúsculas. A compilação apresenta um erro explícito se o valor for inválido.',
  adminDiagStartupRemedyComposeEnvironment:
    'Defina a variável para o comando completo ou no ficheiro .env. O Compose passa-a à compilação e ao serviço. Usar só --build-arg grava a revisão na imagem, mas deixa o contentor sem valor para comparação e impede a publicação da identidade.',
  adminDiagStartupRemedyBuildContext:
    'O contexto de compilação exclui .git. Tem de indicar a revisão porque a compilação não consegue determiná-la.',
  adminDiagStartupRemedyRunningContainer:
    'Definir SRN_DEPLOY_REVISION no contentor em execução não grava a revisão na imagem. A identidade só é publicada quando o valor em execução coincide com o marcador da imagem.',
  adminDiagStartupRemedyUnstampedMarker:
    'O marcador apresenta “unstamped”, o valor registado quando se compila sem fornecer a revisão.',
  adminDiagStartupRemedyMatchingRevision:
    'A identidade só é publicada quando o marcador incorporado e a variável em execução têm o mesmo valor.',
  adminDiagBootEvidenceUnknownOne:
    'A verificação de arranque indica {{count}} condição por cumprir que este cliente não reconhece',
  adminDiagBootEvidenceUnknownMany:
    'A verificação de arranque indica {{count}} condições por cumprir que este cliente não reconhece',
  adminDiagBootEvidenceLaneTitle: 'Um requisito do canal do socket não foi cumprido',
  adminDiagBootEvidenceSyncTitle: 'Um requisito da sincronização de notas não foi cumprido',
  adminDiagBootEvidenceUnknownDetail:
    'O servidor comunicou uma condição que este cliente não conhece. O diagnóstico conta-a sem reproduzir o código ou o texto do servidor. Atualize o cliente para obter a explicação ou consulte o registo de arranque do servidor. Condições conhecidas por esta versão: {{codes}}.',
  adminDiagBootEvidenceLaneDetail:
    'Quando falta um requisito do canal, nenhum bilhete pode ser utilizado e não há negociação. A sincronização, colaboração, RPC da API, convites e ficheiros passam por HTTP. A correção abaixo tem em conta a topologia desta instalação.',
  adminDiagBootEvidenceSyncDetail:
    'Só SYNC_ITEMS fica indisponível. O socket continua a transportar colaboração, chamadas RPC da API, eventos de convites e ficheiros. As notas sincronizam por HTTP.',
  adminDiagBootEvidenceUnknownObserved:
    'que a verificação de arranque comunicou um código de condição desconhecido desta versão',
  adminDiagBootEvidenceUnknownClaim: 'que parte do canal do socket a condição fecha',
  adminDiagBootEvidenceBuiltObserved: 'que a verificação de arranque decidiu criar o canal do socket',
  adminDiagBootEvidenceBuiltClaim: 'que o canal está a aceitar um cliente neste momento',
  adminDiagBootEvidenceAttachObserved: 'que o componente de arranque registou a associação do gateway',
  adminDiagBootEvidenceAttachClaim: 'que o gateway continua a servir sockets neste momento',
  adminDiagBootEvidenceUnmetObserved: 'que a verificação de arranque não enumerou condições por cumprir',
  adminDiagBootEvidenceUnmetClaim: 'que todas as operações do socket estão realmente disponíveis',
  adminDiagSocketBootRecorded: 'Verificação de arranque registada',
  adminDiagSocketBootRecordedNote:
    'Indica se o gateway registou a sua decisão de arranque. Sem esse registo, as outras leituras desta secção ficam por determinar. Isto pode ocorrer durante o arranque ou em versões sem registo da decisão.',
  adminDiagSocketBootBuilt: 'Canal do socket criado no arranque',
  adminDiagSocketBootBuiltNote:
    'A decisão é tomada uma vez no arranque. Criar o canal é necessário para aceitar clientes, mas só uma ligação medida no próprio socket confirma que funciona. Se o canal não foi criado, não pode aceitar clientes.',
  adminDiagSocketBootAttached: 'Gateway associado a este processo',
  adminDiagSocketBootAttachedNote:
    'A decisão de arranque e o resultado da associação são registados por componentes diferentes. Podem divergir. Só o resultado confirma que o gateway se associou ao processo.',
  adminDiagSocketBootTickets: 'Emissão de bilhetes neste momento',
  adminDiagSocketBootTicketsNote:
    'O gateway indica se emitiria um bilhete agora, no momento da recolha dos diagnósticos. Uma recusa fecha o canal para todos os clientes. Veja os motivos abaixo.',
  adminDiagSocketBootUnmet: 'Condições de arranque por cumprir',
  adminDiagSocketBootUnmetNote:
    'Conta as condições registadas como não cumpridas. Um total de zero não confirma que o canal funciona. A porta de comandos duráveis pode estar ligada e falhar a verificação de disponibilidade sem deixar nenhuma condição por cumprir.',
  adminDiagSocketBootUnknown: 'Condições por cumprir que esta versão não reconhece',
  adminDiagSocketBootUnknownNote:
    'Conta os códigos de condição que este cliente não reconhece. Os valores enviados pelo servidor ficam omitidos porque o relatório pode ser partilhado. Atualize o cliente para ver as explicações ou consulte o registo de arranque do servidor.',
  adminDiagSocketBootNoGatewayTitle: 'O canal foi criado, mas a associação do gateway não foi registada',
  adminDiagSocketBootNoGatewayDetail:
    'Nas versões atuais, o processo recusou associar o gateway depois da verificação de arranque. Um WEBSOCKET_REDIS_NAMESPACE inválido pode impedir o envio de eventos para evitar publicá-los nos canais de outra instalação. Ainda podem ser emitidos bilhetes sem que os eventos sejam entregues. Versões antigas podem simplesmente não registar o resultado.',
  adminDiagSocketBootHeading: 'Canal do socket e verificação de arranque',
  adminDiagSocketBootDescription:
    'O gateway verifica no arranque o segredo dos bilhetes, o estado Redis partilhado e WEBSOCKET_SYNC_ENABLED. Qualquer falha nesses três requisitos fecha todo o canal. Se falhar apenas o serviço durável gRPC, SYNC_ITEMS fica indisponível e as notas sincronizam por HTTP. A colaboração, RPC da API, eventos de convites e ficheiros continuam no socket.',
  adminDiagSocketBootStateBuilt: 'Criado',
  adminDiagSocketBootStateNotBuilt: 'Por criar',
  adminDiagSocketBootStateAttached: 'Associado',
  adminDiagSocketBootStateNotAttached: 'Por associar',
  adminDiagSocketBootStateIssuing: 'A emitir',
  adminDiagSocketBootStateRefusing: 'A recusar',
  adminDiagGrpcSetupSummary:
    'Como SERVICE_PROXY_TYPE não está definido como “grpc”, o gateway não cria um proxy gRPC nem lê SYNCING_SERVER_GRPC_URL. Altere o tipo de proxy e reinicie. Não é preciso reconstruir.',
  adminDiagGrpcSetupSetMode:
    'Defina SERVICE_PROXY_TYPE=grpc para ativar o modo gRPC. As restantes variáveis de gRPC só são lidas nesse modo.',
  adminDiagGrpcSetupKeepSyncUrl:
    'Mantenha SYNCING_SERVER_GRPC_URL como está. A variável já está definida, mas está a ser ignorada.',
  adminDiagGrpcSetupSetSyncUrl:
    'Defina SYNCING_SERVER_GRPC_URL com o endereço do serviço gRPC de sincronização que o gateway consegue alcançar.',
  adminDiagGrpcSetupKeepAuthUrl:
    'Mantenha AUTH_SERVER_GRPC_URL, que já está definido. O modo gRPC lê a variável sem valor predefinido. Sem ela, o gateway não arranca.',
  adminDiagGrpcSetupSetAuthUrl:
    'Defina também AUTH_SERVER_GRPC_URL. O modo gRPC lê a variável sem valor predefinido. Ativar SERVICE_PROXY_TYPE=grpc sem esta variável impede o arranque do gateway.',
  adminDiagGrpcSetupCheckSecret:
    'Confirme que SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET tem pelo menos 32 bytes e o mesmo valor no servidor de sincronização. Um valor mais curto é tratado como ausente. O adaptador durável não fica pronto e o canal permanece fechado, mesmo com o proxy ligado.',
  adminDiagGrpcSetupSetSecret:
    'Defina SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET com o mesmo valor, de pelo menos 32 bytes, no gateway e no servidor de sincronização. Um valor mais curto é tratado como ausente. O adaptador durável não fica pronto e o canal permanece fechado, mesmo com o proxy ligado.',
  adminDiagGrpcSetupCompose:
    'Na instalação Compose incluída, defina SERVICE_PROXY_TYPE=grpc no ficheiro .env. O Compose passa-o como API_GATEWAY_SERVICE_PROXY_TYPE. O script de arranque já exporta API_GATEWAY_SYNCING_SERVER_GRPC_URL e API_GATEWAY_AUTH_SERVER_GRPC_URL e recria o dotenv do gateway em cada arranque. Execute docker compose up -d para aplicar a alteração sem reconstruir a imagem.',
  adminDiagGrpcSetupModeHttp:
    'Esta instalação define SERVICE_PROXY_TYPE como “http”, o que fixa a utilização dos proxies HTTP. SYNC_ITEMS permanece indisponível enquanto mantiver esse valor.',
  adminDiagGrpcSetupModeAuto:
    'SERVICE_PROXY_TYPE está definido como “auto” e o contentor escolheu os proxies HTTP. Só escolhe gRPC se ambos os serviços estiverem juntos, o segredo dos comandos duráveis for válido e ambos os serviços gRPC responderem. Confira a decisão nesta página antes de a substituir. Forçar “grpc” elimina o recurso a HTTP.',
  adminDiagGrpcSetupModeOther: 'SERVICE_PROXY_TYPE não está definido como “grpc” nesta instalação.',
  adminDiagGrpcSetupBoundProxy: 'O proxy de serviço associado é “{{proxy}}”.',
  adminDiagGrpcSetupProxyUnknown: 'O tipo de proxy de serviço associado é desconhecido.',
  adminDiagGrpcSetupProxyUnrecognised: 'O tipo de proxy de serviço associado não é reconhecido.',
  adminDiagGrpcSetupSyncUrlPresent:
    'SYNCING_SERVER_GRPC_URL já está definido. A recomendação genérica de configurar SYNCING_SERVER_GRPC_URL não resolveria o problema.',
  adminDiagGrpcSetupSyncUrlMissing: 'SYNCING_SERVER_GRPC_URL não está definido.',
  adminDiagGrpcRemedyHomeSummary:
    'Este requisito não se aplica a uma instalação com um único contentor (home-server). O serviço durável é chamado no próprio processo e não precisa de um proxy gRPC. Não defina SYNCING_SERVER_GRPC_URL, pois a variável não é lida neste modo.',
  adminDiagGrpcRemedyHomeProxy:
    'Em MODE=home-server, com um único contentor, o gateway usa o proxy que chama os serviços diretamente no mesmo processo.',
  adminDiagGrpcRemedyHomeBranch:
    'O proxy de sincronização por gRPC é criado pelo outro ramo desta verificação, que fica inativo neste modo.',
  adminDiagGrpcRemedyHomeUrlIgnored: 'SYNCING_SERVER_GRPC_URL já está definido nesta instalação, mas é ignorado.',
  adminDiagGrpcRemedyHomeUrlMissing: 'SYNCING_SERVER_GRPC_URL não está definido. Defini-lo não teria efeito.',
  adminDiagGrpcRemedyHomeBoot:
    'O arranque incluído no modo home-server dá este requisito como cumprido, pois o serviço durável funciona no próprio processo. Se o requisito aparecer por cumprir, foi o ficheiro de arranque do api-gateway autónomo que registou o resultado.',
  adminDiagGrpcRemedyConsequence:
    'Só SYNC_ITEMS fica indisponível. O socket continua a transportar colaboração, chamadas RPC da API, eventos de convites e ficheiros. A sincronização de notas passa automaticamente para HTTP.',
  adminDiagGrpcRemedyWaitingSummary:
    'SERVICE_PROXY_TYPE está definido como “grpc”, pelo que o proxy já devia estar ligado. A verificação de arranque não registou essa ligação. Confirme a causa antes de alterar a configuração.',
  adminDiagGrpcRemedyWaitingReachable:
    'Como SERVICE_PROXY_TYPE está definido como “grpc”, o código que cria o proxy pode ser executado.',
  adminDiagGrpcRemedyWaitingLog:
    'A verificação pode ter ocorrido antes da ligação do proxy ou o contentor pode ainda estar a arrancar. Atualize esta página. Se o problema persistir, consulte o registo do gateway para ver a falha na criação do proxy.',
  adminDiagRedisBindingRemedyMemorySummary:
    'CACHE_TYPE está definido como “memory”, o que impede por completo a ligação ao Redis. Nesse modo, REDIS_URL não é lido. Basta reiniciar, sem reconstruir.',
  adminDiagRedisBindingRemedySetCache: 'Remova CACHE_TYPE ou defina CACHE_TYPE=redis.',
  adminDiagRedisBindingRemedyKeepUrl: 'Mantenha REDIS_URL como está. Já está definido e, de momento, não é lido.',
  adminDiagRedisBindingRemedyRequiredUrl:
    'Defina REDIS_URL. Quando CACHE_TYPE deixar de selecionar a cache em memória, a variável será lida sem valor predefinido. Sem ela, o gateway não arranca.',
  adminDiagRedisBindingRemedyMemoryObserved:
    'Foi detetado CACHE_TYPE=memory. O cliente Redis só se liga com outro valor.',
  adminDiagRedisBindingRemedyUrlUnread: 'REDIS_URL está definido, mas não é lido.',
  adminDiagRedisBindingRemedyUrlMissing: 'REDIS_URL não está definido.',
  adminDiagRedisBindingRemedyMemoryCannotShare:
    'A sincronização em tempo real precisa de partilhar entre réplicas o estado dos bilhetes, das concessões e dos limites de sockets. Uma cache no próprio processo não permite essa partilha.',
  adminDiagRedisBindingRemedySetUrlSummary: 'Defina REDIS_URL. Basta reiniciar, sem reconstruir.',
  adminDiagRedisBindingRemedyClusterUrl:
    'Defina REDIS_URL para indicar o Redis que este gateway deve usar. Uma lista separada por vírgulas seleciona o modo de cluster.',
  adminDiagRedisBindingRemedyHostIgnored:
    'REDIS_HOST está definido, mas neste modo o gateway só usa REDIS_URL para se ligar ao Redis. REDIS_HOST por si só não cumpre o requisito.',
  adminDiagRedisBindingRemedyHostInsteadOfUrl:
    'REDIS_HOST está definido e REDIS_URL não. Esta configuração é a causa mais comum deste requisito por cumprir.',
  adminDiagRedisBindingRemedyUrlMissingAtBoot: 'REDIS_URL não estava presente quando o contentor foi configurado.',
  adminDiagRedisBindingRemedySharedState:
    'A sincronização em tempo real precisa de partilhar entre réplicas o estado dos bilhetes, das concessões e dos limites de sockets.',
  adminDiagRedisBindingRemedyHomeSummary:
    'Um único contentor mantém o estado em tempo real no próprio processo que gere os sockets e dispensa o Redis. Se este requisito aparecer, a versão do servidor pode ser antiga ou o arranque pode não ter registado nenhum modo em tempo real. Atualize a imagem ou, como solução temporária, defina REDIS_HOST e REDIS_PORT se a porta for diferente de 6379. Basta reiniciar, sem reconstruir.',
  adminDiagRedisBindingRemedyHomeUpgrade:
    'Atualize para uma versão do servidor que execute o serviço em tempo real no próprio processo. O estado da ligação em tempo real passa a indicar “in-process” e este requisito deixa de aparecer.',
  adminDiagRedisBindingRemedyHomeHostSet:
    'Numa versão antiga, REDIS_HOST está definido, mas não foi detetado no arranque. Confirme que o valor chegou ao processo e reinicie.',
  adminDiagRedisBindingRemedyHomeSetHost:
    'Numa versão antiga, defina REDIS_HOST para o Redis que esta instalação deve usar. Defina também REDIS_PORT se a porta for diferente de 6379.',
  adminDiagRedisBindingRemedyHomeState:
    'Em MODE=home-server, um único processo detém todos os sockets e o estado dos bilhetes, das concessões, dos limites de sockets e das salas. O Redis permite partilhar esse estado entre várias réplicas do gateway.',
  adminDiagRedisBindingRemedyHomeCache:
    'Em home-server, o contentor do gateway usa sempre CACHE_TYPE=memory. Esta cache é independente do estado partilhado da ligação em tempo real. Mudar CACHE_TYPE não resolve este requisito.',
  adminDiagRemedyWithoutTopologyToken:
    'Defina WEB_SOCKET_CONNECTION_TOKEN_SECRET com um valor aleatório forte. Use o mesmo valor em todas as réplicas do gateway que partilham o estado dos bilhetes e reinicie. O gateway recusa-se a assinar bilhetes do socket com uma chave vazia.',
  adminDiagRemedyWithoutTopologyDisabled:
    'A configuração desativa a sincronização em tempo real. Remova WEBSOCKET_SYNC_ENABLED ou defina-o como “true” e reinicie. Só o valor exato “false” desativa o canal.',
  adminDiagRemedyWithoutTopologyRedis:
    'Configure o Redis partilhado de que o canal em tempo real precisa. Numa instalação com vários contentores, defina REDIS_URL e confirme que CACHE_TYPE não seleciona a cache em memória, pois isso impede a ligação ao Redis. Num único contentor, o canal funciona no mesmo processo e dispensa o Redis.',
  adminDiagRemedyWithoutTopologyGrpc:
    'A correção depende do tipo de instalação, que esta versão do servidor não comunicou. Num único contentor, este requisito não se aplica, pois o serviço durável é chamado no mesmo processo. Com vários contentores, ajuste SERVICE_PROXY_TYPE. O gateway só lê o URL quando usa gRPC. Configurar apenas SYNCING_SERVER_GRPC_URL não basta.',
  adminDiagRemedyWithoutTopologyNamespace:
    'Corrija WEBSOCKET_REDIS_NAMESPACE. Use 1 a 64 caracteres, entre letras minúsculas, algarismos, dois pontos, barras baixas e hífenes, sem dois pontos no início ou no fim. Também pode remover a variável para repor a predefinição. Use o mesmo valor em todos os processos da instalação e reinicie.',
  adminDiagRemedyWithoutTopologyEvidence:
    'Esta versão do servidor não comunicou a topologia da instalação. Estas instruções baseiam-se apenas no requisito em falta. Confirme se se aplicam à sua instalação antes de as seguir.',
  adminDiagRemedyWithoutTopologyPublicReport:
    'O servidor envia uma explicação para este requisito. Como este ecrã e o relatório podem ser partilhados publicamente, apresentamos a explicação da aplicação para o requisito reconhecido.',
  adminDiagRedisNamespaceRemedySummary:
    'O gateway recusou o valor de WEBSOCKET_REDIS_NAMESPACE e não se associou. Corrija ou remova a variável e reinicie o contentor. Não é preciso reconstruir.',
  adminDiagRedisNamespaceRemedyFormat:
    'Defina WEBSOCKET_REDIS_NAMESPACE com 1 a 64 caracteres, usando letras minúsculas, algarismos, dois pontos, barras baixas ou hífenes. O valor não pode começar nem terminar com dois pontos. Também pode remover a variável para repor o comportamento predefinido e manter os nomes atuais dos canais e das chaves.',
  adminDiagRedisNamespaceRemedyDedicated:
    'Pode remover a variável em segurança se esta instalação tiver uma instância Redis dedicada. O espaço de nomes impede que duas instalações que partilham a mesma instância Redis leiam os canais uma da outra.',
  adminDiagRedisNamespaceRemedyMatch:
    'Use o mesmo valor em todos os processos da instalação. Se o gateway e o servidor principal usarem valores diferentes, irão publicar e subscrever em canais diferentes. Nenhum recebe os eventos do outro e nenhum apresenta um erro.',
  adminDiagRedisNamespaceRemedyIsolation:
    'O processo recusou associar o gateway porque, com os nomes sem espaço de nomes, os eventos desta instalação seriam publicados nos canais de outra instalação.',
  adminDiagRedisNamespaceRemedyBoot:
    'O canal pode aparecer como configurado sem entregar eventos. As quatro condições de arranque foram cumpridas, mas o processo recusou a associação depois dessa verificação.',
  adminDiagConnectionTokenRemedySummary:
    'Defina WEB_SOCKET_CONNECTION_TOKEN_SECRET com um valor aleatório forte. Basta reiniciar, sem reconstruir.',
  adminDiagConnectionTokenRemedySetSecret:
    'Defina WEB_SOCKET_CONNECTION_TOKEN_SECRET com um valor aleatório forte. O gateway recusa-se a assinar bilhetes do socket com uma chave vazia.',
  adminDiagConnectionTokenRemedyMatchReplicas:
    'Use o mesmo valor em todas as réplicas do gateway que partilham o estado dos bilhetes. Caso contrário, um bilhete emitido por uma réplica não será validado por outra.',
  adminDiagConnectionTokenRemedyPresentAfterBoot:
    'A variável está agora definida, mas não estava presente quando o contentor foi configurado. O valor chegou após o arranque e será aplicado ao reiniciar.',
  adminDiagConnectionTokenRemedyMissing: 'A variável não está definida.',
  adminDiagTicketRemedyOrigins:
    'Nenhuma origem é permitida. A negociação é recusada antes de começar. Basta reiniciar o contentor.',
  adminDiagTicketRemedyOriginsStep1:
    'Defina WEBSOCKET_SYNC_ALLOWED_ORIGINS com as origens exatas dos clientes, ou defina PUBLIC_URL para autorizar a mesma origem.',
  adminDiagTicketRemedyOriginsStep2: 'Uma origem insegura na lista explícita impede o arranque.',
  adminDiagTicketRemedyOriginsStep3: 'Reinicie o contentor e volte a executar as verificações desta página.',
  adminDiagTicketRemedyOriginsReason1:
    'WEBSOCKET_SYNC_ALLOWED_ORIGINS está definido, mas não produziu origens utilizáveis.',
  adminDiagTicketRemedyOriginsReason2: 'WEBSOCKET_SYNC_ALLOWED_ORIGINS não está definido.',
  adminDiagTicketRemedyOriginsReason3:
    'PUBLIC_URL está definido. Um URL inválido ou sem endereço de rede produz uma lista de origens vazia.',
  adminDiagTicketRemedyOriginsReason4: 'PUBLIC_URL não está definido e não foi possível deduzir uma origem.',
  adminDiagTicketRemedyOriginsReason5:
    'A topologia da instalação é desconhecida. Os passos apresentados são genéricos.',
  adminDiagTicketRemedyRedis: 'O Redis está configurado, mas não responde. Verifique a infraestrutura do Redis.',
  adminDiagTicketRemedyRedisStep1:
    'Confirme que o Redis está em funcionamento e que o contentor do gateway lhe consegue aceder.',
  adminDiagTicketRemedyRedisStep2:
    'O gateway repete as tentativas automaticamente com um intervalo limitado. Quando o Redis responder, a ligação recupera sem reinício.',
  adminDiagTicketRemedyRedisReason1:
    'A validação de arranque confirma a configuração do Redis. O armazenamento não está a responder.',
  adminDiagTicketRemedyAuth:
    'O adaptador de revalidação da sessão não está pronto. Neste gateway, AUTH_JWT_SECRET está vazio. Basta reiniciar após corrigir a configuração.',
  adminDiagTicketRemedyAuthStep1:
    'Defina AUTH_JWT_SECRET com o mesmo valor no gateway e no servidor de autenticação. A assinatura e a validação do token usam a mesma chave.',
  adminDiagTicketRemedyAuthStep2:
    'Cada comando revalida a sessão com esta chave. O serviço de sincronização durável e os bilhetes do socket usam chaves próprias.',
  adminDiagTicketRemedyAuthReason1:
    'AUTH_JWT_SECRET está definido, mas o adaptador não está pronto. Confirme que o valor chegou ao processo e não contém apenas espaços.',
  adminDiagTicketRemedyAuthReason2: 'AUTH_JWT_SECRET não está definido nesta instalação.',
  adminDiagTicketRemedyAuthReason3: 'Esta condição fecha todo o canal. Um proxy gRPC sem ligação só impede SYNC_ITEMS.',
  adminDiagTicketRemedyInvites:
    'O armazenamento de eventos de convite não responde. Só INVITE_EVENTS fica indisponível. O socket mantém as outras operações.',
  adminDiagTicketRemedyInvitesStep2:
    'A entrega recupera automaticamente quando o Redis responder. Um reinício interromperia os sockets ativos.',
  adminDiagTicketRemedyInvitesStep3: 'Entretanto, os convites são consultados por HTTP.',
  adminDiagTicketRemedyInvitesReason1: 'O Redis está configurado. O armazenamento de convites não responde.',
  adminDiagTicketRemedyInvitesReason2: 'Uma interrupção breve no Redis só afeta os convites neste canal.',
  adminDiagTicketRemedyBackend:
    'O serviço durável de sincronização está configurado, mas está inacessível. Verifique a ligação ao serviço.',
  adminDiagTicketRemedyBackendStep1:
    'Confirme que o servidor de sincronização está em execução e que o gateway consegue aceder à sua porta gRPC.',
  adminDiagTicketRemedyBackendStep2:
    'Defina o mesmo SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET no gateway e no servidor de sincronização, com pelo menos 32 bytes. A verificação de prontidão pode falhar mesmo com a ligação aberta.',
  adminDiagTicketRemedyBackendReason1: 'O proxy está associado. A verificação de prontidão é que falhou.',
  adminDiagTicketRemedyStoppingReason1: 'A emissão de bilhetes recupera quando o processo terminar o reinício.',
  adminDiagTicketRemedyBoot: 'O canal não foi criado no arranque. Consulte os requisitos por cumprir.',
  adminDiagTicketRemedyBootStep1:
    'Resolva os requisitos na secção de arranque. A recusa é uma consequência desses requisitos.',
  adminDiagTicketRemedyBootReason1: 'A recusa atual corresponde a requisitos de arranque por cumprir.',
  adminDiagTicketRemedySwitch:
    'A sincronização em tempo real foi desativada na configuração. Altere a opção e reinicie o contentor.',
  adminDiagTicketRemedySwitchStep:
    'Remova WEBSOCKET_SYNC_ENABLED ou defina exatamente «true». Só «false» desativa o canal. Outros valores impedem o arranque.',
  adminDiagTicketRemedySwitchReason:
    'WEBSOCKET_SYNC_ENABLED está definido como «false». A configuração desativa o canal explicitamente.',
  adminDiagTicketRemedySwitchChanged:
    'WEBSOCKET_SYNC_ENABLED tem agora o valor «{{setting}}». É diferente do observado no arranque. Reinicie para aplicar o valor atual.',
  adminDiagSocketDescCount: 'Capacidades anunciadas',
  adminDiagSocketDescCountNote:
    'O cliente consulta esta lista antes de abrir um socket. Se estiver vazia, não tenta a ligação e indica capability-unavailable. Uma lista com entradas permite tentar a ligação.',
  adminDiagSocketDescId: 'Identificador da capacidade do socket',
  adminDiagSocketDescIdNote:
    'Identificador procurado pelo cliente. Só são apresentados os valores conhecidos por esta versão.',
  adminDiagSocketDescVersion: 'Versão do protocolo anunciada',
  adminDiagSocketDescVersionNote:
    'Uma diferença face à versão comunicada pelo servidor pode indicar que o gateway e o gateway da API usam versões diferentes.',
  adminDiagSocketDescEndpoint: 'Endpoint do socket anunciado',
  adminDiagSocketDescEndpointNote:
    'Caminho fixo do gateway. Só é apresentado se corresponder a um caminho conhecido nesta versão.',
  adminDiagSocketDescriptorHeading: 'Capacidade do socket anunciada',
  adminDiagSocketDescriptorDescription:
    'O cliente lê este descritor antes de tentar abrir um socket. Mostra se recebeu a informação necessária para iniciar a ligação.',
  adminDiagSocketDescriptorObserved: 'o anúncio de pelo menos uma capacidade pelo gateway',
  adminDiagSocketDescriptorClaim: 'a abertura e autenticação de um socket pelo cliente',
  adminDiagSocketRefusalCount: 'Motivos de recusa de bilhetes comunicados',
  adminDiagSocketRefusalCountNote:
    'Número de motivos comunicados no momento da recolha. O resultado da emissão de bilhetes é apresentado acima.',
  adminDiagSocketRefusalHeading: 'Recusas atuais',
  adminDiagSocketRefusalDescription1:
    'O canal não arrancou. Os requisitos de arranque acima explicam por que não são emitidos bilhetes.',
  adminDiagSocketRefusalDescription2:
    'O canal arrancou. Cada recusa de bilhete apresentada aqui corresponde a um problema ocorrido depois do arranque.',
  adminDiagSocketRefusalObserved: 'a indicação de um motivo de recusa que esta versão não reconhece',
  adminDiagSocketRefusalClaim: 'o que foi recusado ou por quanto tempo',
  adminDiagSocketRefusalUnknownTitle: 'O gateway comunicou um motivo de recusa desconhecido',
  adminDiagSocketRefusalKnownTitle: 'O gateway recusou bilhetes e comunicou a causa',
  adminDiagSocketRefusalUnknownDetail:
    'O motivo não é reconhecido nesta versão. Atualize o cliente para consultar a explicação.',
  adminDiagSocketRefusalKnownDetail:
    'Os requisitos de arranque foram cumpridos. A recusa de bilhetes tem a causa indicada.',
  adminDiagSocketFilesAdvert: 'FILES_V1 no arranque',
  adminDiagSocketFilesAdvertNote:
    'O transporte em tempo real de ficheiros pode ser desativado mesmo com outras operações no socket. Os carregamentos e as transferências passam a usar HTTP. Consulte Capacidades para ver o resultado da negociação.',
  adminDiagSocketFilesCondition: 'Requisito de FILES_V1 por cumprir',
  adminDiagSocketFilesConditionNote:
    'FILES_INTERNAL_URL representa as variáveis de URL interno, das quais basta uma. TRANSPORT_CONSTRUCTION indica que o adaptador falhou com a configuração presente. Consulte o registo de arranque para ver o erro.',
  adminDiagSocketFilesHeading: 'Requisitos de FILES_V1',
  adminDiagSocketFilesDescription:
    'O transporte de ficheiros tem os seus próprios requisitos e pode ser desativado com o socket operacional.',
  adminDiagSocketFilesObserved: 'o anúncio do transporte de ficheiros em tempo real no arranque',
  adminDiagSocketFilesClaim: 'a negociação de FILES_V1 no socket deste cliente',
  adminDiagSocketFilesAdvertised: 'Anunciado',
  adminDiagSocketFilesWithheld: 'Retido',
  adminDiagSocketFilesNoCondition:
    'O servidor anunciou FILES_V1, pelo que não foi comunicado nenhum requisito por cumprir.',
  adminDiagCapabilitySync: 'SYNC_ITEMS — sincronização de notas',
  adminDiagCapabilityLiveEditing: 'AUTHORIZE_COLLABORATION — edição em tempo real',
  adminDiagCapabilityControlPlane: 'API_RPC — leituras administrativas',
  adminDiagCapabilityAssistant: 'STREAM_ASSISTANT — respostas do Assistente em fluxo',
  adminDiagCapabilityInvitations: 'INVITE_EVENTS — notificações de convites',
  adminDiagCapabilityFiles: 'FILES_V1 — transferências de ficheiros',
  adminDiagCapabilityStateActive: 'Ativa',
  adminDiagCapabilityStateNotNegotiated: 'Não negociada',
  adminDiagCapabilityStateClientGap: 'Indisponível neste cliente',
  adminDiagCapabilityStateRecognizedOnly: 'Apenas reconhecida',
  adminDiagCapabilityStateUnknown: 'Desconhecida',
  adminDiagCapabilityNoteRecognizedNegotiated:
    'A operação foi negociada, mas o cliente não a consegue processar. O tráfego continua a usar HTTP. Reconhecê-la permite manter o socket aberto.',
  adminDiagCapabilityNoteRecognizedIdle:
    'O cliente reconhece a operação durante a negociação, mas não consegue processá-la. Atualize o cliente.',
  adminDiagCapabilityNoteActive: 'Negociada no socket ativo e a transportar tráfego.',
  adminDiagCapabilityNoteClientGap:
    'O servidor suporta a operação, mas o cliente atual não a implementa. Atualize o cliente.',
  adminDiagCapabilityNoteNotOffered:
    'O cliente implementa a operação, mas o servidor não a anuncia. O servidor pode ser mais antigo.',
  adminDiagCapabilityNoteNoSocket:
    'Ambos os lados suportam a operação. Sem um socket ativo, a negociação não pode ser confirmada. O tráfego usa HTTP.',
  adminDiagCapabilityNoteNotNegotiated:
    'Ambos os lados suportam a operação, mas esta ligação não a negociou durante a autenticação.',
  adminDiagCapabilityServerCannotOffer:
    'O gateway não conseguiu anunciar a operação. Consulte os requisitos de arranque para identificar o adaptador afetado.',
  adminDiagCapabilityServerCanOffer:
    'O gateway pode anunciar a operação. Este socket pode ter sido autenticado antes de o adaptador estar pronto. Volte a ligar para negociar de novo.',
  adminDiagCapabilityStandby:
    'Este separador está em espera e não tem um socket próprio. Consulte o separador que detém o socket da conta.',
  adminDiagCapabilityStandbyNote: 'Este separador não negociou operações porque não abriu um socket.',
  adminDiagCapabilityNotReadNote:
    'Não foram lidas a negociação do cliente nem a lista de operações do servidor. O estado é desconhecido.',
  adminDiagCapabilityProtocolVersion: 'Versão do protocolo comunicada pelo servidor',
  adminDiagCapabilityProtocolVersionNote:
    'Versão do protocolo de negociação usada pelo servidor. Ajuda a explicar diferenças entre cliente e servidor.',
  adminDiagCapabilityServerCount: 'Operações anunciadas pelo servidor',
  adminDiagCapabilityServerCountNote:
    'Número de operações que esta versão do servidor sabe negociar. Uma operação ausente exige uma alteração do servidor.',
  adminDiagCapabilityUnknownCount: 'Operações desconhecidas nesta versão',
  adminDiagCapabilityUnknownCountNote:
    'Número de operações sem suporte neste cliente. Só são apresentados identificadores conhecidos.',
  adminDiagCapabilityGapTitle: 'O servidor anuncia operações que este cliente não consegue processar',
  adminDiagCapabilityGapDetail:
    'Atualize o cliente para as usar. O diagnóstico conta as operações desconhecidas e apresenta apenas os identificadores que esta versão conhece.',
  adminDiagCapabilityUnconsumedTitle: 'Uma operação foi negociada sem transportar tráfego',
  adminDiagCapabilityUnconsumedDetail:
    'O cliente reconhece a operação durante a negociação, mas ainda não consegue processá-la. O tráfego continua em HTTP. É necessária uma atualização do cliente.',
  adminDiagCapabilityHeading: 'Capacidades negociadas',
  adminDiagCapabilityDescription:
    'Operações conhecidas pelo cliente ou servidor e estado de cada uma no socket deste separador.',
  adminDiagSyncItemsLaneUnmetTitle: 'SYNC_ITEMS foi retido porque o canal do socket não arrancou',
  adminDiagSyncItemsLaneUnmetDetail:
    'Um socket que não abre não negocia operações. Corrija os requisitos de arranque indicados neste ecrã. Até lá, a sincronização de notas e o restante tráfego usam HTTP.',
  adminDiagSyncItemsLaneMissingTitle: 'O gateway está ligado, mas não recebeu um canal de sincronização',
  adminDiagSyncItemsLaneMissingDetail:
    'O socket aceita clientes e emite bilhetes, mas não negocia operações. O canal que fornece as operações à negociação não foi criado. Consulte os requisitos por cumprir neste relatório.',
  adminDiagSyncItemsBackendUnboundTitle:
    'SYNC_ITEMS foi retido porque não existe uma porta de comandos duráveis associada',
  adminDiagSyncItemsBackendUnboundDetail:
    'A sincronização pelo socket requer um serviço durável de comandos. Nesta instalação a porta não está associada e ainda não há uma porta para autenticar com SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET. Consulte o requisito e a solução específica da instalação. O socket continua a transportar as outras operações.',
  adminDiagSyncItemsBackendNotReadyTitle:
    'SYNC_ITEMS foi retido porque a porta de comandos duráveis falhou a verificação de prontidão',
  adminDiagSyncItemsBackendNotReadyDetail:
    'A porta está associada, por isso a lista de requisitos pode estar vazia. As notas usam HTTP enquanto colaboração, API RPC, convites e ficheiros continuam no socket. Por gRPC, a verificação exige SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET com pelo menos 32 bytes e o mesmo valor no servidor de sincronização. O resultado indica que a verificação falhou sem identificar a condição exata.',
  adminDiagSyncItemsNeverProbedTitle: 'O servidor não registou a verificação efetuada durante a negociação',
  adminDiagSyncItemsNeverProbedDetail:
    'O estado de SYNC_ITEMS é desconhecido. A versão do servidor pode ser anterior à verificação, ou o gateway pode ter falhado antes de a registar. Consulte as linhas de tempo real e a secção Capacidades para ver o que este cliente negociou.',
  adminDiagSyncItemsProbeFailedTitle: 'A verificação de prontidão terminou com um erro',
  adminDiagSyncItemsProbeFailedDetail:
    'O servidor não conseguiu concluir a verificação do serviço durável. O resultado é desconhecido. Consulte o registo de arranque do gateway para ver o erro. A secção Capacidades mostra o que o cliente negociou.',
  adminDiagSyncItemsGateUnrecordedTitle: 'A decisão de arranque ainda não foi registada',
  adminDiagSyncItemsGateUnrecordedDetail:
    'O servidor pode estar a arrancar ou usar uma versão que não regista a decisão. Atualize a página dentro de instantes. Se persistir após o arranque, atualize o servidor.',
  adminDiagSyncItemsNotReadTitle: 'O estado de SYNC_ITEMS não foi lido do servidor',
  adminDiagSyncItemsNotReadDetail:
    'Ainda não há uma resposta de diagnóstico. O estado do transporte medido pelo cliente continua válido.',
  adminDiagSyncItemsNotReportedTitle: 'Esta versão do servidor não comunica o estado de SYNC_ITEMS',
  adminDiagSyncItemsNotReportedDetail:
    'O servidor só envia um valor binário que indica a criação do proxy. Esse valor não comprova a negociação. Consulte Capacidades para ver o resultado no cliente ou atualize o servidor.',
  adminDiagSyncItemsUnknownStateTitle: 'O servidor comunicou um estado de SYNC_ITEMS desconhecido',
  adminDiagSyncItemsUnknownStateDetail:
    'Atualize o cliente para interpretar o estado. Pode consultar em Capacidades o que este cliente negociou.',
  adminDiagSyncItemsUnknownCauseTitle: 'O servidor comunicou uma causa de SYNC_ITEMS desconhecida',
  adminDiagSyncItemsUnknownCauseDetail:
    'O estado comunicado continua válido. A causa não é reconhecida. Os endereços são ocultados nas recomendações apresentadas. Atualize o cliente para ver a explicação.',
  adminDiagSyncItemsMissingCauseTitle: 'O servidor comunicou o estado de SYNC_ITEMS sem indicar a causa',
  adminDiagSyncItemsMissingCauseDetail: 'Consulte os requisitos e as capacidades negociadas para investigar a causa.',
  adminDiagSyncItemsReadyTitle: 'SYNC_ITEMS é anunciado no socket',
  adminDiagSyncItemsReadyDetail: 'A verificação de prontidão passou. O socket oferece a sincronização de notas.',
  adminDiagSyncItemsHeading: 'SYNC_ITEMS — sincronização de notas no socket',
  adminDiagSyncItemsBlockDetail:
    'Um socket ativo pode transportar colaboração, API RPC, convites e ficheiros enquanto as notas usam HTTP. Este bloco mostra o estado, a causa e a verificação de prontidão do servidor.',
  adminDiagSyncItemsSocketLabel: 'SYNC_ITEMS no socket',
  adminDiagSyncItemsCauseLabel: 'Causa comunicada pelo servidor',
  adminDiagSyncItemsNoWithholding: 'O servidor anuncia SYNC_ITEMS, pelo que não existe uma causa de retenção.',
  adminDiagSyncItemsProbeLabel: 'Verificação durante a negociação',
  adminDiagSyncItemsProbeNote:
    'NEVER_PROBED indica que não houve verificação. PROBE_FAILED indica que houve um erro durante a verificação. Nenhum dos estados indica retenção de SYNC_ITEMS.',
  adminDiagSyncItemsStructuredLabel: 'O servidor comunica o estado detalhado',
  adminDiagSyncItemsStructuredNote:
    'Os servidores antigos só indicam se foi criado um proxy. Consulte Capacidades para ver o que o cliente negociou.',
  adminDiagSyncItemsServerReports: 'O servidor comunica: {{remedy}}',
  adminDiagSyncItemsUnknownCauseNote:
    'O servidor comunicou uma causa que este cliente não reconhece. O estado comunicado continua válido.',
  adminDiagSyncItemsObserved: 'uma resposta positiva na verificação de prontidão da negociação',
  adminDiagSyncItemsClaim: 'a negociação de SYNC_ITEMS pelo socket deste cliente',
  adminDiagLaneConditionSecret:
    'WEB_SOCKET_CONNECTION_TOKEN_SECRET não estava definido no arranque. O gateway não pode assinar bilhetes e todo o tráfego usa HTTP. As réplicas que partilham bilhetes precisam do mesmo valor.',
  adminDiagLaneConditionDisabled:
    'WEBSOCKET_SYNC_ENABLED tem exatamente o valor «false», o único que desativa o canal. A configuração desativa-o explicitamente.',
  adminDiagLaneConditionRedis:
    'O gateway não tem estado partilhado em Redis, necessário para bilhetes, concessões e limites do socket entre réplicas. Em instalações com vários contentores, defina REDIS_URL e confirme que CACHE_TYPE=memory não está ativo. Um único contentor usa estado no próprio processo.',
  adminDiagLaneConditionGrpc:
    'O serviço durável de sincronização por gRPC não está associado. SYNC_ITEMS fica indisponível e as notas usam HTTP. O socket mantém colaboração, API RPC, convites e ficheiros. SERVICE_PROXY_TYPE seleciona gRPC, que só depois lê SYNCING_SERVER_GRPC_URL. Num único contentor esta condição não se aplica. Consulte a secção WebSocket.',
  adminDiagLaneConditionNamespace:
    'O gateway rejeitou WEBSOCKET_REDIS_NAMESPACE e recusou a ligação para evitar publicar eventos nos canais de outra instalação. Pode emitir bilhetes sem entregar notificações.',
  adminDiagLaneConditionInternalUrl:
    'Nenhum URL interno do serviço de ficheiros foi configurado. FILES_INTERNAL_URL representa o grupo de variáveis, do qual basta uma. Os carregamentos e as transferências usam HTTP.',
  adminDiagLaneConditionJwt:
    'AUTH_JWT_SECRET não estava definido ao criar o transporte de ficheiros. As transferências usam HTTP. O mesmo segredo também é necessário para as restantes operações do socket.',
  adminDiagLaneConditionValet:
    'VALET_TOKEN_SECRET não estava definido para assinar os tokens de transferência. Os ficheiros usam HTTP.',
  adminDiagLaneConditionAdapter:
    'A configuração estava presente, mas o adaptador falhou ao arrancar. As transferências usam HTTP. Consulte o registo de arranque, onde pode constar o endereço interno do serviço.',
  adminDiagLaneConditionFilesTitle: 'FILES_V1 não anunciado ({{condition}})',
  adminDiagLaneConditionFilesUnknown: 'uma condição desconhecida nesta versão',
  adminDiagLaneConditionFilesSectionTitle: 'O transporte de ficheiros em tempo real foi desativado no arranque',
  adminDiagLaneConditionFilesUnknownDetail:
    'As transferências usam HTTP. Atualize o cliente para identificar a condição. Esta versão só reconhece os seguintes códigos: {{codes}}.',
  adminDiagLaneConditionBootUnknownOne:
    'O servidor comunicou {{total}} requisito por cumprir que esta versão não reconhece',
  adminDiagLaneConditionBootUnknownMany: 'Requisitos por cumprir que esta versão não reconhece: {{total}}',
  adminDiagLaneConditionBootUnknownDetail:
    'Consulte o registo de arranque do servidor para identificar a condição ou atualize o cliente. Códigos conhecidos por esta versão: {{codes}}.',
  adminDiagLaneConditionRefusalUnknownOne:
    'O gateway comunicou {{total}} motivo de recusa que esta versão não reconhece',
  adminDiagLaneConditionRefusalUnknownMany: 'Motivos de recusa que esta versão não reconhece: {{total}}',
  adminDiagLaneConditionRefusalUnknownDetail:
    'O gateway recusa bilhetes por um motivo desconhecido nesta versão. Atualize o cliente. Códigos conhecidos: {{codes}}.',
  adminDiagLaneFindingUnconfigured:
    'O canal de sincronização não foi criado no arranque. Consulte os requisitos acima.',
  adminDiagLaneFindingStopping: 'O gateway está a encerrar e recusa novos bilhetes. É esperado durante um reinício.',
  adminDiagLaneFindingDisabled: 'WEBSOCKET_SYNC_ENABLED tem exatamente o valor «false».',
  adminDiagLaneFindingOrigins:
    'Nenhuma origem de pedido é permitida. Defina WEBSOCKET_SYNC_ALLOWED_ORIGINS ou PUBLIC_URL para autorizar a mesma origem.',
  adminDiagLaneFindingTickets:
    'O armazenamento partilhado de bilhetes não responde. O Redis está associado, mas apresenta falhas.',
  adminDiagLaneFindingLeases:
    'O armazenamento partilhado de concessões de comandos não responde. O Redis está associado, mas apresenta falhas.',
  adminDiagLaneFindingBudget:
    'O armazenamento partilhado dos limites do socket não responde. O Redis está associado, mas apresenta falhas.',
  adminDiagLaneFindingAuthorization: 'O adaptador de autorização da colaboração ainda não está pronto.',
  adminDiagLaneFindingBackend: 'O serviço de sincronização durável está inacessível por gRPC.',
  adminDiagLaneFindingInvites:
    'O armazenamento durável de eventos de convite não responde. O Redis está associado, mas apresenta falhas.',
  adminDiagLaneFindingBootMissingTitle: 'A decisão de arranque não foi registada',
  adminDiagLaneFindingBootMissingDetail:
    'O servidor respondeu sem registo da decisão de ativar a sincronização. Pode ainda estar a arrancar ou usar uma compilação que não regista a decisão. Atualize a página dentro de instantes para confirmar os requisitos.',
  adminDiagLaneFindingGatewayMissingTitle: 'O canal está ativo e não há registo de um gateway ligado',
  adminDiagLaneFindingGatewayMissingDetail:
    'O servidor criou o canal, mas não registou a ligação bem-sucedida do gateway. Numa versão atual, um WEBSOCKET_REDIS_NAMESPACE inválido pode fechar a ponte de notificações após a validação. Os bilhetes são emitidos, mas as notificações não chegam. Versões antigas podem não registar o resultado da ligação.',
  adminDiagLaneFindingPushMissingTitle: 'O socket está ligado sem ponte de notificações',
  adminDiagLaneFindingPushMissingDetail:
    'O canal aceita clientes, mas as alterações no servidor só chegam aos outros dispositivos na próxima sincronização destes. Se a ponte foi configurada para Redis, verifique a ligação ao Redis. Uma instalação sem Redis pode usar a ponte no próprio processo. Uma versão antiga pode exigir uma atualização.',
  adminDiagLaneFindingClientGapTitle:
    'Este cliente não implementa {{missing}} das {{total}} operações anunciadas pelo servidor',
  adminDiagLaneFindingClientGapDetail:
    'O servidor pode negociar estas operações, mas falta o código para as processar no cliente. Atualize o cliente. Só são apresentados os nomes que esta compilação conhece: {{operations}}.',
  adminDiagLaneFindingRecognizedOnlyTitle: '{{operations}} é anunciado, mas não transporta tráfego',
  adminDiagLaneFindingRecognizedOnlyDetail:
    'O cliente reconhece a operação durante a negociação, mas não consegue processá-la. O tráfego continua a usar HTTP. É necessária uma atualização do cliente.',
  adminDiagLaneReadError:
    'Não foi possível ler o diagnóstico do servidor. O estado do transporte mostrado neste ecrã ({{transport}}) foi medido por este cliente e continua válido.',
  adminDiagLaneUnread: 'O diagnóstico ainda não foi lido do servidor.',
  adminDiagLaneReady: 'O canal de sincronização em tempo real está totalmente configurado e disponível.',
  adminDiagLaneConfigured: 'O servidor criou o canal de sincronização em tempo real com todos os requisitos cumpridos.',
  adminDiagLaneStandby: 'Este separador usa HTTP enquanto o outro separador desta conta detém o socket.',
  adminDiagLaneConnecting: 'Este separador ainda está a estabelecer a ligação.',
  adminDiagLaneOffSocket: 'Este separador está fora do canal. A secção WebSocket indica o que impede a ligação.',
  adminDiagLaneWithheld:
    'O canal em tempo real está ativo. A sincronização de notas usa HTTP porque SYNC_ITEMS não foi anunciado. O restante tráfego usa o socket.',
  adminDiagLaneHttp: 'Todo o tráfego usa HTTP porque o canal de sincronização em tempo real está indisponível.',
  adminDiagLaneUnavailable: 'O canal de sincronização em tempo real está indisponível no servidor.',
  adminDiagLaneGaps: 'O canal de sincronização em tempo real está disponível com limitações.',
  adminDiagLaneReadAuthTitle: 'O pedido de diagnóstico não foi autenticado (401)',
  adminDiagLaneReadAuthDetail:
    'A autenticação falhou antes da verificação do papel de administrador. Recarregue a página. Se persistir, termine e volte a iniciar sessão. Se a sessão tiver sido renovada desde a ligação, o canal API_RPC pode ainda usar a credencial anterior. Voltar a ligar o socket ou recarregar obtém uma nova credencial.',
  adminDiagLaneReadForbiddenTitle: 'O pedido de diagnóstico foi recusado (403)',
  adminDiagLaneReadForbiddenDetail:
    'O pedido foi autenticado. Esta sessão precisa do papel de administrador para aceder ao endpoint. Atribua-o à conta e volte a iniciar sessão para o aplicar.',
  adminDiagLaneReadMissingTitle: 'Esta compilação do servidor não tem o endpoint de diagnóstico (404)',
  adminDiagLaneReadMissingDetail:
    'O servidor em execução é anterior a /v1/admin/sync-diagnostics. Instale uma compilação com o endpoint. A identidade da instalação neste ecrã indica qual está em execução.',
  adminDiagLaneReadStatusTitle: 'O endpoint de diagnóstico respondeu com {{status}}',
  adminDiagLaneReadStatusDetail:
    'O servidor respondeu sem dados de diagnóstico. Consulte o registo deste pedido no gateway. O estado do socket é medido em separado.',
  adminDiagLaneReadUnreachableTitle: 'Não foi possível contactar o endpoint de diagnóstico',
  adminDiagLaneReadUnreachableDetail:
    'O pedido ficou por concluir. Verifique a ligação do cliente, o proxy e o servidor. O estado do socket é medido em separado.',
  adminDiagUiRefreshReadings: 'Atualizar leituras da secção',
  adminDiagUiRunSection: 'Executar verificações da secção',
  adminDiagUiWrites: 'escreve',
  adminDiagUiLive: 'em direto',
  adminDiagUiReadOnly: 'só de leitura',
  adminDiagUiCancelCheck: 'Cancelar esta verificação',
  adminDiagUiRunningCheck: 'Em execução…',
  adminDiagUiRunCheck: 'Executar esta verificação',
  adminDiagUiRerunCheck: 'Repetir esta verificação',
  adminDiagUiWhatItDoes: 'O que faz: {{detail}}',
  adminDiagUiCopySummary: 'Copiar resumo',
  adminDiagUiSummaryCopied: 'Resumo copiado',
  adminDiagUiCopyReport: 'Copiar relatório completo',
  adminDiagUiReportCopied: 'Relatório copiado',
  adminDiagUiSummaryLabel: 'Resumo do diagnóstico',
  adminDiagUiReportLabel: 'Relatório do diagnóstico',
  adminDiagUiStatusOk: 'OK',
  adminDiagUiStatusDegraded: 'Degradado',
  adminDiagUiStatusBroken: 'Não funciona',
  adminDiagUiStatusUnknown: 'Desconhecido',
  adminDiagUiStatusUntested: 'Não testado',
  adminDiagUiStatusNa: 'N/A',
  adminDiagUiStatusInfo: 'Informação',
  adminDiagUiTransportConnecting: 'A ligar',
  adminDiagUiTransportAuthenticating: 'A autenticar',
  adminDiagUiTransportDegraded: 'WebSocket (degradado)',
  adminDiagUiTransportFallback: 'HTTP (alternativa)',
  adminDiagUiTransportReconnecting: 'A restabelecer ligação',
  adminDiagUiTransportStandby: 'HTTP (em espera)',
  adminDiagUiTransportReason: 'Motivo reportado: {{reason}}.',
  adminDiagUiReadingsRefreshed: 'Leituras da secção atualizadas.',
  adminDiagUiReadingsTimedOut:
    'As leituras da secção excederam o tempo limite. Os resultados incompletos foram descartados.',
  adminDiagUiMissingEndpoint: 'Esta versão do servidor ainda não tem o endpoint de diagnóstico de sincronização.',
  adminDiagUiEndpointStatus: 'O servidor respondeu com {{status}} ao pedido de diagnóstico.',
  adminDiagUiEndpointUnreachable: 'Não foi possível contactar o endpoint de diagnóstico de sincronização.',
  adminDiagUiGenericAdvice: 'Recomendação genérica',
  adminDiagUiFullSteps: 'Motivo e passos completos',
  adminDiagUiStatusLegend: 'O que significam os estados',
  adminDiagUiEvidenceAbsent:
    'Não foram comunicados dados para esta leitura. O estado fica indeterminado até haver informação suficiente.',
  adminDiagUiEvidenceUntested: 'Ainda por testar: {{how}}.',
  adminDiagUiEvidenceUnknown:
    'Esta leitura indica {{observed}}. A informação disponível deixa por determinar {{claim}}.',
  adminDiagUiEvidenceNecessary:
    'Indiretamente, esta leitura indica {{observed}}, uma condição necessária para {{claim}}. A falha da condição é conclusiva. O seu cumprimento exige confirmação adicional.',
  adminDiagUiEvidenceCorrelated:
    'Indiretamente, esta leitura indica {{observed}}, um sinal associado a {{claim}}. A condição é facultativa e a leitura não permite tirar uma conclusão sobre {{claim}}.',
  adminDiagUiEvidenceConfirmed:
    'Confirmação direta: {{what}}. Esta linha indica {{observed}}, uma condição necessária que, por si só, exige confirmação adicional.',
  adminDiagUiEvidenceRefuted:
    'Esta leitura indica {{observed}}, mas a observação direta refutou a afirmação «{{what}}». A condição indicada nesta linha está satisfeita e a conclusão consta da linha da observação direta.',
  adminDiagUiEvidenceWitnessUntested:
    'Esta leitura indica {{observed}}, uma condição necessária para {{claim}} que exige confirmação adicional. Ainda por testar: {{how}}.',
  adminDiagUiEvidenceWitnessUnavailable:
    'Esta leitura indica {{observed}}. A confirmação de {{claim}} é impossível a partir daqui: {{how}}. O resultado fica em aberto. Esta limitação é normal.',
  adminDiagUiEvidenceRunChecks: 'execute os testes neste painel',
  adminDiagUiEvidenceNoDirectReading: 'não há observação direta disponível',
  adminDiagBrowserObservedCrypto: 'a presença de crypto.subtle como objeto nesta página',
  adminDiagBrowserObservedConstructor: 'a presença do construtor {{api}} nesta página',
  adminDiagBrowserObservedIndexedDb: 'a presença do acessor indexedDB nesta página',
  adminDiagBrowserObservedTransport: 'a ausência de pelo menos um dos construtores Worker, WebSocket e IndexedDB',
  adminDiagBrowserObservedFlag: 'o indicador {{api}} do navegador',
  adminDiagBrowserObservedClipboard: 'a presença de navigator.clipboard.writeText nesta página',
  adminDiagBrowserClaimCrypto: 'a execução bem-sucedida de uma operação criptográfica neste navegador',
  adminDiagBrowserClaimWebSocket: 'o estabelecimento da ligação WebSocket deste cliente',
  adminDiagBrowserClaimWorker: 'o arranque de um worker',
  adminDiagBrowserClaimIndexedDb: 'a abertura de uma base de dados',
  adminDiagBrowserClaimTransport: 'a criação do canal WebSocket pelo transporte deste cliente',
  adminDiagBrowserClaimNetwork: 'o acesso a esta instância',
  adminDiagBrowserClaimCookies: 'o armazenamento e o reenvio do cookie de sessão desta origem',
  adminDiagBrowserClaimClipboard:
    'uma escrita bem-sucedida na área de transferência, que também exige uma ação do utilizador e permissão',
  adminDiagBrowserWitnessNegotiation: 'o WebSocket deste separador está ligado e autenticado',
  adminDiagBrowserWitnessAdminRead: 'o servidor respondeu à leitura administrativa autenticada deste painel',
  adminDiagBrowserWitnessCrypto:
    'este navegador acabou de calcular um hash, encriptar e desencriptar dados com Web Crypto',
  adminDiagBrowserWitnessLocalDatabase: 'a aplicação abriu e leu a sua base de dados local neste perfil do navegador',
  adminDiagBrowserRunNegotiation:
    'execute «Socket ativo deste separador» no separador Testes ou execute todos os testes',
  adminDiagBrowserWitnessDeferred:
    'Outro separador desta conta detém o canal WebSocket. Este separador usa HTTP enquanto o outro mantiver o canal. É o comportamento esperado e não há um WebSocket neste separador para verificar.',
  adminDiagBrowserEvidenceMemory:
    'Este navegador não disponibiliza navigator.deviceMemory. Este valor é apenas informativo e nenhuma função depende dele.',
  adminDiagBrowserEvidenceReducedMotion:
    'Este navegador não disponibiliza matchMedia para consultar a preferência por movimento reduzido.',
  adminDiagBrowserEvidenceShellWaiting:
    'Esta página não tem um service worker registado, pelo que nenhum guarda a interface da aplicação nem está em espera. O HTTP simples só permite registar um service worker na máquina local.',
  adminDiagBrowserEvidenceShellCaches:
    'Esta página não consegue ler o Cache Storage. Pode estar fora de um contexto seguro ou o navegador pode bloquear o acesso. A interface da aplicação fica sem cache nesta página.',
  adminDiagBrowserEvidenceShellCacheBuild:
    'A revisão da interface em cache não pode ser verificada. A cache está indisponível ou esta página foi compilada sem uma revisão.',
  adminDiagBrowserEvidenceFormFactor:
    'Este navegador não implementa navigator.userAgentData, a única origem que indica o tipo de dispositivo. O tamanho do ecrã não é usado para o inferir.',
  adminDiagBrowserAssistantSaveFailures: 'Falhas ao guardar conversas do Assistente neste separador',
  adminDiagBrowserAssistantSaveRecoveries: 'Gravações de conversas recuperadas neste separador',
  adminDiagBrowserAssistantSaveUnresolved: 'Falha de gravação do Assistente por resolver',
  adminDiagBrowserAssistantRecentSaveFailure: 'Último código de falha ao guardar uma conversa do Assistente',
  adminDiagBrowserAssistantRecentSaveStage: 'Fase da última falha de gravação do Assistente',
  adminDiagBrowserAssistantRecentSaveCause: 'Categoria da última exceção ao guardar uma conversa',
  adminDiagBrowserAssistantHistoryScope:
    'Dados da conta atual neste separador. São apresentados apenas valores de diagnóstico predefinidos.',
  adminDiagBrowserAssistantActiveChats: 'Conversas ativas do Assistente',
  adminDiagBrowserAssistantActiveChatsDetail: 'Conversas atualmente disponíveis no histórico.',
  adminDiagBrowserAssistantTrashedChats: 'Conversas do Assistente no Lixo',
  adminDiagBrowserAssistantTrashedChatsDetail:
    'Mantêm o histórico até expirar o prazo de retenção e ficam fora dos limites ativos.',
  adminDiagBrowserAssistantDeletedMarkers: 'Marcadores de conversas eliminadas do Assistente',
  adminDiagBrowserAssistantDeletedMarkersDetail:
    'Impedem que dispositivos com dados antigos restaurem conversas eliminadas.',
  adminDiagBrowserAssistantDeletedResiduals: 'Registos residuais de conversas eliminadas',
  adminDiagBrowserAssistantDeletedResidualsDetail:
    'Dados dos escritores e do ciclo de vida que ficaram após a eliminação. A limpeza pode removê-los e preservar os marcadores de eliminação.',
  adminDiagBrowserAssistantWriterRecords: 'Registos por escritor do Assistente',
  adminDiagBrowserAssistantWriterRecordsDetail:
    'Total retido, incluindo o Lixo e os registos residuais. O limite ativo aplica-se aos registos dos escritores de conversas ativas.',
  adminDiagBrowserAssistantLifecycleRecords: 'Registos do ciclo de vida do Assistente',
  adminDiagBrowserAssistantLifecycleRecordsDetail:
    'O envio para o Lixo e a eliminação têm registos separados dos registos dos escritores.',
  adminDiagBrowserAssistantInvalidRecords: 'Registos inválidos do Assistente',
  adminDiagBrowserAssistantInvalidRecordsDetail:
    'Registos autorizados que não puderam ser lidos. O conteúdo é omitido do relatório.',
  adminDiagBrowserAssistantSerializedUnits: 'Unidades de armazenamento serializado do Assistente',
  adminDiagBrowserAssistantSerializedUnitsDetail:
    'Unidades de código UTF-16 dos registos serializados e validados, incluindo os do ciclo de vida e os marcadores de eliminação. Os registos inválidos são contados em separado. A medida em disco é distinta.',
  adminDiagBrowserAssistantActiveWriterRecords: 'Registos ativos de escritores do Assistente',
  adminDiagBrowserAssistantActiveWriterRecordsDetail:
    'O limite de registos dos escritores aplica-se apenas aos das conversas ativas.',
  adminDiagBrowserAssistantActiveSerializedUnits: 'Unidades serializadas ativas do Assistente',
  adminDiagBrowserAssistantActiveSerializedUnitsDetail:
    'Unidades validadas do catálogo ativo usadas para verificar o limite. As conversas no Lixo e os grupos eliminados ficam de fora.',
  adminDiagBrowserAssistantTrashedSerializedUnits: 'Unidades serializadas do Assistente no Lixo',
  adminDiagBrowserAssistantTrashedSerializedUnitsDetail: 'Histórico retido no Lixo, fora dos limites ativos.',
  adminDiagBrowserAssistantDeletedSerializedUnits: 'Unidades serializadas de conversas eliminadas',
  adminDiagBrowserAssistantDeletedSerializedUnitsDetail:
    'Marcadores de eliminação e registos residuais, fora dos limites ativos.',
  adminDiagBrowserAssistantTrashRetentionDays: 'Dias de retenção do Lixo do Assistente',
  adminDiagBrowserAssistantTrashRetentionDaysDetail:
    'O Lixo pode ser eliminado definitivamente após este prazo. Os marcadores mantêm-se para impedir que conversas eliminadas voltem a aparecer.',
  adminDiagBrowserAssistantChatCountLimit: 'Limite de conversas do Assistente',
  adminDiagBrowserAssistantChatCountLimitDetail:
    'Limite de conversas ativas da aplicação. O Lixo e as conversas eliminadas definitivamente ficam de fora.',
  adminDiagBrowserAssistantWritersPerChatLimit: 'Limite de escritores por conversa',
  adminDiagBrowserAssistantWritersPerChatLimitDetail: 'Número máximo de escritores configurado para cada conversa.',
  adminDiagBrowserAssistantWriterRecordLimit: 'Limite de registos de escritores',
  adminDiagBrowserAssistantWriterRecordLimitDetail:
    'Limite de registos ativos de escritores. O Lixo e os grupos eliminados definitivamente ficam de fora.',
  adminDiagBrowserAssistantSerializedUnitLimit: 'Limite de unidades de armazenamento serializado',
  adminDiagBrowserAssistantSerializedUnitLimitDetail:
    'Limite do catálogo ativo em unidades UTF-16, excluindo o Lixo e os grupos eliminados. A quota de disco do navegador é independente.',
  adminDiagBrowserAssistantIndividualRecordLimit: 'Limite de unidades por registo',
  adminDiagBrowserAssistantIndividualRecordLimitDetail:
    'Tamanho serializado máximo de um registo em unidades de código UTF-16.',
  adminDiagBrowserAssistantHistoryDescription:
    'Gravações observadas para a conta atual neste separador. O relatório omite conteúdo, identificadores e mensagens de exceção. O número de falhas pode ser zero mesmo quando ainda não foi feita nenhuma tentativa.',
  adminDiagBrowserCspRefusalCount: 'Violações da política de segurança de conteúdos desde o carregamento',
  adminDiagBrowserCspRefusalCountDetail:
    'Número de violações registadas por esta página desde que começou a funcionar. Um zero significa que nenhuma foi observada nesse período. Uma violação que impediu o carregamento inicial não pode ser contada.',
  adminDiagBrowserCspEnforcedCount: 'Violações que bloquearam recursos',
  adminDiagBrowserCspEnforcedCountDetail:
    'Conta as ocorrências em que um recurso foi bloqueado. Uma política só de relatório regista ocorrências para avaliar regras mais restritivas.',
  adminDiagBrowserCspDirective: 'Violações na diretiva {{directive}}',
  adminDiagBrowserCspUnknownDirective: 'Violações numa diretiva não reconhecida',
  adminDiagBrowserCspDirectiveDetail:
    'Identifica a diretiva do conjunto conhecido por esta versão. O recurso bloqueado e a sua origem não são recolhidos. As diretivas desconhecidas são contadas sem apresentar o nome.',
  adminDiagBrowserCspObservationDuration: 'Tempo de observação das violações',
  adminDiagBrowserCspObservationDurationDetail:
    'Intervalo a que se refere a contagem. Começa quando o código da página arranca e é reiniciado ao recarregar.',
  adminDiagBrowserReducedMotion: 'Movimento reduzido solicitado',
  adminDiagBrowserReducedMotionDetail:
    'Indica se o navegador comunica prefers-reduced-motion. A aplicação reduz as animações e transições quando a preferência está ativa. Pode vir das definições do sistema operativo ou do navegador.',
  adminDiagBrowserShellWaiting: 'Atualização da estrutura da aplicação em espera',
  adminDiagBrowserShellWaitingDetail:
    'Um service worker mais recente está instalado, mas ainda não controla esta página. Recarregue todos os separadores abertos da aplicação para o deixar assumir o controlo.',
  adminDiagBrowserShellCaches: 'Caches da estrutura da aplicação',
  adminDiagBrowserShellCachesDetail:
    'Número de caches da aplicação neste navegador. Uma é habitual, zero indica que ainda não há cache e várias podem indicar que uma versão antiga ficou guardada. Os nomes são omitidos.',
  adminDiagBrowserShellCacheBuild: 'Versão da cache do service worker',
  adminDiagBrowserShellCacheBuildDetail:
    'Se a cache for de outra versão, recarregue todos os separadores da aplicação. Se continuar a ver a versão anterior, use a opção nas preferências gerais para recarregar e limpar os ficheiros da aplicação em cache. Mais de uma versão pode indicar uma cache antiga ainda guardada.',
  adminDiagBrowserPolicyDescription:
    'Recursos que o navegador recusou carregar ou executar nesta página e a versão da aplicação guardada no navegador.',
  adminDiagBrowserBrowserEngine: 'Motor do navegador',
  adminDiagBrowserBrowserEngineDetail:
    'Obtido através dos client hints, se disponíveis, ou da identificação do navegador. Os navegadores iOS que usam WebKit são agrupados nessa categoria.',
  adminDiagBrowserBrowserPlatform: 'Plataforma',
  adminDiagBrowserBrowserPlatformDetail:
    'Categoria geral da plataforma. O comportamento do armazenamento pode variar consoante a plataforma.',
  adminDiagBrowserMobileFormFactor: 'Formato móvel',
  adminDiagBrowserMobileFormFactorDetail:
    'Informação comunicada pelo navegador através dos client hints. O tamanho do ecrã não é usado para determinar o formato.',
  adminDiagBrowserClientHints: 'Client hints disponíveis',
  adminDiagBrowserClientHintsDetail:
    'Indica se navigator.userAgentData respondeu. Caso contrário, o motor e a plataforma são inferidos a partir da identificação do navegador.',
  adminDiagBrowserIdentityDescription:
    'O relatório mostra categorias de navegador e plataforma. A identificação completa é descartada depois de determinar estas categorias.',
  adminDiagBrowserClockOffset: 'Desvio em relação ao relógio do servidor',
  adminDiagBrowserClockOffsetDetail:
    'Compara a hora de recolha dos diagnósticos no servidor com a hora em que chegaram a este dispositivo. Um desvio pode fazer caducar sessões e bilhetes de socket prematuramente. A leitura só está disponível após a resposta do servidor.',
  adminDiagBrowserClockDescription:
    'A comparação usa a hora já incluída nos diagnósticos. Um relógio desfasado pode afetar a autenticação.',
  adminDiagValueShellThisBuild: 'esta versão',
  adminDiagValueShellAnotherBuild: 'outra versão',
  adminDiagValueShellThisAndOlder: 'esta versão e uma anterior',
  adminDiagValueNone: 'nenhuma',
  adminDiagValueUnknown: 'desconhecido',
  adminDiagBrowserClockAhead: '{{duration}} adiantado em relação ao servidor',
  adminDiagBrowserClockBehind: '{{duration}} atrasado em relação ao servidor',
  adminDiagBrowserClockAligned: '{{duration}} de diferença, relógios alinhados',
  adminDiagBrowserWasmPresent: 'WebAssembly disponível',
  adminDiagBrowserWasmPresentDetail:
    'Indica se a API está disponível. O teste abaixo valida um módulo. Sem WebAssembly, a derivação de chaves recorre a JavaScript e demora mais tempo.',
  adminDiagBrowserWasmValidate: 'Validação de um módulo WebAssembly',
  adminDiagBrowserWasmValidateDetail:
    'O teste passa um módulo mínimo válido a WebAssembly.validate. Uma falha obriga a usar a derivação de chaves em JavaScript, o que torna mais lentos o início de sessão e o desbloqueio de cofres.',
  adminDiagBrowserServiceWorkerApi: 'API do service worker',
  adminDiagBrowserServiceWorkerApiDetail:
    'O service worker fornece a estrutura da aplicação sem ligação e pode ser registado num contexto seguro. A sincronização funciona independentemente do seu registo.',
  adminDiagBrowserServiceWorkerController: 'Service worker a controlar esta página',
  adminDiagBrowserServiceWorkerControllerDetail:
    'Indica se um service worker está a servir esta página. A falta de controlo é habitual no primeiro carregamento. Um worker desatualizado pode continuar a servir a versão anterior da aplicação.',
  adminDiagBrowserServiceWorkerRegistrations: 'Registos de service workers',
  adminDiagBrowserServiceWorkerRegistrationsDetail:
    'Número de registos desta origem. Vários registos podem indicar que uma instalação antiga deixou um worker registado noutro âmbito.',
  adminDiagBrowserNotificationPermission: 'Permissão para notificações',
  adminDiagBrowserNotificationPermissionDetail:
    'Mostra a permissão para notificações. A sincronização é independente desta permissão. Pode rever uma recusa nas definições do site no navegador.',
  adminDiagBrowserNetworkFlag: 'Estado da rede',
  adminDiagBrowserNetworkFlagDetail:
    'O indicador navigator.onLine informa se o navegador pode utilizar a rede. Uma indicação de ligação não confirma o acesso ao servidor da aplicação. Sem ligação, não há uma interface utilizável.',
  adminDiagBrowserPageVisibility: 'Visibilidade da página',
  adminDiagBrowserPageVisibilityDetail:
    'Indica se o separador estava em primeiro plano. O navegador pode reduzir a frequência dos temporizadores em segundo plano, atrasando a sincronização até voltar a selecionar o separador.',
  adminDiagBrowserCookiesEnabled: 'Cookies ativados',
  adminDiagBrowserCookiesEnabledDetail:
    'O início de sessão usa cookies. O indicador do navegador pode estar ativo mesmo que as definições do site bloqueiem um cookie de sessão.',
  adminDiagBrowserClipboardWrite: 'Escrita na área de transferência',
  adminDiagBrowserClipboardWriteDetail:
    'O botão para copiar o relatório usa a API da área de transferência. Quando a operação falha, o botão pode não apresentar uma mensagem.',
  adminDiagBrowserCpuCores: 'Núcleos lógicos do processador',
  adminDiagBrowserCpuCoresDetail:
    'O número de núcleos lógicos ajuda a dimensionar o conjunto de workers de desencriptação. Pode explicar a demora a abrir um cofre grande.',
  adminDiagBrowserDeviceMemory: 'Memória do dispositivo em GB',
  adminDiagBrowserDeviceMemoryDetail:
    'Alguns navegadores comunicam um valor aproximado num conjunto de seis valores. Outros valores são omitidos.',
  adminDiagBrowserSupportingDescription:
    'Estas capacidades influenciam o modo de funcionamento da aplicação. As linhas indicam o efeito da disponibilidade ou da ausência de cada capacidade.',
  adminDiagBrowserPresenceOnly:
    'O diagnóstico verifica apenas a presença da API. Uma escrita de teste alteraria a área de transferência do dispositivo.',
  adminDiagValueControlling: 'a controlar',
  adminDiagValueNotControlling: 'sem controlo',
  adminDiagValuePermissionDefault: 'predefinida',
  adminDiagValuePermissionDenied: 'recusada',
  adminDiagValueOnline: 'ligado à rede',
  adminDiagValueOffline: 'sem ligação',
  adminDiagValueVisible: 'visível',
  adminDiagValueHidden: 'oculta',
  adminDiagValuePrerender: 'pré-renderizada',
  adminDiagValueUnloaded: 'descarregada',
  adminDiagBrowserLocalStorageAccess: 'Acesso a localStorage',
  adminDiagBrowserLocalStorageAccessDetail:
    'Verifica se foi possível ler a propriedade. O acesso pode lançar um erro se os dados do site estiverem bloqueados ou se estiver a usar uma janela privada do Firefox.',
  adminDiagBrowserLocalStorageWrite: 'Teste de escrita em localStorage',
  adminDiagBrowserLocalStorageWriteDetail:
    'O teste escreve uma chave temporária, lê-a, compara o valor e elimina-a. Se falhar, as preferências e definições locais podem perder-se ao recarregar a aplicação.',
  adminDiagBrowserSessionStorageAccess: 'Acesso a sessionStorage',
  adminDiagBrowserSessionStorageAccessDetail:
    'Verifica o acesso ao armazenamento do separador. Um erro aqui e em localStorage pode indicar um bloqueio geral dos dados do site.',
  adminDiagBrowserSessionStorageWrite: 'Teste de escrita em sessionStorage',
  adminDiagBrowserSessionStorageWriteDetail:
    'O teste escreve e elimina uma chave temporária. Uma falha afeta apenas o estado deste separador.',
  adminDiagBrowserStorageManager: 'Gestor de armazenamento disponível',
  adminDiagBrowserStorageManagerDetail:
    'navigator.storage fornece a quota e informa se o navegador autorizou armazenamento persistente. Sem esta API, a aplicação não pode consultar estes dados nem pedir proteção contra remoção.',
  adminDiagBrowserStorageEstimate: 'Pedido de estimativa do armazenamento',
  adminDiagBrowserStorageEstimateDetail:
    'O teste chama navigator.storage.estimate(). A falta de resposta não indica uma quota de zero. Uma chamada bloqueada, por exemplo numa janela privada, é apresentada como um tempo limite excedido.',
  adminDiagBrowserOriginStorageUsed: 'Armazenamento utilizado pela origem',
  adminDiagBrowserOriginStorageUsedDetail:
    'A utilização é apresentada por intervalos para indicar se a origem está perto do limite sem divulgar o tamanho exato do cofre no relatório.',
  adminDiagBrowserOriginStorageQuota: 'Quota da origem em GB inteiros',
  adminDiagBrowserOriginStorageQuotaDetail:
    'Espaço disponibilizado pelo navegador, arredondado para baixo. Zero significa menos de 1 GB. O valor pode variar com o espaço livre em disco.',
  adminDiagBrowserPersistentStorage: 'Armazenamento persistente',
  adminDiagBrowserPersistentStorageDetail:
    'Indica se o navegador protege os dados desta origem contra remoção quando falta espaço. A falta de autorização é habitual, mas aumenta o risco de remoção quando a origem está perto do limite.',
  adminDiagBrowserStorageDescription:
    'Verifica se o navegador consegue guardar dados para esta origem através de operações de armazenamento. O teste de abertura da base de dados local pode ser executado no separador «Verificações».',
  adminDiagValueProbeOk: 'concluído',
  adminDiagValueProbeMismatch: 'resultado diferente do esperado',
  adminDiagValueProbeThrew: 'erro na chamada',
  adminDiagValueProbeTimedOut: 'tempo limite excedido',
  adminDiagValueProbeUnavailable: 'indisponível',
  adminDiagValueProbeReachable: 'acessível',
  adminDiagValueProbeAbsent: 'ausente',
  adminDiagValueStorageGranted: 'autorizado',
  adminDiagValueStorageNotGranted: 'não autorizado',
  adminDiagBrowserRemedyTransportStep1: 'A secção WebSocket mostra a mesma limitação com o código unsupported-browser.',
  adminDiagBrowserRemedyTransportStep2:
    'Saia da navegação privada ou permita os dados deste site. Uma janela privada pode impedir o acesso ao IndexedDB.',
  adminDiagBrowserRemedyTransportStep3: 'Atualize o navegador se faltar o construtor Worker ou WebSocket.',
  adminDiagBrowserRemedyTransportReason1:
    'A ligação em tempo real só é criada quando Worker, WebSocket e IndexedDB estão presentes. Falta pelo menos um destes componentes.',
  adminDiagBrowserRemedyTransportReason2:
    'As notas continuam a sincronizar por HTTP. Há maior latência e faltam as atualizações em tempo real.',
  adminDiagBrowserRemedyStorageWriteStep1:
    'Permita os dados do site, incluindo cookies e armazenamento. Bloquear todos os cookies pode fazer com que o próprio acesso ao localStorage lance um erro.',
  adminDiagBrowserRemedyStorageWriteStep2:
    'Saia da janela privada. O Firefox e alguns perfis com restrições podem recusar todas as escritas nesta modalidade.',
  adminDiagBrowserRemedyStorageWriteStep3:
    'Num dispositivo gerido, consulte a política da organização. Um bloqueio definido por política não pode ser alterado nas definições do navegador.',
  adminDiagBrowserRemedyStorageWriteReason1:
    'O teste tentou escrever, ler e eliminar uma chave temporária nesta origem. A operação não foi concluída.',
  adminDiagBrowserRemedyStorageQuotaStep1:
    'Liberte espaço no dispositivo. A quota do navegador pode aumentar quando há mais espaço livre em disco.',
  adminDiagBrowserRemedyStorageQuotaStep2:
    'Elimine anexos grandes do cofre ou mova-os para um servidor com uma quota maior. Os anexos podem ocupar a maior parte do espaço da origem.',
  adminDiagBrowserRemedyStorageQuotaStep3Persistent:
    'O armazenamento persistente está autorizado. A base de dados local fica protegida da remoção, mas o navegador recusa escritas ao atingir o limite.',
  adminDiagBrowserRemedyStorageQuotaStep3:
    'O armazenamento persistente não está autorizado. Sob pressão, o navegador pode eliminar a base de dados local e causar perda de dados.',
  adminDiagBrowserRemedyStorageQuotaReason1:
    'navigator.storage.estimate() indicou uma utilização igual ou superior ao limiar de aviso para a quota desta origem.',
  adminDiagBrowserRemedyClockStep1:
    'Ative a data e hora automáticas neste dispositivo e aguarde a sincronização com a rede.',
  adminDiagBrowserRemedyClockStep2:
    'Num contentor ou máquina virtual, verifique também o relógio do anfitrião. Pode ficar atrasado após uma suspensão.',
  adminDiagBrowserRemedyClockStep3:
    'Volte a consultar o painel. As sessões e os bilhetes de socket emitidos com a hora incorreta podem precisar de ser renovados.',
  adminDiagBrowserRemedyClockReason1:
    'A diferença entre o relógio do navegador e o instante em que o servidor recolheu os diagnósticos ultrapassa o limiar de aviso.',
  adminDiagBrowserRemedyClockReason2:
    'Um relógio desfasado pode fazer caducar sessões e bilhetes de socket antes do tempo e provocar novos pedidos de autenticação.',
  adminDiagBrowserRemedyCookiesStep1: 'Permita os cookies desta origem, pelo menos como exceção para este site.',
  adminDiagBrowserRemedyCookiesStep2: 'Saia da janela privada ou permita que o site guarde dados nessa janela.',
  adminDiagBrowserRemedyCookiesStep3:
    'Num dispositivo gerido, consulte a política da organização. Um bloqueio por política volta a ser aplicado.',
  adminDiagBrowserRemedyCookiesReason1:
    'navigator.cookieEnabled indica false. O navegador informa que não irá guardar cookies para esta página.',
  adminDiagBrowserRemedyClipboardStep1:
    'Abra o separador do relatório copiável e selecione o texto diretamente. O campo contém o mesmo texto que seria copiado pelo botão.',
  adminDiagBrowserRemedyClipboardStep2:
    'Se a página estiver fora de um contexto seguro, corrija primeiro essa condição. O navegador pode voltar a disponibilizar a API da área de transferência.',
  adminDiagBrowserRemedyClipboardReason1:
    'navigator.clipboard.writeText está indisponível e o botão não apresenta uma mensagem quando a cópia falha.',
  adminDiagBrowserRemedyOfflineReason1:
    'navigator.onLine indica false. O navegador não tem uma interface de rede que possa utilizar.',
  adminDiagBrowserRemedyCspStep1:
    'Recarregue a página com a consola aberta e repita a operação. A consola identifica a diretiva e o recurso bloqueado.',
  adminDiagBrowserRemedyCspStep2:
    'Se a política bloqueou um recurso da aplicação, volte a publicar a política e a aplicação a partir da mesma revisão. Compare as duas versões em «Ambiente e configuração».',
  adminDiagBrowserRemedyCspStep3:
    'Se o recurso bloqueado veio de uma extensão do navegador, não é necessário alterar a política do servidor.',
  adminDiagBrowserRemedyCspReason1:
    'O navegador emitiu um evento securitypolicyviolation, que esta página contabilizou.',
  adminDiagBrowserRemedyCspReason2:
    'O painel regista a diretiva e se foi aplicada. O recurso bloqueado e a sua origem ficam fora da recolha.',
  adminDiagBrowserRemedyAssistantStep1:
    'Consulte o código e a fase da falha. QUOTA_EXCEEDED assinala falta de espaço e SYNC_FAILED indica que falhou um ponto de gravação da sincronização.',
  adminDiagBrowserRemedyAssistantStep2:
    'Compare a utilização com os limites acima. CHAT_LIMIT refere-se ao número de conversas, WRITER_LIMIT aos escritores por conversa, STORAGE_RECORD_LIMIT aos registos dos escritores, STORAGE_SIZE_LIMIT ao catálogo serializado e RECORD_SIZE_LIMIT a um registo individual. O Lixo e os grupos eliminados não contam para os limites ativos. O espaço físico retido é apresentado em separado. A limpeza definitiva remove os dados dos escritores e mantém marcadores de eliminação pequenos.',
  adminDiagBrowserRemedyAssistantStep3:
    'Mantenha o separador afetado aberto. As mensagens por guardar podem existir apenas em memória. Depois de resolver a causa, volte a tentar guardar.',
  adminDiagBrowserRemedyAssistantReason1:
    'Falhou uma gravação desta conversa. Uma gravação bem-sucedida noutra conversa não elimina esta falha.',
  adminDiagBrowserRemedyInsecure:
    'Sirva a aplicação por HTTPS ou abra-a em localhost. Restabelecer um contexto seguro torna a disponibilizar as API que o navegador restringiu.',
  adminDiagBrowserRemedyCryptoInsecure:
    'Restabeleça um contexto seguro para que a Web Crypto volte a estar disponível.',
  adminDiagBrowserRemedyCryptoMissing:
    'Atualize o navegador ou remova a extensão que substitui window.crypto. Sem crypto.subtle, este navegador não consegue abrir um cofre encriptado.',
  adminDiagBrowserRemedyCryptoFailed:
    'Teste num perfil limpo e atualizado. A presença de crypto.subtle pode ocultar uma falha que só se manifesta ao executar a operação.',
  adminDiagBrowserRemedyTransport:
    'A sincronização em tempo real requer Worker, WebSocket e IndexedDB. Falta {{missing}} neste navegador. As notas continuam a sincronizar por HTTP.',
  adminDiagBrowserRemedyStorageWrite:
    'Permita que este site guarde dados no navegador. Sem acesso de escrita ao localStorage, as preferências e definições locais não persistem.',
  adminDiagBrowserRemedyStorageQuota:
    'Liberte espaço antes de sincronizar um cofre grande. Ao atingir a quota desta origem, as escritas podem falhar durante o carregamento.',
  adminDiagBrowserRemedyClock:
    'Sincronize o relógio do dispositivo para que a validade dos tokens e bilhetes de socket seja verificada corretamente.',
  adminDiagBrowserRemedyCookies:
    'Permita os cookies para este site. A aplicação precisa deles para manter a sessão iniciada.',
  adminDiagBrowserRemedyClipboard: 'Selecione o texto diretamente no separador «Relatório copiável» para o copiar.',
  adminDiagBrowserRemedyOffline:
    'Restabeleça a ligação à rede antes de interpretar as leituras que dependem do servidor.',
  adminDiagBrowserRemedyCsp:
    'Abra a consola do navegador para ver o recurso bloqueado. As linhas de diretivas identificam a regra do cabeçalho de segurança enviado pelo servidor Web.',
  adminDiagBrowserRemedyAssistant: 'Abra a conversa afetada e siga o aviso de gravação antes de tentar novamente.',
  adminDiagBrowserRemedyInsecureStep1:
    'Configure TLS à frente do contentor, por exemplo com um proxy inverso e um certificado de confiança, e abra a aplicação por HTTPS.',
  adminDiagBrowserRemedyInsecureStep2:
    'Para testar localmente, use http://localhost ou http://127.0.0.1. Os endereços de loopback são tratados como seguros mesmo por HTTP.',
  adminDiagBrowserRemedyInsecureStep3:
    'Um nome na rede local precisa de um certificado de confiança. Ignorar um aviso sobre um certificado autoassinado não restabelece o contexto seguro.',
  adminDiagBrowserRemedyInsecureReason1:
    'window.isSecureContext indica false. O navegador restringiu as API que exigem um contexto seguro.',
  adminDiagBrowserRemedyInsecureReason2Loopback:
    'A origem usa loopback. Este resultado é invulgar, pelo que deve verificar se um proxy ou extensão está a alterar a página.',
  adminDiagBrowserRemedyInsecureReason2:
    'A origem fica fora do loopback. O HTTP simples não constitui um contexto seguro neste endereço.',
  adminDiagBrowserRemedyCryptoInsecureStep1:
    'Sirva a aplicação por HTTPS ou abra-a em localhost. A indicação sobre o contexto inseguro descreve a mesma causa.',
  adminDiagBrowserRemedyCryptoInsecureReason1:
    'crypto.subtle está ausente e window.isSecureContext indica false. O navegador retira crypto.subtle fora de um contexto seguro.',
  adminDiagBrowserRemedyCryptoMissingStep1:
    'Atualize o navegador ou o WebView. A ausência da Web Crypto num contexto seguro pode indicar uma versão antiga.',
  adminDiagBrowserRemedyCryptoMissingStep2:
    'Experimente um perfil limpo, com as extensões desativadas. Uma extensão pode estar a substituir window.crypto.',
  adminDiagBrowserRemedyCryptoMissingStep3:
    'Se usa um WebView incorporado, verifique a aplicação anfitriã. Esta pode expor uma implementação parcial da Web Crypto.',
  adminDiagBrowserRemedyCryptoMissingReason1: 'A página indica um contexto seguro, mas crypto.subtle está ausente.',
  adminDiagBrowserRemedyCryptoFailedStep1:
    'Experimente um perfil limpo, com as extensões desativadas. Uma extensão pode estar a substituir window.crypto por uma implementação incompleta.',
  adminDiagBrowserRemedyCryptoFailedStep2:
    'Atualize o navegador e volte a executar os diagnósticos. A linha da operação mostra se houve erro, tempo limite ou um resultado incorreto.',
  adminDiagBrowserRemedyCryptoFailedStep3:
    'Se usa um WebView incorporado, comunique a implementação parcial da Web Crypto a quem mantém a aplicação anfitriã.',
  adminDiagBrowserRemedyCryptoFailedReason1:
    'O navegador não devolveu o resultado esperado num teste de SHA-256, AES-GCM ou geração de números aleatórios seguros.',
  adminDiagBrowserFindingInsecureContextTitle: 'Esta página não é um contexto seguro',
  adminDiagBrowserFindingInsecureContextDetail:
    'O navegador restringiu as API desta origem. A Web Crypto, os service workers, as chaves de acesso, a área de transferência e o armazenamento persistente podem deixar de estar disponíveis em simultâneo. Corrija primeiro o contexto seguro.',
  adminDiagBrowserFindingWebCryptoUnavailableTitle: 'A Web Crypto está indisponível neste navegador',
  adminDiagBrowserFindingWebCryptoUnavailableDetail:
    'A aplicação requer a Web Crypto para aceder a cofres encriptados. Este navegador não pode abrir um cofre existente nem escrever nele.',
  adminDiagBrowserFindingWebCryptoFailedTitle: 'Uma operação da Web Crypto falhou',
  adminDiagBrowserFindingWebCryptoFailedDetail:
    'A API está presente e a operação testada não devolveu o resultado esperado. Uma verificação que procure apenas a API pode indicar que está disponível.',
  adminDiagBrowserFindingRealtimeUnavailableTitle: 'Este navegador não suporta a sincronização em tempo real',
  adminDiagBrowserFindingRealtimeUnavailableDetail:
    'A ligação em tempo real requer Worker, WebSocket e IndexedDB. Falta pelo menos um destes componentes. As notas continuam a sincronizar por HTTP.',
  adminDiagBrowserFindingStorageUnwritableTitle: 'Esta origem não consegue escrever no localStorage',
  adminDiagBrowserFindingStorageUnwritableDetail:
    'O valor de teste escrito não pôde ser recuperado. As preferências e definições locais podem perder-se ao recarregar a aplicação.',
  adminDiagBrowserFindingStorageQuotaTitle: 'Esta origem está perto do limite de armazenamento',
  adminDiagBrowserFindingStorageQuotaDetail:
    'Ao atingir o limite, as escritas podem falhar. Sem armazenamento persistente, o navegador pode eliminar os dados locais desta origem, incluindo os de um cofre grande.',
  adminDiagBrowserFindingStorageQuotaPersistentDetail:
    'Ao atingir o limite, o navegador começará a recusar escritas. O armazenamento persistente protege a base de dados local contra a remoção. Liberte espaço antes de uma sincronização grande.',
  adminDiagBrowserFindingCookiesDisabledTitle: 'Os cookies estão desativados neste navegador',
  adminDiagBrowserFindingCookiesDisabledDetail:
    'O início de sessão utiliza cookies. Sem eles, a sessão não se mantém e a aplicação pode voltar de imediato ao ecrã de início de sessão.',
  adminDiagBrowserFindingClipboardUnavailableTitle: 'O botão «Copiar relatório» está indisponível',
  adminDiagBrowserFindingClipboardUnavailableDetail:
    'O navegador não disponibiliza navigator.clipboard.writeText e o botão não mostra um erro quando a cópia falha. Pode selecionar diretamente o texto do relatório.',
  adminDiagBrowserFindingOfflineTitle: 'O navegador não tem ligação à rede',
  adminDiagBrowserFindingOfflineDetail:
    'As secções que dependem do servidor precisam desta ligação para obter dados. Uma leitura falhada aqui não confirma uma avaria no servidor.',
  adminDiagBrowserFindingCspBlockedTitle: 'A política de segurança de conteúdos bloqueou um recurso',
  adminDiagBrowserFindingCspBlockedDetail:
    'O navegador bloqueou pelo menos um script, estilo ou pedido sem interromper a página. As linhas de diretivas identificam a regra aplicada.',
  adminDiagBrowserFindingClockSkewTitle: 'O relógio deste dispositivo diverge do relógio do servidor',
  adminDiagBrowserFindingClockSkewDetail:
    'Os tokens e bilhetes de socket têm um prazo de validade. Uma diferença grande no relógio pode rejeitar credenciais válidas ou aceitar credenciais expiradas.',
  adminDiagBrowserFindingAssistantSaveFailedTitle: 'Não foi possível guardar uma conversa do Assistente',
  adminDiagBrowserFindingAssistantSaveFailedDetail:
    'Falhou uma gravação da conversa e este separador ainda não detetou uma nova tentativa bem-sucedida.',
  adminDiagValueNotReported: 'não comunicado',
  adminDiagValueNotPublished: 'nenhum ponto de acesso publica este valor',
  adminDiagValueUnrecognised: 'outro (não reconhecido)',
  adminDiagValueWithheld: 'ocultado (formato não reconhecido)',
  adminDiagValueYes: 'sim',
  adminDiagValueNo: 'não',
  adminDiagValueSet: 'definido',
  adminDiagValueUnset: 'não definido',
  adminDiagValueSecure: 'seguro',
  adminDiagValueInsecure: 'não seguro',
  adminDiagValueEnabled: 'ativado',
  adminDiagValueDisabled: 'desativado',
  adminDiagValueQualified: '{{status}} ({{reason}})',
  adminDiagValuePercentRange: '{{min}}–{{max}}%',
  adminDiagValuePercentAbove: 'mais de {{max}}%',
  adminDiagReasonSocketUp: 'o socket está ligado',
  adminDiagReasonNothingWithheld: 'nenhum dado foi ocultado',
  adminDiagReasonSocketInOtherTab: 'outro separador mantém a ligação por socket',
  adminDiagReasonConditionsMet: 'todas as condições estão satisfeitas',
  adminDiagReasonNoSyncRound: 'ainda não terminou nenhuma ronda de sincronização',
  adminDiagReasonNoTabSocket: 'este separador não está ligado por socket',
  adminDiagReasonNoTabBroadcast: 'este navegador não consegue consultar os outros separadores',
  adminDiagReasonTabNotWaiting: 'este separador não está em espera',
  adminDiagReasonBrowserHidesValue: 'este navegador não disponibiliza o valor',
  adminDiagReasonBrowserCannotQuery: 'este navegador não permite consultar o valor',
  adminDiagReasonNoServiceWorker: 'não há nenhum service worker registado nesta página',
  adminDiagReasonNoCacheStorage: 'esta página não tem acesso ao Cache Storage',
  adminDiagReasonNoComparablePageBuild: 'esta página não tem uma revisão de compilação para comparar',
  adminDiagReasonNoClientHints: 'este navegador não fornece client hints',
  adminDiagReasonRunCheckHere: 'execute a verificação neste painel',
  adminDiagReasonNoCheck: 'não há nada para testar aqui',
  adminDiagReasonNoComparableServerBuild: 'o servidor não indica uma compilação para comparar',
  adminDiagReasonNoSyncWorker: 'este separador não iniciou nenhum worker de sincronização',
  adminDiagReasonNoPageBuild: 'esta página não indica uma revisão de compilação',
  adminDiagReasonNoComparableWebBuild: 'a aplicação Web não indica uma compilação para comparar',
  adminDiagReasonNoAccountNote: 'esta conta não tem nenhuma nota para consultar',
  adminDiagReasonReadAnswered: 'a leitura recebeu resposta',
  adminDiagReasonNoDatabasePool: 'este controlador de base de dados não mantém um conjunto de ligações',
  adminDiagReasonInProcessProbe: 'é executado no mesmo processo, sem um ponto de acesso para testar',
  adminDiagReasonNoQueueConsumer: 'os eventos são distribuídos no próprio processo, sem consumir uma fila',
  adminDiagReasonInProcessBackend: 'o serviço de persistência é executado neste processo',
  adminDiagReasonNoGrpcFailure: 'não foi registada nenhuma falha de gRPC',
  adminDiagReasonRoleNamesHidden: 'o cliente não apresenta os nomes das funções',
  adminDiagReasonIncludedPlan: 'um plano incluído não expira',
  adminDiagBrowserSecureContext: 'Contexto seguro',
  adminDiagBrowserSecureContextDetail:
    'Fora de um contexto seguro, o navegador bloqueia em simultâneo a Web Crypto, os service workers, as chaves de acesso, a área de transferência e o armazenamento persistente. O HTTP numa rede local é uma causa comum. Os endereços de loopback são seguros mesmo por HTTP.',
  adminDiagBrowserPageScheme: 'Esquema da página',
  adminDiagBrowserPageSchemeDetail:
    'Indica como a página foi carregada. O HTTP funciona num endereço de loopback. Consulte a linha do contexto seguro para saber se esta página é considerada segura.',
  adminDiagBrowserLoopbackOrigin: 'Origem de loopback',
  adminDiagBrowserLoopbackOriginDetail:
    'Indica se a página veio de localhost, 127.0.0.1 ou [::1]. Nestes endereços, o HTTP é tratado como seguro. O nome do anfitrião é omitido do painel e do relatório.',
  adminDiagBrowserWebCrypto: 'Presença da Web Crypto',
  adminDiagBrowserWebCryptoDetail:
    'Esta linha verifica se a API existe. Os testes abaixo determinam se as operações criptográficas funcionam.',
  adminDiagBrowserSha256: 'SHA-256 de uma entrada fixa',
  adminDiagBrowserSha256Detail:
    'O navegador calculou o SHA-256 de 16 bytes fixos. «mismatch» indica que obteve um resultado diferente do esperado, embora a chamada tenha terminado.',
  adminDiagBrowserAesGcm: 'Importação, encriptação e desencriptação AES-GCM',
  adminDiagBrowserAesGcmDetail:
    'O teste importa uma chave AES-GCM de 256 bits, encripta 16 bytes e volta a desencriptá-los. Uma falha impede este navegador de ler ou guardar as notas encriptadas.',
  adminDiagBrowserSecureRandom: 'Geração de números aleatórios seguros',
  adminDiagBrowserSecureRandomDetail:
    'A chamada a crypto.getRandomValues verifica se um buffer de 16 bytes contém algum byte diferente de zero. As chaves, os nonces e os identificadores dependem desta função.',
  adminDiagBrowserWebSocket: 'Construtor WebSocket',
  adminDiagBrowserWebSocketDetail:
    'Esta linha verifica a capacidade do navegador. Consulte a secção WebSocket para ver o estado e as causas da ligação.',
  adminDiagBrowserWorker: 'Construtor Worker',
  adminDiagBrowserWorkerDetail:
    'A sincronização usa um worker. Sem esta função, a sincronização em tempo real não arranca e a desencriptação passa para a thread principal.',
  adminDiagBrowserIndexedDb: 'Presença do IndexedDB',
  adminDiagBrowserIndexedDbDetail:
    'Alguns perfis, incluindo janelas privadas do Firefox, podem expor a API e recusar open(). A abertura da base de dados real da aplicação confirma o acesso sem criar uma base de dados de teste.',
  adminDiagBrowserHeadingRequirements: 'Requisitos essenciais',
  adminDiagBrowserHeadingStorage: 'Armazenamento',
  adminDiagBrowserHeadingSupporting: 'Capacidades complementares',
  adminDiagBrowserHeadingPolicy: 'Política da página e estrutura da aplicação',
  adminDiagBrowserHeadingIdentity: 'Identidade do navegador',
  adminDiagBrowserHeadingClock: 'Relógio',
  adminDiagBrowserHeadingAssistant: 'Persistência das conversas do assistente',
  adminDiagBrowserRequirementsDescription:
    'Requisitos para executar a aplicação no navegador. Os testes de operações reais indicam um resultado. A mera presença de uma API não confirma que esta funcione.',
  adminDiagUiMeaningOk: 'a funcionar',
  adminDiagUiMeaningDegraded: 'a funcionar com limitações',
  adminDiagUiMeaningBroken: 'não funciona',
  adminDiagUiMeaningUnknown: 'não foi possível verificar porque faltou uma leitura esperada',
  adminDiagUiMeaningUntested: 'a verificação correspondente ainda não foi executada',
  adminDiagUiMeaningNa: 'não se aplica a este caso',
  adminDiagUiMeaningInfo: 'apenas contexto, sem conclusão',
  adminDiagUiReadingNoAnswer: 'sem resposta',
  adminDiagUiReadingNoAnswerDetail: 'esta versão pediu o valor e não recebeu resposta',
  adminDiagUiReadingUntested: 'não testado',
  adminDiagUiReadingUntestedDetail: 'a verificação correspondente ainda não foi executada',
  adminDiagUiReadingNothing: 'nada a comunicar',
  adminDiagUiReadingNothingDetail: 'a linha refere-se a algo que não aconteceu',
  adminDiagUiReadingUnavailable: 'indisponível aqui',
  adminDiagUiReadingUnavailableDetail:
    'nenhum ponto de acesso, funcionalidade do cliente ou API do navegador disponibiliza este valor',
  adminDiagUiReadingAnswered: 'Um valor na coluna de valores indica que a leitura foi recebida.',
  adminDiagUiCollapsedBlocks:
    'Os blocos que requerem atenção estão abertos. Expanda qualquer outro bloco para ler as respetivas linhas.',
  adminDiagUiCountByStatus: '{{count}} {{status}}',
  adminDiagUiNoRows: 'sem linhas',
  adminDiagUiFindingCount: 'Constatações: {{count}}',
  adminDiagUiEmptyBlock: 'Não foram recebidos dados para este bloco, pelo que não há uma conclusão.',
  adminDiagUiEmptySection: 'Não havia leituras disponíveis para esta secção, pelo que não há uma conclusão.',
  adminDiagUiCoverage:
    'Abrange a ligação em tempo real deste separador, o relatório que o servidor fornece sobre a configuração, a base de dados, a cache, as filas e os serviços internos, o acesso e espaço desta conta, os requisitos do navegador e as verificações indicadas. Não abrange outras contas, navegadores ou dispositivos, entrega de correio nem cópias de segurança.',
  adminDiagUiOverallOk: 'Tudo o que foi lido funciona e todas as verificações feitas passaram.',
  adminDiagUiOverallDegraded: 'Está a funcionar com limitações. Veja a primeira entrada em «O que requer atenção».',
  adminDiagUiOverallBroken: 'Pelo menos uma coisa não funciona. Veja a primeira entrada em «O que requer atenção».',
  adminDiagUiOverallUnknown:
    'Falta pelo menos uma leitura esperada. Não é possível confirmar o sucesso nem identificar uma avaria.',
  adminDiagUiOverallUntested:
    'O que foi lido está correto, mas pelo menos uma verificação ainda não foi executada. Execute todas as verificações para concluir o diagnóstico.',
  adminDiagUiOverallContext: 'Nenhuma observação permite concluir se funciona ou se falhou.',
  adminDiagUiConsentHelp:
    'Executa todas as verificações do separador Verificações uma a uma. As verificações só de leitura já foram executadas ao abrir o painel. Nenhuma lê, altera ou elimina notas ou ficheiros seus. As que escrevem dados são:',
  adminDiagUiNoActionsWithRows:
    'Nenhuma observação requer ação. O estado resulta de uma linha identificada no resumo por secção.',
  adminDiagUiNoActions: 'Nenhuma secção reportou uma falha, degradação, estado não testado ou desconhecido.',
  adminDiagUiAttentionHelp:
    'Mostra primeiro os casos mais graves, com uma entrada por problema. Cada entrada apresenta o problema e uma ação. Os passos e o raciocínio podem ser expandidos.',
  adminDiagUiChecksHelp:
    'Esta lista distingue os testes das informações recebidas. Cada verificação descreve o que faz antes da execução. As de leitura são executadas ao abrir o painel. As que escrevem dados só são executadas aqui ou através de «Executar todas as verificações». Nenhuma lê, altera ou elimina notas ou ficheiros seus.',
  adminDiagUiReportHelp:
    'Diagnóstico em Markdown para partilhar com o apoio ou num pedido de correção. Inclui resumo, prioridades, critérios de ativação, matriz de funcionalidades, presença de configuração, verificações e estados por linha. Pode ser publicado: contém nomes de variáveis, booleanos, códigos conhecidos, contagens limitadas e durações, sem URLs, anfitriões, portas, tokens ou chaves.',
  adminDiagUiCancelled:
    'Cancelado. As verificações seguintes não começaram. Os pedidos já enviados podem terminar e a limpeza de ficheiros temporários prossegue.',
  adminDiagUiEndpointTimeout:
    'O endpoint de diagnóstico de sincronização não respondeu em {{seconds}} segundos. O servidor aceitou o pedido mas não respondeu.',
  adminDiagUiTransportHttpOnly:
    'A ligação em tempo real não foi usada. As chamadas de sincronização, convites e colaboração usam HTTP.',
  adminDiagUiTransportConnectingHelp: 'A abrir o socket. Os pedidos usam HTTP até à autenticação.',
  adminDiagUiTransportAuthenticatingHelp:
    'O socket está aberto e a apresentar o bilhete. Ainda não foram negociadas operações.',
  adminDiagUiTransportReadyHelp: 'O socket está ativo e transporta as operações negociadas abaixo.',
  adminDiagUiTransportDegradedHelp: 'O socket está ativo, mas algumas operações recorrem a HTTP.',
  adminDiagUiTransportFallbackHelp:
    'A tentativa de ligação por socket terminou. Os pedidos usam HTTP até à próxima tentativa.',
  adminDiagUiTransportReconnectingHelp: 'A restabelecer o socket após uma falha. Os pedidos usam HTTP entretanto.',
  adminDiagUiTransportStandbyHelp:
    'Outro separador desta conta detém o socket em tempo real. Este separador usa HTTP até o outro fechar, altura em que assume o socket. Este comportamento é esperado.',
  adminDiagUiTransportUnavailableHelp: 'Este cliente não tem um transporte em tempo real. Todos os pedidos usam HTTP.',
  adminDiagUiTransportUnknownHelp: 'Estado de transporte desconhecido.',
  ...adminAccountDiagnostics,
  ...adminDiagnosticsExport,
}

export default adminDiagnosticsUi

export default {
  adminDiagCheckTitleNegotiation: 'Socket ativo deste separador',
  adminDiagCheckDescriptionNegotiation:
    'Não envia novos pedidos. Mostra se o socket em tempo real deste separador está ligado e que operações negociou.',
  adminDiagCheckTitleCapabilities: 'Descritor de capacidades',
  adminDiagCheckDescriptionCapabilities:
    'Lê o descritor público por HTTP (GET /v1/sockets/sync/capabilities). A operação é só de leitura.',
  adminDiagCheckTitleTicket: 'Bilhete do socket',
  adminDiagCheckDescriptionTicket:
    'Pede um bilhete descartável de curta duração para a sua sessão (POST /v1/sockets/sync/ticket), com um identificador de dispositivo temporário. O bilhete expira sem ser utilizado e o socket ativo mantém-se.',
  adminDiagCheckTitleControlPlane: 'Leitura autenticada do plano de controlo',
  adminDiagCheckDescriptionControlPlane:
    'Volta a consultar a interface de administração pelo método que a aplicação utiliza. Indica se o pedido de leitura passou por API_RPC no socket ou por HTTP.',
  adminDiagCheckTitleMarker: 'Marcador da implementação',
  adminDiagCheckDescriptionMarker:
    'Usa o marcador que este painel já obteve de /.well-known/srn-deployment.json para identificar o commit em execução no servidor desta página. A atualização volta a obtê-lo.',
  adminDiagCheckTitleAppShell: 'Versão da aplicação neste separador',
  adminDiagCheckDescriptionAppShell:
    'Compara o commit do código deste separador com o marcador da implementação obtido do servidor, que nunca vem da cache. Não envia pedidos.',
  adminDiagCheckTitleSyncWorker: 'Versão do worker de sincronização',
  adminDiagCheckDescriptionSyncWorker:
    'Compara o commit da página com o indicado pelo worker ao iniciar. O worker trata da sincronização em tempo real e das transferências de ficheiros. Não envia pedidos.',
  adminDiagCheckTitleServerBuild: 'Versões da aplicação Web e do servidor',
  adminDiagCheckDescriptionServerBuild:
    'Lê a resposta de disponibilidade da API por HTTP (GET /healthcheck/readiness) e compara o commit do servidor com o da aplicação Web. A operação é só de leitura.',
  adminDiagCheckTitleSync: 'Ida e volta da sincronização',
  adminDiagCheckDescriptionSync:
    'Executa a sincronização habitual e identifica o transporte usado. Envia apenas alterações já efetuadas e ainda por sincronizar.',
  adminDiagCheckTitleRevisions: 'Leitura do histórico de revisões',
  adminDiagCheckDescriptionRevisions:
    'Pede a lista de revisões de uma nota existente por HTTP (GET /v2/items/…/revisions). Não abre o conteúdo das revisões. É ignorada se a conta não tiver notas.',
  adminDiagCheckTitleFileTransfer: 'Ida e volta da transferência de ficheiros',
  adminDiagCheckDescriptionFileTransfer:
    'Carrega por HTTP um objeto temporário de {{size}} KiB de dados aleatórios, lê-o em dois pedidos parciais e compara todos os bytes. Também verifica o socket se este tiver negociado FILES_V1. Tenta sempre eliminar o objeto e indica se a eliminação falhar. Os seus ficheiros ficam intactos.',
  adminDiagCheckCompletedNote: '{{detail}} O que esta verificação faz: {{description}}',
  adminDiagCheckWritesTicket: 'gera um bilhete de curta duração para o socket que expira sem ser utilizado',
  adminDiagCheckWritesFileTransfer:
    'carrega um ficheiro temporário de {{size}} KiB de dados aleatórios, lê-o e elimina-o',
  adminDiagCheckWritesOther: 'executa «{{check}}»',
  adminDiagEffortAccount: 'Definição administrativa',
  adminDiagEffortRestart: 'Configurar e reiniciar',
  adminDiagEffortRebuild: 'Recompilação necessária',
  adminDiagEffortPeer: 'Outro serviço',
  adminDiagEffortDevice: 'Neste dispositivo',
  adminDiagEffortClientUpdate: 'Atualização do cliente',
  adminDiagEffortServerUpgrade: 'Servidor mais recente',
  adminDiagEffortUnavailable: 'Sem correção local',
  adminDiagEffortWait: 'Temporário',
  adminDiagEffortNoAction: 'Nenhuma ação necessária',
  adminDiagEffortMissing: 'Esta versão do cliente não inclui instruções de correção para este resultado.',
}

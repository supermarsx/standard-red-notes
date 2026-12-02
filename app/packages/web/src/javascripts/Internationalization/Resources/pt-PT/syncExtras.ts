export default {
  syncOverviewTab: 'Visão geral',
  syncOverviewTitle: 'Sincronização',
  syncOverviewDescription:
    'Veja o que está sincronizado com a sua conta e o que está guardado neste dispositivo. Escolha os elementos que pretende manter localmente.',
  syncStatusLabel: 'Estado',
  syncLastSuccessful: 'Última sincronização bem-sucedida',
  syncSignedOut: 'Sessão não iniciada',
  syncItemType: 'Tipo',
  syncTotalsHeader: 'Sincronizados · Apenas neste dispositivo',
  syncNotesCountLabel: 'Notas',
  syncTagsCountLabel: 'Etiquetas',
  syncFilesCountLabel: 'Ficheiros',
  syncTotalsLabel: 'Total',
  syncAccountTooltip: 'Sincronizado com a sua conta',
  syncLocalOnlyTitle: 'Guardados apenas neste dispositivo',
  syncSyncedCount: '{{count, number}} sincronizados',
  syncSyncedCount_one: '{{count, number}} sincronizado',
  syncLocalCount: '{{count, number}} apenas neste dispositivo',
  syncManualTitle: 'Sincronização manual',
  syncManualSwitch: 'Sincronizar apenas quando selecionar «Sincronizar agora»',
  syncManualDescription:
    'Com esta opção ativa, as alterações ficam neste dispositivo até que as sincronize manualmente com a sua conta. A sincronização em segundo plano, a sincronização periódica e as atualizações em tempo real de outros dispositivos ficam em pausa. Desative esta opção para retomar a sincronização automática.',
  syncManualWarning: 'Pode perder as alterações por sincronizar',
  syncManualWarningDescription:
    'Com a sincronização manual ativa, as alterações mais recentes ficam apenas neste dispositivo. Se perder o dispositivo ou apagar os seus dados antes de sincronizar, perderá essas alterações. Selecione «Sincronizar agora» regularmente e antes de fechar a aplicação ou mudar de dispositivo.',
  syncNowButton: 'Sincronizar agora',
  syncNowDescription: 'Envie as alterações locais e receba as atualizações mais recentes da sua conta.',
  syncNowSignIn: 'Inicie sessão numa conta para sincronizar.',
  syncLastSyncedAt: 'Última sincronização em {{date}}.',
  syncNoPreviousSync: 'Ainda não houve sincronização nesta sessão',
  syncWorking: 'A sincronizar…',
  syncNowFailed: 'A sincronização falhou. Verifique a ligação e tente novamente.',
  syncNowComplete: 'Sincronização concluída.',
  syncSelectiveTab: 'Sincronização seletiva',
  syncSelectiveDescription:
    'Estes elementos são excluídos das sincronizações futuras. Os elementos mantidos apenas neste dispositivo desde antes do primeiro envio não têm cópia no servidor. Os elementos já sincronizados podem ainda ter dados encriptados no servidor.',
  syncSelectiveSignedOut:
    'Como ainda não iniciou sessão, tudo fica guardado neste dispositivo. Inicie sessão para começar a sincronizar.',
  syncSelectiveEmpty: 'Todas as notas, etiquetas e ficheiros estão a ser sincronizados com a sua conta.',
  syncThisItem: 'Sincronizar este elemento',
  syncConfigureSelective: 'Configurar a sincronização seletiva',
  syncConfigureSelectiveDescription:
    'Defina uma etiqueta ou pasta como local antes da primeira sincronização das respetivas notas para as manter neste dispositivo.',
  syncSelectiveHelpTitle: 'Como funciona',
  syncSelectivePreUpload:
    'Escolha as notas a manter localmente antes do primeiro envio. As notas já sincronizadas podem ter uma cópia encriptada no servidor.',
  syncSelectiveFileLimit:
    'Pode manter notas e ficheiros individuais neste dispositivo a partir do respetivo menu de opções. Os ficheiros com mais de 100 MB ficam automaticamente neste dispositivo.',
  syncNoTagsOrFolders: 'Ainda não tem etiquetas ou pastas.',
  syncUntitledItem: 'Sem título',
  syncLocalOnlyBadge: 'apenas neste dispositivo',
  syncNotesButton: 'Sincronizar notas',
  syncKeepLocalButton: 'Manter neste dispositivo',
  syncAlreadySynced: 'Já sincronizado',
  syncConflictsTab: 'Conflitos',
  syncItemKeptLocal: 'O elemento fica guardado apenas neste dispositivo.',
  syncItemWillSync: 'O elemento passará a ser sincronizado com a sua conta.',
  syncItemChangeFailed: 'Não foi possível alterar o estado de sincronização deste elemento.',
  syncTagKeptLocal: 'As notas desta etiqueta ou pasta ficam guardadas apenas neste dispositivo.',
  syncTagWillSync: 'As notas desta etiqueta ou pasta passarão a ser sincronizadas.',
  syncTagChangeFailed: 'Não foi possível alterar o estado de sincronização desta etiqueta ou pasta.',
  'syncState_local-only': 'Apenas neste dispositivo (sem conta)',
  syncState_online: 'Ligado',
  'syncState_login-needed': 'É necessário iniciar sessão',
  syncState_reconnecting: 'Conta online (a restabelecer ligação…)',
  syncState_offline: 'Conta online (sem ligação de momento)',
  syncConnectionTitle: 'Ligação de sincronização',
  syncTransportUsesSocket: 'As notas estão a ser sincronizadas por WebSocket.',
  syncTransportUsesHttp: 'As notas são sincronizadas por HTTP. Cada gravação envia um pedido.',
  syncTransportReportedReason: 'Motivo indicado: {{code}}.',
  syncTransportLabel_uninstalled: 'HTTP',
  syncTransportDetail_uninstalled: 'Este cliente utiliza HTTP para todos os pedidos.',
  syncTransportLabel_standingBy: 'HTTP (em espera)',
  syncTransportDetail_standingBy:
    'Outro separador está a utilizar o WebSocket desta conta. Este separador utiliza HTTP até que o outro seja fechado.',
  syncTransportLabel_HTTP_ONLY: 'HTTP',
  syncTransportDetail_HTTP_ONLY: 'Os pedidos de sincronização, convite e colaboração utilizam HTTP.',
  syncTransportLabel_CONNECTING: 'A estabelecer ligação',
  syncTransportDetail_CONNECTING: 'A abrir o WebSocket. Os pedidos utilizam HTTP até que a ligação seja autenticada.',
  syncTransportLabel_AUTHENTICATING: 'A autenticar',
  syncTransportDetail_AUTHENTICATING:
    'O WebSocket está aberto e a apresentar o seu bilhete de autenticação. As operações ainda estão por negociar.',
  syncTransportLabel_READY: 'WebSocket',
  syncTransportDetail_READY: 'A ligação WebSocket está ativa e trata as operações negociadas com o servidor.',
  syncTransportLabel_DEGRADED: 'WebSocket (funcionamento limitado)',
  syncTransportDetail_DEGRADED: 'A ligação WebSocket está ativa. Algumas operações utilizam HTTP.',
  syncTransportLabel_HTTP_FALLBACK: 'HTTP (ligação alternativa)',
  syncTransportDetail_HTTP_FALLBACK: 'Os pedidos utilizam HTTP até à próxima tentativa de ligação por WebSocket.',
  syncTransportLabel_HALF_OPEN: 'A restabelecer ligação',
  syncTransportDetail_HALF_OPEN: 'A ligação WebSocket está a ser restabelecida. Os pedidos utilizam HTTP entretanto.',
  'syncTransportReason_http-only': 'Este cliente está configurado para utilizar apenas HTTP.',
  'syncTransportReason_unsupported-browser':
    'O browser não tem suporte para os processos em segundo plano ou as ligações WebSocket de que a sincronização precisa.',
  'syncTransportReason_capability-unavailable':
    'O servidor indicou que a sincronização por WebSocket está indisponível.',
  'syncTransportReason_ticket-unavailable':
    'Não foi possível obter um bilhete de autenticação. Uma falha de rede ou um reinício do servidor pode ter causado este erro. Tente novamente.',
  'syncTransportReason_ticket-expired': 'O bilhete de autenticação expirou antes de ser utilizado.',
  'syncTransportReason_auth-failed': 'O servidor rejeitou o bilhete de autenticação ao estabelecer a ligação.',
  'syncTransportReason_proxy-failed':
    'A ligação WebSocket foi recusada ou interrompida durante a autenticação. Isto pode ocorrer quando um proxy impede o estabelecimento de ligações WebSocket.',
  'syncTransportReason_frame-too-large':
    'Um pedido excedeu o tamanho máximo permitido no WebSocket e foi reenviado por HTTP.',
  'syncTransportReason_result-too-large':
    'O resultado da operação excedeu o tamanho máximo permitido no WebSocket e foi recebido por HTTP.',
  'syncTransportReason_ack-timeout': 'O servidor não confirmou a receção a tempo.',
  'syncTransportReason_server-kill': 'O servidor encerrou a ligação WebSocket.',
  'syncTransportReason_reconnect-gap': 'A ligação de sincronização foi interrompida e precisa de ser restabelecida.',
  syncTransportReason_backpressure: 'A fila de pedidos ou a memória intermédia de envio atingiu o respetivo limite.',
  'syncTransportReason_outbox-unavailable':
    'O browser não conseguiu abrir ou utilizar o registo local de sincronização. As gravações pendentes são mantidas para recuperação.',
  'syncTransportReason_multi-tab-not-owner':
    'Outro separador está a utilizar o WebSocket desta conta. Este comportamento é esperado.',
  'syncTransportReason_worker-error': 'O processo de sincronização em segundo plano falhou.',
  'syncTransportReason_operation-unavailable':
    'O WebSocket está ativo, mas a operação necessária para este pedido ficou fora da negociação com o servidor.',
  'syncTransportReason_live-sync-disabled':
    'Um administrador desativou a sincronização em tempo real (LIVE_SYNC_ENABLED) nesta conta. A sincronização de notas utiliza HTTP. Os convites, as chamadas à API, a colaboração e os ficheiros continuam a funcionar.',
  'syncTransportReason_rate-limited':
    'O servidor fechou o WebSocket porque este cliente ultrapassou o limite de envio. Tente novamente após alguns instantes.',
  'syncTransportReason_server-policy':
    'O servidor recusou a ligação WebSocket devido à sua política de acesso. Consulte o diagnóstico do servidor antes de alterar as origens permitidas.',
  'syncTransportReason_frame-out-of-order':
    'O servidor rejeitou uma mensagem WebSocket recebida fora de ordem. A ligação será restabelecida antes de repetir as gravações pendentes.',
  'syncTransportReason_invalid-envelope':
    'O servidor rejeitou uma mensagem WebSocket inválida. Verifique se as versões do cliente e do servidor correspondem.',
  'syncTransportReason_sequence-exhausted':
    'A ligação WebSocket atingiu o limite de mensagens da sequência e tem de ser restabelecida.',
  'syncTransportReason_invite-ack-invalid':
    'O servidor rejeitou uma confirmação de receção de convites que não correspondia ao lote pendente.',
  'syncTransportReason_server-unavailable':
    'O servidor está temporariamente indisponível. Tente novamente dentro de instantes.',
  'syncTransportReason_socket-limit':
    'A conta atingiu o limite de ligações de sincronização, incluindo as dos seus outros dispositivos, ou o servidor libertou a reserva desta ligação.',
  'syncTransportReason_save-refused':
    'O servidor recusou a gravação por WebSocket antes de a efetuar. A gravação foi enviada por HTTP. As próximas gravações utilizarão HTTP por algum tempo antes de voltar a utilizar o WebSocket.',
  conflictStrategy_ask: 'Perguntar-me (rever cada conflito)',
  conflictStrategy_keepBoth: 'Manter ambas as cópias',
  conflictStrategy_keepLocal: 'Manter esta versão (local)',
  conflictStrategy_keepRemote: 'Manter a outra versão (remota)',
  conflictResolveFailed: 'Não foi possível resolver o conflito.',
  conflictUntitledNote: 'Nota sem título',
  conflictRecovered: 'Recuperada',
  conflictRecoveredDescription:
    'A nota original foi eliminada ou substituída durante a sincronização. Esta cópia contém as alterações por guardar. Mantenha-a para remover a marca de conflito ou elimine-a se já não precisar dela.',
  conflictKeepRecovered: 'Manter esta nota',
  conflictDeleteRecovered: 'Eliminar esta nota',
  conflictKeptRecovered: 'A nota recuperada foi mantida.',
  conflictDeletedRecovered: 'A nota recuperada foi eliminada.',
  conflictAutoMerged: 'O conflito foi resolvido por combinação automática.',
  conflictOverlapping: 'Foram detetadas alterações sobrepostas. Edite as secções assinaladas e guarde a combinação.',
  conflictAiUnusable: 'A combinação devolvida pela IA é inutilizável. Combine as duas versões manualmente.',
  conflictAiProposed: 'A IA propôs uma combinação. Reveja-a e edite-a antes de a guardar.',
  conflictAiFailed: 'A combinação por IA falhou. Combine as duas versões manualmente.',
  conflictMergedSaved: 'Nota combinada guardada.',
  conflictBadge: 'Conflito',
  conflictOtherDiffLabel: 'Outra versão (remota / original)',
  conflictLocalDiffLabel: 'Esta versão (local / cópia em conflito)',
  conflictKeepBoth: 'Manter ambas',
  conflictKeptLocal: 'Esta versão foi mantida.',
  conflictKeptRemote: 'A outra versão foi mantida.',
  conflictKeptBoth: 'Ambas as cópias foram mantidas.',
  conflictManualMerge: 'Combinação manual',
  conflictAutoMerge: 'Combinação automática',
  conflictAiMerging: 'A combinar por IA…',
  conflictAiMerge: 'Combinação por IA',
  conflictAiMergeTooltip: 'Enviar ambas as versões à IA e rever a combinação proposta',
  conflictAiReview: 'Rever a combinação proposta pela IA',
  conflictAiReviewDescription:
    'O fornecedor de IA que configurou recebeu ambas as versões. A combinação proposta pode omitir ou alterar conteúdo. Reveja-a e edite-a com atenção e selecione «Guardar nota combinada» para a aplicar.',
  conflictEditMerge:
    'Edite a nota combinada abaixo. As linhas assinaladas com <marker1/> / <marker2/> / <marker3/> contêm alterações sobrepostas que precisam de revisão manual. A primeira linha torna-se o título da nota.',
  conflictSaveMerged: 'Guardar nota combinada',
  conflictCancel: 'Cancelar',
  conflictTitle: 'Conflitos de sincronização',
  conflictIntroduction:
    'Se editar a mesma nota em dois dispositivos antes de sincronizar, ambas as cópias são mantidas e a versão divergente é assinalada como conflito. Compare as versões abaixo e escolha como resolver cada conflito.',
  conflictDefaultStrategyTitle: 'Estratégia de resolução predefinida',
  conflictDefaultStrategyDescription:
    'A sua preferência tem prioridade. Se escolher «Perguntar-me», aplica-se a predefinição do servidor, caso exista. Caso contrário, reveja os conflitos aqui.',
  conflictServerDefault: 'Predefinição do servidor: {{strategy}}.',
  conflictStrategyLabel: 'Estratégia',
  conflictAutoResolve: 'Resolver automaticamente conflitos futuros',
  conflictAutoResolveDescription:
    'Resolva automaticamente os novos conflitos com a estratégia ativa. A estratégia «Perguntar-me» requer sempre uma revisão manual.',
  conflictAiAssistance: 'Combinação assistida por IA',
  conflictAiAssistanceDescription:
    'Utilize o assistente de IA para combinar duas versões em conflito numa só nota. Esta funcionalidade está desativada por predefinição. Pode rever a combinação proposta antes de a aplicar.',
  conflictAiPrivacy: 'A combinação por IA envia ambas as versões ao fornecedor',
  conflictAiPrivacyDescription:
    'Ao utilizar a combinação por IA, o fornecedor que configurou recebe o conteúdo integral de ambas as versões. Os dados podem ser transmitidos sem encriptação de ponta a ponta. Reveja a combinação proposta antes de a aplicar. Mantenha esta opção desativada se alguma versão contiver informações sensíveis que prefira manter privadas.',
  conflictAiEnable: 'Ativar a combinação por IA',
  conflictAiEnableDescription:
    'Adiciona a ação «Combinação por IA» a cada conflito. Reveja e edite a proposta antes de a aplicar.',
  conflictAiAutoApply: 'Aplicar combinações por IA automaticamente (avançado)',
  conflictAiAutoApplyDescription:
    'Com a resolução automática ativa, as combinações por IA podem ser aplicadas sem revisão e substituir a nota. Esta opção está desativada por predefinição e requer a combinação por IA.',
  conflictCurrent: 'Conflitos atuais',
  conflictCurrentWithCount: 'Conflitos atuais ({{count, number}})',
  conflictNone: 'Não tem conflitos de sincronização por resolver.',
  settingsCommentsTitle: 'Comentários',
  settingsCommentIndicators: 'Mostrar indicadores de comentários',
  settingsCommentIndicatorsDescription:
    'Mostre marcadores de comentários no editor. Ao ocultá-los, pode continuar a consultar os comentários na barra lateral.',
  settingsCommentNotify: 'Notificar outros utilizadores por predefinição',
  settingsCommentNotifyDescription:
    'Selecione «Notificar outros utilizadores» por predefinição em novos comentários e respostas partilhados. Pode alterar a opção em cada comentário. Os comentários privados nunca enviam notificações.',
  settingsFileUploadPrivacy: 'Privacidade no envio de ficheiros',
  settingsStripImageMetadata: 'Remover metadados das imagens ao enviar',
  settingsStripImageMetadataDescription:
    'Remove os metadados EXIF, GPS e outros dados incorporados, como informações da câmara, localização e datas, antes de encriptar e enviar as imagens. As imagens JPEG e PNG são processadas sem perdas. Os restantes formatos são novamente codificados, o que pode reduzir a qualidade ou alterar o formato do ficheiro. Desative esta opção para enviar as imagens originais.',
  settingsReloadTitle: 'Recarregar a aplicação',
  settingsReloadSubtitle: 'Limpar a cache de ficheiros da aplicação e reiniciar',
  settingsReloadExplanation:
    'A aplicação guarda os seus scripts, estilos e tipos de letra em cache para poder abrir sem ligação. Limpe a cache para descarregar novas cópias se uma atualização tiver deixado ficheiros desatualizados ou danificados.',
  settingsReloadDataSafety:
    '<strong>As suas notas e a sua conta ficam intactas.</strong> As notas, os ficheiros, as chaves de encriptação, os dados da sessão e as alterações por sincronizar são guardados separadamente. A sua sessão permanece ativa.',
  settingsReloadOffline:
    'Parece estar sem ligação. Se limpar a cache agora, a aplicação pode ficar indisponível até voltar a ligar-se.',
  settingsReloadAction: 'Limpar a cache de ficheiros e recarregar a aplicação',
  settingsReloadProgress: 'A recarregar…',
  settingsReloadConfirm: 'Limpar a cache de ficheiros e recarregar a aplicação?',
  settingsReloadConfirmDescription:
    'Esta ação limpa a cache de scripts, estilos e tipos de letra e reinicia a aplicação para descarregar novas cópias.\n\nAs suas notas, os ficheiros, a conta e as alterações por sincronizar são guardados separadamente e serão mantidos.',
  settingsReloadConfirmOfflineDescription:
    'Esta ação limpa a cache de scripts, estilos e tipos de letra e reinicia a aplicação para descarregar novas cópias.\n\nAs suas notas, os ficheiros, a conta e as alterações por sincronizar são guardados separadamente e serão mantidos.\n\nParece estar sem ligação. Ao eliminar a cópia que permite utilizar a aplicação offline, esta pode ficar indisponível até voltar a ligar-se.',
  settingsReloadError: 'Não foi possível limpar os ficheiros em cache. {{error}}',
  settingsReloadErrorTitle: 'Falha ao recarregar a aplicação',
}

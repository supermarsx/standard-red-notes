const collabSession = {
  collabSessionSetupProtocolIncompatible: 'O protocolo do gateway de colaboração é incompatível com esta aplicação.',
  collabSessionSetupActivationMismatch: 'A ativação no gateway de colaboração não correspondeu à reserva.',
  collabSessionSetupReservationTimeout: 'A sala de colaboração encriptada não confirmou a reserva da sessão de edição.',
  collabSessionSetupReservationFailed: 'A sala de colaboração encriptada não conseguiu reservar uma sessão de edição.',
  collabSessionSetupReservationUnavailable: 'A reserva da sessão de edição não está disponível para ativação.',
  collabSessionSetupReservationExpired: 'A reserva de colaboração expirou antes de esta nota ficar pronta.',
  collabSessionSetupActivationTimeout: 'A sala de colaboração encriptada não confirmou a ativação da sessão de edição.',
  collabSessionSetupActivationFailed: 'A sala de colaboração encriptada não conseguiu ativar a sessão de edição.',
  collabSessionSetupEditorLeaseCanceled: 'A sessão de edição foi cancelada.',
  collabSessionSetupRoomChangedDuringReservation:
    'A versão da sala de colaboração mudou durante a reserva da sessão de edição.',
  collabSessionSetupRoomChangedDuringActivation:
    'A versão da sala de colaboração mudou durante a ativação da sessão de edição.',
  collabSessionSetupProtectedNote: 'Desbloqueie o acesso à nota protegida para usar a colaboração em direto.',
  collabSessionSetupAccountKeyMismatch:
    'A colaboração em direto foi interrompida porque a chave de encriptação da nota não corresponde à da conta.',
  collabSessionSetupVaultKeyMismatch:
    'A colaboração em direto foi interrompida porque a chave de encriptação da nota não corresponde à do cofre.',
  collabSessionSetupNoteTrashed: 'A colaboração em direto está desativada para notas na reciclagem.',
  collabSessionSetupInvalidRoomEpoch: 'O gateway de colaboração não forneceu uma versão válida da sala encriptada.',
  collabSessionSetupKeyChangedDuringStartup:
    'A chave de encriptação da nota mudou durante a preparação da colaboração.',
  collabSessionSetupVaultIdentitySyncing:
    'A colaboração em direto aguarda o fim da sincronização da identidade do cofre desta nota e das alterações pendentes.',
  collabSessionSetupNoteChangedDuringSync: 'A nota mudou durante a sincronização da colaboração.',
  collabSessionSetupKeyChangedDuringSync:
    'A chave de encriptação da nota mudou durante a sincronização da colaboração.',
  collabSessionSetupKeyChangedDuringReservation:
    'A chave de encriptação da nota mudou durante a reserva da sessão de edição.',
  collabSessionSetupKeyChangedBeforeActivation:
    'A chave de encriptação da nota mudou antes da ativação da colaboração.',
  collabSessionOfflineSummary: 'A colaboração em direto está inativa nesta nota.',
  collabSessionOffline: 'Colaboração em direto inativa',
  collabSessionOfflineDetail:
    'Esta nota não está a ser editada em direto. As alterações continuam a ser guardadas e sincronizadas normalmente.',
  collabSessionActive: 'Colaboração encriptada ativa',
  collabSessionActiveDetail: 'A edição em direto com encriptação de ponta a ponta está ativa.',
  collabSessionReconnectSummary:
    'A restabelecer a colaboração encriptada. As suas alterações continuam a ser guardadas.',
  collabSessionReconnect: 'A restabelecer a colaboração encriptada',
  collabSessionReconnectDetail:
    'A ligação para edição em direto foi interrompida e está a ser restabelecida. Entretanto, as suas alterações continuam a ser guardadas normalmente.',
  collabSessionWaitSummary: 'À espera da cópia da nota de um colaborador. A edição é retomada quando a cópia chegar.',
  collabSessionWait: 'À espera de um colaborador',
  collabSessionWaitDetail:
    'A nota está a ser editada em direto noutro local e a cópia ainda não chegou. Até lá, o editor está em modo de leitura. Se ninguém responder, este dispositivo assume a sessão em breve.',
  collabSessionPaused: 'Colaboração em direto em pausa',
  collabSessionPreparationPaused:
    'A sala encriptada ainda está a ser preparada, pelo que a edição em direto está em pausa. As suas alterações continuam a ser guardadas normalmente.',
  collabSessionPrepareSummary: 'A preparar a colaboração encriptada. Pode continuar a editar.',
  collabSessionPrepare: 'A preparar a colaboração encriptada',
  collabSessionPrepareDetail:
    'A sala com encriptação de ponta a ponta está a ser preparada. Pode continuar a editar entretanto.',
  collabSessionUnavailable: 'Colaboração encriptada indisponível',
  collabPresenceJoined: '{{name}} entrou nesta nota.',
  collabPresenceLeft: '{{name}} saiu desta nota.',
  collabSessionRetrying: 'A restabelecer a ligação de colaboração',
  collabSessionRestoring: 'A restaurar a colaboração',
  collabSessionRecoveryReason: 'A sala encriptada ainda não recuperou.',
  collabSessionRecoveryPausedDetail:
    '{{reason}} A edição é retomada quando um dispositivo puder guardar pela ligação. Se o problema persistir, verifique a ligação.',
  collabSessionRecoveringDetail:
    'A sala encriptada está a recuperar. A edição é retomada quando um dispositivo puder guardar pela ligação. As alterações pendentes ficam neste dispositivo.',
  collabSessionReadonlySummary:
    'A preparar a colaboração encriptada. A edição começa quando um dispositivo puder guardar pela ligação.',
  collabSessionReadonlyDetail:
    'A edição está em modo de leitura até a sala encriptada e o dispositivo que guarda estarem prontos. Verifique a ligação se a preparação não terminar.',
  collabSessionRetriesPaused:
    '{{reason}} As tentativas automáticas estão em pausa e serão retomadas quando voltar a este separador ou editar a nota.',
  collabSessionSentence: '{{heading}}.',
  collabSessionWithReason: '{{heading}}. {{reason}}',
  collabSessionAttendanceMore: '{{names}} e mais {{more, number}}',
  collabSessionAttending_one: '{{count, number}} colaborador nesta nota: {{names}}.',
  collabSessionAttending_other: '{{count, number}} colaboradores nesta nota: {{names}}.',
  collabSessionAttendingReconnect_one: '{{count, number}} colaborador a restabelecer a ligação: {{names}}.',
  collabSessionAttendingReconnect_other: '{{count, number}} colaboradores a restabelecer a ligação: {{names}}.',
  collabSessionAttendingReconnectAlso: 'A restabelecer a ligação ({{count, number}}): {{names}}.',
  collabSessionAttendanceAccess_one: '{{count, number}} outra pessoa tem acesso a esta nota.',
  collabSessionAttendanceAccess_other: '{{count, number}} outras pessoas têm acesso a esta nota.',
  collabSessionAttendanceNobody: 'Neste momento, não está mais ninguém nesta nota.',
  collabSessionReasonAccess:
    'A colaboração em direto está disponível para os proprietários de notas com sessão iniciada e para os membros de cofres partilhados com permissão de edição.',
  collabSessionReasonCrypto: 'A colaboração em direto está indisponível porque este cliente não suporta WebCrypto.',
  collabSessionReasonSignIn: 'Inicie sessão para usar a colaboração em direto.',
  collabSessionReasonTransport:
    'A colaboração em direto está desligada e volta a tentar quando a ligação ao gateway encriptado for restabelecida.',
  collabSessionReasonKey: 'Desbloqueie ou sincronize a chave de encriptação da nota para usar a colaboração em direto.',
  collabSessionReasonNoGateway:
    'A colaboração em direto está indisponível nesta instalação porque não foi configurado um gateway em tempo real.',
  collabSessionReasonWaitingForNoteBody:
    'A colaboração em direto aguarda o carregamento de todo o conteúdo encriptado da nota.',
  collabSessionReasonNoteMissing: 'A colaboração em direto foi interrompida porque a nota já não existe.',
  collabSessionReasonUnconfirmedRevision:
    'A colaboração em direto não conseguiu confirmar que a versão atual da nota no servidor estava livre de alterações pendentes. Sincronize e tente novamente.',
  collabSessionReasonUnstableRevision:
    'A colaboração em direto não conseguiu obter uma versão atual estável da nota. Sincronize e tente novamente.',
  collabSessionReasonSecureRoomFailed: 'A colaboração em direto não conseguiu estabelecer uma sala segura.',
  collabSessionReasonAuthorizationThrottled:
    'A colaboração em direto está temporariamente limitada. Voltará a tentar automaticamente.',
  collabSessionReasonAuthorizationDenied:
    'O servidor não autorizou a edição em direto desta nota. É necessária permissão de edição.',
  collabSessionReasonAuthorizationUnavailable:
    'A autorização da colaboração em direto está temporariamente indisponível. Será feita uma nova tentativa automática.',
  collabSessionReasonAuthorizationInvalid:
    'O gateway de colaboração não forneceu uma autorização válida para a sala encriptada.',
  collabSessionReasonWaitingForSaver:
    'A colaboração em direto está em modo só de leitura enquanto a sala aguarda um dispositivo que possa guardar alterações através da ligação.',
  collabSessionRoomChangedDuringReconnect: 'A sala mudou enquanto a colaboração em direto restabelecia a ligação.',
  collabSessionRoomResetAgain:
    'A sala foi reiniciada novamente enquanto esta nota se ligava. Sincronize e tente novamente.',
  collabSessionIdentityChangedDuringReconnect:
    'A sessão iniciada ou a chave de encriptação da nota mudou enquanto a colaboração restabelecia a ligação.',
  collabSessionReconnectAccessRevoked:
    'A colaboração em direto foi interrompida porque o acesso à nota foi revogado ou a chave de encriptação foi alterada. Verifique o acesso à nota antes de restabelecer a ligação.',
  collabSessionReconnectAuthorizationRejected:
    'O servidor rejeitou a autorização de colaboração desta nota. Verifique o acesso à nota antes de restabelecer a ligação.',
  collabSessionReconnectEditingDenied:
    'O servidor não autorizou a edição em direto desta nota. Verifique o acesso à nota antes de restabelecer a ligação.',
  collabSessionFailureNoteTransferLimit:
    'A colaboração em direto foi interrompida. Esta nota excede o limite seguro de transferência em tempo real.',
  collabSessionFailureProtocolIncompatible:
    'A colaboração em direto foi interrompida. O protocolo do gateway é incompatível.',
  collabSessionFailureLocalUpdateLimit:
    'A colaboração em direto foi interrompida. Uma atualização local excede o limite seguro de transferência em tempo real.',
  collabSessionFailureLocalEncryptionQueueLimit:
    'A colaboração em direto foi interrompida. A fila de encriptação das alterações locais em tempo real está cheia.',
  collabSessionFailurePendingLocalTransferLimit:
    'A colaboração em direto foi interrompida. As alterações locais pendentes excedem o limite seguro de transferência em tempo real.',
  collabSessionFailureLocalMergeFailed:
    'A colaboração em direto foi interrompida. Não foi possível combinar com segurança as alterações locais pendentes.',
  collabSessionFailurePresenceLimit:
    'A colaboração em direto foi interrompida. Os dados de presença local excedem o limite seguro em tempo real.',
  collabSessionFailureLocalRetryQueueLimit:
    'A colaboração em direto foi interrompida. A fila de reenvio das alterações locais está cheia.',
  collabSessionFailureFailedLocalTransferLimit:
    'A colaboração em direto foi interrompida. As alterações locais cujo envio falhou excedem o limite seguro de transferência em tempo real.',
  collabSessionFailureLocalRequeueFailed:
    'A colaboração em direto foi interrompida. Não foi possível voltar a colocar em fila, de forma segura, as alterações locais cujo envio falhou.',
  collabSessionFailureDocumentUpdateStateLimit:
    'A colaboração em direto foi interrompida. Uma atualização do documento excede o limite seguro de tamanho do estado em tempo real.',
  collabSessionFailureNoteStateLimit:
    'A colaboração em direto foi interrompida. Esta nota excede o limite seguro de tamanho do estado em tempo real.',
  collabSessionFailureRemoteStateLimit:
    'A colaboração em direto foi interrompida. Uma atualização de outro dispositivo excede o limite seguro de tamanho do estado em tempo real.',
  collabSessionFailureRemoteTransferLimit:
    'A colaboração em direto foi interrompida. Uma atualização de outro dispositivo excede o limite seguro de transferência em tempo real.',
  collabSessionFailureRoomEpochChanged:
    'A colaboração em direto foi interrompida. A versão da sala encriptada mudou. Restabeleça a ligação para continuar.',
  collabSessionFailureSenderCapacity:
    'A colaboração em direto foi interrompida. A sala encriptada excedeu o número seguro de dispositivos emissores.',
  collabSessionReasonWithAutoRetry: '{{reason}} A colaboração em direto voltará a tentar automaticamente.',
  'collabSessionDenial-epoch-mismatch':
    'A sala de colaboração foi reiniciada enquanto esta nota se estava a ligar. A tentar novamente com a sala atual.',
  'collabSessionDenial-security-revoked':
    'A colaboração em direto foi recusada porque o acesso a esta nota foi revogado ou a chave de encriptação foi alterada.',
  'collabSessionDenial-rate-limited':
    'O gateway de colaboração está a limitar a frequência dos pedidos desta ligação. A colaboração em direto voltará a tentar em breve.',
  'collabSessionDenial-relay-unhealthy':
    'O serviço de retransmissão do gateway de colaboração está indisponível neste momento. A colaboração em direto voltará a tentar.',
  'collabSessionDenial-capability-invalid':
    'O gateway de colaboração rejeitou a autorização de edição desta nota. É necessária permissão de edição.',
  'collabSessionDenial-capability-expired':
    'A autorização de colaboração expirou. A verificar o acesso atual e a renovar a sala encriptada.',
  'collabSessionDenial-room-full':
    'Esta nota já atingiu o número máximo de colaboradores em direto. A colaboração em direto voltará a tentar.',
  'collabSessionDenial-reservation-expired':
    'A reserva de colaboração expirou antes de esta nota terminar a sincronização. A colaboração em direto voltará a tentar.',
  'collabSessionDenial-room-limit':
    'Esta ligação atingiu o limite de salas de colaboração em direto. A colaboração em direto voltará a tentar.',
  'collabSessionDenial-policy': 'O servidor não autorizou uma sessão de edição para esta nota.',
  collabSessionAttending_many: '{{count, number}} colaboradores nesta nota: {{names}}.',
  collabSessionAttendingReconnect_many: '{{count, number}} colaboradores a restabelecer a ligação: {{names}}.',
  collabSessionAttendanceAccess_many: '{{count, number}} outras pessoas têm acesso a esta nota.',
}

export default collabSession

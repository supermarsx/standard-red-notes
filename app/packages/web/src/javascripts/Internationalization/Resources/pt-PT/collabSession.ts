const collabSession = {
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
  collabSessionAttending_many: '{{count, number}} colaboradores nesta nota: {{names}}.',
  collabSessionAttendingReconnect_many: '{{count, number}} colaboradores a restabelecer a ligação: {{names}}.',
  collabSessionAttendanceAccess_many: '{{count, number}} outras pessoas têm acesso a esta nota.',
}

export default collabSession

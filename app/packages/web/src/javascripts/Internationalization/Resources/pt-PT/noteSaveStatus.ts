const noteSaveStatus = {
  noteSaveSaving: 'A guardar…',
  noteSaveSaved: 'Todas as alterações foram guardadas',
  noteSaveSavedOffline: 'Todas as alterações foram guardadas offline',
  noteSaveLarge: 'A nota é demasiado grande',
  noteSaveLargeDetail: 'A sincronização será menos frequente. As alterações continuarão a ser guardadas offline.',
  noteSaveSyncUnavailable: 'Sincronização indisponível',
  noteSaveOfflineDetail: 'Alterações guardadas offline',
  noteSaveClearSkipped: 'A eliminação do conteúdo não foi guardada',
  noteSaveClearKept: 'A versão guardada continua disponível.',
  noteSaveDeleted: 'Nota eliminada',
  noteSaveRecoveredDetail:
    'Esta nota foi eliminada, provavelmente noutro dispositivo ou separador. O texto por guardar foi preservado automaticamente numa nova nota com o título «{{title}}». As próximas alterações neste editor não serão guardadas.',
  noteSaveReidentified: 'Nota com novo identificador',
  noteSaveReidentifiedDetail:
    'A nota recebeu automaticamente um novo identificador e o conteúdo está seguro. O título da nota é agora «{{title}}». Este editor deixou de estar associado à nota. Abra a nova cópia para continuar a editar. As próximas alterações neste editor não serão guardadas.',
  noteSaveDeletedDetail:
    'Esta nota foi eliminada, provavelmente noutro dispositivo ou separador. As próximas alterações neste editor não serão guardadas.',
  noteSaveClearQuestion: 'Esta edição remove todo ou quase todo o conteúdo da nota. Guardar a alteração?',
  noteSaveClearTitle: 'Confirmar a eliminação do conteúdo da nota',
  noteSaveClearAccept: 'Guardar mesmo assim',
  noteSaveClearCancel: 'Manter a versão guardada',
  noteSaveLocalIssue: 'Problema ao guardar offline',
  noteSaveLocalDetail: 'As alterações não foram guardadas',
  noteSaveRelayIssue: 'Sincronização com colaboradores pendente',
  noteSaveRelayDetail:
    'A nota foi guardada neste dispositivo, mas não foi possível enviar as alterações da colaboração em tempo real.',
}

export default noteSaveStatus

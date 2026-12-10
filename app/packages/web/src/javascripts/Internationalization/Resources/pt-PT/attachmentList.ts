const attachmentList = {
  attachmentListTitle: 'Anexos',
  attachmentListCount: 'Anexos ({{count, number}})',
  attachmentListCloseCount: 'Fechar anexos ({{count, number}})',
  attachmentListClose: 'Fechar anexos',
  attachmentListBadgeOverflow: '{{count, number}}+',
  attachmentListDownloadNamed: 'Transferir {{name}}',
  attachmentListPreview: 'Pré-visualizar',
  attachmentListDownloading: 'A transferir o ficheiro «{{name}}»',
  attachmentListDownloadingCache: 'A transferir o ficheiro «{{name}}» da cache',
  attachmentListDownloadingBackup: 'A transferir o ficheiro «{{name}}» da cópia de segurança',
  attachmentListProgress: '{{status}} ({{percent}})',
  attachmentListDownloadedNamed: 'Ficheiro «{{name}}» transferido com sucesso',
  attachmentListDownloaded: 'Ficheiro transferido com sucesso',
  attachmentListDownloadedBackup: 'Ficheiro transferido com sucesso da cópia de segurança local',
  attachmentListDownloadFailure: 'Ocorreu um erro ao transferir o ficheiro.',
  fileDownloadInvalidMetadata:
    'As informações da transferência encriptada do ficheiro estão em falta ou são inválidas.',
  fileDownloadServerConfiguration:
    'O endereço do servidor de ficheiros está em falta ou é inválido. Verifique a configuração do servidor.',
  fileDownloadUnexpectedResponse:
    'O servidor de ficheiros devolveu dados que não correspondem às informações do ficheiro encriptado.',
  fileDownloadAuthenticationFailed: 'A aplicação não conseguiu verificar ou desencriptar o ficheiro transferido.',
  fileDownloadTransferFailed: 'A transferência falhou antes de a aplicação poder verificar o ficheiro.',
  fileDownloadIncomplete: 'A transferência terminou antes de o ficheiro completo ser recebido.',
  attachmentListDownloadFailureDetail: 'Não foi possível transferir o ficheiro: {{detail}}',
  fileStorageUnavailable: 'O armazenamento local de ficheiros está indisponível neste dispositivo.',
  attachmentListDownloadCancelled: 'A transferência foi cancelada.',
  archiveDownloadEntryFailed: 'Não foi possível adicionar «{{name}}» ao arquivo ZIP.',
  fileStorageOtherDevice: 'Este ficheiro está guardado noutro dispositivo e não está disponível aqui.',
  fileStorageQuota: 'Não há espaço suficiente neste dispositivo para guardar o ficheiro.',
  fileStorageSaveFailed: 'Não foi possível guardar o ficheiro no armazenamento local.',
  fileStorageLocalIntegrity: 'A aplicação não conseguiu verificar a integridade do ficheiro local.',
  fileStorageCacheIntegrity: 'A aplicação não conseguiu verificar a integridade do ficheiro em cache.',
  fileStorageBackupIntegrity: 'A aplicação não conseguiu verificar a integridade da cópia de segurança.',
  attachmentListDownloadStall:
    'O servidor de ficheiros ficou {{seconds, number}} segundos sem enviar dados. A transferência foi interrompida.',
  attachmentListRetry: 'Tentar novamente',
  attachmentListNoNoteAttach:
    'Não foi possível anexar o ficheiro porque a nota selecionada deixou de estar disponível.',
  attachmentListNoNoteDetach:
    'Não foi possível desanexar o ficheiro porque a nota selecionada deixou de estar disponível.',
  attachmentListDeleteConfirmNamed: 'Quer eliminar permanentemente {{name}}? Esta ação é irreversível.',
  attachmentListDeleteConfirmBatch:
    'Eliminar permanentemente os ficheiros selecionados ({{count, number}})? Esta ação é irreversível. Os ficheiros eliminados não podem ser recuperados do lixo.',
  attachmentListDeleteBatch: 'Eliminar {{count, number}} ficheiros',
  attachmentListDeleting: 'A eliminar o ficheiro «{{name}}»…',
  attachmentListDeleted: 'Ficheiro «{{name}}» eliminado',
  attachmentListDeleteFailed: 'Não foi possível eliminar o ficheiro «{{name}}»',
  fileDeletionTitle: 'Não foi possível eliminar o ficheiro',
  fileDeletionNetwork:
    'Não foi possível contactar o servidor. O ficheiro continua na sua conta. Verifique a ligação e tente novamente.',
  fileDeletionUnauthorized:
    'O servidor rejeitou as credenciais deste pedido. O ficheiro não foi eliminado. Tente novamente.',
  fileDeletionForbidden: 'O servidor rejeitou o pedido para eliminar este ficheiro. O ficheiro não foi eliminado.',
  fileDeletionMissing: 'O servidor não tem uma cópia deste ficheiro.',
  fileDeletionServerError:
    'Ocorreu um erro no servidor. O ficheiro pode continuar guardado no servidor e permanece na sua conta. Tente novamente.',
  fileDeletionRefused: 'O servidor recusou eliminar este ficheiro. O ficheiro continua na sua conta.',
  fileDeletionRemoveMissing: 'Remover a entrada do ficheiro da sua conta?',
  fileDeletionRemoveRefused:
    'Pode remover a entrada do ficheiro da sua conta. Se o ficheiro ainda estiver no servidor, perderá o acesso ao mesmo. Em caso de dúvida, tente novamente primeiro.',
  fileDeletionRemoveAction: 'Remover da conta',
  fileDeletionServerDetail: 'Resposta do servidor «{{detail}}»',
}

export default attachmentList

const attachmentUpload = {
  attachmentUploadChooseFile: 'Escolher ficheiro',
  attachmentUploadNoSelection: 'Nenhum ficheiro selecionado',
  attachmentUploadBrowserLimit:
    'Este navegador aceita ficheiros com menos de {{limit}}. Para ficheiros maiores, use a aplicação de computador ou um navegador que permita transferências em fluxo contínuo.',
  attachmentUploadCannotUpload: 'Não foi possível carregar «{{name}}»',
  attachmentUploadLocalLimit: '«{{name}}» tem {{size}}. O tamanho máximo por ficheiro é {{limit}}.',
  attachmentUploadLocalConfirmTitle: 'Manter este ficheiro de grande tamanho neste dispositivo?',
  attachmentUploadLocalConfirmBody:
    '«{{name}}» tem {{size}} e excede o limite de {{limit}} para ficheiros sincronizados. Ficará neste dispositivo e será excluído da sincronização e das cópias de segurança. Limpar os dados desta aplicação elimina esta cópia.',
  attachmentUploadKeepOnDevice: 'Manter neste dispositivo',
  attachmentUploadSavingLocal: 'A guardar «{{name}}» neste dispositivo… ({{percent}})',
  attachmentUploadLocalProgress: 'Progresso da gravação neste dispositivo',
  attachmentUploadSavedLocal: '«{{name}}» foi guardado apenas neste dispositivo.',
  attachmentUploadNotification: 'A carregar «{{name}}»',
  attachmentUploadUploaded: '«{{name}}» foi carregado',
  attachmentUploadLocalFailed: 'Não foi possível guardar «{{name}}» neste dispositivo.',
  attachmentUploadFailed: 'Não foi possível concluir o carregamento de «{{name}}».',
  attachmentUploadBatchProgress: 'A carregar ficheiros ({{done, number}} de {{total, number}})',
  attachmentUploadBatchSuccess: 'Ficheiros carregados: {{completed, number}}',
  attachmentUploadBatchPartial:
    'Concluídos: {{completed, number}} de {{total, number}}. Ignorados ou com falha: {{failed, number}}.',
  attachmentUploadFailureDetail: '{{message}} {{detail}}',
}

export default attachmentUpload

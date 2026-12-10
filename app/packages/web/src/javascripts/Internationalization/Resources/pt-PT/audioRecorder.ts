const audioRecorder = {
  audioRecorderTitle: 'Gravar áudio',
  audioRecorderUnsupported: 'Este navegador não permite gravar áudio.',
  audioRecorderPrivacyHeading: 'A transcrição envia o áudio para o seu serviço de IA',
  audioRecorderPrivacyHelp:
    'Transcrever envia esta gravação para o serviço de IA que configurou no modo direto. Guardar a gravação numa nota armazena-a como ficheiro anexado e cifrado.',
  audioRecorderModel: 'Modelo de transcrição: <modelId />.',
  audioRecorderModelDefault: 'A transcrição utiliza o modelo predefinido do servidor.',
  audioRecorderMicDenied: 'Permita o acesso ao microfone para gravar.',
  audioRecorderSaveFailed: 'Não foi possível guardar a gravação.',
  audioRecorderSaved: 'Gravação anexada à nota.',
  audioRecorderInserted: 'Transcrição inserida na nota.',
  audioRecorderEditorMissing: 'Clique dentro da nota para colocar o cursor no editor e depois insira a transcrição.',
  audioRecorderCopied: 'Transcrição copiada.',
  audioRecorderIdle: 'Prima Gravar para começar.',
  audioRecorderRecording: 'A gravar…',
  audioRecorderPaused: 'Em pausa',
  audioRecorderReady: 'Gravação pronta.',
  audioRecorderRecord: 'Gravar',
  audioRecorderPause: 'Pausar',
  audioRecorderStop: 'Parar',
  audioRecorderResume: 'Retomar',
  audioRecorderDiscard: 'Descartar',
  audioRecorderSave: 'Guardar na nota',
  audioRecorderTranscribe: 'Transcrever',
  audioRecorderTranscribing: 'A transcrever…',
  audioRecorderUnavailable:
    'A transcrição de áudio gravado exige um serviço em modo direto com a rota <route />. Para ditar enquanto fala, use o Ditado num navegador compatível.',
  audioRecorderTranscript: 'Transcrição',
  audioRecorderInsert: 'Inserir na nota',
  audioRecorderEmpty: 'O serviço devolveu uma transcrição vazia.',
  audioRecorderMicMissing: 'Não foi encontrado nenhum microfone.',
  audioRecorderMicFailed:
    'Não foi possível iniciar a gravação. Verifique se o microfone está disponível e tente novamente.',
  audioRecorderFailed: 'Não foi possível transcrever a gravação. Verifique o serviço de transcrição e tente novamente.',
  audioRecorderHttpError: 'O serviço de transcrição devolveu o código HTTP {{status}}.',
}

export default audioRecorder

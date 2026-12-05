export default {
  assistantVoiceNarration: 'Narração e síntese de voz',
  assistantVoiceNarrationHelp:
    'Escolha Narrar no menu de opções da nota. O assistente envia o conteúdo da nota ao fornecedor de IA configurado para preparar o texto, que é depois lido em voz alta.',
  assistantVoiceTtsModel:
    'A reprodução prefere as vozes do modelo através da rota /audio/speech do seu serviço em modo direto, que recebe o texto da narração. Se estas vozes estiverem indisponíveis, é usada uma voz do navegador.',
  assistantVoiceTtsDevice:
    'A reprodução usa as vozes do navegador. Para usar uma voz do modelo, configure um URL de base no modo direto.',
  assistantVoiceDefaultStyle: 'Estilo de narração predefinido',
  assistantVoiceDefaultStyleHelp: 'Escolha um estilo predefinido para narrar notas ou peça para escolher de cada vez.',
  assistantVoiceAskEachTime: 'Perguntar de cada vez',
  assistantVoiceStyle_faithful: 'Leitura fiel',
  assistantVoiceStyle_summary: 'Resumo',
  assistantVoiceStyle_storytelling: 'Narrativa',
  assistantVoiceStyle_explainer: 'Explicação',
  assistantVoiceStyle_formal: 'Formal',
  assistantVoiceDefaultLanguage: 'Idioma ou dialeto predefinido',
  assistantVoiceDefaultLanguageHelp:
    'Introduza um idioma, sotaque ou código linguístico, como inglês britânico ou es-ES. Pode alterá-lo em cada narração. Deixe em branco para que a voz decida.',
  assistantVoiceDefaultLanguagePlaceholder: 'Deixar a voz decidir',
  assistantVoiceClarification: 'Instrução de leitura predefinida',
  assistantVoiceClarificationHelp:
    'Dê à voz do modelo uma instrução opcional, por exemplo sobre o ritmo da leitura. As vozes do navegador ignoram esta instrução. Pode alterá-la em cada narração.',
  assistantVoiceClarificationPlaceholder: 'Por exemplo, falar devagar e com clareza',
  assistantVoiceDevice: 'Voz do navegador',
  assistantVoiceDeviceHelp: 'As vozes de síntese disponíveis dependem do dispositivo e do navegador.',
  assistantVoiceBrowserDefault: 'Predefinição do navegador',
  assistantVoiceNoDeviceVoices: 'Ainda não foram detetadas vozes no navegador.',
  assistantVoiceModel: 'Voz do modelo',
  assistantVoiceModelHelp:
    'Nome da voz enviado ao serviço do modelo configurado, como alloy, echo, fable, onyx, nova ou shimmer. Esta definição aplica-se apenas às vozes do modelo.',
  assistantVoiceSpeed: 'Velocidade da fala',
  assistantVoiceSpeedValue: 'Velocidade da fala: {{rate}}×',
  assistantVoiceSpeedHelp: 'Velocidade de reprodução das vozes do navegador. A velocidade normal é 1×.',
  assistantVoiceSttModel: 'Modelo de reconhecimento de fala',
  assistantVoiceSttModelHelp:
    'Apenas em modo direto. Introduza um ID de modelo para transcrição, como whisper-1 ou gpt-4o-transcribe, ou use a seleção automática de modelo.',
  assistantVoiceSttDetected: 'Foram detetados modelos no servidor.',
  assistantVoiceServerDefault: 'Automático',
  assistantVoiceSttCustom: 'Personalizado…',
  assistantVoiceSttCustomId: 'ID do modelo personalizado',
  assistantVoiceSttDetecting: 'A detetar modelos disponíveis…',
  assistantVoiceRecording: 'Gravação, transcrição e ditado',
  assistantVoiceRecordingHelp:
    'Use o menu de opções da nota para gravar áudio e anexá-lo. Transcreva uma gravação ou dite o texto de uma nota.',
  assistantVoiceAudioPrivacy: 'A transcrição e o ditado podem enviar áudio para fora deste dispositivo',
  assistantVoiceAudioPrivacyHelp:
    'A transcrição envia a gravação para a rota /audio/transcriptions do serviço configurado em modo direto. O ditado do navegador usa a Web Speech API e pode enviar o áudio do microfone para um serviço na nuvem. Use estas funcionalidades apenas com conteúdo que esteja disposto a enviar desta forma. O áudio guardado como anexo permanece no seu armazenamento encriptado do Standard Red Notes.',
  assistantVoiceTranscriptionAvailable:
    'A transcrição está disponível através da rota /audio/transcriptions do seu serviço em modo direto.',
  assistantVoiceTranscriptionUnavailable:
    'A transcrição de gravações requer um URL de base no modo direto. O ditado em direto usa o reconhecimento de fala do navegador.',
  assistantVoiceSpokenLanguage: 'Idioma falado',
  assistantVoiceSpokenLanguageHelp:
    'Introduza um código de idioma BCP-47 opcional, como en-US ou es-ES, para a transcrição e o ditado. Deixe em branco para detetar o idioma automaticamente.',
  assistantVoiceAutoDetect: 'Detetar automaticamente',
  assistantVoiceDictation: 'Ativar ditado',
  assistantVoiceDictationHelp:
    'Adiciona um botão de microfone à barra de ferramentas da nota. Depois de o premir, o reconhecimento de fala do navegador insere as palavras ditadas na posição do cursor. Desativado por predefinição.',
  assistantVoiceDictationUnsupported:
    'Este navegador não suporta o reconhecimento Web Speech. O ditado está indisponível. Experimente um navegador baseado no Chromium.',
}

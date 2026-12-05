export const assistantVoiceDetails = {
  assistantVoiceNarration: 'Narration & text-to-speech',
  assistantVoiceNarrationHelp:
    'Choose Narrate in a note’s options. The assistant sends the note’s content to your configured AI provider to prepare text for playback, then a player reads it aloud.',
  assistantVoiceTtsModel:
    'Playback prefers model voices through /audio/speech on your Direct endpoint, which receives the narration text. If unavailable, playback uses a browser voice.',
  assistantVoiceTtsDevice: 'Playback uses browser voices. Using a model voice requires Direct mode with a base URL.',
  assistantVoiceDefaultStyle: 'Default narration style',
  assistantVoiceDefaultStyleHelp: 'Choose a default style for narrating notes, or ask each time.',
  assistantVoiceAskEachTime: 'Ask each time',
  assistantVoiceStyle_faithful: 'Faithful read',
  assistantVoiceStyle_summary: 'Summary',
  assistantVoiceStyle_storytelling: 'Storytelling',
  assistantVoiceStyle_explainer: 'Explanation',
  assistantVoiceStyle_formal: 'Formal',
  assistantVoiceDefaultLanguage: 'Default language or dialect',
  assistantVoiceDefaultLanguageHelp:
    'Enter a voice language, accent, or language code, such as British English or es-ES. You can override it for each narration. Leave empty to let the voice decide.',
  assistantVoiceDefaultLanguagePlaceholder: 'Let the voice decide',
  assistantVoiceClarification: 'Default delivery instruction',
  assistantVoiceClarificationHelp:
    'Give the model voice an optional instruction, such as how to pace its speech. Browser voices ignore this instruction. You can override it for each narration.',
  assistantVoiceClarificationPlaceholder: 'For example, speak slowly and clearly',
  assistantVoiceDevice: 'Browser voice',
  assistantVoiceDeviceHelp: 'The available text-to-speech voices depend on your device and browser.',
  assistantVoiceBrowserDefault: 'Browser default',
  assistantVoiceNoDeviceVoices: 'No browser voices detected yet.',
  assistantVoiceModel: 'Model voice',
  assistantVoiceModelHelp:
    'Voice name sent to the configured model endpoint, such as alloy, echo, fable, onyx, nova, or shimmer. This setting applies only to model voices.',
  assistantVoiceSpeed: 'Speaking speed',
  assistantVoiceSpeedValue: 'Speaking speed: {{rate}}×',
  assistantVoiceSpeedHelp: 'Playback speed for browser voices. 1× is normal.',
  assistantVoiceSttModel: 'Speech-to-text model',
  assistantVoiceSttModelHelp:
    'Direct mode only. Enter a model ID for transcription, such as whisper-1 or gpt-4o-transcribe, or use automatic model selection.',
  assistantVoiceSttDetected: 'Models were detected on your server.',
  assistantVoiceServerDefault: 'Automatic',
  assistantVoiceSttCustom: 'Custom…',
  assistantVoiceSttCustomId: 'Custom model ID',
  assistantVoiceSttDetecting: 'Detecting available models…',
  assistantVoiceRecording: 'Recording, transcription & dictation',
  assistantVoiceRecordingHelp:
    'Use the note’s options menu to record audio and attach it. Transcribe a recording to text or dictate into a note by speaking.',
  assistantVoiceAudioPrivacy: 'Transcription and dictation can send audio off this device',
  assistantVoiceAudioPrivacyHelp:
    'Transcription uploads the recording to /audio/transcriptions on your configured Direct endpoint. Browser dictation uses the Web Speech API and can send microphone audio to a cloud service. Only use these features with content you are comfortable sending this way. Audio saved as a file attachment stays in your encrypted Standard Red Notes storage.',
  assistantVoiceTranscriptionAvailable:
    'Transcription is available through /audio/transcriptions on your Direct endpoint.',
  assistantVoiceTranscriptionUnavailable:
    'Recorded audio transcription requires Direct mode with a base URL. Live dictation uses your browser’s speech recognition.',
  assistantVoiceSpokenLanguage: 'Spoken language',
  assistantVoiceSpokenLanguageHelp:
    'Enter an optional BCP-47 language code, such as en-US or es-ES, for transcription and dictation. Leave empty to detect the language automatically.',
  assistantVoiceAutoDetect: 'Auto-detect',
  assistantVoiceDictation: 'Enable dictation',
  assistantVoiceDictationHelp:
    'Adds a microphone button to the note toolbar. After you press it, your browser’s speech recognition inserts spoken words at the cursor. Off by default.',
  assistantVoiceDictationUnsupported:
    'This browser does not support Web Speech recognition. Dictation is unavailable here. Try a Chromium-based browser.',
}

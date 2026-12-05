const preferencesEditorDefaults = {
  accountFileQuotaTitle: 'Limite de carregamento de ficheiros',
  accountFileQuotaDescription:
    'O contador de carregamentos do servidor pode diferir da utilização medida. As notas e as revisões guardadas estão excluídas.',
  accountFileQuotaFailed: 'Não foi possível consultar a utilização do armazenamento de ficheiros.',
  accountFileQuotaNoResponse: 'O servidor não respondeu ao pedido.',
  accountFileQuotaUnreported: 'Não indicado pelo servidor',
  accountFileQuotaUnreportedDescription:
    'O servidor não indicou o contador de carregamentos desta conta. A ausência do valor não indica uma utilização de zero.',
  accountFileQuotaUsedUnknownLimit: 'Contador de carregamentos: {{used}} utilizados. O servidor não indicou um limite.',
  accountFileQuotaUsedOfLimit: 'Contador de carregamentos: {{used}} utilizados de {{limit}}.',
  noteDefaultsTitle: 'Predefinições',
  noteDefaultsAndroidConfirm: 'Pedir sempre confirmação antes de fechar a aplicação (Android)',
  noteDefaultsAndroidConfirmDescription: 'Mostrar uma caixa de diálogo de confirmação antes de fechar a aplicação.',
  noteDefaultsParentTags: 'Adicionar todas as etiquetas superiores ao adicionar uma etiqueta aninhada',
  noteDefaultsParentTagsDescription:
    'Ao adicionar uma etiqueta aninhada, também são adicionadas todas as etiquetas superiores.',
  noteDefaultsAlwaysVisibleToolbar: 'Manter a barra de ferramentas sempre visível nas notas Super',
  noteDefaultsAlwaysVisibleToolbarDescription:
    'Mostrar a barra de ferramentas no topo da nota. Prima Cmd/Ctrl+Shift+K para alternar temporariamente a sua visibilidade. Se desativar esta opção, a barra flutuante só aparece ao selecionar texto.',
  noteDefaultsCollapseToolbar: 'Recolher a barra de ferramentas nas notas Super',
  noteDefaultsCollapseToolbarDescription:
    'Mostrar apenas os separadores da barra. Passe o cursor sobre um separador ou clique nele para ver os comandos. Quando voltar à nota, os comandos ficam ocultos. Use o botão no canto inferior direito para alternar esta opção ou Cmd/Ctrl+Shift+K para passar para os comandos.',
  noteDefaultsCollapseToolbarUnavailable:
    'Ative a barra de ferramentas sempre visível acima para usar esta opção. A barra flutuante só aparece ao selecionar texto.',
  noteDefaultsImageAlignment: 'Alinhamento predefinido das imagens nas notas Super',
  spellcheckSettingsTitle: 'Verificação ortográfica',
  spellcheckSettingsDefault: 'Verificação ortográfica predefinida',
  spellcheckSettingsDefaultDescription:
    'Ativar a verificação ortográfica para novas notas. Pode alterá-la em cada nota no respetivo menu de contexto. A verificação pode tornar a escrita mais lenta em notas longas.',
  spellcheckSettingsLanguages: 'Idiomas da verificação ortográfica',
  spellcheckSettingsBrowser:
    'A aplicação Web usa as definições de verificação ortográfica do navegador e do sistema. Use a aplicação de computador para escolher vários idiomas.',
  spellcheckSettingsMac:
    'No macOS, escolha os idiomas nas Definições do Sistema → Teclado → Entrada de texto → Ortografia.',
  spellcheckSettingsDesktop:
    'Selecione um ou mais idiomas. As alterações são aplicadas de imediato e guardadas após reiniciar.',
  spellcheckSettingsNoLanguages: 'Este sistema não tem idiomas de verificação ortográfica disponíveis.',
}

export default preferencesEditorDefaults

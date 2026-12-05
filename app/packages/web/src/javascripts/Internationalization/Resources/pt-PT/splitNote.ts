const splitNote = {
  splitNoteTitle: 'Dividir nota',
  splitNoteHeadings: 'Por títulos Markdown',
  splitNoteHeadingsHelp:
    'Inicie uma nova nota em cada título Markdown, como # ou ##. O conteúdo antes do primeiro título passa a ser uma nota separada.',
  splitNoteRule: 'Por linha horizontal',
  splitNoteRuleHelp: 'Inicie uma nova nota em cada linha horizontal (---, *** ou ___ numa linha própria).',
  splitNoteDelimiterMode: 'Por delimitador personalizado',
  splitNoteDelimiterHelp: 'Divida em todas as ocorrências do texto exato abaixo.',
  splitNotePlainParts: 'Partes em texto simples',
  splitNotePlainPartsHelp:
    'A divisão cria notas em texto simples a partir do texto visível. As tabelas, as incorporações e outra formatação avançada são omitidas.',
  splitNoteMethod: 'Método de divisão',
  splitNoteDelimiter: 'Delimitador',
  splitNoteDelimiterPlaceholder: 'por ex., --- ou ===',
  splitNoteDelimiterRequired: 'Introduza um delimitador para a divisão.',
  splitNoteInheritTags: 'Aplicar as etiquetas da nota original a cada parte',
  splitNoteLinkParts: 'Ligar as partes entre si',
  splitNoteKeepOriginal: 'Manter a nota original',
  splitNoteTrashWarning: 'A nota original será movida para o lixo.',
  splitNotePending: 'A dividir…',
  splitNotePreviewFailed: 'Não foi possível pré-visualizar a divisão.',
  splitNoteNoMatch: 'Esta nota não contém o ponto de divisão escolhido.',
  splitNoteFailed:
    'Não foi possível concluir a divisão. Veja na lista de notas se já foram criadas partes antes de voltar a tentar.',
  splitNoteFallbackTitle: 'Parte {{count, number}}',
  splitNoteConfirm_one: 'Dividir em {{count, number}} nota',
  splitNotePreview_one: 'Será criada <strong>{{count, number}}</strong> nota.',
  splitNoteComplete_one: 'A nota foi dividida em {{count, number}} nota.',
  splitNoteConfirm_other: 'Dividir em {{count, number}} notas',
  splitNotePreview_other: 'Serão criadas <strong>{{count, number}}</strong> notas.',
  splitNoteComplete_other: 'A nota foi dividida em {{count, number}} notas.',
  splitNoteConfirm_many: 'Dividir em {{count, number}} notas',
  splitNotePreview_many: 'Serão criadas <strong>{{count, number}}</strong> notas.',
  splitNoteComplete_many: 'A nota foi dividida em {{count, number}} notas.',
}

export default splitNote

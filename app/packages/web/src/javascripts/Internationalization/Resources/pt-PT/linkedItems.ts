import type enLinkedItems from '../en/linkedItems'

const linkedItems = {
  linkedItemsTitle: 'Itens associados',
  linkedItemsOpenPanel: 'Abrir painel de itens associados',
  linkedItemsSearch: 'Pesquisar itens para associar…',
  linkedItemsLinked: 'Associados',
  linkedItemsUnlinked: 'Por associar',
  linkedItemsTopics: 'Tópicos associados',
  linkedItemsFiles: 'Ficheiros associados',
  linkedItemsFilesIncoming: 'Ficheiros que apontam para este item',
  linkedItemsNotes: 'Notas associadas',
  linkedItemsNotesIncoming: 'Notas que apontam para este item',
  linkedItemsUpload: 'Carregar e associar ficheiros',
  linkedItemsCreateTopic: 'Criar e adicionar tópico',
  linkedItemsLinkInput: 'Associe tópicos, notas ou ficheiros, ou mova a nota para uma pasta',
  linkedItemsLinkPlaceholder: 'Associar itens ou escolher uma pasta…',
  linkedItemsFocusInput: 'Focar o campo de associações ({{shortcut}})',
  linkedItemsLinkToCurrentNote: 'Associar itens à nota atual',
  linkedItemsFolder: 'Pasta: {{title}}',
  linkedItemsRemoveFromFolder: 'Remover da pasta',
  linkedItemsOutgoing: 'Ligações',
  linkedItemsOutgoingCount: 'Ligações ({{total}})',
  linkedItemsOutgoingHint: 'Itens para os quais este item aponta',
  linkedItemsIncoming: 'Ligações recebidas',
  linkedItemsIncomingCount: 'Ligações recebidas ({{total}})',
  linkedItemsIncomingHint: 'Notas e ficheiros que apontam para este item',
  linkedItemsUnlink: 'Desassociar',
  linkedItemsId: 'ID:',
} satisfies Record<keyof typeof enLinkedItems, string>

export default linkedItems

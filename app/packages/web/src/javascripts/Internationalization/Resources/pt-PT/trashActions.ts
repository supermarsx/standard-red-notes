const trashActions = {
  trashActionDraft: 'Esta nota é provisória. Abra outra nota para a remover da lista.',
  trashActionBar: 'Ações do lixo',
  trashActionRestoreSelected: 'Restaurar seleção',
  trashActionDeleteSelected: 'Eliminar seleção definitivamente',
  trashActionFailed: 'A ação no lixo não foi concluída. Os restantes elementos continuam no lixo.',
  trashActionLockedOne: 'A edição desta nota está desativada. Ative a edição antes de a eliminar.',
  trashActionLockedMany:
    'A edição de algumas destas notas está desativada. Ative a edição de todas as notas selecionadas antes de as eliminar.',
  trashActionPendingSave:
    'Esta nota tem alterações por guardar. Volte a ligar-se ou aguarde que a colaboração guarde as alterações e tente mover a nota para o lixo novamente.',
  trashActionDeleteNamed: 'Eliminar definitivamente «{{name}}»?',
  trashActionDeleteOne: 'Eliminar definitivamente esta nota?',
  trashActionDeleteMany: 'Eliminar definitivamente as notas selecionadas?',
  trashActionMoveNamed: 'Mover «{{name}}» para o lixo?',
  trashActionMoveOne: 'Mover esta nota para o lixo?',
  trashActionMoveMany: 'Mover as notas selecionadas para o lixo?',
  trashActionEmptyConfirm:
    'Eliminar definitivamente todas as notas e ficheiros no lixo? Notas no lixo: {{count, number}}.',
  trashActionRestoreOutcome:
    'Notas restauradas: {{succeeded, number}} de {{total, number}}. Falhas: {{failed, number}}.',
  trashActionDeleteOutcome:
    'Notas eliminadas definitivamente: {{succeeded, number}} de {{total, number}}. Falhas: {{failed, number}}.',
  trashActionMoveOutcome:
    'Notas movidas para o lixo: {{succeeded, number}} de {{total, number}}. Falhas: {{failed, number}}.',
  trashActionContentRemedy:
    'Não foi possível carregar o conteúdo deste dispositivo. Abra as notas afetadas e tente novamente.',
  trashActionDeleteRemedy: 'Consulte a consola do programador para saber mais e tente novamente.',
}

export default trashActions

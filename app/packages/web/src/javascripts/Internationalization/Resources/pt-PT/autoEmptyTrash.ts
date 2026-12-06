const autoEmptyTrash = {
  autoEmptyTrashTitle: 'Esvaziar o lixo automaticamente',
  autoEmptyTrashSubtitle: 'Eliminar definitivamente as notas que excedam o tempo selecionado no lixo',
  autoEmptyTrashSchedule:
    'Esta opção está desativada por predefinição. Quando a ativar, este dispositivo elimina definitivamente as notas que estão no lixo há mais tempo do que o selecionado. O servidor não pode fazê-lo porque as suas notas têm encriptação de ponta a ponta. A limpeza é executada ao abrir a aplicação e aproximadamente uma vez por hora enquanto estiver aberta. Só afeta as notas que já estão no lixo.',
  autoEmptyTrashWarning: 'A eliminação definitiva é irreversível.',
  autoEmptyTrashRetention:
    'Só é possível recuperar uma nota eliminada automaticamente a partir de uma cópia de segurança separada. Selecione «{{off}}» para desativar. O prazo começa quando a nota é movida para o lixo. As notas sem data registada de envio para o lixo permanecem lá até serem eliminadas manualmente.',
  autoEmptyTrashDuration: 'Tempo de permanência das notas no lixo antes da eliminação definitiva',
  autoEmptyTrashOff: 'Nunca (desativado)',
}

export default autoEmptyTrash

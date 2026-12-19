const appPasswordSettings = {
  credentialManage: 'Gerir',
  appPasswordTitle: 'Palavras-passe de aplicação',
  appPasswordDescription:
    'As palavras-passe de aplicação permitem que clientes de automatização, como a ponte MCP, iniciem sessão sem um código de autenticação de dois fatores. O servidor guarda apenas um resumo criptográfico de cada segredo e apresenta-o apenas quando o cria.',
  appPasswordAccountKey: 'A palavra-passe da conta continua a ser necessária para decifrar os seus dados.',
  appPasswordWarningTitle: 'Proteja as palavras-passe de aplicação',
  appPasswordWarning:
    'Um cliente com ambas as palavras-passe pode iniciar sessão e ler as suas notas decifradas. Guarde as palavras-passe de aplicação em segurança, mantenha-as privadas e revogue-as de imediato se forem expostas ou deixarem de ser necessárias.',
  appPasswordCreate: 'Criar uma palavra-passe de aplicação',
  appPasswordLabel: 'Etiqueta',
  appPasswordLabelPlaceholder: 'Etiqueta (por exemplo, ponte MCP)',
  appPasswordExpires: 'Validade',
  appPasswordCopyNow: 'Copie agora a nova palavra-passe de aplicação',
  appPasswordShownOnce: 'Este segredo só é apresentado uma vez.',
  appPasswordCopied: 'Palavra-passe de aplicação copiada para a área de transferência.',
  appPasswordList: 'As suas palavras-passe de aplicação',
  appPasswordEmpty: 'Não tem palavras-passe de aplicação.',
  appPasswordActive: 'Ativa',
  appPasswordRevoked: 'Revogada',
  appPasswordExpired: 'Expirada',
  appPasswordUnknownDate: 'Desconhecido',
  appPasswordRevokedOn: 'Revogada em {{date}}',
  appPasswordExpiredOn: 'Expirou em {{date}}',
  appPasswordExpiresOn: 'Expira em {{date}}',
  appPasswordCreatedOn: 'Criada em {{date}}',
  appPasswordLastUsedOn: 'Última utilização: {{date}}',
  appPasswordRevoke: 'Revogar',
  appPasswordRevokeTitle: 'Revogar palavra-passe de aplicação',
  appPasswordRevokeConfirm:
    'Revogar esta palavra-passe de aplicação? Os clientes que a utilizam perderão imediatamente o acesso. A revogação ficará no registo de auditoria.',
  appPasswordDeleteConfirm:
    'Eliminar definitivamente esta palavra-passe de aplicação e o respetivo registo de revogação?',
  appPasswordMissingLabel: 'Introduza uma etiqueta para a palavra-passe de aplicação.',
  appPasswordLabelTooLong: 'Utilize no máximo {{limit}} caracteres na etiqueta.',
  appPasswordCreateFailed: 'Não foi possível criar a palavra-passe de aplicação.',
  appPasswordRevokeFailed: 'Não foi possível revogar a palavra-passe de aplicação.',
  appPasswordDeleteFailed: 'Não foi possível eliminar a palavra-passe de aplicação.',
  appPasswordLoadFailed: 'Não foi possível carregar as suas palavras-passe de aplicação.',
  copyToClipboard: 'Copiar para a área de transferência',
  copyToClipboardFailed: 'Não foi possível copiar para a área de transferência.',
}

export default appPasswordSettings

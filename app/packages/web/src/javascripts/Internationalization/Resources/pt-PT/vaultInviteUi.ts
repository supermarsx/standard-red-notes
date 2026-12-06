const vaultInviteUi = {
  vaultInviteTrustedSender: 'Remetente de confiança',
  vaultInviteSenderId: 'CollaborationID do remetente',
  vaultInviteAccept: 'Aceitar convite',
  vaultInviteUntrustedHelp: 'Adicione o remetente como contacto de confiança antes de aceitar o convite.',
  vaultInviteAddTrustedContact: 'Adicionar contacto de confiança',
  vaultInviteSending: 'A enviar convites…',
  vaultInviteNoAccountKeys:
    'A sua conta ainda não tem chaves de colaboração. Para cifrar o convite, ative a colaboração em Preferências → Cofres e tente novamente.',
  vaultInviteNoVaultKey:
    'A chave deste cofre não está disponível neste dispositivo. Desbloqueie o cofre em Preferências → Cofres e tente novamente.',
  vaultInviteNoSelfContact:
    'Não foi possível criar o seu próprio contacto, pelo que o destinatário não conseguiria confirmar quem enviou o convite. Certifique-se de que iniciou sessão e de que a sincronização terminou. Depois tente novamente.',
  vaultInviteNoMembers:
    'Não foi possível carregar a lista atual de membros do cofre para informar o destinatário de quem tem acesso. Verifique a ligação e tente novamente.',
  vaultInviteContactUnavailable: 'Este contacto já não está disponível para receber convites.',
  vaultInviteUnexpectedError: 'Ocorreu um erro inesperado.',
  vaultInviteAcceptError: 'Não foi possível aceitar o convite para o cofre: {{reason}}',
  vaultInvitePartialError: 'Não foi possível enviar {{failed, number}} de {{total, number}} convites:',
  vaultInviteOneError: 'Não foi possível enviar o convite:',
  vaultInviteAllError: 'Não foi possível enviar nenhum dos convites:',
  vaultInviteFailureDetail: '{{contact}}: {{reason}}',
  vaultInviteUnknownContact: 'Contacto desconhecido',
}

export default vaultInviteUi

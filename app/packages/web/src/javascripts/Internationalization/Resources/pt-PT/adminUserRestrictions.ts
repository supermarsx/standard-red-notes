export default {
  adminUserRestrictionBan: 'Bloqueio da conta',
  adminUserRestrictionBanAction: 'Bloquear utilizador',
  adminUserRestrictionUpdateBan: 'Atualizar bloqueio',
  adminUserRestrictionUnban: 'Desbloquear utilizador',
  adminUserRestrictionBanType: 'Tipo de bloqueio',
  adminUserRestrictionExpires: 'Bloqueado até',
  adminUserRestrictionReasonOptional: 'Motivo (opcional)',
  adminUserRestrictionReason: 'Motivo: {{reason}}',
  adminUserRestrictionBanReasonExample: 'p. ex., denúncia de spam ou abuso n.º 123',
  adminUserRestrictionExpiryRequired: 'Escolha a data e hora em que termina o bloqueio temporário.',
  adminUserRestrictionExpiryInvalid: 'Escolha uma data e hora futuras válidas para o fim do bloqueio temporário.',
  adminUserRestrictionBanHelp:
    'Um bloqueio permanente impede o início de sessão até ser levantado. Um bloqueio temporário termina automaticamente. Um bloqueio silencioso limita a sincronização sem avisar o utilizador.',
  adminUserRestrictionBanPermanentConfirm:
    'Bloquear {{email}} permanentemente? A sessão será terminada e o acesso à conta ficará bloqueado até levantar o bloqueio.',
  adminUserRestrictionBanTemporaryConfirm:
    'Bloquear {{email}} temporariamente até {{date}}? A sessão será terminada e a conta ficará inacessível até essa data. Depois, o acesso será reposto automaticamente.',
  adminUserRestrictionBanShadowConfirm:
    'Aplicar um bloqueio silencioso a {{email}}? Poderá iniciar sessão e sincronizar, com páginas de sincronização e transferências de conteúdo menores e sem atualizações em tempo real. Não receberá qualquer aviso.',
  adminUserRestrictionUnbanConfirm: 'Desbloquear {{email}}? O utilizador recuperará o acesso completo à conta.',
  adminUserRestrictionBanError: 'Não foi possível atualizar o estado do bloqueio.',
  adminUserRestrictionBanSuccess: 'Utilizador bloqueado.',
  adminUserRestrictionUnbanSuccess: 'Utilizador desbloqueado.',
  adminUserRestrictionBanAccessBlocked: 'O início de sessão está bloqueado e as sessões existentes são rejeitadas.',
  adminUserRestrictionBanAccessLimited:
    'O utilizador pode iniciar sessão e sincronizar, com sincronização limitada e sem atualizações em tempo real. Não recebe qualquer aviso.',
  adminUserRestrictionBanExpiry: 'Fim do bloqueio: {{date}}',
  adminUserRestrictionSuspension: 'Suspensão da conta',
  adminUserRestrictionSuspend: 'Suspender utilizador',
  adminUserRestrictionUpdateSuspension: 'Atualizar suspensão',
  adminUserRestrictionUnsuspend: 'Levantar suspensão',
  adminUserRestrictionSuspensionHelp:
    'A suspensão termina a sessão imediatamente e bloqueia o acesso até ser levantada. Após recuperar o acesso, o utilizador tem de voltar a iniciar sessão. A suspensão é gerida separadamente do bloqueio.',
  adminUserRestrictionSuspensionActive:
    'A conta está suspensa. A sessão foi terminada e o utilizador não pode voltar a iniciar sessão até levantar a suspensão.',
  adminUserRestrictionSuspendedSince: 'Suspenso desde: {{date}}',
  adminUserRestrictionSuspensionReasonExample: 'p. ex., análise da conta pendente',
  adminUserRestrictionSuspendConfirm:
    'Suspender {{email}}? A sessão será terminada imediatamente e as sessões existentes deixarão de funcionar. Esta ação é reversível. Depois de levantar a suspensão, o utilizador terá de voltar a iniciar sessão.',
  adminUserRestrictionUnsuspendConfirm:
    'Levantar a suspensão de {{email}}? O utilizador poderá voltar a iniciar sessão e recuperará o acesso completo à conta.',
  adminUserRestrictionSuspendError: 'Não foi possível suspender o utilizador.',
  adminUserRestrictionUnsuspendError: 'Não foi possível levantar a suspensão.',
  adminUserRestrictionSuspendSuccess: 'Utilizador suspenso e sessão terminada.',
  adminUserRestrictionUnsuspendSuccess: 'Suspensão levantada.',
}

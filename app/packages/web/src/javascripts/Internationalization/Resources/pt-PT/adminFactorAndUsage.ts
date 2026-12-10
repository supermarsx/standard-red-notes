const adminFactorAndUsage = {
  adminFactorRegion: 'Fatores de início de sessão do utilizador',
  adminFactorHeading: 'Autenticação de dois fatores e fatores de início de sessão',
  adminFactorRefresh: 'Atualizar fatores',
  adminFactorLoading: 'A carregar fatores de início de sessão…',
  adminFactorStatusFailed: 'Não foi possível carregar os fatores de início de sessão.',
  adminFactorResetFailed: 'Não foi possível confirmar a reposição. Atualize o estado antes de tentar novamente.',
  adminFactorSecurityKeys: 'Chaves de segurança',
  adminFactorRecoveryCodes: 'Códigos de recuperação',
  adminFactorRecoveryAvailable: 'Disponíveis',
  adminFactorRecoveryNone: 'Nenhum',
  adminFactorMagicLink: 'Início de sessão por ligação mágica',
  adminFactorMagicLinkEnabled: 'Ativado',
  adminFactorMagicLinkDisabled: 'Desativado',
  adminFactorOpenSessions: 'Sessões abertas',
  adminFactorReset: 'Repor todos os fatores de início de sessão',
  adminFactorResetConfirm:
    'Repor todos os fatores de início de sessão de {{email}}? Isto remove o autenticador, os códigos de recuperação e as chaves de segurança, desativa o início de sessão por ligação mágica, revoga os dispositivos de confiança e as palavras-passe de aplicações e termina todas as sessões abertas. O utilizador terá de iniciar sessão com a palavra-passe da conta e voltar a configurar os fatores.',
  adminFactorResetAndSignOut: 'Repor fatores e terminar sessões',
  adminSubscriptionUsageTitle: 'Utilização das subscrições',
  adminSubscriptionUsageIntro:
    'O Standard Red Notes regista a utilização de tokens dos pedidos ao Codex e ao ChatGPT encaminhados pelo proxy com uma subscrição. Os valores abrangem a utilização nos períodos de contagem atuais. <strong>Estes valores são medidos pelo Standard Red Notes. A OpenAI gere a sua quota oficial separadamente.</strong>',
  adminSubscriptionUsageUnavailable: 'Utilização indisponível',
  adminSubscriptionUsageTokenCount: 'Tokens registados: {{tokens}}',
  adminSubscriptionUsageResetIn: 'a utilização mais antiga sai do período de contagem daqui a {{duration}}',
  adminSubscriptionUsageStatusError: 'Não foi possível carregar a utilização. O servidor devolveu o estado {{status}}.',
  adminSubscriptionUsageLoadError: 'Não foi possível carregar a utilização. Tente novamente.',
  adminSubscriptionUsageAggregate: 'Total de todas as subscrições',
  adminSubscriptionUsageFiveHours: 'Últimas {{hours, number}} horas',
  adminSubscriptionUsageSevenDays: 'Últimos {{days, number}} dias',
  adminSubscriptionUsagePerSubscription: 'Por subscrição emparelhada',
  adminSubscriptionUsageUnknownReferencesConfirm:
    'O servidor não conseguiu verificar que perfis utilizam este emparelhamento e recusará removê-lo.',
  adminSubscriptionUsageReferencesConfirm:
    'Perfis de assistente ou de servidor afetados: {{count, number}}. Perderão o acesso à credencial até voltar a emparelhar o mesmo ID ou atualizar esses perfis.',
  adminSubscriptionUsageLegacyConfirm:
    'Este ID antigo está bloqueado. A sua credencial guardada será removida permanentemente. Os outros emparelhamentos mantêm as respetivas credenciais.',
  adminSubscriptionUsageUnpairConfirm:
    'A credencial guardada e as tentativas pendentes deste ID serão removidas. Os outros emparelhamentos mantêm as respetivas credenciais.',
  adminSubscriptionUsageLegacyTitle: 'Remover o emparelhamento antigo «{{id}}»?',
  adminSubscriptionUsageLegacyRemove: 'Remover emparelhamento antigo',
  adminSubscriptionUsageUnpaired: 'Subscrição «{{id}}» desemparelhada.',
  adminSubscriptionUsageLegacyStatus: 'ID antigo. Remova-o ou volte a emparelhar para utilizar a subscrição.',
  adminSubscriptionUsageNeedsRepair: 'Volte a emparelhar para recuperar o acesso',
  adminSubscriptionUsageRefreshRetry: 'Está agendada uma nova atualização',
  adminSubscriptionUsageUnknownReferences:
    'O servidor não conseguiu verificar que perfis utilizam este emparelhamento. Recusará removê-lo.',
  adminSubscriptionUsageUsedBy: 'Utilizado por {{profiles}}',
}

export default adminFactorAndUsage

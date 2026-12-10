const autoOrganizeUi = {
  autoOrganizeTitle: 'Organizar nota automaticamente',
  autoOrganizeAllTitle: 'Organizar todas as notas automaticamente',
  autoOrganizeApplying: 'A aplicar…',
  autoOrganizeConsentTitle: 'A organização automática envia conteúdo das notas a uma IA',
  autoOrganizeConsentNote:
    'Ao gerar um plano, o título e o texto desta nota são enviados ao fornecedor de IA que configurou.',
  autoOrganizeConsentAll:
    'Ao gerar um plano, são enviados ao fornecedor de IA que configurou os títulos e excertos breves de até {{limit, number}} notas.',
  autoOrganizeConsentApply:
    'Reveja o plano antes de o aplicar. Ao aplicá-lo, pode criar pastas e tópicos e atribuí-los a notas. As notas não são enviadas para o lixo nem eliminadas.',
  autoOrganizePlanning: 'A planear…',
  autoOrganizePlanAgain: 'Planear novamente',
  autoOrganizeGenerate: 'Gerar plano',
  autoOrganizeGenerateError: 'Não foi possível gerar um plano: {{detail}}',
  autoOrganizeGenerateFailed: 'Não foi possível gerar um plano.',
  autoOrganizeMissingNote: 'Não há nenhuma nota ativa para organizar.',
  autoOrganizeNoPlan: 'A IA não devolveu um plano de organização utilizável. Tente gerar outro.',
  autoOrganizePartial:
    'Notas analisadas: {{considered, number}}. Notas ignoradas: {{skipped, number}}. A biblioteca excede o limite de {{limit, number}} notas ou a quantidade de texto permitida. Depois de aplicar este plano, gere outro para tratar das restantes notas.',
  autoOrganizeWillCreate: 'A criar',
  autoOrganizeAssignments: 'Notas com atribuições: {{assigned, number}}',
  autoOrganizeUntitled: 'Nota sem título',
  autoOrganizeEmptyNote: 'Esta nota está vazia. Não há nada para organizar.',
  autoOrganizeEmptyLibrary: 'Não há notas para organizar.',
  autoOrganizeApplied:
    'Notas organizadas: {{notes, number}}. Atribuições a pastas: {{foldersAssigned, number}}. Tópicos adicionados: {{tagsAdded, number}}.',
  autoOrganizeApplyErrorDetail: 'Não foi possível organizar as notas: {{detail}}',
  autoOrganizeApplyError: 'Não foi possível organizar as notas.',
  autoOrganizeProxyHttp: 'O proxy do assistente devolveu HTTP {{status}}.',
  autoOrganizeProxyRoute:
    'Este servidor não disponibiliza o endpoint do proxy do assistente. Atualize e reinicie o servidor.',
  autoOrganizeSession: 'Volte a iniciar sessão e confirme que a sua conta pode utilizar o assistente.',
  autoOrganizeProxyNetwork:
    'Não foi possível contactar o proxy do assistente. Verifique a sua ligação e se o servidor do Standard Red Notes está em funcionamento.',
  autoOrganizeTimeout: 'O assistente demorou demasiado a responder. Tente gerar novamente o plano.',
  autoOrganizeCanceled: 'O pedido ao assistente foi cancelado.',
  autoOrganizeInterrupted:
    'A resposta do assistente terminou antes de o plano estar pronto. Tente gerar novamente o plano.',
  autoOrganizeApplyPlan: 'Aplicar plano',
}

export default autoOrganizeUi

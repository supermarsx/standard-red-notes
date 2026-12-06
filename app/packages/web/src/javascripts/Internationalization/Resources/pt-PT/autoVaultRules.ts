const autoVaultRules = {
  autoVaultRulesTitle: 'Atribuições automáticas a cofres',
  autoVaultRulesDescription:
    'Escolha um cofre nas opções de um tópico ou pasta para atribuir as notas atuais e futuras. Se os destinos estiverem em conflito, as notas permanecem no cofre atual até resolver as regras.',
  autoVaultRulesEmpty: 'Não há regras automáticas de cofres.',
  autoVaultRulesUnavailableTopic: 'Tópico indisponível',
  autoVaultRulesUnavailableFolder: 'Pasta indisponível',
  autoVaultRulesUnavailableVault: 'Cofre indisponível',
  autoVaultRulesProblems: 'Atribuições que requerem atenção: {{count, number}}',
  autoVaultRulesRetry: 'Repetir atribuições',
  autoVaultRulesRetrying: 'A repetir atribuições…',
  autoVaultRulesRetryFailed: 'Não foi possível aplicar as regras. Tente novamente.',
  autoVaultRulesRemoveFailed: 'Não foi possível remover a regra. Tente novamente.',
  autoVaultRulesReviewSync: 'Rever sincronização',
  autoVaultRulesSaving: 'A guardar a regra…',
  autoVaultRulesProblem_conflict:
    'Uma nota corresponde a regras para cofres diferentes. A nota permaneceu no cofre atual. Remova ou alinhe as regras em conflito.',
  autoVaultRulesProblem_locked: 'Desbloqueie os cofres de origem e destino e tente novamente.',
  autoVaultRulesProblem_permission: 'Um cofre de origem ou destino é só de leitura para a sua conta.',
  'autoVaultRulesProblem_linked-items':
    'Há tópicos, notas ou ficheiros relacionados fora do cofre de destino. Mova esses itens e tente novamente.',
  autoVaultRulesProblem_saving:
    'A aguardar por um dispositivo autorizado a guardar a nota em segurança. A atribuição será tentada novamente de forma automática.',
  autoVaultRulesProblem_unavailable: 'O cofre selecionado está indisponível. Atualize ou remova a regra.',
  'autoVaultRulesProblem_move-failed':
    'Não foi possível concluir uma atribuição. Verifique a sincronização e o acesso ao cofre e tente novamente.',
}

export default autoVaultRules

const adminRevisionPolicy = {
  adminRevisionPolicyTitle: 'Limites do histórico de revisões',
  adminRevisionPolicyUserLabel: 'Limites do histórico de revisões do utilizador',
  adminRevisionPolicyServerLabel: 'Limites do histórico de revisões do servidor',
  adminRevisionPolicyDefaults:
    'São mantidas as revisões mais recentes dentro do limite de idade. Aplicam-se ambos os limites. Os valores predefinidos são {{revisions, number}} revisões por nota e {{days, number}} dias.',
  adminRevisionPolicySemantics:
    'Quando os limites são ultrapassados, as revisões guardadas mais antigas são eliminadas definitivamente. As notas atuais são mantidas. Zero significa que não há um limite adicional. Um campo em branco herda a definição do servidor ou do ambiente. As definições do utilizador não podem ultrapassar os limites do servidor.',
  adminRevisionPolicyLoading: 'A carregar os limites de revisão…',
  adminRevisionPolicyUnavailable: 'A política de revisões não está disponível. Atualize o servidor e tente novamente.',
  adminRevisionPolicyReadFailed: 'Não foi possível ler os limites de revisão.',
  adminRevisionPolicySaveFailed: 'Não foi possível guardar os limites de revisão.',
  adminRevisionPolicyInvalid:
    'O campo «{{field}}» tem de conter uma contagem inteira ou uma quantidade inteira de bytes, igual ou superior a zero.',
  adminRevisionPolicySaved: 'Limites do histórico de revisões guardados.',
  adminRevisionPolicyInheritPlaceholder: 'Herdar o limite do servidor',
  adminRevisionPolicyDefaultPlaceholder: 'Usar o valor do ambiente ou o predefinido',
  adminRevisionPolicySaving: 'A guardar…',
  adminRevisionPolicySave: 'Guardar limites de revisão',
  adminRevisionPolicyReset: 'Usar os limites do servidor',
  adminRevisionPolicyRetry: 'Tentar carregar os limites novamente',
  adminRevisionPolicyField_maxCountPerItem: 'Revisões por nota',
  adminRevisionPolicyField_retentionDays: 'Idade máxima (dias)',
  adminRevisionPolicyField_maxCountPerUser: 'Total de revisões por utilizador',
  adminRevisionPolicyField_maxBytesPerUser: 'Espaço para revisões por utilizador (MiB)',
  adminRevisionPolicyField_maxCountTotal: 'Total de revisões neste servidor',
  adminRevisionPolicyField_maxBytesTotal: 'Espaço total para revisões (MiB)',
  adminRevisionPolicyField_debounceSeconds: 'Agrupar gravações automáticas dentro de (segundos)',
  adminRevisionPolicyField_checkpointSeconds: 'Intervalo máximo entre pontos de controlo (segundos)',
  adminRevisionPolicyField_maxCount: 'Total de revisões deste utilizador',
  adminRevisionPolicyField_maxBytes: 'Espaço para revisões deste utilizador (MiB)',
}

export default adminRevisionPolicy

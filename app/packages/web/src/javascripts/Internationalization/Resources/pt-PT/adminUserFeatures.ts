export default {
  adminUserFeatureNotRead: 'ainda não lido',
  adminUserFeatureReading: 'a ler…',
  adminUserFeatureLoadError: 'Não foi possível carregar as definições de funcionalidades deste utilizador.',
  adminUserFeatureReadFailed: 'não foi possível ler',
  adminUserFeatureUnsupported: 'não comunicado por este servidor',
  adminUserFeatureNotReported: 'Não comunicado',
  adminUserFeatureNotSet: 'Não definido',
  adminUserFeatureInvalid: 'Inválido ({{value}})',
  adminUserFeatureNoAllowance: 'Sem quota ({{size}})',
  adminUserFeatureUnlimitedNoRecord: 'Ilimitada (sem limite guardado nem registo de subscrição)',
  adminUserFeatureEvidenceNotRead: 'Estes valores ainda não foram lidos para este utilizador.',
  adminUserFeatureEvidenceReading: 'A ler os valores de armazenamento deste utilizador no servidor…',
  adminUserFeatureEvidenceFailed: 'A leitura falhou, por isso nenhum dos valores acima é uma medição.',
  adminUserFeatureEvidenceFailedDetail:
    'A leitura falhou ({{detail}}), por isso nenhum dos valores acima é uma medição.',
  adminUserFeatureEvidenceUnsupported:
    'O servidor respondeu sem dados de armazenamento deste utilizador. Nenhum dos valores acima é uma medição.',
  adminUserFeatureEvidenceAccountScope:
    'Esta conta não tem registo de subscrição. O servidor leu os dados guardados no UUID da própria conta, como é habitual quando os direitos já estão incluídos.',
  adminUserFeatureEvidenceCounterMissing:
    'O servidor não tem um valor FILE_UPLOAD_BYTES_USED para este utilizador. A ausência do contador não representa um zero medido. O contador só é escrito após um carregamento bem-sucedido. Até lá, os tokens de carregamento são emitidos com zero bytes utilizados. Recalcular a quota faz a medição a partir dos ficheiros guardados.',
  adminUserFeatureEvidenceCounterInvalid:
    'O servidor enviou um valor de utilização inválido. Use o recálculo da quota abaixo para o substituir.',
  adminUserFeatureEvidenceCounterZero: 'O servidor indica zero bytes de ficheiros guardados. O valor foi medido.',
  adminUserFeatureEvidenceDefaultUnlimited:
    'Não existe um limite guardado para este utilizador nem um registo de subscrição. Os tokens de carregamento são emitidos sem limite. Defina um limite explícito para restringir a utilização.',
  adminUserFeatureEvidencePlanLimit:
    'Não existe um limite guardado para este utilizador, por isso aplica-se o valor predefinido do plano. Se a função do plano não permitir guardar ficheiros, esse valor é 0 bytes e todos os carregamentos são recusados. Pode definir um limite explícito ou escolher Ilimitada.',
  adminUserFeatureEvidenceNoAllowance:
    'Um limite guardado de 0 bytes recusa todos os carregamentos. A quota explicitamente atribuída é zero.',
  adminUserFeatureEvidenceLimitInvalid:
    'O limite guardado é inválido. O servidor de ficheiros só interpreta -1 como ilimitado.',
  adminUserFeatureAllowance: 'Quota de carregamento de ficheiros',
  adminUserFeatureReadout: 'Contador da quota de carregamento: {{used}}, limite: {{limit}}.',
  adminUserFeatureCounterDifference:
    'O contador comunicado pelo servidor pode ser diferente do tamanho dos ficheiros medido acima.',
  adminUserFeatureRetry: 'Voltar a ler o armazenamento',
  adminUserFeatureLimitExample: 'p. ex., 5',
  adminUserFeatureLimitAmount: 'Valor do limite de armazenamento',
  adminUserFeatureLimitUnit: 'Unidade do limite de armazenamento',
  adminUserFeatureSaveLimit: 'Guardar limite de armazenamento',
  adminUserFeatureAllowanceAbout: 'Sobre a quota de carregamento',
  adminUserFeatureAllowanceDetail:
    'Tamanho máximo total dos ficheiros deste utilizador no servidor. O novo limite aplica-se a novos carregamentos. Os tokens emitidos anteriormente conservam o limite antigo até expirarem. As notas e revisões guardadas não contam para a quota.',
  adminUserFeatureAllowanceNoRecord:
    'Esta conta não tem registo de subscrição, por isso o limite é guardado no UUID da própria conta. Se não houver um limite guardado, os tokens de carregamento são emitidos sem limite.',
  adminUserFeatureSaveUnread: 'O limite atual ainda não foi lido. Só pode guardar um novo limite após a leitura.',
  adminUserFeatureSaveInvalid: 'Introduza um limite superior a zero ou escolha Ilimitada.',
  adminUserFeatureSaveFailed: 'Não foi possível atualizar o limite de armazenamento.',
  adminUserFeatureSaveSuccess: 'Limite de armazenamento guardado. Aplica-se a novos carregamentos.',
  adminUserFeatureCollaborationHelp: 'Permitir que este utilizador crie cofres partilhados e convide colaboradores.',
  adminUserFeatureCollaborationFailed: 'Não foi possível atualizar o acesso à colaboração.',
  adminUserFeatureLiveSyncHelp:
    'Enviar atualizações em tempo real para os outros dispositivos deste utilizador. Ao desativar, a sincronização manual continua disponível. O socket mantém os convites, a colaboração e os pedidos à API. As notas passam a sincronizar por HTTP com o código LIVE_SYNC_DISABLED.',
  adminUserFeatureLiveSyncFailed: 'Não foi possível atualizar o acesso à sincronização em tempo real.',
  adminUserFeatureOcrHelp:
    'Permite OCR de PDF no servidor. As imagens das páginas são descifradas e enviadas ao servidor, que as pode ler fora da cifragem de ponta a ponta, tal como o assistente de IA. O OCR do navegador continua no dispositivo do utilizador. Requer OCR_SERVER_ENABLED. Desativado por predefinição.',
  adminUserFeatureOcrFailed: 'Não foi possível atualizar o acesso ao OCR no servidor.',
  adminUserFeatureWorkflowsHelp:
    'Mostra a ligação n8n configurada pelo operador. O n8n gere a própria conta e permissões. Um operador cria e guarda separadamente as credenciais MCP do Standard Red Notes. Requer WORKFLOWS_ENABLED. Desativado por predefinição.',
  adminUserFeatureWorkflowsFailed: 'Não foi possível atualizar o acesso aos fluxos de trabalho.',
  adminUserFeatureNextcloudHelp:
    'Permite cópias de segurança cifradas e agendadas no Nextcloud do utilizador. O servidor e o Nextcloud não podem ler o conteúdo. Este servidor guarda a palavra-passe de aplicação, que dá acesso aos ficheiros do Nextcloud. Ambos os serviços veem a hora e o tamanho dos carregamentos. Use uma palavra-passe de aplicação Nextcloud dedicada e com privilégios mínimos. Requer NEXTCLOUD_BACKUPS_ENABLED e a configuração do URL, pasta, frequência e palavra-passe. Desativado por predefinição.',
  adminUserFeatureNextcloudStatus:
    'Frequência atual: {{frequency}}. Palavra-passe de aplicação: {{status}}. A palavra-passe nunca é apresentada.',
  adminUserFeatureNextcloudFailed: 'Não foi possível atualizar o acesso às cópias de segurança do Nextcloud.',
  adminUserFeatureFrequencyDaily: 'Diária',
  adminUserFeatureFrequencyWeekly: 'Semanal',
  adminUserFeatureFrequencyMonthly: 'Mensal',
  adminUserFeatureFrequencyDisabled: 'Desativada',
}

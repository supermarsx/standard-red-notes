const mcpTokenSettings = {
  mcpTokenTitle: 'Tokens MCP',
  mcpTokenDescription:
    'Os tokens MCP permitem que a ponte MCP aceda às suas notas sem as credenciais da conta. Ao criar um token, o navegador cifra as chaves de cifragem da conta com um segredo. O segredo é acrescentado ao token completo e permanece no cliente.',
  mcpTokenOneTimeHelp:
    'O token completo só é apresentado quando o cria. Revogá-lo impede de imediato que a ponte continue a utilizá-lo.',
  mcpTokenWarningTitle: 'Proteja o token completo',
  mcpTokenWarning:
    'Quem tiver o token completo pode decifrar e ler as notas abrangidas pelas suas permissões. Um token de leitura e escrita também permite alterar essas notas. Mantenha o token privado e revogue-o de imediato se for exposto ou deixar de ser necessário.',
  mcpTokenCreate: 'Criar um token MCP',
  mcpTokenTools: 'Ferramentas MCP',
  mcpScopedToolHelp:
    'Escolha as ferramentas da ponte. Selecionar temas desativa a criação de notas. As edições em pastas e cofres partilhados usam a aplicação Web.',
  mcpTokenScope: 'Permissões de acesso',
  mcpTokenLimitTopics: 'Limitar a temas (opcional)',
  mcpRelayHelp:
    'Para editar notas, mantenha a aplicação Web que criou este token aberta, online, com sessão iniciada e desbloqueada. Só este navegador guarda a autorização local. Para editar noutro dispositivo, crie lá um novo token. A sua chave de assinatura nunca é enviada à ponte.',
  mcpTokenFolderHelp:
    'Só são abrangidas as notas diretamente nas pastas selecionadas. Excluem-se as subpastas e a exportação. Também se aplicam os limites de temas e cofres.',
  mcpRelayUnsupported:
    'O servidor não confirmou a escrita delegada. O token foi revogado. Atualize o servidor e tente novamente.',
  mcpRelaySaveFailed:
    'Não foi possível guardar a autorização local. O token foi revogado. Verifique o armazenamento do navegador e tente novamente.',
  mcpRelayCleanupFailed:
    'Não foi possível configurar a escrita delegada. Verifique a lista de tokens e revogue o novo token se aparecer.',
  mcpRelayForgetFailed: 'O token foi revogado, mas não foi possível remover a autorização local deste navegador.',
  mcpTokenLimitTopicsHelp: 'Deixe todos os temas desmarcados para permitir o acesso a todas as notas.',
  mcpTokenNoTopics: 'Não tem temas.',
  mcpTokenCopy: 'Copie agora o novo token MCP',
  mcpTokenCopyHelp:
    'Este token dá acesso às notas decifradas e só é apresentado uma vez. Defina-o como <tokenVariable /> na ponte MCP.',
  mcpTokenList: 'Os seus tokens MCP',
  mcpTokenEmpty: 'Não tem tokens MCP.',
  mcpTokenTopicCount: 'Temas selecionados: {{total, number}}',
  mcpTokenDates: 'Criação: {{created}} · Última utilização: {{lastUsed}}',
  mcpTokenMissingLabel: 'Introduza uma etiqueta para o token MCP.',
  mcpTokenLabelTooLong: 'Utilize no máximo {{limit}} caracteres na etiqueta.',
  mcpTokenKeysUnavailable: 'Esta conta não tem chaves de cifragem disponíveis para criar um token MCP.',
  mcpTokenCreateFailed: 'Não foi possível criar o token MCP.',
  mcpTokenMissingSecret: 'O servidor não devolveu um token.',
  mcpTokenRevokeTitle: 'Revogar token MCP',
  mcpTokenRevokePrompt: 'Revogar este token MCP? A ponte MCP que o utiliza perderá o acesso de imediato.',
  mcpTokenRevokeFailed: 'Não foi possível revogar o token MCP.',
  mcpTokenLoadFailed: 'Não foi possível carregar os seus tokens MCP.',
}

export default mcpTokenSettings

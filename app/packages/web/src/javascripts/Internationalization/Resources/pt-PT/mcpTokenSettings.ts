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
  mcpTokenToolHelp:
    'A ponte aplica os filtros de ferramentas e temas. Pode editar notas em cofres privados. Os cofres partilhados e as pastas só permitem leitura.',
  mcpTokenScope: 'Permissões de acesso',
  mcpTokenLimitTopics: 'Limitar a temas (opcional)',
  mcpSharedReadOnly: 'Editar cofres partilhados exige a assinatura da sua conta. Os tokens MCP só permitem leitura.',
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

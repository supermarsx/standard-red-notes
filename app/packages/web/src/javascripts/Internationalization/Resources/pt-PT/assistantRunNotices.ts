const assistantRunNotices = {
  assistantResearchInvalidResponse: 'A pesquisa devolveu uma resposta inválida.',
  assistantResearchServiceUnreachable: 'Não foi possível contactar o serviço de pesquisa.',
  assistantWebNotConfigured: 'As ferramentas Web não estão configuradas neste servidor.',
  assistantWebUnauthorized: 'Não tem autorização para utilizar as ferramentas Web. Poderá ter de iniciar sessão.',
  assistantWebHttpFailure: 'O pedido Web falhou (HTTP {{status}}).',
  assistantWebQueryRequired: 'É necessário indicar uma cadeia «query» não vazia.',
  assistantWebQueryTooLong: 'A consulta de pesquisa deve ter, no máximo, {{limit, number}} carateres.',
  assistantWebSearchSiteUnsupported: 'Site de pesquisa não suportado. Utilize um dos seguintes: {{sites}}.',
  assistantWebSearchKindUnsupported: 'Tipo de pesquisa não suportado.',
  assistantWebFilteredQueryTooLong:
    'A consulta e os filtros de pesquisa excedem {{limit, number}} carateres. Encurte a consulta.',
  assistantWebSearchUnavailable: 'A pesquisa na Web não está disponível: {{detail}}',
  assistantWebSearchInvalidResponse: 'A pesquisa na Web devolveu uma resposta inválida. Tente novamente mais tarde.',
  assistantWebSearchNoUsableUrls:
    'A pesquisa na Web não devolveu URLs utilizáveis. Refine a consulta ou tente novamente mais tarde.',
  assistantWebSearchFailed: 'A pesquisa na Web falhou: {{detail}}',
  assistantWebFindLength: 'O texto a localizar deve ter entre 1 e 200 carateres.',
  assistantWebUrlRequired: 'É necessário indicar uma cadeia «url» não vazia.',
  assistantWebAbsoluteUrlRequired: '«url» deve ser um URL absoluto HTTP ou HTTPS.',
  assistantWebUrlWithoutCredentials: '«url» deve ser um URL absoluto HTTP ou HTTPS sem credenciais.',
  assistantWebFetchUnavailable: 'A leitura da página Web não está disponível: {{detail}}',
  assistantWebPageHttpError: 'A página Web devolveu o código HTTP {{status}}.',
  assistantWebFetchFailed: 'A leitura da página Web falhou: {{detail}}',
  assistantSourcesSummary: 'Fontes · {{number}}',
  assistantContextScopeTitle: 'Contexto: {{scope}}',
  assistantRunRawToolMarkup:
    'O modelo devolveu marcação de chamada de ferramenta como texto normal em vez de uma chamada de ferramenta suportada. Nenhuma ferramenta dessa resposta foi executada. Verifique a configuração de chamadas de ferramentas do modelo/fornecedor e tente novamente.',
  assistantRunNoCompletionReason: 'O fornecedor do assistente terminou sem indicar o motivo de conclusão.',
  assistantRunToolUseWithoutCall:
    'O fornecedor do assistente concluiu um turno de utilização de ferramentas sem devolver nenhuma chamada de ferramenta. Nenhuma ferramenta foi executada.',
  assistantRunToolCallsWithoutToolUse:
    'O fornecedor do assistente devolveu chamadas de ferramentas sem concluir um turno de utilização de ferramentas. Nenhuma ferramenta foi executada.',
  assistantRunProviderError: 'O fornecedor do assistente terminou com um erro.',
  assistantRunRepeatedFailures:
    'O assistente parou após várias alterações falhadas. Verifique a atividade que falhou, volte a ler a nota atual e tente novamente com um pedido corrigido. Não foram executadas mais ferramentas; as alterações anteriores bem-sucedidas podem continuar presentes.',
  assistantRunTimeLimit: 'O assistente parou ao atingir o limite de tempo de execução.',
  assistantActionNotAllowedReason: 'Ação não permitida: {{reason}}',
  assistantActionNotAllowedStopped: 'A ação pedida não foi permitida. O assistente parou.',
  assistantActionDeclined: 'Recusou a ação.',
  assistantQuestionDismissed: 'Ignorou a pergunta.',
  assistantDenyInternetDisabled: 'O acesso à Internet está desativado nas definições do Assistente.',
  assistantDenyActionUnavailable: 'A ação {{action}} não é permitida neste modo ou contexto.',
  assistantDenyModeTool: 'Esta ferramenta não está disponível no modo atual.',
  assistantDenyWebDeniedForChat: 'Esta ação na Web está bloqueada nesta conversa.',
  assistantDenyWebNotAllowed: 'Esta ação na Web não foi permitida.',
  assistantDenyInternetUnavailable: 'O acesso à Internet deixou de estar disponível.',
  assistantDenyQuestionsUnavailable: 'As perguntas não estão disponíveis nesta vista.',
  assistantDenyReadOnlySession: 'A sessão atual é só de leitura, por isso o assistente não pode fazer alterações.',
  assistantDenyNoteLocked:
    'Esta nota está bloqueada, incompleta ou já não está autorizada para alterações do assistente.',
  assistantDenyNoteReadOnlyVault:
    'Tem acesso só de leitura a este cofre partilhado, por isso o assistente não pode alterar esta nota.',
  assistantDenyTagLocked:
    'Esta etiqueta está bloqueada, incompleta ou já não está autorizada para alterações do assistente.',
  assistantDenyTagReadOnlyVault:
    'Tem acesso só de leitura a este cofre partilhado, por isso o assistente não pode alterar esta etiqueta.',
  assistantDenyNoteOutsideContext: 'Essa nota está fora do contexto selecionado para este pedido ao assistente.',
  assistantDenyNoteUnauthorized: 'O assistente não está autorizado a aceder a essa nota.',
  assistantDenyTagUnauthorized: 'O assistente não está autorizado a aceder a essa etiqueta.',
  assistantDenyCommentsSignIn: 'Inicie sessão antes de alterar comentários.',
  assistantDenyCommentAuthorOnly: 'Só o autor verificado do comentário pode editar o respetivo texto.',
  assistantDenyCommentManage: 'Só o autor do comentário ou o proprietário da nota pode gerir este comentário.',
  assistantDenyCommentPurgeAll:
    'Só o proprietário da nota ou do cofre partilhado pode eliminar os comentários partilhados de todos.',
  assistantDenyPreference: 'O assistente não pode alterar a preferência «{{key}}».',
  assistantTranscriptionNoBaseUrl: 'Não está configurado nenhum URL base para o serviço de transcrição.',
}

export default assistantRunNotices

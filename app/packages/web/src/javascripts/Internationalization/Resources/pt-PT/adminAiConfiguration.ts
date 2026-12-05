const adminAiConfiguration = {
  adminAiConfigTitle: 'Configuração de IA',
  adminAiConfigIntro:
    'Configure os fornecedores de IA do assistente neste servidor. As chaves de API são de escrita apenas. As definições guardadas substituem os valores de ambiente correspondentes. Limpe uma definição guardada para repor o valor do ambiente.',
  adminAiConfigUnavailable:
    'Este servidor não disponibiliza aqui as definições dos fornecedores de IA. Atualize para uma versão do servidor que disponibilize o ponto de acesso {{endpoint}}.',
  adminAiConfigLoadError: 'Não foi possível carregar as definições de IA do servidor.',
  adminAiConfigSaveFailed: 'Não foi possível guardar a definição no servidor.',
  adminAiConfigProfilesSaved: 'Perfis do assistente guardados.',
  adminAiConfigBackendsSaved: 'Perfis de backend guardados.',
  adminAiConfigAssignmentsSaved: 'Atribuições de perfis guardadas.',
  adminAiConfigKeyRequired: 'Introduza primeiro uma chave de API.',
  adminAiConfigKeySaved: 'Chave de API guardada.',
  adminAiConfigKeyCleared: 'Chave de API guardada removida.',
  adminAiConfigClearKeyFor: 'Remover a chave de API guardada para {{provider}}?',
  adminAiConfigClearKeyHelp:
    'Isto remove a chave guardada do servidor. Se houver uma chave configurada no ambiente, volta a ficar ativa. Caso contrário, o fornecedor fica sem uma chave configurada.',
  adminAiConfigClearKey: 'Remover chave',
  adminAiConfigInvalidUrl:
    'Introduza um URL completo começado por http:// ou https://, ou deixe o campo em branco para o limpar.',
  adminAiConfigUrlCleared: 'URL guardado removido.',
  adminAiConfigUrlSaved: 'URL guardado.',
  adminAiConfigInvalidDailyLimit:
    'Introduza um número inteiro de pedidos diários. Introduza 0 ou deixe o campo em branco para permitir pedidos ilimitados.',
  adminAiConfigInvalidTokenLimit:
    'Introduza um número inteiro de tokens. Introduza 0 ou deixe o campo em branco para permitir tokens ilimitados.',
  adminAiConfigLimitCleared: 'Limite removido. A utilização passa a ser ilimitada.',
  adminAiConfigLimitSaved: 'Limite guardado.',
  adminAiConfigSingleProvider: 'Definições de fornecedor único',
  adminAiConfigSingleProviderHelp:
    'Estes campos definem o perfil predefinido quando não existem perfis com nome. Utilize os perfis acima para configurar vários fornecedores.',
  adminAiConfigAnthropicHelp:
    'Defina ou substitua a chave de API para os modelos Claude da Anthropic. A chave atual nunca é apresentada.',
  adminAiConfigProviderKey: 'Chave de API para {{provider}}',
  adminAiConfigKeyPlaceholder: 'Definir chave de API (apenas escrita)',
  adminAiConfigSaveKey: 'Guardar chave',
  adminAiConfigOpenaiCompatible: 'Compatível com OpenAI',
  adminAiConfigOpenaiHelp:
    'Utilize OpenAI, OpenRouter, LM Studio ou outro fornecedor compatível com OpenAI. Introduza o URL base e a chave de API do fornecedor. Os fornecedores locais aceitam frequentemente qualquer chave.',
  adminAiConfigBaseUrl: 'URL base',
  adminAiConfigBaseUrlHelp: 'Deixe o URL base em branco e guarde para remover a substituição.',
  adminAiConfigSaveUrl: 'Guardar URL',
  adminAiConfigOllama: 'Ollama (API nativa)',
  adminAiConfigOllamaHelp:
    'Introduza o URL da API nativa do Ollama. A API não requer chave. Para a API compatível com OpenAI, utilize a secção acima. Deixe este campo em branco para desativar a ligação nativa.',
  adminAiConfigInternetTitle: 'Acesso à Internet',
  adminAiConfigInternetHelp:
    'Permita pesquisas na Web e a obtenção de páginas pelo assistente para todos os utilizadores e modos. As aprovações habituais continuam a aplicar-se e as pesquisas requerem um fornecedor configurado.',
  adminAiConfigInternetUnavailable: 'Este servidor não comunica a política de acesso à Internet.',
  adminAiConfigInternetAllow: 'Permitir acesso à Internet',
  adminAiConfigInternetSaved: 'Política de acesso à Internet guardada.',
  adminAiConfigInternetReset: 'Política de acesso à Internet reposta.',
  adminAiConfigLimits: 'Limites',
  adminAiConfigDailyHelp:
    'Limite diário de pedidos de IA por utilizador neste servidor. Introduza 0 ou deixe em branco para permitir pedidos ilimitados. Utilize o separador Utilizadores para gerir permissões de IA e limites individuais.',
  adminAiConfigDailyLimit: 'Limite diário de pedidos por utilizador',
  adminAiConfigSaveLimit: 'Guardar limite',
  adminAiConfigTokenLimits: 'Limites de tokens por utilizador',
  adminAiConfigTokensHelp:
    'Estes limites de tokens aplicam-se em intervalos móveis. Quando um dos limites é atingido, o servidor recusa novos pedidos e permite que os pedidos em curso terminem. Introduza 0 ou deixe em branco para permitir tokens ilimitados. O servidor usa a contagem de tokens comunicada pelo fornecedor, quando disponível, ou estima a utilização a partir do comprimento das mensagens.',
  adminAiConfigFiveHours: 'Intervalo de 5 horas (tokens)',
  adminAiConfigWeek: 'Intervalo semanal (tokens)',
}

export default adminAiConfiguration

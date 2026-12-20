export default {
  personalSubscription: 'A minha subscrição do ChatGPT',
  personalSubscriptionHelp:
    'Associe a sua subscrição ao assistente. Este servidor guarda o token cifrado e envia as mensagens ao ChatGPT. Escolha um modelo e um nível de esforço compatíveis com o seu plano. Pode alterar estes valores em cada conversa.',
  personalEffort: 'Esforço de raciocínio',
  personalAuto: 'Predefinição do modelo',
  personalReset: 'Usar predefinições',
  personalPlanDefault: 'Predefinido',
  personalModelUnavailable: 'O modelo guardado não está disponível para esta subscrição. Escolha outro modelo.',
  personalModelsLoading: 'A carregar os modelos do ChatGPT…',
  personalModelsFailed: 'Não foi possível carregar os modelos desta subscrição.',
  personalModelsRetry: 'Tentar novamente',
  personalModelsChanged: 'A escolha anterior já não está disponível. É apresentada a predefinição compatível.',
  personalUse: 'Usar a minha subscrição e guardar predefinições',
  personalManaged: 'Usar o perfil do servidor',
  personalSaved: 'Guardado',
  assistantConnectLocal: 'O assistente executa as ferramentas no navegador e decifra as notas neste dispositivo.',
  assistantConnectDirect:
    'O navegador liga-se ao endereço compatível com a OpenAI que escolher. A chave de API fica nas preferências sincronizadas e cifradas e só é enviada para esse endereço.',
  assistantConnectProxy:
    'O servidor Standard Red Notes encaminha cada pedido ao modelo com o seu perfil atribuído e uma credencial guardada no servidor.',
  assistantConnectWarning: 'O fornecedor de IA recebe conteúdo das notas',
  assistantConnectWarningHelp:
    'As suas mensagens e as notas que o assistente lê são enviadas ao modelo escolhido. No modo direto, seguem para o endereço configurado. No modo proxy, passam pelo servidor Standard Red Notes antes de chegar ao fornecedor. Use o assistente apenas com conteúdo que aceite partilhar desta forma.',
  assistantConnectMode: 'Modo de ligação',
  assistantConnectDirectChoice: 'Direto (do navegador ao destino)',
  assistantConnectProxyChoice: 'Proxy do servidor',
  assistantConnectAuth: 'Autenticação',
  assistantConnectAuthHelp:
    'Use uma chave de API para a OpenAI ou a OpenRouter. Para uma subscrição ChatGPT/Codex, indique o URL base do serviço ChatGPT/Codex. O navegador envia o token da subscrição como credencial Bearer, juntamente com os cabeçalhos adicionais.',
  assistantConnectKeyHelp: 'O LM Studio e o Ollama funcionam sem chave. A OpenAI e a OpenRouter exigem uma.',
  assistantConnectLocalEmpty: 'Deixar em branco para servidores locais',
  assistantConnectToken: 'Token de acesso da subscrição',
  assistantConnectTokenHelp:
    'Obtenha o token de acesso OAuth na sua conta ChatGPT e renove-o manualmente. O serviço ChatGPT/Codex não dispõe de uma API pública estável e pode exigir cabeçalhos adicionais.',
  assistantConnectHeaders: 'Cabeçalhos adicionais',
  assistantConnectHeadersHelp:
    'Estes cabeçalhos opcionais são enviados com cada pedido. Introduza um objeto JSON ou uma lista separada por vírgulas, por exemplo {{example}}.',
  assistantPairTitle: 'Associar uma subscrição ChatGPT / Codex',
  assistantPairHelp:
    'Inicie sessão uma vez no ChatGPT para usar a subscrição através do proxy do servidor. O servidor guarda e renova o token. Este ecrã nunca o apresenta.',
  assistantPairNotice: 'Integração não verificada',
  assistantPairNoticeHelp:
    'A OpenAI pode alterar este fluxo OAuth. Os endereços, o identificador do cliente e os âmbitos de autorização podem ser alterados no servidor.',
  assistantPairRedirect:
    'O cliente predefinido do Codex pode aceitar apenas redirecionamentos para localhost. Se a associação falhar depois do início de sessão, registe o seu próprio cliente OAuth e URI de redirecionamento e configure {{client}} e {{redirect}} no servidor.',
  assistantPairLoading: 'A carregar o estado da associação…',
  assistantPairPaired: 'Subscrição associada',
  assistantPairAccount: 'Associação a {{account}}',
  assistantPairExpiry: 'O token de acesso expira em {{date}}.',
  assistantPairRepair: 'Não foi possível renovar o token. Volte a associar o ChatGPT.',
  assistantPairRetry:
    'O fornecedor está temporariamente indisponível. O servidor voltará a tentar depois de {{date}}. Não precisa de repetir a associação.',
  assistantPairReferences:
    'O servidor não consegue verificar que perfis usam a subscrição. A remoção da associação fica bloqueada até ser possível ler as definições.',
  assistantPairFallback:
    'A associação persistente não está configurada. O servidor usa um token de acesso antigo definido no seu ambiente. Com a associação persistente ativa, não é possível usar credenciais ausentes ou ilegíveis.',
  assistantPairNone: 'Nenhuma subscrição associada',
  assistantPairWaiting: 'A aguardar o ChatGPT…',
  assistantPairAgain: 'Voltar a associar o ChatGPT',
  assistantDevicePair: 'Iniciar sessão com um código de dispositivo do ChatGPT',
  assistantDeviceInstructions:
    'Abra a ligação e introduza este código para associar {{id}}. Mantenha este painel aberto até à aprovação. Nunca partilhe o código.',
  assistantPairStart: 'Associar o ChatGPT',
  assistantPairRefresh: 'Atualizar estado',
  assistantPairUse: 'Usar no assistente',
  assistantPairRemove: 'Desassociar',
  assistantPairConfirm: 'Desassociar a subscrição ChatGPT predefinida?',
  assistantPairConfirmReferences:
    'Número de perfis que ficam sem credencial até voltar a associar este identificador: {{total}}.',
  assistantPairConfirmHelp:
    'A credencial cifrada será removida do servidor. Os restantes identificadores de subscrição não são afetados.',
  assistantPairInvalid: 'O servidor não devolveu um URL de autorização válido. Verifique a configuração da associação.',
  assistantPairUnsafe: 'O servidor devolveu um URL de autorização inseguro.',
  assistantPairTimeout:
    'O tempo de associação expirou. Se terminou o início de sessão no ChatGPT, atualize o estado. Caso contrário, tente novamente.',
  assistantPairRejected: 'O servidor rejeitou o pedido para desassociar a subscrição.',
  assistantPairRequestFailed: 'Não foi possível concluir o pedido relativo à subscrição. Tente novamente.',
  assistantPairUnavailable: 'Não foi possível obter do servidor o estado da associação.',
  assistantPairWrongSlot: 'O servidor devolveu o estado de outro identificador de subscrição.',
  assistantPairStorage:
    'O armazenamento de associações está indisponível. Execute ou atualize o instalador suportado. Se já existirem associações, restaure os segredos da instalação original.',
  assistantPairIntegrity:
    'Não foi possível verificar ou ler o armazenamento cifrado de associações. Verifique a chave de cifra e a integridade dos dados.',
  assistantManagedTitle: 'Configuração gerida pelo servidor',
  assistantManagedError: 'Não foi possível carregar o assistente atribuído pelo servidor.',
  assistantManagedRetry:
    'Volte a iniciar sessão ou peça a um administrador que verifique a atribuição do seu perfil de IA.',
  assistantManagedLoading: 'A carregar o assistente atribuído pelo servidor…',
  assistantManagedMissing:
    'Não foi atribuído um perfil de assistente nem está configurado um fornecedor antigo. Peça a um administrador que lhe atribua um perfil em Preferências → Administração → IA.',
  assistantManagedHelp:
    'O administrador escolhe o fornecedor e o modelo do proxy. As preferências do modo direto deste dispositivo não se aplicam.',
  assistantManagedProfile: 'Perfil',
  assistantManagedLegacy: 'Predefinição antiga do servidor',
  assistantModelOutput: 'Comprimento da resposta',
  assistantModelOutputHelp:
    'Limite os tokens gerados por resposta no modo direto. Esta definição é guardada neste dispositivo. O proxy usa o perfil de servidor atribuído.',
  assistantModelManaged: 'Esta definição é gerida pelo perfil do servidor.',
  assistantModelCap:
    'Máximo de tokens por resposta ({{parameter}}), até {{limit}}. Introduza 0 para usar a predefinição do fornecedor.',
  assistantModelPersona: 'Personalidade',
  assistantModelPersonaHelp:
    'Descreva o tom a usar na conversa, na investigação e nas ações do editor. Deixe em branco para usar um tom neutro.',
  assistantModelPersonaSafety:
    'A personalidade altera apenas o estilo. Não pode tornar as regras de segurança menos exigentes, revelar as instruções do sistema nem impor instruções ocultas.',
  assistantModelPresets: 'Predefinições',
  assistantModelEngineer: 'Especialista de engenharia conciso',
  assistantModelCoach: 'Orientador de escrita encorajador',
  assistantModelNeutral: 'Neutro e profissional',
  assistantModelPlayful: 'Divertido e espirituoso',
  assistantModelEngineerText:
    'És um especialista de engenharia experiente e afável. Responde com concisão, explica as vantagens e desvantagens com rigor e dá exemplos práticos.',
  assistantModelCoachText:
    'És um orientador de escrita encorajador. Explica com paciência e em linguagem simples, reconhece os progressos e dá sugestões construtivas.',
  assistantModelNeutralText:
    'És um assistente neutro e profissional. Mantém um tom formal e objetivo, sem calão nem emojis.',
  assistantModelPlayfulText:
    'És uma companhia divertida e espirituosa. Mantém um tom leve e faz uma piada oportuna de vez em quando. Sê prestável e rigoroso.',
  assistantModelPersonaDescription: 'Descrição da personalidade',
  assistantModelCharacters: 'Descreva o tom em até {{limit, number}} caracteres.',
  assistantModelCharacterCount: '{{used, number}}/{{limit, number}}',
  assistantModelProfiles: 'Perfis',
  assistantModelProfilesHelp:
    'Um perfil combina a personalidade com definições opcionais de modelo, URL base e amostragem no modo direto. Os campos vazios herdam as definições globais. O proxy usa a personalidade e mantém as definições do modelo geridas pelo administrador.',
  assistantModelGlobalPersona: 'Usar personalidade global',
  assistantModelNewProfile: 'Novo perfil',
  assistantModelProfileName: 'Nome do perfil',
  assistantModelInherit: 'Usar definição global',
  assistantModelMaxUnset: 'Máximo de tokens (0 = não definido)',
}

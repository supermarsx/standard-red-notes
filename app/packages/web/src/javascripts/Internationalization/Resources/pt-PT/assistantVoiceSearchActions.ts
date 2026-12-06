export default {
  assistantInternetTitle: 'Acesso do assistente à Internet',
  assistantInternetHelp:
    'Permita ao agente e aos modos de investigação pesquisar na Web e ler páginas através do servidor. Um administrador pode desativar este acesso para todos.',
  assistantInternetOffHelp:
    'Ao desativar esta opção, as ferramentas da Web são removidas das conversas atuais e novas. A pesquisa de notas continua disponível. As consultas e os endereços de páginas só são enviados ao servidor com o acesso à Internet ativo.',
  assistantWebApprovals: 'Aprovações para a Web',
  assistantWebAllow: 'Permitir (predefinição)',
  assistantWebSafe: 'Seguro',
  assistantWebStrict: 'Estrito',
  assistantWebAllowHelp: 'As pesquisas e a leitura de páginas prosseguem sem aprovação individual.',
  assistantWebSafeHelp:
    'Aprove cada consulta. O assistente pode ler automaticamente as páginas devolvidas por essa pesquisa. Os restantes endereços precisam de aprovação.',
  assistantWebStrictHelp: 'Aprove cada consulta e a leitura de cada página.',
  assistantWebSaveError: 'Não foi possível guardar as aprovações para a Web. Tente novamente.',
  assistantIndexHelp:
    'O navegador indexa localmente as notas decifradas para acelerar as pesquisas em coleções grandes. Não são enviados dados das notas. Sem índice, procura correspondências com o texto introduzido.',
  assistantIndexDefault: 'Índice de pesquisa no servidor: {{status}}. A sua definição tem prioridade.',
  assistantIndexToggle: 'Usar índice de pesquisa',
  assistantIndexToggleHelp:
    'Use o índice local rápido com pesquisa por excertos de texto como alternativa. Ativo por predefinição.',
  assistantIndexMin: 'Comprimento mínimo da consulta',
  assistantIndexMinHelp: 'Consultas mais curtas usam a pesquisa por excertos de texto. Predefinição: 2.',
  assistantIndexCache: 'Tamanho da cache de consultas',
  assistantIndexCacheHelp:
    'Número de resultados recentes a conservar. É removido primeiro o que está há mais tempo sem ser utilizado. Predefinição: 50.',
  assistantTelegramTitle: 'Ligação ao Telegram',
  assistantTelegramHelp:
    'Ligue a conversa privada com o bot para que o assistente leia as mensagens recebidas. As respostas exigem aprovação. O Telegram e este servidor podem ler as mensagens. As notas nunca são enviadas automaticamente.',
  assistantTelegramPair: 'Associar bot',
  assistantTelegramDisconnect: 'Desligar',
  assistantTelegramClear: 'Limpar caixa de entrada',
  assistantTelegramClearTitle: 'Limpar a caixa de entrada do Telegram?',
  assistantTelegramClearHelp:
    'Remove as mensagens pendentes desta aplicação. Continuam disponíveis no Telegram. Verifique primeiro no Telegram se alguma resposta ficou com a entrega por confirmar.',
  assistantTelegramCommandHelp: 'Envie este comando ao bot do servidor no prazo de dez minutos.',
  assistantTelegramCommand: 'Comando de associação ao Telegram',
  assistantTelegramUnpaired: 'Não associado',
  assistantTelegramConfigure: 'Peça ao administrador que configure o bot do Telegram e o respetivo webhook.',
  assistantTelegramDisabled: 'O acesso à Internet está desativado nas definições do assistente.',
  assistantTelegramServerDisabled: 'O servidor desativou o acesso à Internet.',
  assistantTelegramUncertain:
    'Esta resposta pode já ter sido enviada. Verifique no Telegram. Não será reenviada automaticamente.',
  assistantTelegramFull:
    'A caixa de entrada do Telegram está cheia. Reveja e confirme a receção das mensagens mais antigas para receber outras.',
  assistantTelegramGone: 'A mensagem já não está pendente ou a conversa do Telegram foi desligada.',
  assistantTelegramUnavailable: 'A ligação ao Telegram está indisponível.',
  assistantTelegramNetwork:
    'Não foi possível contactar o serviço de ligação ao Telegram. Uma resposta interrompida pode ter sido enviada. Verifique no Telegram antes de tentar novamente.',
  assistantActionsTitle: 'Ações de IA para texto selecionado',
  assistantActionsHelp:
    'Estas ações aparecem no friso de IA e na barra de seleção do editor. Usam o texto selecionado ou, sem seleção, a nota atual. Ative ações, edite as instruções ou acrescente as suas.',
  assistantActionLabel: 'Nome da ação',
  assistantActionInstruction: 'Instrução para {{action}}',
  assistantActionLanguage:
    'Insira {{token}} no lugar da língua de destino. Pode indicar qualquer língua sempre que traduzir.',
  assistantActionAdd: 'Adicionar ação personalizada',
  assistantActionNew: 'Nova ação',
  assistantActionCustomHelp:
    'As ações personalizadas seguem as permissões e os controlos de revisão do assistente. Inclua {{token}} para escolher a língua de destino a cada utilização.',
  assistantActionRefine: 'Melhorar texto',
  assistantActionExpandText: 'Desenvolver texto',
  assistantActionTranslate: 'Traduzir…',
  assistantActionOrganizeChecklist: 'Organizar lista de tarefas',
  assistantActionCategorizeTasks: 'Categorizar itens',
  assistantActionImproveTasks: 'Melhorar tarefas',
  assistantActionSplitTasks: 'Dividir tarefas',
  assistantPromptRefine: 'Melhora a clareza, a gramática e a fluidez do texto seguinte, preservando o sentido e o tom.',
  assistantPromptExpand: 'Desenvolve o texto seguinte com pormenores úteis, mantendo a voz e a intenção originais.',
  assistantPromptSummarize: 'Resume o texto seguinte de forma concisa.',
  assistantPromptTranslate:
    'Traduz o texto seguinte para {{token}}. Preserva o sentido, o tom, a formatação, os nomes e o código. Responde apenas com a tradução.',
  assistantPromptOrganize:
    'Organiza o texto seguinte com uma estrutura lógica e clara. Mantém todos os factos e a ordem original das linhas das listas de tarefas.',
  assistantPromptExplain:
    'Explica esta seleção em profundidade, incluindo o significado, os pormenores importantes e as implicações relevantes.',
  assistantPromptOrganizeChecklist:
    'Sugere uma ordem mais clara para os itens. Preserva o estado de conclusão, as datas, a recorrência, as prioridades, as afixações, as marcações individuais, os comentários e os identificadores das tarefas. Explica a proposta e apresenta as alterações para revisão antes de as aplicar.',
  assistantPromptCategorizeTasks:
    'Sugere categorias úteis, agrupando tarefas relacionadas sem omitir nenhuma nem alterar o estado de conclusão ou os metadados. Apresenta as categorias para revisão antes de fazer alterações.',
  assistantPromptImproveTasks:
    'Sugere uma redação mais clara e orientada para a ação. Preserva o sentido, os identificadores, o estado de conclusão e todos os metadados das tarefas. Apresenta as melhorias para revisão antes de as aplicar.',
  assistantPromptSplitTasks:
    'Identifica tarefas demasiado abrangentes e propõe subtarefas concretas mais pequenas. Preserva as tarefas originais, o estado de conclusão e os metadados até à revisão. Não inventes prazos nem marques novas subtarefas como concluídas.',
}

export default {
  assistantTabConnection: 'Ligação',
  assistantTabBehavior: 'Comportamento',
  assistantTabVoice: 'Voz',
  assistantPermissionsTitle: 'Permissões de ação do assistente',
  assistantPermissionsHelp:
    'Escolha as ferramentas que podem funcionar automaticamente. As ações que exigem aprovação ficam em pausa na conversa, mesmo que oculte o assistente. Volte a abri-lo para as aprovar ou recusar, ou para parar a execução.',
  assistantPermissionsMode: 'Modo de permissão das ações do assistente',
  assistantPermissionAsk: 'Perguntar antes de cada ação',
  assistantPermissionAskHelp: 'Cada leitura, pesquisa, navegação ou alteração aguarda a sua decisão na conversa.',
  assistantPermissionRead: 'Permitir ações de leitura',
  assistantPermissionReadHelp:
    'A leitura e a pesquisa podem ser automáticas. Criar, editar e eliminar continuam a exigir aprovação.',
  assistantPermissionSafe: 'Permitir leituras e escritas seguras',
  assistantPermissionSafeHelp:
    'As leituras e as alterações reversíveis de baixo risco podem ser automáticas. As ações sensíveis ou destrutivas exigem aprovação.',
  assistantPermissionAll: 'Permitir tudo com verificação de segurança',
  assistantPermissionAllHelp:
    'As ações elegíveis passam por uma verificação limitada de segurança por IA. Ações destrutivas, incertas ou sinalizadas continuam a exigir aprovação.',
  assistantPermissionBypass: 'Dispensar confirmações',
  assistantPermissionBypassHelp:
    'As ferramentas funcionam sem pedidos de aprovação nem verificação de segurança por IA. Continuam a aplicar-se as regras da conta, do contexto das notas selecionadas, dos cofres só de leitura e da validação das ferramentas.',
  assistantBehaviorLocalSearch: 'Pesquisa com IA',
  assistantBehaviorLocalSearchHelp:
    'Ordena os resultados da lista de notas por relevância com BM25. Funciona inteiramente no navegador sobre as notas desencriptadas, sem enviar dados. Desativada por predefinição.',
  assistantBehaviorContextSearch: 'Pesquisa contextual com IA (reordenação pelo fornecedor)',
  assistantBehaviorContextSearchHelp:
    'Acrescenta «{{action}}» à barra de pesquisa. Quando seleciona a ação, o fornecedor de IA reordena os primeiros resultados segundo o significado. Desativada por predefinição.',
  assistantBehaviorContextWarning: 'A pesquisa contextual com IA envia conteúdo das notas ao fornecedor de IA',
  assistantBehaviorContextWarningHelp:
    '«{{action}}» envia a consulta, os títulos e excertos curtos de cerca de 20 dos melhores resultados ao fornecedor. Os fornecedores na nuvem recebem esse conteúdo. Para o manter neste dispositivo, use um modelo local com LM Studio ou Ollama no modo Direto. Nunca são enviadas notas completas nem toda a biblioteca.',
  assistantBehaviorContextScope:
    'O fornecedor reordena este pequeno conjunto de resultados, sem criar um índice semântico de todas as notas.',
  assistantBehaviorContextDisabled: 'A ação fica desativada até o fornecedor estar disponível.',
  assistantBehaviorResearch: 'Ferramentas de investigação',
  assistantBehaviorResearchHelp:
    'A Investigação aprofundada e o Modo de investigação estão no cabeçalho do assistente. Só são executados quando abre e inicia um dos modos.',
  assistantBehaviorResearchWarning: 'A investigação pode enviar mais conteúdo ao fornecedor de IA',
  assistantBehaviorResearchWarningHelp:
    'A Investigação aprofundada pesquisa as notas, lê um conjunto limitado e envia excertos em várias chamadas limitadas ao modelo para produzir um relatório com citações. O Modo de investigação cria uma nota estruturada que pode conter informações desatualizadas ou incorretas. Verifique as afirmações e as fontes. Para conteúdo sensível, use um fornecedor local de confiança.',
  assistantProviderSignIn: 'Inicie sessão para utilizar o assistente de IA.',
  assistantProviderConfigure: 'Configure o endereço do serviço de IA e o modelo em Preferências → Assistente.',
  assistantProviderEmptyUrl: 'Introduza um URL base compatível com a API da OpenAI.',
  assistantProviderInvalidCharacters:
    'O URL base do assistente contém espaços em branco ou barras invertidas não permitidos.',
  assistantProviderFullUrl: 'Introduza um URL completo do assistente que comece por http:// ou https://.',
  assistantProviderProtocol: 'O URL base do assistente tem de usar http:// ou https://.',
  assistantProviderCredentials: 'Coloque as credenciais no campo da chave de API. Retire-as do URL do assistente.',
  assistantProviderQueryFragment: 'O URL base do assistente não pode conter parâmetros de consulta nem um fragmento.',
  assistantProviderHttps:
    'Só é permitido HTTP sem encriptação em http://localhost ou http://127.0.0.1. Use HTTPS para qualquer outro servidor.',
  assistantProviderWebOrigin:
    'Este é o endereço web do Standard Red Notes. Escolha Proxy do servidor para um fornecedor gerido pelo servidor ou introduza um URL base compatível com a OpenAI, como http://localhost:1234/v1 para o LM Studio.',
}

export default {
  adminServerSettingsTitle: 'Definições do servidor',
  adminServerSettingsHelp:
    'Os valores guardados prevalecem sobre o ambiente até serem limpos. A etiqueta junto de cada definição indica a origem ativa.',
  adminServerSettingsUnavailable:
    'Este servidor não disponibiliza {{endpoint}}. Atualize o servidor para editar estas definições.',
  adminServerUpdateCheckUrl: 'URL de verificação de atualizações',
  adminServerUpdateCheckUrlHelp:
    'A origem onde o servidor procura novas versões. Definições → Geral → Atualizações usa esta origem. Para remover a substituição, deixe o campo vazio e guarde.',
  adminServerPluginsRepo: 'URL do repositório de extensões',
  adminServerPluginsRepoHelp:
    'URL base para procurar extensões em Definições → Extensões. O servidor obtém {{file}} e disponibiliza-o na própria origem para que a política de segurança de conteúdo do navegador o permita. Limpe a substituição para usar o repositório do Standard Notes.',
  adminServerPluginSameOrigin: 'Renderização de extensões na mesma origem',
  adminServerPluginSameOriginHelp:
    'Disponibiliza ficheiros do repositório configurado em {{endpoint}} para que a iframe isolada possa carregar com {{directive}} sem alterar a política de segurança de conteúdo. O servidor limita os pedidos ao repositório configurado e verifica riscos de SSRF. Ative apenas para repositórios de confiança. As extensões comunicam pela API de mensagens e não acedem à origem das notas. Quando está desativada, a política de segurança continua a bloquear extensões externas.',
  adminServerNextcloudHelp:
    'Este controlo ativa as cópias de segurança agendadas no Nextcloud para a instância. Cada utilizador também precisa de optar pelas cópias. Faça a gestão do acesso individual em Utilizadores.',
  adminServerEnterUrl: 'Introduza um URL HTTP ou HTTPS completo. Para limpar a substituição, deixe o campo vazio.',
  adminServerSettingSaved: 'Foi guardada a definição «{{setting}}».',
  adminServerSettingCleared: 'Foi limpa a substituição para «{{setting}}».',
  adminServerSettingEnabled: 'Foi ativada a definição «{{setting}}».',
  adminServerSettingDisabled: 'Foi desativada a definição «{{setting}}».',
  adminServerMasterSwitches: 'Controlos principais de funcionalidades',
  adminServerMasterSwitchesHelp:
    'Estes controlos só de leitura vêm do ambiente do servidor. Uma funcionalidade só está disponível para um utilizador quando o controlo principal e a opção desse utilizador estão ativos. Faça a gestão das opções em Utilizadores. Para alterar estes controlos, edite o ambiente e volte a implementar.',
  adminServerUpdateCheck: 'Verificação de atualizações',
  adminServerCurrentVersion: 'Versão atual {{version}}',
  adminServerNextcloudBackups: 'Cópias de segurança Nextcloud',
  adminServerClientIp: 'Resolução do IP do cliente',
  adminServerClientIpHelp:
    'O servidor usa o IP do cliente resolvido nos limites de frequência, nas listas de permissões e bloqueios e nos registos de sessões. Confie nos cabeçalhos encaminhados apenas atrás de um proxy que os define e remove as cópias recebidas. Para alterar estas definições de arranque só de leitura, edite o ambiente e volte a implementar.',
  adminServerTrustedProxy: 'Proxy de confiança',
  adminServerTrustedProxyHelp: 'Os intermediários em que o Express confia para os cabeçalhos {{header}}.',
  adminServerProxyDefault: 'Predefinição (loopback/rede privada)',
  adminServerClientIpHeader: 'Cabeçalho de IP do cliente de confiança',
  adminServerClientIpHeaderHelp:
    'O cabeçalho com nome que fornece o IP do cliente quando definido por um proxy de confiança.',
  adminServerIpHeaderDisabled: 'Desativado (apenas {{property}})',
  adminServerSettingsLoadFailed: 'Não foi possível carregar as definições editáveis do servidor.',
  adminServerSettingsSaveFailed: 'Não foi possível guardar a definição do servidor.',
  adminLoggingSaved: 'O nível dos registos do servidor foi definido como «{{level}}».',
  adminLoggingHelp:
    'O nível dos registos controla o que o servidor regista. As alterações entram em vigor em cerca de 30 segundos, sem reiniciar nem voltar a implementar. O filtro do separador Registos apenas altera as entradas existentes que são apresentadas.',
  adminLoggingUnavailable:
    'Este servidor não disponibiliza {{endpoint}}, pelo que não é possível alterar aqui o nível dos registos.',
  adminLoggingLevel: 'Nível dos registos',
  adminLoggingLevelHelp: 'Do menos ao mais detalhado: {{levels}}. A predefinição é {{defaultLevel}}.',
  adminLoggingLevelLabel: 'Nível dos registos do servidor',
  adminLoggingScope:
    'Atualiza {{gateway}} (incluindo WebSocket), {{services}} e os respetivos processos de trabalho. A implementação integrada também atualiza {{home}}. Os processos leem {{path}} ao arrancar e a cada 30 segundos. O cliente web, MCP, n8n, a base de dados, a cache e o supervisord mantêm as próprias definições. Nas implementações personalizadas, só são atualizados os processos que partilham esse ficheiro de definições.',
  adminServerHealthHelp:
    'O servidor verifica, a pedido, se consegue contactar os seus serviços essenciais. Esta página foi carregada através do gateway da API.',
  adminServerReportHelp:
    'Copiar relatório inclui o estado do servidor, o transporte de sincronização deste cliente e o identificador da implementação. Indica se as definições estão configuradas e omite URLs, anfitriões, portas, tokens e chaves.',
  adminServerStatusEndpointError:
    'Não foi possível carregar o estado do servidor. O ponto de acesso pode não estar disponível neste servidor.',
  adminServerStatusLoadError: 'Não foi possível carregar o estado do servidor.',
  adminServerHealthy: 'Operacional',
  adminServerUnavailable: 'Indisponível',
  adminServerHealthTitle: 'Estado do servidor',
  adminServerRefresh: 'Atualizar',
  adminServerAuth: 'Servidor de autenticação',
  adminServerAuthDetails: 'Contas, sessões e definições',
  adminServerDatabase: 'Base de dados',
  adminServerRedisCache: 'Cache (Redis)',
  adminServerGatewayRedisCache: 'Cache do gateway (Redis)',
  adminServerReachable: 'Acessível',
  adminServerUnreachable: 'Inacessível',
  adminServerConfigured: 'Configurado',
  adminSettingSourceEnvironment: 'Do ambiente',
  adminSettingSourceOverride: 'Substituição guardada',
  adminSettingSourceDefault: 'Predefinição',
  adminSettingSourceHelp:
    'Uma substituição guardada prevalece sobre o ambiente do servidor. Usa-se a predefinição quando nenhum dos dois fornece um valor.',
  adminServerIntroduction:
    'Faça a gestão da configuração, do estado e das integrações da instância. As definições guardadas prevalecem sobre as variáveis de ambiente correspondentes até serem repostas.',
  adminRegistrationTab: 'Registo e novas contas',
  adminServerHealthTab: 'Estado e serviços',
  adminServerIntegrationsTab: 'Integrações',
  adminServerLoggingTab: 'Registos do servidor',
  adminRegistrationTitle: 'Registo',
  adminRegistrationDisable: 'Desativar novos registos',
  adminRegistrationDisableHelp:
    'Bloqueia a criação de novas contas nesta instância. O bloqueio também depende da variável de ambiente {{variable}}.',
  adminRegistrationEnvironmentBlocked: 'A variável de ambiente está ativa e bloqueia os registos.',
  adminRegistrationEnvironmentUnset: 'A variável de ambiente não está definida.',
  adminRegistrationUpdateFailed: 'Não foi possível atualizar a definição de registo.',
}

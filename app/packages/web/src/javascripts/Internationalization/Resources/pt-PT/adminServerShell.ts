export default {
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

export default {
  adminServiceContainers: 'Contentores de infraestrutura',
  adminServiceDockerRestartHelp: 'Reinicia todo o contentor através do docker-socket-proxy',
  adminServiceDockerWarning:
    'Reiniciar a base de dados ou a cache interrompe brevemente todos os serviços que dependem dela.',
  adminServiceDockerUnavailable:
    'O reinício de contentores está ativado, mas o docker-socket-proxy não está acessível. Por agora, não é possível reiniciar o Redis/MariaDB.',
  adminServiceDockerDb: 'Base de dados (MariaDB)',
  adminServiceDockerConfirm:
    'Reiniciar o contentor «{{name}}» coloca-o brevemente offline. Durante alguns segundos, os inícios de sessão, a sincronização e outros serviços dependentes falharão. Será reiniciado todo o contentor. Continuar?',
  adminServiceServices: 'Todos os serviços',
  adminServiceWebsocket: 'Gateway WebSocket',
  adminServiceWebsocketDetail: 'A sincronização em tempo real é executada no processo do gateway da API',
  adminServiceApiRestartWarn:
    'Reiniciar um serviço interrompe brevemente as funcionalidades que dele dependem. Reiniciar o gateway da API interrompe a sua ligação de administração durante alguns segundos.',
  adminServiceNoEndpoint:
    'Este servidor não dispõe dos controlos de serviços porque falta o endpoint /v1/admin/services. Atualize a imagem do servidor para poder iniciar, parar ou reiniciar serviços aqui.',
  adminServiceNoSupervisor:
    'Os controlos de serviços requerem uma imagem do servidor mais recente. O supervisorctl não consegue contactar o supervisord nesta instalação, pelo que não é possível iniciar, parar ou reiniciar serviços.',
  adminServiceUnavailable: 'O controlo de serviços não está disponível neste servidor.',
  adminServiceDegraded: 'Degradado',
  adminServiceDown: 'Indisponível',
  adminServiceUnknown: 'Desconhecido',
  adminServiceStart: 'Iniciar',
  adminServiceStop: 'Parar',
  adminServiceRestart: 'Reiniciar',
  adminServiceStartTitle: 'Iniciar {{name}}?',
  adminServiceStopTitle: 'Parar {{name}}?',
  adminServiceRestartTitle: 'Reiniciar {{name}}?',
  adminServiceStartConfirm: 'Iniciar o serviço «{{name}}» para que volte a responder a pedidos?',
  adminServiceStopConfirm:
    'Parar «{{name}}» deixa-o offline até o voltar a iniciar. As funcionalidades que dele dependem ficarão indisponíveis. Continuar?',
  adminServiceRestartConfirm:
    'Reiniciar «{{name}}» interrompe brevemente as suas funções. Por exemplo, reiniciar o serviço auth interrompe os inícios de sessão. Continuar?',
  adminServiceRestartApiTitle: 'Reiniciar o gateway da API?',
  adminServiceRestartApiConfirm:
    'Reiniciar «{{name}}» interrompe a sua ligação de administração durante alguns segundos. Poderá ter de recarregar a página. Continuar?',
  adminServiceRestartWsTitle: 'Reiniciar o gateway WebSocket?',
  adminServiceRestartWsConfirm:
    'O gateway WebSocket de tempo real é executado no processo do gateway da API e reiniciá-lo reinicia também esse processo. A sua ligação de administração será interrompida durante alguns segundos e a sincronização em tempo real voltará a ligar-se. Poderá ter de recarregar a página. Continuar?',
  adminServiceRestartGateway: 'Reiniciar gateway',
  adminServiceGatewayRequested:
    'Foi pedido o reinício do gateway da API. A sua ligação será brevemente interrompida. Recarregue a página daqui a instantes.',
  adminServiceStarted: 'Serviço {{name}} iniciado.',
  adminServiceStopped: 'Serviço {{name}} parado.',
  adminServiceRestarted: '{{name}} reiniciado.',
  adminServiceStartFailed: 'Não foi possível iniciar {{name}}.',
  adminServiceStopFailed: 'Não foi possível parar {{name}}.',
  adminServiceRestartFailed: 'Não foi possível reiniciar {{name}}.',
  adminServiceDockerRestartUnavailable:
    'Não é possível reiniciar o contentor. Verifique se o perfil ops está em execução e se o docker-socket-proxy está acessível.',
}

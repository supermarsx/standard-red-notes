export default {
  adminServiceContainers: 'Infrastructure containers',
  adminServiceDockerRestartHelp: 'Restarts the whole container via the docker-socket-proxy',
  adminServiceDockerWarning: 'Restarting the database or cache briefly interrupts every service that depends on it.',
  adminServiceDockerUnavailable:
    'Container restart is enabled but the docker-socket-proxy is not reachable, so restarting Redis/MariaDB is not available right now.',
  adminServiceDockerDb: 'Database (MariaDB)',
  adminServiceDockerConfirm:
    'Restarting the "{{name}}" container briefly takes it offline while it comes back up. Sign-ins, sync and anything that depends on it will fail for a few seconds. This restarts the whole container (not a single process). Continue?',
  adminServiceServices: 'All services',
  adminServiceWebsocket: 'WebSocket gateway',
  adminServiceWebsocketDetail: 'Realtime sync — runs inside the API gateway process',
  adminServiceApiRestartWarn:
    'Restarting a service briefly interrupts what it powers. Restarting the API gateway will drop your admin connection for a few seconds.',
  adminServiceNoEndpoint:
    'Service lifecycle controls are not available on this server (the /v1/admin/services endpoint is missing). Update the server image to restart/stop/start services from here.',
  adminServiceNoSupervisor:
    'Service lifecycle controls require a newer server image: supervisorctl cannot reach supervisord on this deployment, so restart/stop/start are disabled.',
  adminServiceUnavailable: 'Service control is not available on this server.',
  adminServiceDegraded: 'Degraded',
  adminServiceDown: 'Down',
  adminServiceUnknown: 'Unknown',
  adminServiceStart: 'Start',
  adminServiceStop: 'Stop',
  adminServiceRestart: 'Restart',
  adminServiceStartTitle: 'Start {{name}}?',
  adminServiceStopTitle: 'Stop {{name}}?',
  adminServiceRestartTitle: 'Restart {{name}}?',
  adminServiceStartConfirm: 'Start the stopped "{{name}}" service so it can serve requests again?',
  adminServiceStopConfirm:
    'Stopping "{{name}}" takes it OFFLINE until you start it again. Features it powers will fail while it is stopped. Continue?',
  adminServiceRestartConfirm:
    'Restarting "{{name}}" will briefly interrupt anything it is serving (for example, restarting auth will briefly interrupt sign-ins). Continue?',
  adminServiceRestartApiTitle: 'Restart the API gateway?',
  adminServiceRestartApiConfirm:
    'Restarting "{{name}}" will drop your admin connection for a few seconds while it comes back up. You may need to reload this page afterwards. Continue?',
  adminServiceRestartWsTitle: 'Restart the WebSocket gateway?',
  adminServiceRestartWsConfirm:
    'The realtime WebSocket gateway runs inside the API gateway process, so restarting it restarts the API gateway. Your admin connection will drop for a few seconds and realtime sync briefly reconnects. You may need to reload this page afterwards. Continue?',
  adminServiceRestartGateway: 'Restart gateway',
  adminServiceGatewayRequested:
    'API gateway restart requested — your connection will drop briefly. Reload the page in a moment.',
  adminServiceStarted: 'Started {{name}}.',
  adminServiceStopped: 'Stopped {{name}}.',
  adminServiceRestarted: 'Restarted {{name}}.',
  adminServiceStartFailed: 'Failed to start {{name}}.',
  adminServiceStopFailed: 'Failed to stop {{name}}.',
  adminServiceRestartFailed: 'Failed to restart {{name}}.',
  adminServiceDockerRestartUnavailable:
    'Container restart is unavailable. Check that the ops profile is running and that the docker-socket-proxy is reachable.',
}

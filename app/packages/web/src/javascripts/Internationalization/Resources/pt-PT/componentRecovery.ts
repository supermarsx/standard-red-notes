import legacyEditorNotices from './legacyEditorNotices'

const componentRecovery = {
  ...legacyEditorNotices,
  recoveryRegionDefault: 'esta parte da aplicação',
  workspaceLocking: 'A bloquear o espaço de trabalho…',
  workspaceSwitching: 'A mudar de espaço de trabalho…',
  workspaceSigningOut: 'A terminar sessão neste espaço de trabalho…',
  workspaceSigningOutAll: 'A terminar sessão em todos os espaços de trabalho…',
  workspaceRecoveryDesktop: 'A memória segura limpou esta sessão da aplicação. Reinicie a aplicação para continuar.',
  workspaceRecoveryBrowser:
    'A memória segura limpou esta sessão da aplicação. Feche este separador do navegador e abra um novo para continuar.',
  recoveryRegionEditor: 'o editor',
  recoveryRegionPdf: 'o visualizador de PDF',
  recoveryRegionDrawing: 'o desenho',
  recoveryRegionClipper: 'Recortador Web',
  recoveryRegionNavigation: 'Navegação',
  recoveryRegionNoteList: 'Lista de notas',
  recoveryLoadTitle: 'Não foi possível carregar {{region}}',
  recoveryRenderTitle: 'Ocorreu um erro em: {{region}}',
  serverTemporarilyUnavailable:
    'A aplicação pode estar offline ou a reiniciar (HTTP 502). Tente novamente dentro de instantes.',
  requestRateLimited:
    'O servidor limitou temporariamente a frequência deste pedido. Aguarde um momento e tente novamente.',
  realtimeRateLimited:
    'A sincronização em tempo real está temporariamente limitada. Mantenha a aplicação aberta enquanto a ligação é restabelecida.',
  collaborationRateLimited:
    'A colaboração em tempo real está temporariamente limitada. Mantenha esta nota aberta enquanto a ligação é restabelecida.',
  recoveryRetryFailed:
    'A nova tentativa não resolveu o problema. O mesmo erro voltou a ocorrer. Recarregue a página para recuperar esta parte da aplicação.',
  recoveryLoadHelp:
    'Não foi possível carregar esta parte da aplicação. Pode ter acabado de ser atualizada. Recarregue a página para obter a versão mais recente.',
  recoveryRenderHelp:
    'Ocorreu um erro. Pode continuar a utilizar o resto da aplicação, tentar novamente ou recarregar a página.',
  recoveryReload: 'Recarregar',
  recoveryTryAgain: 'Tentar novamente',
  recoveryDetails: 'Detalhes',
  recoveryToast: 'Não foi possível carregar {{region}}. Pode continuar a utilizar o resto da aplicação.',
  recoveryNavigationUnavailable: 'Navegação indisponível',
  recoveryListUnavailable: 'Lista indisponível',
}

export default componentRecovery

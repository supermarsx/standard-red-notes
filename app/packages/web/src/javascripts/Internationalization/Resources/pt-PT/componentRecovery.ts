import legacyEditorNotices from './legacyEditorNotices'

const componentRecovery = {
  ...legacyEditorNotices,
  recoveryRegionDefault: 'esta parte da aplicação',
  recoveryRegionEditor: 'o editor',
  recoveryRegionPdf: 'o visualizador de PDF',
  recoveryRegionDrawing: 'o desenho',
  recoveryRegionClipper: 'Clipper',
  recoveryRegionNavigation: 'Navegação',
  recoveryRegionNoteList: 'Lista de notas',
  recoveryLoadTitle: 'Não foi possível carregar {{region}}',
  recoveryRenderTitle: 'Ocorreu um erro em: {{region}}',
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

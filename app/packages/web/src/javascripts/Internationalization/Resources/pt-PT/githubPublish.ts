const githubPublish = {
  githubPublishTitle: 'Publicar no GitHub',
  githubPublishAction: 'Publicar',
  githubPublishSubmitting: 'A publicar…',
  githubPublishPrivacyTitle: 'A cópia publicada perde a encriptação de ponta a ponta',
  githubPublishPrivacyDescription:
    'Ao publicar, o conteúdo desencriptado desta nota e o teu token de acesso pessoal são enviados para o teu servidor, que reencaminha ambos para o GitHub. O GitHub guarda a nota publicada sem encriptação. Publica apenas notas que aceites guardar em texto simples no GitHub.',
  githubPublishRepository: 'Repositório do GitHub',
  githubPublishRepositoryInvalid: 'Introduz o repositório no formato owner/repo.',
  githubPublishBranch: 'Ramo',
  githubPublishFolder: 'Pasta (opcional)',
  githubPublishFolderExample: 'notas',
  githubPublishFilename: 'Nome do ficheiro',
  githubPublishFilenameExample: 'nota.md',
  githubPublishUntitledFileStem: 'sem-título',
  githubPublishPathPreview: 'Será guardado como <path/>.',
  githubPublishCommitMessage: 'Mensagem de commit (opcional)',
  githubPublishCommitExample: 'Publicar {{path}} a partir do Standard Red Notes',
  githubPublishToken: 'Token de acesso pessoal',
  githubPublishTokenExample: 'ghp_… ou token com permissões específicas',
  githubPublishRememberToken: 'Memorizar este token neste dispositivo',
  githubPublishTokenHelp:
    'O token precisa de permissão de escrita no conteúdo do repositório (Contents). Se o memorizares, o token é guardado sem encriptação no armazenamento local deste navegador e permanece neste dispositivo.',
  githubPublishCreated: 'Nota publicada no GitHub.',
  githubPublishUpdated: 'Nota atualizada no GitHub.',
  githubPublishCreatedAt: 'Nota publicada em <path/>.',
  githubPublishUpdatedAt: 'Nota atualizada em <path/>.',
  githubPublishViewCommit: 'Ver commit',
  githubPublishMissingToken: 'Introduz um token de acesso pessoal do GitHub.',
  githubPublishInvalidFilePath: 'Introduz um caminho de ficheiro dentro do repositório.',
  githubPublishTooLarge: 'A nota é demasiado grande para ser publicada.',
  githubPublishDirectoryPath: 'O caminho aponta para uma pasta. Introduz um caminho de ficheiro.',
  githubPublishBadToken: 'O GitHub rejeitou o token de acesso pessoal. Verifica as permissões e tenta novamente.',
  githubPublishForbidden:
    'O GitHub recusou o pedido. O token pode não ter acesso de escrita ou o limite de pedidos pode ter sido atingido.',
  githubPublishNotFound: 'Não foi possível encontrar o repositório ou o ramo. Verifica o nome e o acesso do token.',
  githubPublishConflict: 'O GitHub comunicou um conflito. O ramo pode ter mudado. Tenta novamente.',
  githubPublishUnprocessable: 'O GitHub não conseguiu processar o pedido. Verifica o ramo e o caminho do ficheiro.',
  githubPublishFailed: 'Não foi possível publicar a nota no GitHub. Tenta novamente.',
  githubPublishUnconfirmed:
    'Não foi possível confirmar a publicação da nota no GitHub. Verifica o repositório antes de tentares novamente.',
  githubPublishPreparationFailed:
    'Não foi possível preparar a nota para publicação. Volta a abrir a nota e tenta novamente.',
  githubPublishHttpError: 'A publicação falhou (HTTP {{status}}).',
  githubPublishFailureDetail: 'A publicação falhou: {{detail}}',
}

export default githubPublish

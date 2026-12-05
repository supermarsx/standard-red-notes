const workflowsPane = {
  workflowsExplainer:
    'O servidor pode publicar uma ligação para um serviço de automação n8n gerido pelo operador. O n8n gere as suas próprias contas, sessões, permissões e credenciais.',
  workflowsDisabled:
    'Os fluxos de trabalho estão desativados neste servidor ou conta. O operador disponibiliza a funcionalidade e um administrador ativa-a para cada conta.',
  workflowsExternal: 'Serviço externo',
  workflowsNeedsConfig: 'Requer configuração',
  workflowsBadAddress: 'O servidor não forneceu um endereço n8n seguro e separado.',
  workflowsOpenConfirm: 'Abrir o serviço externo n8n?',
  workflowsOpenConfirmHelp:
    'O n8n tem contas e permissões próprias. Terá de iniciar sessão lá em separado. Os fluxos de trabalho podem ler ou alterar tudo o que as credenciais configuradas no n8n permitirem, incluindo uma credencial MCP do Standard Red Notes.',
  workflowsOpen: 'Abrir n8n',
  workflowsSignIn: 'Inicie sessão num servidor para usar os fluxos de trabalho.',
  workflowsLoading: 'A carregar o estado dos fluxos de trabalho',
  workflowsLoadFailed:
    'Não foi possível carregar o estado dos fluxos de trabalho. Verifique a ligação e a sessão ou confirme com o administrador se o servidor suporta a funcionalidade.',
  workflowsUnsafeTitle: 'A ligação para o serviço externo precisa de um nome de anfitrião separado',
  workflowsUnsafeHelp:
    'Um administrador deve configurar um nome de anfitrião HTTPS para o n8n diferente dos nomes da aplicação e da API. Alterar apenas a porta não basta. O anfitrião também tem de ficar fora do domínio abrangido pelo cookie de autenticação do Standard Red Notes.',
  workflowsManaged: 'n8n gerido pelo operador',
  workflowsNewTabHelp:
    'O serviço abre num novo separador, sem acesso ao separador de origem nem envio de referenciador. Inicie sessão lá com a sua conta n8n.',
  workflowsOpenNewTab: 'Abrir n8n num novo separador',
  workflowsCredentialTitle: 'Permissões MCP no n8n',
  workflowsCredentialHelp:
    'Crie uma credencial MCP revogável apenas com as permissões de que o fluxo precisa. Guarde-a no gestor de credenciais do n8n. Mantenha-a fora de URLs, código, expressões e registos. O fluxo pode usar todas as permissões concedidas e o operador do n8n pode consultar os fluxos e os dados de execução.',
  workflowsClose: 'Fechar fluxos de trabalho',
}

export default workflowsPane

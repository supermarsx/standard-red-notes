const inviteSettings = {
  inviteUnavailable: 'Neste momento, o servidor não permite que os utilizadores criem convites.',
  inviteDescription:
    'Crie ligações de convite para que outras pessoas se possam registar neste servidor. Cada ligação pode permitir vários registos e ter um prazo de validade opcional.',
  inviteQuota: 'Limite de convites',
  inviteActiveCount: 'Ligações de convite ativas: {{activeCount, number}}',
  inviteQuotaCount: 'Ligações de convite ativas: {{activeCount, number}} de {{quota, number}}',
  inviteQuotaReached: 'Atingiu o limite de convites. Revogue uma ligação para criar outra.',
  invitePeopleCount: 'Pessoas convidadas: {{total, number}}',
  inviteCreateHelp: 'Escolha o número máximo de registos. Pode adicionar uma validade e uma etiqueta.',
  inviteMaxUsesHelp: 'Use 1 para permitir uma única utilização. O máximo é {{maxUses, number}}.',
  inviteExpiryHelp: 'Deixe em branco para que a ligação não expire. O limite é de {{maxHours, number}} horas (um ano).',
  inviteLabelExample: 'Por exemplo, para o meu grupo de estudo',
  inviteCopyOnceHelp: 'Se perder a ligação, revogue-a e crie uma nova.',
  inviteList: 'As suas ligações de convite',
  inviteLinkDefaultLabel: 'Ligação de convite',
  inviteLinkDetails: 'Utilizações: {{uses}} · Criação: {{created}} · Validade: {{expires}}',
  inviteMaxUsesInvalid: 'Introduza um número inteiro entre 1 e {{maxUses, number}} para o máximo de utilizações.',
  inviteExpiryInvalid:
    'Introduza um número inteiro entre 1 e {{maxHours, number}} horas ou deixe a validade em branco.',
}

export default inviteSettings

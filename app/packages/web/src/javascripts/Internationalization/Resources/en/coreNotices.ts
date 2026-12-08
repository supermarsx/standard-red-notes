/**
 * Notices raised by controllers, services and app-wide schedulers outside any
 * component: purchase outcomes, folder access and local-only alerts, the
 * achievement trophy's accessible name, the daily diary prompt, and the sample
 * notes the static demo writes on a first visit.
 */
const coreNotices = {
  purchaseFlowLoadFailed: 'Could not open the purchase page. Please try again.',
  purchaseIapFailed: 'Your purchase was canceled or failed. Please try again.',
  purchaseConfirmFailed: 'There was an error confirming your purchase. Please contact your administrator.',
  purchaseSuccessTitle: 'Your purchase was successful!',
  purchaseSuccessMessage:
    'Please allow a few minutes for your subscription benefits to activate. You will see a confirmation alert in the app when your subscription is ready.',
  folderPasscodeRequired: 'Set up this device’s app passcode in Security settings to open this folder.',
  localOnlyAlreadySynced:
    'Local-only can only be enabled before every note in this tag or folder has synced. Existing server copies cannot be retracted by pausing future sync.',
  achievementTrophy_bronze: 'Bronze achievement trophy',
  achievementTrophy_silver: 'Silver achievement trophy',
  achievementTrophy_gold: 'Gold achievement trophy',
  achievementTrophy_epic: 'Epic achievement trophy',
  diaryPromptTitle: 'Time for your diary entry',
  diaryPromptBody: 'Take a moment to write today’s diary entry.',
  diaryPromptAction: 'Write today’s entry',
  staticDemoScratchpadTitle: 'Scratchpad',
  staticDemoScratchpadText: 'A small idea to try today:',
  staticDemoWelcomeTitle: 'Welcome to Standard Red Notes',
  staticDemoWelcomeHeading: 'Your browser is your workspace',
  staticDemoWelcomeIntro:
    'Edit this note, create another with the + button, or use search to find a phrase. Your changes stay in this browser and survive a reload.',
  staticDemoEditorHeading: 'Try the Red Note editor',
  staticDemoEditorIntro:
    'Select a few words and change their formatting. On a new line, type / to insert a checklist, table, or heading.',
  staticDemoScratchpadHint: 'The Scratchpad is a plain-text note. Open it from the note list to try both editors.',
}

export default coreNotices

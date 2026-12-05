const assistantProviderIssues = {
  assistantProviderSignIn: 'Sign in to use the AI assistant.',
  assistantProviderConfigure: 'Configure the AI endpoint and model in Preferences → Assistant.',
  assistantProviderEmptyUrl: 'Enter an OpenAI-compatible base URL.',
  assistantProviderInvalidCharacters: 'The assistant base URL contains unsupported whitespace or backslashes.',
  assistantProviderFullUrl: 'Enter a full assistant URL beginning with http:// or https://.',
  assistantProviderProtocol: 'The assistant base URL must use http:// or https://.',
  assistantProviderCredentials: 'Put credentials in the API key field, not in the assistant URL.',
  assistantProviderQueryFragment: 'The assistant base URL cannot contain a query string or fragment.',
  assistantProviderHttps:
    'Plain HTTP assistant URLs are allowed only on http://localhost or http://127.0.0.1. Use HTTPS for every other host.',
  assistantProviderWebOrigin:
    'This is the Standard Red Notes web address, not an AI model endpoint. Choose Server proxy for a server-managed provider, or use an OpenAI-compatible base URL such as http://localhost:1234/v1 for LM Studio.',
}

export type AssistantProviderIssueCopy = (key: keyof typeof assistantProviderIssues) => string
export const englishAssistantProviderIssue: AssistantProviderIssueCopy = (key) => assistantProviderIssues[key]
export default assistantProviderIssues

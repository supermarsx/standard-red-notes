import { getAssistantCopy, type AssistantCopy } from './assistantCopy'

type ResearchErrorKey = Extract<Parameters<AssistantCopy>[0], `assistantResearchError${string}`>

export class AssistantResearchError extends Error {
  constructor(readonly key: ResearchErrorKey) {
    super(getAssistantCopy(key))
    this.name = 'AssistantResearchError'
  }
}

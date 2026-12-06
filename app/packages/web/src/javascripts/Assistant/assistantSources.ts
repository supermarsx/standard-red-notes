import { researchReportHeadings } from '@/Internationalization/Resources/researchReportHeadings'

const reportHeadings = Object.values(researchReportHeadings)
const sourcesHeadings = new Set(
  reportHeadings
    .flatMap((headings) => [headings.assistantRetrievedWebSources, headings.assistantResearchReportSelectedSources])
    .concat('Sources', 'References')
    .map((heading) => heading.toLowerCase()),
)
const breakdownHeadings = new Set(
  reportHeadings.map((headings) => headings.assistantResearchReportBreakdown.toLowerCase()),
)

function headingText(line: string, level: string): string | undefined {
  const text = line.slice(level.length)
  return line.startsWith(level) && /^\s/.test(text)
    ? text
        .replace(/\s*#*\s*$/, '')
        .trim()
        .toLowerCase()
    : undefined
}

/** Split only a trailing source section, outside fenced code. Raw transcript stays unchanged. */
export function splitAssistantSources(text: string): { body: string; sources: string; count: number } {
  const lines = text.split('\n')
  let fence: string | undefined
  let start = -1
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      if (!fence) {
        fence = marker
      } else if (marker[0] === fence[0] && marker.length >= fence.length) {
        fence = undefined
      }
      continue
    }
    if (fence) {
      continue
    }
    if (sourcesHeadings.has(headingText(line, '##') ?? '')) {
      if (start === -1) {
        start = index
      }
    } else if (/^#{1,2}\s/.test(line)) {
      start = -1
    }
  }
  if (start === -1) {
    return { body: text, sources: '', count: 0 }
  }
  const sources = lines.slice(start).join('\n')
  let inBreakdown = false
  const count = lines.slice(start).reduce((total, line) => {
    if (breakdownHeadings.has(headingText(line, '###') ?? '')) {
      inBreakdown = true
    }
    if (/^##\s/.test(line)) {
      inBreakdown = false
    }
    return total + (!inBreakdown && /^\s*(?:[-*+] |\d+[.)] )/.test(line) ? 1 : 0)
  }, 0)
  return { body: lines.slice(0, start).join('\n').trimEnd(), sources, count }
}

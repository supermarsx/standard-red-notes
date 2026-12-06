import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { parseMermaidFlowSource } from './MermaidFlowDoc'
import {
  applyMermaidFlowEdit,
  inspectMermaidFlowchart,
  type MermaidFlowDiagnostic,
  type MermaidFlowEdit,
  type MermaidFlowInspection,
} from './MermaidOracle'

const EMPTY_FLOWCHART = 'flowchart TD\n'

export function useMermaidFlowBuilder(code: string, onCodeChange: (code: string) => void) {
  const source = code.trim() ? code : EMPTY_FLOWCHART
  const [result, setResult] = useState<{ source: string; inspection: MermaidFlowInspection }>()
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<MermaidFlowDiagnostic>()
  const active = useRef<{ code: string; onCodeChange: typeof onCodeChange } | null>(null)
  const pending = useRef(false)
  const verifiedEdit = useRef<typeof result>(undefined)

  useLayoutEffect(() => {
    active.current = { code, onCodeChange }
    return () => {
      active.current = null
    }
  }, [code, onCodeChange])

  useEffect(() => {
    let cancelled = false
    setError(undefined)
    if (verifiedEdit.current?.source === source) {
      verifiedEdit.current = undefined
      return
    }
    verifiedEdit.current = undefined
    void inspectMermaidFlowchart(source).then(
      (inspection) => {
        if (!cancelled) {
          setResult({ source, inspection })
        }
      },
      () => {
        if (!cancelled) {
          setResult({
            source,
            inspection: {
              ok: false,
              stage: 'unreadable',
              copyKey: 'mermaidFlowLoadFailed',
              reason: 'The diagram could not be loaded.',
              details: [],
            },
          })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [source])

  const inspection = result?.source === source ? result.inspection : undefined

  const edit = async (operation: MermaidFlowEdit): Promise<boolean> => {
    if (!inspection?.ok || pending.current || active.current?.code !== code) {
      return false
    }
    pending.current = true
    setEditing(true)
    setError(undefined)
    try {
      const outcome = await applyMermaidFlowEdit(source, operation, undefined, inspection)
      if (active.current?.code !== code) {
        return false
      }
      if (!outcome.ok) {
        setError(outcome)
        return false
      }
      if (outcome.text !== source) {
        const checked = {
          source: outcome.text,
          inspection: { ok: true as const, reading: outcome.reading, document: parseMermaidFlowSource(outcome.text) },
        }
        if (checked.inspection.document.reading && !checked.inspection.document.problem) {
          verifiedEdit.current = checked
          setResult(checked)
        }
      }
      active.current.onCodeChange(outcome.text)
      return true
    } catch {
      if (active.current?.code === code) {
        setError({ copyKey: 'mermaidFlowEditFailed', details: [] })
      }
      return false
    } finally {
      pending.current = false
      if (active.current) {
        setEditing(false)
      }
    }
  }

  return { inspection, editing, error, edit }
}

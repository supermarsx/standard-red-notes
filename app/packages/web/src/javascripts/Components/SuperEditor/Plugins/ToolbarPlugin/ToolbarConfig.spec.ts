/**
 * Unit tests for the Super editor toolbar config application logic.
 *
 * These cover the pure filter+order core used to drive the toolbar from a saved
 * (user-customizable) config, independent of any React/Lexical rendering:
 *   - default/empty config == full default set, in default order (no-op)
 *   - hidden buttons removed; groups emptied by hiding dropped entirely
 *   - explicit group reorder respected; un-listed groups appended in default order
 *   - malformed / partial / unknown-id config falls back safely to default
 *   - DEFAULT_TOOLBAR_GROUPS is never mutated
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  applyToolbarConfig,
  DEFAULT_TOOLBAR_GROUPS,
  isLayoutSentinel,
  normalizeToolbarConfig,
  ToolbarButtonId,
  ToolbarGroupId,
  groupsBySuperGroup,
} from './ToolbarConfig'

const groupIds = (groups: { id: ToolbarGroupId }[]) => groups.map((g) => g.id)
const allButtonIds = (groups: { buttons: { id: ToolbarButtonId }[] }[]) =>
  groups.flatMap((g) => g.buttons.map((b) => b.id))

describe('applyToolbarConfig', () => {
  it('assigns the complete table-of-contents group to Review rather than Insert', () => {
    const tabs = groupsBySuperGroup(applyToolbarConfig(undefined))
    expect(tabs.find((tab) => tab.id === 'review')?.groups.map((group) => group.id)).toEqual([
      ToolbarGroupId.TableOfContents,
    ])
    expect(tabs.find((tab) => tab.id === 'insert')?.groups.map((group) => group.id)).not.toContain(
      ToolbarGroupId.TableOfContents,
    )
  })
  it('groups table of contents navigation, insertion and formatting outside Selection', () => {
    const groups = applyToolbarConfig(undefined)
    expect(
      groups.find((group) => group.id === ToolbarGroupId.TableOfContents)?.buttons.map((button) => button.id),
    ).toEqual([
      ToolbarButtonId.InsertTableOfContents,
      ToolbarButtonId.TableOfContents,
      ToolbarButtonId.FormatTableOfContents,
    ])
    expect(
      groups.find((group) => group.id === ToolbarGroupId.Selection)?.buttons.map((button) => button.id),
    ).not.toContain(ToolbarButtonId.TableOfContents)
  })
  it('returns the full default set unchanged for an empty config (no-op)', () => {
    const result = applyToolbarConfig({ groupOrder: [], hiddenButtonIds: [] })
    expect(result).toEqual(DEFAULT_TOOLBAR_GROUPS)
  })

  it('returns the full default set for undefined/null config', () => {
    expect(applyToolbarConfig(undefined)).toEqual(DEFAULT_TOOLBAR_GROUPS)
    expect(applyToolbarConfig(null)).toEqual(DEFAULT_TOOLBAR_GROUPS)
  })

  it('removes a hidden button while leaving the rest of its group intact', () => {
    const result = applyToolbarConfig({ groupOrder: [], hiddenButtonIds: [ToolbarButtonId.Bold] })
    const ids = allButtonIds(result)
    expect(ids).not.toContain(ToolbarButtonId.Bold)
    expect(ids).toContain(ToolbarButtonId.Italic)
    expect(ids).toContain(ToolbarButtonId.Cut)
  })

  it('drops a group entirely when all of its buttons are hidden', () => {
    const result = applyToolbarConfig({
      groupOrder: [],
      // Hide every button in the BlockStyle group (formatting options + the
      // typography-profile gallery) so the group has nothing left to render.
      hiddenButtonIds: [ToolbarButtonId.BlockStyle, ToolbarButtonId.TypographyGallery],
    })
    expect(groupIds(result)).not.toContain(ToolbarGroupId.BlockStyle)
  })

  it('respects an explicit group reorder', () => {
    const result = applyToolbarConfig({
      groupOrder: [ToolbarGroupId.AI, ToolbarGroupId.Clipboard],
      hiddenButtonIds: [],
    })
    const ids = groupIds(result)
    // Explicitly-ordered groups come first, in the given order.
    expect(ids[0]).toBe(ToolbarGroupId.AI)
    expect(ids[1]).toBe(ToolbarGroupId.Clipboard)
    // All groups still present (un-listed ones appended in default order).
    expect(new Set(ids)).toEqual(new Set(groupIds(DEFAULT_TOOLBAR_GROUPS)))
  })

  it('appends un-listed groups in their default order after the explicit ones', () => {
    const result = applyToolbarConfig({ groupOrder: [ToolbarGroupId.AI], hiddenButtonIds: [] })
    const ids = groupIds(result)
    expect(ids[0]).toBe(ToolbarGroupId.AI)
    const remainingDefaults = groupIds(DEFAULT_TOOLBAR_GROUPS).filter((id) => id !== ToolbarGroupId.AI)
    expect(ids.slice(1)).toEqual(remainingDefaults)
  })

  it('falls back to default for malformed config (non-object, wrong field types, unknown ids)', () => {
    expect(applyToolbarConfig('garbage')).toEqual(DEFAULT_TOOLBAR_GROUPS)
    expect(applyToolbarConfig(42)).toEqual(DEFAULT_TOOLBAR_GROUPS)
    expect(applyToolbarConfig({ groupOrder: 'nope', hiddenButtonIds: {} })).toEqual(DEFAULT_TOOLBAR_GROUPS)
    expect(applyToolbarConfig({ groupOrder: ['__unknown__'], hiddenButtonIds: ['__unknown__', 123, null] })).toEqual(
      DEFAULT_TOOLBAR_GROUPS,
    )
  })

  it('does not mutate DEFAULT_TOOLBAR_GROUPS', () => {
    const before = JSON.stringify(DEFAULT_TOOLBAR_GROUPS)
    applyToolbarConfig({ groupOrder: [ToolbarGroupId.AI], hiddenButtonIds: [ToolbarButtonId.Bold] })
    expect(JSON.stringify(DEFAULT_TOOLBAR_GROUPS)).toBe(before)
  })

  it('trims the Insert group to exactly the three non-catalog actions (t41)', () => {
    // The general Insert dropdown + quick-insert buttons were replaced by inline
    // catalog sections (rendered by the Insert special-case). Only Link,
    // NoteFromSelection and Dictation remain as renderer-backed config buttons.
    const insert = DEFAULT_TOOLBAR_GROUPS.find((g) => g.id === ToolbarGroupId.Insert)
    expect(insert).toBeDefined()
    expect(insert!.buttons.map((b) => b.id)).toEqual([
      ToolbarButtonId.Link,
      ToolbarButtonId.NoteFromSelection,
      ToolbarButtonId.Dictation,
    ])
    // The removed ids must NOT be part of the default Insert group anymore…
    const removed = [
      ToolbarButtonId.InsertMenu,
      ToolbarButtonId.InsertTable,
      ToolbarButtonId.InsertImageFile,
      ToolbarButtonId.InsertDrawing,
      ToolbarButtonId.InsertEquation,
      ToolbarButtonId.InsertFootnote,
    ]
    const allButtonIdsInDefaults = allButtonIds(DEFAULT_TOOLBAR_GROUPS)
    for (const id of removed) {
      expect(allButtonIdsInDefaults).not.toContain(id)
    }
    // …but the enum values are retained for persisted-config back-compat.
    for (const id of removed) {
      expect(typeof id).toBe('string')
    }
  })
})

describe('Insert-sections vanish guard (static source assertion)', () => {
  // The Insert group is rendered by a dedicated special-case (inline catalog
  // sections), so — exactly like the BlockStyle group — its config buttons alone
  // must never decide whether the group survives the "drop groups with nothing
  // renderable" filter. This asserts the unconditional keep literally exists in
  // the source, since it has silently disappeared twice before and no runtime
  // test can mount the full ToolbarPlugin.
  const source = readFileSync(join(__dirname, 'ToolbarPlugin.tsx'), 'utf8')

  it('keeps the BlockStyle group unconditionally in resolvedGroups', () => {
    expect(source).toContain('group.id === ToolbarGroupId.BlockStyle ||')
  })

  it('keeps the Insert group unconditionally in resolvedGroups', () => {
    expect(source).toContain('group.id === ToolbarGroupId.Insert ||')
  })

  // t48: the new Page → Header/footer button. The Page group survives the
  // "drop groups with nothing renderable" filter only via renderer-backed
  // buttons, so its new button MUST have a render-map entry or it silently
  // won't render. The full ToolbarPlugin can't be jsdom-mounted (it closes over
  // deep editor state), so — as with the Insert/BlockStyle guards above — assert
  // the render-map entry exists literally in source.
  it('has a render-map entry for the new PageHeaderFooter button', () => {
    expect(source).toContain('[ToolbarButtonId.PageHeaderFooter]:')
  })
})

describe('Home history and clipboard actions (static source assertion)', () => {
  // The full ToolbarPlugin closes over live Lexical/editor state and is not a
  // practical jsdom mount target. Keep a source-level contract for the ribbon
  // layout: clipboard + history live in the compact Home row and are filtered
  // out of the tabbed Home groups so they do not render twice.
  const source = readFileSync(join(__dirname, 'ToolbarPlugin.tsx'), 'utf8')

  it('renders Undo, Redo, Print, Cut, Copy and Paste in the Home row in that order', () => {
    const utilityIds = source.match(/const HOME_PRIMARY_BUTTON_IDS = \[([\s\S]*?)\] as const/)
    expect(utilityIds).toBeTruthy()
    expect(utilityIds![1]).toMatch(
      /ToolbarButtonId\.Undo[\s\S]*ToolbarButtonId\.Redo[\s\S]*ToolbarButtonId\.Print[\s\S]*ToolbarButtonId\.Cut[\s\S]*ToolbarButtonId\.Copy[\s\S]*ToolbarButtonId\.Paste/,
    )
  })

  it('keeps Print as a stable customizable History button and wires its renderer to the shared print path', () => {
    const history = DEFAULT_TOOLBAR_GROUPS.find((group) => group.id === ToolbarGroupId.History)
    expect(history?.buttons.map((button) => button.id)).toEqual([
      ToolbarButtonId.Undo,
      ToolbarButtonId.Redo,
      ToolbarButtonId.Print,
    ])
    expect(source).toContain('[ToolbarButtonId.Print]:')
    expect(source).toContain('printActiveNote({ noteUuid: activeNoteUuid })')
  })

  it('places AI tools after the ribbon tabs and gives them their own toolbar store', () => {
    expect(source).toContain('store={utilityToolbarStore}')
    expect(source.indexOf('store={utilityToolbarStore}')).toBeGreaterThan(source.indexOf('super-toolbar-tabs'))
  })

  it('filters Clipboard and History out of the tabbed ribbon groups', () => {
    expect(source).toContain('const TOOLBAR_UTILITY_GROUP_IDS')
    expect(source).toContain('const activeRibbonGroups = activeGroups.filter')
    expect(source).toContain('!TOOLBAR_UTILITY_GROUP_IDS.has(group.id)')
    expect(source).toContain('? activeRibbonGroups.map')
  })
})

describe('Header/Footer styled subsections (t59, static source assertion)', () => {
  // The popover was split into three bordered subsections (Page numbers / Header
  // / Footer), each Header/Footer carrying the full style control set. The full
  // ToolbarPlugin can't be jsdom-mounted, so — like the vanish guards above —
  // assert the headings are wired to the catalog and the style controls exist (MEMORY:
  // verify UI render paths; the Page group vanished twice before).
  const source = readFileSync(join(__dirname, 'ToolbarPlugin.tsx'), 'utf8')

  it('renders each band as a bordered subsection card', () => {
    expect(source).toContain('className="border-border rounded-md border p-3"')
    expect(source).toContain('className="border-border mt-3 rounded-md border p-3"')
    // The two styled bands are produced by mapping over header + footer.
    expect(source).toContain("(['header', 'footer'] as const).map")
  })

  it('localizes the three subsection headings (Page numbers / Header / Footer)', () => {
    expect(source).toContain("t('layoutPageNumbering')")
    expect(source).toContain('t(`layoutBand_${band}_name`)')
  })

  it('exposes the full style control set (font list, size bounds, B/I/U, color + Auto reset)', () => {
    expect(source).toContain('HEADER_FOOTER_FONTS.map')
    expect(source).toContain('MIN_HF_FONT_PT')
    expect(source).toContain('MAX_HF_FONT_PT')
    expect(source).toContain('type="color"')
    expect(source).toContain('color: undefined') // the "Auto" reset clears the key
    expect(source).toContain('updateBand(band, { bold:')
  })
})

describe('Navigation subsection (t61, static source assertion)', () => {
  // t61 adds a 4th bordered subsection — "Navigation" — INSIDE the same popover,
  // toggling the on-screen document-outline sidebar. Its render path is proven by
  // NavigationLayoutSubsection.spec.tsx (the actual mounted component); this guard
  // asserts the subsection is actually WIRED INTO the popover next to the others,
  // since the full ToolbarPlugin can't be jsdom-mounted (MEMORY: verify UI render
  // paths; the Page group vanished twice before).
  const source = readFileSync(join(__dirname, 'ToolbarPlugin.tsx'), 'utf8')

  it('renders the NavigationLayoutSubsection in the popover, wired to setNavigation', () => {
    expect(source).toContain('<NavigationLayoutSubsection')
    expect(source).toContain('onChange={setNavigation}')
  })

  it('routes the toggle through applyNavigationPatch (persist + bridge dispatch)', () => {
    expect(source).toContain(
      'applyNavigationPatch(noteLayout.navigation, patch, updateNoteLayout, editor.getRootElement())',
    )
  })
})

describe('Layout groups', () => {
  it('exposes page setup, text flow, and display as independently configurable groups', () => {
    const groups = applyToolbarConfig({
      groupOrder: [ToolbarGroupId.PageDisplay, ToolbarGroupId.PageFlow],
      hiddenButtonIds: [ToolbarButtonId.PagePreview],
      groupRows: { [ToolbarGroupId.PageFlow]: 1 },
    }).filter((group) => [ToolbarGroupId.Page, ToolbarGroupId.PageFlow, ToolbarGroupId.PageDisplay].includes(group.id))
    expect(groups.map((group) => group.id)).toEqual([
      ToolbarGroupId.PageDisplay,
      ToolbarGroupId.PageFlow,
      ToolbarGroupId.Page,
    ])
    expect(groups[0].buttons.map((button) => button.id)).toEqual([
      ToolbarButtonId.PagedEditing,
      ToolbarButtonId.PageHeaderFooter,
    ])
    expect(groups[1].rows).toBe(1)
    expect(groups[1].buttons.map((button) => button.id)).toEqual([
      ToolbarButtonId.PageColumns,
      ToolbarButtonId.PageBreaks,
    ])
  })

  it('preserves legacy button order within the new groups', () => {
    const config = normalizeToolbarConfig({
      buttonOrder: {
        [ToolbarGroupId.Page]: [
          ToolbarButtonId.PageHeaderFooter,
          ToolbarButtonId.PageBreaks,
          ToolbarButtonId.PageColumns,
          ToolbarButtonId.PageSize,
        ],
      },
    })
    expect(config.buttonOrder).toEqual({
      [ToolbarGroupId.Page]: [ToolbarButtonId.PageSize],
      [ToolbarGroupId.PageFlow]: [ToolbarButtonId.PageBreaks, ToolbarButtonId.PageColumns],
      [ToolbarGroupId.PageDisplay]: [ToolbarButtonId.PageHeaderFooter],
    })
  })
})

describe('normalizeToolbarConfig', () => {
  it('strips unknown and duplicate ids', () => {
    const normalized = normalizeToolbarConfig({
      groupOrder: [ToolbarGroupId.AI, ToolbarGroupId.AI, '__nope__'],
      hiddenButtonIds: [ToolbarButtonId.Bold, ToolbarButtonId.Bold, '__nope__'],
    })
    expect(normalized.groupOrder).toEqual([ToolbarGroupId.AI])
    expect(normalized.hiddenButtonIds).toEqual([ToolbarButtonId.Bold])
  })

  it('returns empty arrays for non-object input', () => {
    expect(normalizeToolbarConfig(null)).toEqual({ groupOrder: [], hiddenButtonIds: [] })
    expect(normalizeToolbarConfig('x')).toEqual({ groupOrder: [], hiddenButtonIds: [] })
  })

  it('omits the new optional fields entirely for an empty/default config (no-op shape)', () => {
    const normalized = normalizeToolbarConfig({ groupOrder: [], hiddenButtonIds: [] })
    expect(normalized).toEqual({ groupOrder: [], hiddenButtonIds: [] })
    expect('buttonOrder' in normalized).toBe(false)
    expect('groupRows' in normalized).toBe(false)
    expect('horizontalScroll' in normalized).toBe(false)
  })

  it('keeps valid buttonOrder entries scoped to their own group, dropping foreign/unknown ids', () => {
    const normalized = normalizeToolbarConfig({
      groupOrder: [],
      hiddenButtonIds: [],
      buttonOrder: {
        [ToolbarGroupId.ColorFont]: [ToolbarButtonId.Italic, ToolbarButtonId.Bold, ToolbarButtonId.Cut, '__nope__'],
        __unknownGroup__: [ToolbarButtonId.Bold],
      },
    })
    // Cut belongs to Clipboard, not the Font group, so it's dropped; unknown ids too.
    expect(normalized.buttonOrder).toEqual({
      [ToolbarGroupId.ColorFont]: [ToolbarButtonId.Italic, ToolbarButtonId.Bold],
    })
  })

  it('clamps groupRows to 1-3 and drops default (1) values', () => {
    const normalized = normalizeToolbarConfig({
      groupOrder: [],
      hiddenButtonIds: [],
      groupRows: {
        [ToolbarGroupId.ParagraphList]: 9, // clamped to 3
        [ToolbarGroupId.BlockStyle]: 0, // clamped to 1 == default -> dropped
        [ToolbarGroupId.ColorFont]: 1, // default -> dropped
        [ToolbarGroupId.Insert]: 2, // kept
        __unknownGroup__: 2, // unknown group -> dropped
      },
    })
    expect(normalized.groupRows).toEqual({
      [ToolbarGroupId.ParagraphList]: 3,
      [ToolbarGroupId.Insert]: 2,
    })
  })

  it('retains horizontalScroll only when explicitly true', () => {
    expect(
      normalizeToolbarConfig({ groupOrder: [], hiddenButtonIds: [], horizontalScroll: true }).horizontalScroll,
    ).toBe(true)
    expect(
      'horizontalScroll' in normalizeToolbarConfig({ groupOrder: [], hiddenButtonIds: [], horizontalScroll: false }),
    ).toBe(false)
  })
})

describe('applyToolbarConfig with new fields', () => {
  it('reorders buttons within a group, appending unlisted defaults', () => {
    const result = applyToolbarConfig({
      groupOrder: [],
      hiddenButtonIds: [],
      buttonOrder: { [ToolbarGroupId.ColorFont]: [ToolbarButtonId.InlineCode, ToolbarButtonId.Bold] },
    })
    const fontGroup = result.find((g) => g.id === ToolbarGroupId.ColorFont)
    expect(fontGroup).toBeDefined()
    const ids = fontGroup!.buttons.map((b) => b.id)
    expect(ids[0]).toBe(ToolbarButtonId.InlineCode)
    expect(ids[1]).toBe(ToolbarButtonId.Bold)
    // All original buttons still present.
    const defaultFontIds = DEFAULT_TOOLBAR_GROUPS.find((g) => g.id === ToolbarGroupId.ColorFont)!.buttons.map(
      (b) => b.id,
    )
    expect(new Set(ids)).toEqual(new Set(defaultFontIds))
  })

  it('keeps every group layout valid: rows are ToolbarButtonId[][] and every non-sentinel id exists in that group buttons', () => {
    for (const group of DEFAULT_TOOLBAR_GROUPS) {
      if (!group.layout) {
        continue
      }
      const ownButtonIds = new Set(group.buttons.map((b) => b.id))
      expect(Array.isArray(group.layout)).toBe(true)
      for (const row of group.layout) {
        expect(Array.isArray(row)).toBe(true)
        for (const id of row) {
          if (isLayoutSentinel(id)) {
            continue
          }
          // Every real id placed in a layout row must be a button of that group.
          expect(ownButtonIds.has(id)).toBe(true)
        }
      }
    }
  })

  it('places Select all on the first Selection-group layout row and Select-all-text on the second', () => {
    const selection = DEFAULT_TOOLBAR_GROUPS.find((g) => g.id === ToolbarGroupId.Selection)
    expect(selection).toBeDefined()
    expect(selection!.layout).toBeDefined()
    const layout = selection!.layout!
    expect(layout[0]).toContain(ToolbarButtonId.SelectAll)
    expect(layout[0]).not.toContain(ToolbarButtonId.SelectAllText)
    expect(layout[1]).toContain(ToolbarButtonId.SelectAllText)
    // The new button is a real descriptor in the group's buttons.
    expect(selection!.buttons.map((b) => b.id)).toContain(ToolbarButtonId.SelectAllText)
  })

  it('exposes per-group rows when overridden and never on the default config', () => {
    const withRows = applyToolbarConfig({
      groupOrder: [],
      hiddenButtonIds: [],
      groupRows: { [ToolbarGroupId.ParagraphList]: 3 },
    })
    expect(withRows.find((g) => g.id === ToolbarGroupId.ParagraphList)?.rows).toBe(3)
    // Default config has no `rows` key on any group.
    const defaults = applyToolbarConfig({ groupOrder: [], hiddenButtonIds: [] })
    expect(defaults.every((g) => !('rows' in g))).toBe(true)
  })
})

/**
 * Layout coverage, for EVERY group with an explicit `layout`.
 *
 * A group that declares a `layout` renders only the ids that layout names. A
 * button listed in `buttons` but forgotten in `layout` therefore has a
 * descriptor, a working renderer, and a row in the Customize Toolbar dialog
 * offering to show or hide it — while never appearing in the toolbar at all. A
 * setting that lies is worse than a missing button.
 *
 * This invariant used to be asserted for the Checklist group alone (in
 * ToolbarPlugin.checklistGroup.spec.tsx), which is why the second instance of
 * the same bug — `changeCase`, missing from the Paragraph group's layout — went
 * unnoticed until someone counted the controls by hand. It is checked across all
 * groups here instead.
 */
describe('group layout coverage', () => {
  type Group = (typeof DEFAULT_TOOLBAR_GROUPS)[number]

  /** Real (non-sentinel) button ids a group's layout actually places. */
  const laidOutIds = (group: Group) => new Set((group.layout ?? []).flat().filter((id) => !isLayoutSentinel(id)))

  /** "<group>/<button>" for every declared button its own layout never places. */
  const buttonsMissingFromLayout = (groups: Group[]) =>
    groups
      .filter((group) => group.layout)
      .flatMap((group) => {
        const laidOut = laidOutIds(group)
        return group.buttons.filter((button) => !laidOut.has(button.id)).map((button) => `${group.id}/${button.id}`)
      })

  /** "<group>/<button>" for every id a layout names that the group never declares. */
  const layoutIdsNotDeclared = (groups: Group[]) =>
    groups
      .filter((group) => group.layout)
      .flatMap((group) => {
        const declared = new Set(group.buttons.map((button) => button.id))
        return [...laidOutIds(group)].filter((id) => !declared.has(id)).map((id) => `${group.id}/${id}`)
      })

  /** JSON clone — these descriptors are plain strings and objects throughout. */
  const cloneGroups = (): Group[] => JSON.parse(JSON.stringify(DEFAULT_TOOLBAR_GROUPS)) as Group[]

  it('places every declared button somewhere in its own group layout', () => {
    expect(buttonsMissingFromLayout(DEFAULT_TOOLBAR_GROUPS)).toEqual([])
  })

  it('never lays out a button the group does not declare', () => {
    // The mirror failure: an id in `layout` that is not in `buttons` resolves to
    // nothing and is silently dropped by the row renderer.
    expect(layoutIdsNotDeclared(DEFAULT_TOOLBAR_GROUPS)).toEqual([])
  })

  it('keeps Change case in the Paragraph layout, not only in its button list', () => {
    // Regression: it had a descriptor and a renderer but no layout slot, so it
    // rendered nowhere while Customize Toolbar offered to hide it.
    const paragraph = DEFAULT_TOOLBAR_GROUPS.find((group) => group.id === ToolbarGroupId.ParagraphList)
    expect(paragraph).toBeDefined()
    expect(laidOutIds(paragraph as Group).has(ToolbarButtonId.ChangeCase)).toBe(true)
  })

  describe('the guard itself bites', () => {
    it('names the group and button when a layout stops placing one', () => {
      const groups = cloneGroups()
      const paragraph = groups.find((group) => group.id === ToolbarGroupId.ParagraphList)
      expect(paragraph).toBeDefined()
      paragraph!.layout = paragraph!.layout!.map((row) => row.filter((id) => id !== ToolbarButtonId.SortLines))

      expect(buttonsMissingFromLayout(groups)).toEqual([`${ToolbarGroupId.ParagraphList}/${ToolbarButtonId.SortLines}`])
      // The real config is untouched by the mutation.
      expect(buttonsMissingFromLayout(DEFAULT_TOOLBAR_GROUPS)).toEqual([])
    })

    it('names the group and button when a layout places an undeclared one', () => {
      const groups = cloneGroups()
      const selection = groups.find((group) => group.id === ToolbarGroupId.Selection)
      expect(selection).toBeDefined()
      selection!.layout![0] = [...selection!.layout![0], ToolbarButtonId.Bold]

      expect(layoutIdsNotDeclared(groups)).toEqual([`${ToolbarGroupId.Selection}/${ToolbarButtonId.Bold}`])
      expect(layoutIdsNotDeclared(DEFAULT_TOOLBAR_GROUPS)).toEqual([])
    })
  })
})

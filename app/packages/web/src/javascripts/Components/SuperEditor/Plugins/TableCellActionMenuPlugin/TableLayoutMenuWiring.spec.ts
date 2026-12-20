/**
 * VANISH GUARD, part two: is the Layout group actually WIRED IN?
 *
 * `TableLayoutMenuSection.spec.tsx` proves the controls render and work when
 * mounted. That is not the same as proving the table action menu mounts them —
 * a group that typechecks, passes its tests and is rendered by nobody is the
 * documented failure mode in this editor (see
 * ToolbarPlugin.checklistGroup.spec.tsx). This reads the menu source, the way
 * WidgetLayoutContract.spec.ts does, because the alternative — mounting the real
 * floating menu — needs a live DOM selection inside a contenteditable that jsdom
 * cannot produce.
 *
 * It lives in its own file so it can land with the menu edit it guards, rather
 * than racing a peer who is adding a sibling group to the same file.
 */
import fs from 'node:fs'
import path from 'node:path'

const menuSource = fs.readFileSync(path.join(__dirname, 'index.tsx'), 'utf8')

describe('the Layout group is wired into the table action menu', () => {
  it('is imported and rendered by the menu, not merely defined', () => {
    expect(menuSource).toContain("import { TableLayoutMenuSection } from './TableLayoutMenuSection'")
    expect(menuSource).toContain('<TableLayoutMenuSection editor={editor} tableCellNode={tableCellNode} />')
  })

  it('opens from the cell with no floating trigger', () => {
    expect(menuSource).toContain('registerCellContextMenu(')
    expect(menuSource).toContain('anchorPoint={menu.point}')
    expect(menuSource).not.toContain('RoundIconButton')
  })
})

it('keeps frequent actions above the disclosure and whole-table deletion inside it', () => {
  const [main, disclosure] = menuSource.split('<TableActionSubmenu')
  for (const action of [
    'insertRowAbove',
    'insertRowBelow',
    'insertColumnLeft',
    'insertColumnRight',
    'deleteRow',
    'deleteColumn',
  ]) {
    expect(main).toContain("type: '" + action + "'")
  }
  for (const action of ['toggleRowHeader', 'toggleColumnHeader', 'deleteTable']) {
    expect(disclosure.split('</TableActionSubmenu>')[0]).toContain("type: '" + action + "'")
  }
})

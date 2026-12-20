import { NoteType, SNNote } from '@standardrednotes/snjs'
import type { NoteTodos, TodoItem } from './allTodos'
import {
  activeTodoFilterCount,
  collectTodoGroupOptions,
  collectTodoTagOptions,
  countTodoMatches,
  countTodoRows,
  DEFAULT_TODO_FILTERS,
  filterTodoRows,
  MAX_TODO_FILTER_GROUPS,
  MAX_TODO_FILTER_GROUP_NAME_LENGTH,
  MAX_TODO_FILTER_QUERY_LENGTH,
  MAX_TODO_FILTER_TAGS,
  normalizeTodoFilters,
  todoTagLabel,
  sortTodoRows,
  todoDueBucket,
  TODO_MAX_INDENT_LEVEL,
  todoFiltersAreDefault,
  todoRowIndentLevel,
  todoRowsFromGroups,
  todoRowsWithChildren,
  collapseTodoRows,
  visibleTodoRows,
  type TodoFilters,
  type TodoTag,
} from './todoFilters'

const NOW = Date.parse('2026-08-19T12:00:00.000Z')
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

const note = (uuid: string, title: string): SNNote => ({ uuid, title, noteType: NoteType.Super }) as unknown as SNNote

const todo = (id: string, text: string, extra: Partial<TodoItem> = {}): TodoItem => ({
  id,
  text,
  checked: false,
  locator: id,
  depth: 0,
  ...extra,
})

const group = (uuid: string, title: string, items: TodoItem[], source: NoteTodos['source'] = 'super'): NoteTodos => ({
  note: note(uuid, title),
  source,
  items,
  completed: items.filter((item) => item.checked).length,
  total: items.length,
})

const TAG_WORK: TodoTag = { uuid: 'tag-work', title: 'Work', longTitle: 'Work' }
const TAG_HOME: TodoTag = { uuid: 'tag-home', title: 'Errands', longTitle: 'Home/Errands' }

const groups: NoteTodos[] = [
  group('n-work', 'Sprint board', [
    todo('w1', 'Ship the beta', { dueAt: new Date(NOW - HOUR).toISOString() }),
    todo('w2', 'Write release notes', { checked: true, dueAt: new Date(NOW + 3 * DAY).toISOString() }),
    todo('w3', 'Book the venue'),
  ]),
  group(
    'n-home',
    'Errands',
    [
      todo('h1', 'Buy milk', { dueAt: new Date(NOW + 2 * HOUR).toISOString() }),
      todo('h2', 'Call the plumber', { checked: true }),
    ],
    'advanced-checklist',
  ),
]

const tagsByNote: Record<string, TodoTag[]> = {
  'n-work': [TAG_WORK],
  'n-home': [TAG_HOME],
}

const rows = () => todoRowsFromGroups(groups, (source) => tagsByNote[source.uuid] ?? [])

const withFilters = (overrides: Partial<TodoFilters>): TodoFilters => ({ ...DEFAULT_TODO_FILTERS, ...overrides })

const texts = (list: { item: TodoItem }[]) => list.map((row) => row.item.text)

describe('todoRowsFromGroups', () => {
  it('flattens every note into uniquely identified rows carrying the notes tags', () => {
    const flattened = rows()
    expect(flattened).toHaveLength(5)
    expect(new Set(flattened.map((row) => row.id)).size).toBe(5)
    expect(flattened[0].noteTitle).toBe('Sprint board')
    expect(flattened[0].tags).toEqual([TAG_WORK])
  })

  it('falls back to Untitled and survives a throwing tag lookup', () => {
    const untitled = group('n-x', '   ', [todo('x1', 'Something')])
    const flattened = todoRowsFromGroups([untitled], () => {
      throw new Error('tag store unavailable')
    })
    expect(flattened[0].noteTitle).toBe('Untitled')
    expect(flattened[0].tags).toEqual([])
  })

  it('collects the tag options actually present, de-duplicated and sorted', () => {
    expect(collectTodoTagOptions(rows())).toEqual([TAG_HOME, TAG_WORK])
  })

  it('identifies a folder by its full path, so two same-named ones stay distinct', () => {
    const workPersonal: TodoTag = { uuid: 't-wp', title: 'Personal', longTitle: 'Work/Personal' }
    const homePersonal: TodoTag = { uuid: 't-hp', title: 'Personal', longTitle: 'Home/Personal' }
    const sameName = [group('n-a', 'A', [todo('a', 'Task A')]), group('n-b', 'B', [todo('b', 'Task B')])]
    const tagged = todoRowsFromGroups(sameName, (source) => (source.uuid === 'n-a' ? [workPersonal] : [homePersonal]))
    // Their own titles collide; the label the picker shows must not.
    expect(workPersonal.title).toBe(homePersonal.title)
    expect(collectTodoTagOptions(tagged).map(todoTagLabel)).toEqual(['Home/Personal', 'Work/Personal'])
  })

  it('falls back to the bare title when a path is missing', () => {
    expect(todoTagLabel({ uuid: 't', title: 'Loose', longTitle: '   ' })).toBe('Loose')
  })

  it('collects checklist section names, and none at all when there are none', () => {
    // Every fixture row here is a Super checklist row, which has no sections.
    expect(collectTodoGroupOptions(rows())).toEqual([])

    const sectioned = group(
      'n-adv',
      'Errands',
      [
        todo('a', 'Buy milk', { groupName: 'Groceries' }),
        todo('b', 'Call the plumber', { groupName: 'Chores' }),
        todo('c', 'Buy bread', { groupName: 'Groceries' }),
        todo('d', 'Unfiled task'),
      ],
      'advanced-checklist',
    )
    expect(collectTodoGroupOptions(todoRowsFromGroups([sectioned], () => []))).toEqual(['Chores', 'Groceries'])
  })
})

describe('todoDueBucket', () => {
  it('buckets by deadline alone, ignoring completion', () => {
    expect(todoDueBucket(todo('a', 'a'), NOW)).toBe('unscheduled')
    expect(todoDueBucket(todo('a', 'a', { dueAt: new Date(NOW - 1).toISOString() }), NOW)).toBe('overdue')
    expect(todoDueBucket(todo('a', 'a', { dueAt: new Date(NOW).toISOString() }), NOW)).toBe('overdue')
    expect(todoDueBucket(todo('a', 'a', { dueAt: new Date(NOW + DAY).toISOString() }), NOW)).toBe('due-soon')
    expect(todoDueBucket(todo('a', 'a', { dueAt: new Date(NOW + DAY + 1).toISOString() }), NOW)).toBe('later')
    // A completed overdue item is still overdue; hide-completed is separate.
    expect(todoDueBucket(todo('a', 'a', { checked: true, dueAt: new Date(NOW - DAY).toISOString() }), NOW)).toBe(
      'overdue',
    )
  })

  it('treats an unparseable deadline as unscheduled rather than throwing', () => {
    expect(todoDueBucket(todo('a', 'a', { dueAt: 'not-a-date' }), NOW)).toBe('unscheduled')
  })
})

describe('filterTodoRows', () => {
  it('returns everything under the defaults', () => {
    expect(filterTodoRows(rows(), DEFAULT_TODO_FILTERS, NOW)).toHaveLength(5)
  })

  it('searches todo text, note title and tag title', () => {
    expect(texts(filterTodoRows(rows(), withFilters({ query: 'milk' }), NOW))).toEqual(['Buy milk'])
    expect(texts(filterTodoRows(rows(), withFilters({ query: 'sprint' }), NOW))).toEqual([
      'Ship the beta',
      'Write release notes',
      'Book the venue',
    ])
    expect(texts(filterTodoRows(rows(), withFilters({ query: 'errands' }), NOW))).toEqual([
      'Buy milk',
      'Call the plumber',
    ])
  })

  it('ignores case and surrounding whitespace in the query', () => {
    expect(texts(filterTodoRows(rows(), withFilters({ query: '  MILK  ' }), NOW))).toEqual(['Buy milk'])
  })

  it('filters by tag, admitting a row carrying ANY selected tag', () => {
    expect(texts(filterTodoRows(rows(), withFilters({ tagUuids: ['tag-home'] }), NOW))).toEqual([
      'Buy milk',
      'Call the plumber',
    ])
    expect(filterTodoRows(rows(), withFilters({ tagUuids: ['tag-home', 'tag-work'] }), NOW)).toHaveLength(5)
    expect(filterTodoRows(rows(), withFilters({ tagUuids: ['tag-missing'] }), NOW)).toEqual([])
  })

  it('unions several selected tags rather than intersecting them', () => {
    // Each note carries exactly ONE folder, so an intersection of two folders
    // would admit nothing at all — the case that makes union the only usable
    // reading of a multi-select over a taxonomy.
    const both = filterTodoRows(rows(), withFilters({ tagUuids: ['tag-home', 'tag-work'] }), NOW)
    expect(texts(both)).toEqual([
      'Ship the beta',
      'Write release notes',
      'Book the venue',
      'Buy milk',
      'Call the plumber',
    ])
    // Adding a value can only ever reveal rows, never remove them.
    const one = filterTodoRows(rows(), withFilters({ tagUuids: ['tag-work'] }), NOW)
    expect(both.length).toBeGreaterThan(one.length)
  })

  it('filters by checklist section, unioning the selected ones', () => {
    const sectioned = [
      group(
        'n-adv',
        'Errands',
        [
          todo('a', 'Buy milk', { groupName: 'Groceries' }),
          todo('b', 'Call the plumber', { groupName: 'Chores' }),
          todo('c', 'Mow the lawn', { groupName: 'Chores' }),
          todo('d', 'Unfiled task'),
        ],
        'advanced-checklist',
      ),
    ]
    const sectionRows = () => todoRowsFromGroups(sectioned, () => [])
    expect(texts(filterTodoRows(sectionRows(), withFilters({ groupNames: ['Chores'] }), NOW))).toEqual([
      'Call the plumber',
      'Mow the lawn',
    ])
    expect(texts(filterTodoRows(sectionRows(), withFilters({ groupNames: ['Chores', 'Groceries'] }), NOW))).toEqual([
      'Buy milk',
      'Call the plumber',
      'Mow the lawn',
    ])
    // A row with no section is excluded by a section filter, not exempted.
    expect(texts(filterTodoRows(sectionRows(), withFilters({ groupNames: ['Groceries'] }), NOW))).toEqual(['Buy milk'])
    expect(filterTodoRows(sectionRows(), withFilters({ groupNames: ['Gone'] }), NOW)).toEqual([])
    // Sections are meaningless for Super rows, so a section filter hides them all.
    expect(filterTodoRows(rows(), withFilters({ groupNames: ['Chores'] }), NOW)).toEqual([])
  })

  it('searches the section name and the full folder path', () => {
    const sectioned = [
      group('n-adv', 'List', [todo('a', 'Buy milk', { groupName: 'Groceries' })], 'advanced-checklist'),
    ]
    expect(
      texts(
        filterTodoRows(
          todoRowsFromGroups(sectioned, () => []),
          withFilters({ query: 'grocer' }),
          NOW,
        ),
      ),
    ).toEqual(['Buy milk'])
    // "Home" appears only in the PARENT segment of the Errands folder's path.
    expect(texts(filterTodoRows(rows(), withFilters({ query: 'home' }), NOW))).toEqual(['Buy milk', 'Call the plumber'])
  })

  it('filters by source kind', () => {
    expect(texts(filterTodoRows(rows(), withFilters({ source: 'advanced-checklist' }), NOW))).toEqual([
      'Buy milk',
      'Call the plumber',
    ])
    expect(filterTodoRows(rows(), withFilters({ source: 'super' }), NOW)).toHaveLength(3)
  })

  it('filters by due bucket', () => {
    expect(texts(filterTodoRows(rows(), withFilters({ due: 'overdue' }), NOW))).toEqual(['Ship the beta'])
    expect(texts(filterTodoRows(rows(), withFilters({ due: 'due-soon' }), NOW))).toEqual(['Buy milk'])
    expect(texts(filterTodoRows(rows(), withFilters({ due: 'unscheduled' }), NOW))).toEqual([
      'Book the venue',
      'Call the plumber',
    ])
    expect(filterTodoRows(rows(), withFilters({ due: 'scheduled' }), NOW)).toHaveLength(3)
  })

  it('hides completed todos', () => {
    expect(texts(filterTodoRows(rows(), withFilters({ hideCompleted: true }), NOW))).toEqual([
      'Ship the beta',
      'Book the venue',
      'Buy milk',
    ])
  })

  it('composes every filter together rather than letting one win', () => {
    const composed = withFilters({
      query: 'the',
      tagUuids: ['tag-work'],
      source: 'super',
      due: 'overdue',
      hideCompleted: true,
    })
    expect(texts(filterTodoRows(rows(), composed, NOW))).toEqual(['Ship the beta'])

    // Loosening exactly one axis at a time proves none of them is a no-op.
    expect(texts(filterTodoRows(rows(), { ...composed, due: 'all' }, NOW))).toEqual(['Ship the beta', 'Book the venue'])
    expect(filterTodoRows(rows(), { ...composed, tagUuids: ['tag-home'] }, NOW)).toEqual([])
    expect(filterTodoRows(rows(), { ...composed, source: 'advanced-checklist' }, NOW)).toEqual([])
  })
})

describe('sortTodoRows', () => {
  it('orders by deadline with undated rows last, in both directions', () => {
    expect(texts(sortTodoRows(rows(), withFilters({ sortBy: 'due' })))).toEqual([
      'Ship the beta',
      'Buy milk',
      'Write release notes',
      // Undated rows come last, tie-broken by note title (Errands < Sprint board).
      'Call the plumber',
      'Book the venue',
    ])
    const reversed = texts(sortTodoRows(rows(), withFilters({ sortBy: 'due', sortReverse: true })))
    expect(reversed.slice(0, 3)).toEqual(['Write release notes', 'Buy milk', 'Ship the beta'])
    // Undated rows stay at the bottom so reversing never buries the schedule.
    expect(reversed.slice(3).sort()).toEqual(['Book the venue', 'Call the plumber'])
  })

  it('orders by todo text, note title, and status', () => {
    expect(texts(sortTodoRows(rows(), withFilters({ sortBy: 'todo' })))[0]).toBe('Book the venue')
    expect(texts(sortTodoRows(rows(), withFilters({ sortBy: 'note' })))[0]).toBe('Buy milk')
    const byStatus = sortTodoRows(rows(), withFilters({ sortBy: 'status' }))
    expect(byStatus.slice(0, 3).every((row) => !row.item.checked)).toBe(true)
    expect(byStatus.slice(3).every((row) => row.item.checked)).toBe(true)
  })

  it('never mutates the input array', () => {
    const input = rows()
    const before = texts(input)
    sortTodoRows(input, withFilters({ sortBy: 'todo' }))
    expect(texts(input)).toEqual(before)
  })

  it('is a total order, so repeated sorts are stable', () => {
    const once = texts(visibleTodoRows(rows(), DEFAULT_TODO_FILTERS, NOW))
    const twice = texts(visibleTodoRows(rows(), DEFAULT_TODO_FILTERS, NOW))
    expect(twice).toEqual(once)
  })
})

describe('normalizeTodoFilters', () => {
  it('falls back to the defaults for junk, and never throws', () => {
    for (const junk of [undefined, null, 'nope', 42, [], { version: 99 }]) {
      expect(() => normalizeTodoFilters(junk)).not.toThrow()
      expect(normalizeTodoFilters(junk)).toEqual(DEFAULT_TODO_FILTERS)
    }
  })

  it('keeps valid fields and repairs invalid ones individually', () => {
    expect(
      normalizeTodoFilters({
        version: 1,
        query: 'milk',
        tagUuids: ['a', 'a', '', 'b', 7],
        groupNames: ['Chores', ' Chores ', '', '   ', 9, 'Groceries'],
        source: 'nonsense',
        due: 'overdue',
        hideCompleted: 'yes',
        sortBy: 'todo',
        sortReverse: true,
      }),
    ).toEqual({
      version: 1,
      query: 'milk',
      tagUuids: ['a', 'b'],
      // Trimmed, so a padded duplicate collapses onto the name it really is.
      groupNames: ['Chores', 'Groceries'],
      source: 'all',
      due: 'overdue',
      hideCompleted: false,
      sortBy: 'todo',
      sortReverse: true,
    })
  })

  it('reads a value written before section filtering existed as unfiltered', () => {
    // The guaranteed case: an older client's stored value simply has no such key.
    const older = {
      version: 1,
      query: 'milk',
      tagUuids: ['a'],
      source: 'super',
      due: 'all',
      hideCompleted: false,
      sortBy: 'due',
      sortReverse: false,
    }
    expect(normalizeTodoFilters(older).groupNames).toEqual([])
    // Query, tag and source — the absent section key adds nothing to the count.
    expect(activeTodoFilterCount(normalizeTodoFilters(older))).toBe(3)
    for (const malformed of ['Chores', { 0: 'Chores' }, 7, null]) {
      expect(normalizeTodoFilters({ ...older, groupNames: malformed }).groupNames).toEqual([])
    }
  })

  it('bounds the query length, the tag count, and the section count and name length', () => {
    const normalized = normalizeTodoFilters({
      query: 'x'.repeat(MAX_TODO_FILTER_QUERY_LENGTH + 500),
      tagUuids: Array.from({ length: MAX_TODO_FILTER_TAGS + 20 }, (_, index) => `tag-${index}`),
      groupNames: Array.from({ length: MAX_TODO_FILTER_GROUPS + 20 }, (_, index) => `section-${index}`),
    })
    expect(normalized.query).toHaveLength(MAX_TODO_FILTER_QUERY_LENGTH)
    expect(normalized.tagUuids).toHaveLength(MAX_TODO_FILTER_TAGS)
    expect(normalized.groupNames).toHaveLength(MAX_TODO_FILTER_GROUPS)
    expect(
      normalizeTodoFilters({ groupNames: ['y'.repeat(MAX_TODO_FILTER_GROUP_NAME_LENGTH + 50)] }).groupNames[0],
    ).toHaveLength(MAX_TODO_FILTER_GROUP_NAME_LENGTH)
  })

  it('round-trips its own output', () => {
    const once = normalizeTodoFilters({ query: 'a', due: 'due-soon', hideCompleted: true })
    expect(normalizeTodoFilters(once)).toEqual(once)
  })
})

describe('activeTodoFilterCount', () => {
  it('counts only filters that can hide a row', () => {
    expect(activeTodoFilterCount(DEFAULT_TODO_FILTERS)).toBe(0)
    // Sorting reorders but never hides, so it must not count.
    expect(activeTodoFilterCount(withFilters({ sortBy: 'todo', sortReverse: true }))).toBe(0)
    expect(activeTodoFilterCount(withFilters({ query: '   ' }))).toBe(0)
    expect(activeTodoFilterCount(withFilters({ query: 'a' }))).toBe(1)
    expect(
      activeTodoFilterCount(
        withFilters({ query: 'a', tagUuids: ['t'], source: 'super', due: 'overdue', hideCompleted: true }),
      ),
    ).toBe(5)
    // A multi-value dimension counts ONCE however many values it holds: the
    // banner answers "why are rows missing", and three folders are one reason.
    expect(activeTodoFilterCount(withFilters({ tagUuids: ['a', 'b', 'c'] }))).toBe(1)
    expect(activeTodoFilterCount(withFilters({ groupNames: ['Chores'] }))).toBe(1)
    expect(activeTodoFilterCount(withFilters({ tagUuids: ['a'], groupNames: ['Chores'] }))).toBe(2)
  })

  it('reports the default state only when nothing narrows or reorders', () => {
    expect(todoFiltersAreDefault(DEFAULT_TODO_FILTERS)).toBe(true)
    expect(todoFiltersAreDefault(withFilters({ sortBy: 'todo' }))).toBe(false)
    expect(todoFiltersAreDefault(withFilters({ hideCompleted: true }))).toBe(false)
  })
})

describe('todo hierarchy', () => {
  const nested = (): NoteTodos =>
    group('n-tree', 'Project', [
      todo('p', 'Parent task', { locator: '0' }),
      todo('c1', 'Child one', { locator: '0.0.0', depth: 1, parentLocator: '0' }),
      todo('g1', 'Grandchild milk', { locator: '0.0.0.0.0', depth: 2, parentLocator: '0.0.0' }),
      todo('c2', 'Child two', { locator: '0.0.1', depth: 1, parentLocator: '0' }),
      todo('other', 'Unrelated task', { locator: '1' }),
    ])

  const treeRows = () => todoRowsFromGroups([nested()], () => [])

  it('derives depth and parent links from the parent chain', () => {
    expect(treeRows().map((row) => [row.item.text, row.depth])).toEqual([
      ['Parent task', 0],
      ['Child one', 1],
      ['Grandchild milk', 2],
      ['Child two', 1],
      ['Unrelated task', 0],
    ])
    const byText = new Map(treeRows().map((row) => [row.item.text, row]))
    expect(byText.get('Grandchild milk')?.parentId).toBe(byText.get('Child one')?.id)
    expect(byText.get('Parent task')?.parentId).toBeUndefined()
  })

  it('keeps a task at its real nesting depth when its parent never became a row', () => {
    // The parent link is gone, so there is no chain to count from — but the
    // document still holds one level of nesting, and flattening the row to the
    // top would tell the user their checklist has no structure. The structural
    // depth is a floor for exactly this case.
    const orphaned = group('n-orphan', 'Orphan', [
      todo('c', 'Child of a blank parent', { locator: '0.0.0', depth: 1, parentLocator: 'missing' }),
    ])
    const [row] = todoRowsFromGroups([orphaned], () => [])
    expect(row.depth).toBe(1)
    expect(row.parentId).toBeUndefined()
  })

  it('still lands a genuinely top-level task at zero', () => {
    // The floor must not invent an indent: a task the document holds at the top
    // and that has no parent link renders flush left.
    const flat = group('n-flat', 'Flat', [todo('a', 'Top task', { locator: '0', depth: 0 })])
    expect(todoRowsFromGroups([flat], () => [])[0]).toMatchObject({ depth: 0, parentId: undefined })
  })

  it('clamps the rendered indent at ten levels without clamping the real depth', () => {
    expect(todoRowIndentLevel(0)).toBe(0)
    expect(todoRowIndentLevel(4)).toBe(4)
    expect(todoRowIndentLevel(TODO_MAX_INDENT_LEVEL)).toBe(TODO_MAX_INDENT_LEVEL)
    expect(todoRowIndentLevel(TODO_MAX_INDENT_LEVEL + 7)).toBe(TODO_MAX_INDENT_LEVEL)
    expect(todoRowIndentLevel(-3)).toBe(0)
  })

  it('renders a chain deeper than the display ceiling without dropping a row', () => {
    const deep = group(
      'n-deep',
      'Deep',
      Array.from({ length: 15 }, (_, index) =>
        todo(`d${index}`, `Level ${index}`, {
          locator: Array.from({ length: index + 1 }, () => '0').join('.'),
          depth: index,
          parentLocator: index === 0 ? undefined : Array.from({ length: index }, () => '0').join('.'),
        }),
      ),
    )
    const rows = todoRowsFromGroups([deep], () => [])
    expect(rows).toHaveLength(15)
    expect(rows[14].depth).toBe(14)
    // Real depth survives past the ceiling; only the indent stops growing.
    expect(todoRowIndentLevel(rows[14].depth)).toBe(TODO_MAX_INDENT_LEVEL)
    expect(visibleTodoRows(rows, DEFAULT_TODO_FILTERS, NOW)).toHaveLength(15)
  })

  it('keeps ancestors as context when only a descendant matches', () => {
    const filtered = filterTodoRows(treeRows(), withFilters({ query: 'milk' }), NOW)
    expect(filtered.map((row) => [row.item.text, row.isMatch])).toEqual([
      ['Parent task', false],
      ['Child one', false],
      ['Grandchild milk', true],
    ])
    // Context ancestors are not counted as results.
    expect(countTodoMatches(filtered)).toBe(1)
  })

  it('marks every row a match when the filter excludes nothing', () => {
    const all = filterTodoRows(treeRows(), DEFAULT_TODO_FILTERS, NOW)
    expect(all.every((row) => row.isMatch)).toBe(true)
    expect(countTodoMatches(all)).toBe(5)
  })

  it('drops a parent whose subtree has no match at all', () => {
    const filtered = filterTodoRows(treeRows(), withFilters({ query: 'unrelated' }), NOW)
    expect(filtered.map((row) => row.item.text)).toEqual(['Unrelated task'])
  })

  it('sorts siblings within their parent instead of flattening the tree', () => {
    const ordered = sortTodoRows(treeRows(), withFilters({ sortBy: 'todo', sortReverse: true }))
    expect(ordered.map((row) => row.item.text)).toEqual([
      'Unrelated task',
      'Parent task',
      'Child two',
      'Child one',
      'Grandchild milk',
    ])
    // Every child still follows its own parent, whichever way it is sorted.
    const indexOf = (text: string) => ordered.findIndex((row) => row.item.text === text)
    expect(indexOf('Grandchild milk')).toBeGreaterThan(indexOf('Child one'))
    expect(indexOf('Child one')).toBeGreaterThan(indexOf('Parent task'))
  })

  it('keeps a filtered subtree intact and correctly ordered end to end', () => {
    const visible = visibleTodoRows(treeRows(), withFilters({ query: 'milk' }), NOW)
    expect(visible.map((row) => row.item.text)).toEqual(['Parent task', 'Child one', 'Grandchild milk'])
    expect(visible.map((row) => row.depth)).toEqual([0, 1, 2])
  })

  it('never loses a row to a malformed parent cycle', () => {
    const cyclic = group('n-cycle', 'Cycle', [
      todo('a', 'A', { locator: '0', parentLocator: '1' }),
      todo('b', 'B', { locator: '1', parentLocator: '0' }),
    ])
    const rows = todoRowsFromGroups([cyclic], () => [])
    expect(sortTodoRows(rows, DEFAULT_TODO_FILTERS)).toHaveLength(2)
    expect(visibleTodoRows(rows, DEFAULT_TODO_FILTERS, NOW)).toHaveLength(2)
  })
})

describe('heading sections as rows', () => {
  /**
   * `# Project` → `Task A`, and `## Phase 1` → `Task B`, shaped exactly as the
   * parser emits them: the section carries `headingLevel` and `sectionDepth`, and
   * the tasks carry their section as `parentLocator` plus the section base.
   */
  const sectioned = (): NoteTodos =>
    group('n-sections', 'Project', [
      todo('s0', 'Project', { locator: '0', depth: 0, sectionDepth: 0, headingLevel: 1, description: 'Why this list' }),
      todo('t0', 'Task A', { locator: '1.0', depth: 1, sectionDepth: 1, parentLocator: '0' }),
      todo('s1', 'Phase 1', { locator: '2', depth: 1, sectionDepth: 1, headingLevel: 2, parentLocator: '0' }),
      todo('t1', 'Task B', {
        locator: '3.0',
        depth: 2,
        sectionDepth: 2,
        parentLocator: '2',
        dueAt: new Date(NOW + HOUR).toISOString(),
      }),
    ])

  const sectionRows = () => todoRowsFromGroups([sectioned()], () => [])

  it('indents the tasks of a section under it, derived from the chain', () => {
    expect(sectionRows().map((row) => [row.item.text, row.depth])).toEqual([
      ['Project', 0],
      ['Task A', 1],
      ['Phase 1', 1],
      ['Task B', 2],
    ])
  })

  it('keeps a task inside its section even when its own parent row is absent', () => {
    // A blank checklist item never becomes a row; its child must stay in the
    // section it was authored in rather than jumping to the top of the list —
    // and at the depth the document actually nests it to, which here is the
    // section's own level plus one step of checklist nesting.
    const orphanInSection = group('n-orphan-section', 'Project', [
      todo('s0', 'Project', { locator: '0', depth: 0, sectionDepth: 0, headingLevel: 1 }),
      todo('t', 'Child of a blank task', { locator: '1.0.0.0', depth: 2, sectionDepth: 1, parentLocator: 'gone' }),
    ])
    const rows = todoRowsFromGroups([orphanInSection], () => [])
    expect(rows[1]).toMatchObject({ depth: 2, parentId: undefined })
    // Never shallower than the section that encloses it, whatever happens above.
    expect(rows[1].depth).toBeGreaterThanOrEqual(1)
  })

  it('never counts a section as a match, so it reaches the screen only as context', () => {
    const all = filterTodoRows(sectionRows(), DEFAULT_TODO_FILTERS, NOW)
    expect(all.map((row) => [row.item.text, row.isMatch])).toEqual([
      ['Project', false],
      ['Task A', true],
      ['Phase 1', false],
      ['Task B', true],
    ])
    // Two todos, four rows: a section is structure, not a result.
    expect(countTodoMatches(all)).toBe(2)
    expect(countTodoRows(sectionRows())).toBe(2)
  })

  it('shows a matching task with its sections, and hides a section whose tasks all go', () => {
    const filtered = filterTodoRows(sectionRows(), withFilters({ query: 'Task B' }), NOW)
    expect(filtered.map((row) => row.item.text)).toEqual(['Project', 'Phase 1', 'Task B'])
    expect(countTodoMatches(filtered)).toBe(1)

    const narrower = filterTodoRows(sectionRows(), withFilters({ query: 'Task A' }), NOW)
    expect(narrower.map((row) => row.item.text)).toEqual(['Project', 'Task A'])
  })

  it('finds a row by words in a section description, which are on screen too', () => {
    const filtered = filterTodoRows(sectionRows(), withFilters({ query: 'why this' }), NOW)
    // The section itself still never counts as a match; it is pulled in as the
    // ancestor of nothing, so a description-only query admits no rows at all.
    expect(countTodoMatches(filtered)).toBe(0)
    expect(
      filterTodoRows(
        todoRowsFromGroups(
          [
            group('n-desc', 'Project', [
              todo('s', 'Project', { locator: '0', headingLevel: 1, description: 'quarterly goals' }),
              todo('t', 'Task', { locator: '1.0', sectionDepth: 1, parentLocator: '0', description: 'quarterly' }),
            ]),
          ],
          () => [],
        ),
        withFilters({ query: 'quarterly' }),
        NOW,
      ).map((row) => [row.item.text, row.isMatch]),
    ).toEqual([
      ['Project', false],
      ['Task', true],
    ])
  })

  it('keeps a section below its sibling tasks instead of sorting it by its title', () => {
    // `Phase 1` sorts alphabetically before `Task A`, so a comparator that treats
    // a section as a task would hoist the whole `Phase 1` subtree above `Task A`.
    const ordered = sortTodoRows(sectionRows(), DEFAULT_TODO_FILTERS)
    expect(ordered.map((row) => row.item.text)).toEqual(['Project', 'Task A', 'Phase 1', 'Task B'])
    // Reversing a sort of TASKS must not float the section back to the top.
    expect(sortTodoRows(sectionRows(), withFilters({ sortReverse: true })).map((row) => row.item.text)).toEqual([
      'Project',
      'Task A',
      'Phase 1',
      'Task B',
    ])
  })

  it('orders sections by the document, not by the sort key chosen for tasks', () => {
    // Every section is undated, so a due sort would tie them and fall through to
    // an alphabetical comparison — silently reordering the user's own outline.
    const outline = group('n-outline', 'Project', [
      todo('s-b', 'Zebra section', { locator: '0', headingLevel: 1 }),
      todo('t-b', 'Task in Zebra', { locator: '1.0', sectionDepth: 1, parentLocator: '0' }),
      todo('s-a', 'Apple section', { locator: '2', headingLevel: 1 }),
      todo('t-a', 'Task in Apple', { locator: '3.0', sectionDepth: 1, parentLocator: '2' }),
    ])
    const rows = todoRowsFromGroups([outline], () => [])
    expect(sortTodoRows(rows, DEFAULT_TODO_FILTERS).map((row) => row.item.text)).toEqual([
      'Zebra section',
      'Task in Zebra',
      'Apple section',
      'Task in Apple',
    ])
    // Reversing a sort of TASKS must not reverse the document either.
    expect(sortTodoRows(rows, withFilters({ sortBy: 'todo', sortReverse: true })).map((row) => row.item.text)).toEqual([
      'Zebra section',
      'Task in Zebra',
      'Apple section',
      'Task in Apple',
    ])
  })
})

describe('the occurrence-summary record as a row', () => {
  const summary = {
    version: 1 as const,
    missedCount: 4,
    oldestMissedAt: '2025-02-16T09:00:00.000Z',
    newestMissedAt: '2025-11-14T09:00:00.000Z',
    sourceTodoId: 'todo-recurring',
  }

  const recorded = (): NoteTodos =>
    group('n-record', 'Plants', [
      todo('live', 'Water the plants', { todoId: 'todo-recurring', dueAt: new Date(NOW + HOUR).toISOString() }),
      todo('record', '4 earlier occurrences were not generated.', {
        locator: '0.1',
        todoId: 'todo-record',
        occurrenceSummary: summary,
      }),
    ])

  it('is excluded from the match count even though it is shown', () => {
    const rows = todoRowsFromGroups([recorded()], () => [])
    const all = filterTodoRows(rows, DEFAULT_TODO_FILTERS, NOW)
    expect(all).toHaveLength(2)
    // A record is not outstanding work; counting it would overstate the list.
    expect(countTodoMatches(all)).toBe(1)
    expect(countTodoRows(rows)).toBe(1)
  })

  it('reads as unscheduled, because it carries no deadline by construction', () => {
    const [, record] = recorded().items
    expect(todoDueBucket(record, NOW)).toBe('unscheduled')
  })
})

describe('collapsing a branch', () => {
  /** `Parent > Child > Grandchild`, plus a leaf sibling and an unrelated root. */
  const tree = () =>
    todoRowsFromGroups(
      [
        group('n-collapse', 'Project', [
          todo('p', 'Parent', { locator: '0' }),
          todo('c', 'Child', { locator: '0.0.0', depth: 1, parentLocator: '0' }),
          todo('g', 'Grandchild', { locator: '0.0.0.0.0', depth: 2, parentLocator: '0.0.0' }),
          todo('l', 'Leaf sibling', { locator: '0.0.1', depth: 1, parentLocator: '0' }),
          todo('o', 'Other root', { locator: '1' }),
        ]),
      ],
      () => [],
    )
  const idOf = (rows: ReturnType<typeof tree>, text: string) => rows.find((row) => row.item.text === text)?.id as string

  it('names exactly the rows that own another row ON SCREEN', () => {
    const rows = tree()
    expect([...todoRowsWithChildren(rows)].sort()).toEqual([idOf(rows, 'Child'), idOf(rows, 'Parent')].sort())
  })

  it('offers no control for a parent whose children were all filtered away', () => {
    // A disclosure that expands to nothing is worse than no disclosure, so this
    // reads the rows on screen rather than the document.
    const rows = tree().filter((row) => row.item.text === 'Parent' || row.item.text === 'Other root')
    expect(todoRowsWithChildren(rows).size).toBe(0)
  })

  it('never names a row that is not on screen', () => {
    // `Parent` is filtered away while its descendants stay. Dropping the
    // presence check would put `Parent`'s id in the set — an id no rendered row
    // carries — and the function would stop meaning what its name says. The
    // exact-set assertion is what makes that observable: a superset still
    // happens to render the same chevrons today, so a `size`/`has` check alone
    // would pass over it.
    const rows = tree().filter((row) => row.item.text !== 'Parent')
    const onScreen = new Set(rows.map((row) => row.id))
    const expandable = todoRowsWithChildren(rows)
    expect([...expandable]).toEqual([idOf(rows, 'Child')])
    for (const id of expandable) {
      expect(onScreen.has(id)).toBe(true)
    }
  })

  it('hides a whole subtree, not just the immediate children', () => {
    const rows = tree()
    const visible = collapseTodoRows(rows, new Set([idOf(rows, 'Parent')]))
    expect(visible.map((row) => row.item.text)).toEqual(['Parent', 'Other root'])
  })

  it('collapses a middle of the chain without touching what sits above it', () => {
    const rows = tree()
    const visible = collapseTodoRows(rows, new Set([idOf(rows, 'Child')]))
    expect(visible.map((row) => row.item.text)).toEqual(['Parent', 'Child', 'Leaf sibling', 'Other root'])
  })

  it('is inert for an id that no longer names a row', () => {
    const rows = tree()
    expect(collapseTodoRows(rows, new Set(['gone'])).map((row) => row.item.text)).toEqual(
      rows.map((row) => row.item.text),
    )
    expect(collapseTodoRows(rows, new Set())).toBe(rows)
  })
})

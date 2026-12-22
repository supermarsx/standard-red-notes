import type { MapDocument, MapNode } from './MapDocument'

// The original starter stores the central idea first and links its topics
// without parentId. Family trees duplicate their parent links as edges.
export function isMindMap(doc: MapDocument): boolean {
  const root = doc.nodes[0]
  if (!root || root.parentId) {
    return false
  }
  const topics = new Set(doc.nodes.filter((node) => !node.parentId).map((node) => node.id))
  return doc.edges.some(({ from, to }) => (from === root.id && topics.has(to)) || (to === root.id && topics.has(from)))
}

const turn = Math.PI * 2
const step = 200
const spacing = 164 // Clearance for a 140 × 56 card even along a diagonal.

function project(origin: MapNode, angle: number, radius: number) {
  return { x: Math.round(origin.x + radius * Math.cos(angle)), y: Math.round(origin.y + radius * Math.sin(angle)) }
}

// Build a temporary spanning tree. Explicit parents take precedence over
// cross-links, and the original graph (including cycles) stays intact.
function branches(doc: MapDocument) {
  const links = new Map(doc.nodes.map((node) => [node.id, [] as string[]]))
  const byId = new Map(doc.nodes.map((node) => [node.id, node]))
  for (const node of doc.nodes) {
    if (node.parentId) {
      links.get(node.parentId)?.push(node.id)
    }
  }
  for (const { from, to } of doc.edges) {
    links.get(from)?.push(to)
    links.get(to)?.push(from)
  }
  const root = doc.nodes[0]
  const children = new Map<string, MapNode[]>([[root.id, []]])
  const order = [root]
  for (const node of order) {
    for (const id of links.get(node.id) ?? []) {
      const child = byId.get(id)
      if (!child || children.has(id) || (child.parentId && child.parentId !== node.id)) {
        continue
      }
      children.set(id, [])
      children.get(node.id)?.push(child)
      order.push(child)
    }
  }
  return { order, children }
}

export function arrangeMindMap(doc: MapDocument): MapDocument {
  const { order, children } = branches(doc)
  const root = order[0]
  const weights = new Map<string, number>()
  for (let i = order.length - 1; i >= 0; i--) {
    const node = order[i]
    const leaves = children.get(node.id)!.reduce((sum, child) => sum + weights.get(child.id)!, 0)
    weights.set(node.id, leaves || 1)
  }

  // Give each topic a compass direction. Split its sector among descendants
  // by leaf count, growing crowded rings until neighboring cards fit.
  const positions = new Map<string, { x: number; y: number }>()
  let ring = [{ node: root, angle: -Math.PI / 2, span: turn }]
  let radius = 0
  while (ring.length) {
    const next: typeof ring = []
    let minSpan = Math.PI
    for (const { node, angle, span } of ring) {
      const topics = children.get(node.id)!
      const width = node === root ? turn : Math.min(span, Math.PI / 2)
      let start = angle - (node === root ? width / topics.length : width) / 2
      for (const topic of topics) {
        const slice = node === root ? width / topics.length : width * (weights.get(topic.id)! / weights.get(node.id)!)
        next.push({ node: topic, angle: start + slice / 2, span: slice })
        minSpan = Math.min(minSpan, slice)
        start += slice
      }
    }
    radius = Math.max(radius + step, spacing / (2 * Math.sin(minSpan / 2)))
    for (const { node, angle } of next) {
      positions.set(node.id, project(root, angle, radius))
    }
    ring = next
  }
  return { ...doc, nodes: doc.nodes.map((node) => ({ ...node, ...positions.get(node.id) })) }
}

export function mindMapChildPosition(doc: MapDocument, parent: MapNode) {
  const root = doc.nodes[0]
  let angle = Math.atan2(parent.y - root.y, parent.x - root.x)
  if (parent === root) {
    const topics = branches(doc).children.get(root.id)!
    const angles = topics.map((node) => Math.atan2(node.y - root.y, node.x - root.x)).sort((a, b) => a - b)
    let largest = 0
    angles.forEach((start, index) => {
      const gap = (angles[index + 1] ?? angles[0] + turn) - start
      if (gap > largest) {
        largest = gap
        angle = start + gap / 2
      }
    })
  }
  // Search outward, fanning siblings to either side without moving existing cards.
  const offsets = parent === root ? [0] : [0, Math.PI / 3, -Math.PI / 3]
  for (let slot = 1; slot <= doc.nodes.length; slot++) {
    const radius = slot * step
    for (const offset of offsets) {
      const point = project(parent, angle + offset, radius)
      if (doc.nodes.every((node) => Math.abs(node.x - point.x) >= 156 || Math.abs(node.y - point.y) >= 80)) {
        return point
      }
    }
  }
  return project(parent, angle, step * (doc.nodes.length + 1))
}

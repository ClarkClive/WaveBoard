import ELK, { type ElkNode } from 'elkjs/lib/elk-api.js'
import workerUrl from 'elkjs/lib/elk-worker.min.js?url'
import type { Diagram } from './netlist.ts'

const layout = new ELK({ workerUrl })
export async function place(diagram: Diagram) {
  if (!diagram.nodes.length) return diagram
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': '26',
      'elk.layered.spacing.nodeNodeBetweenLayers': '70',
      'elk.layered.spacing.edgeNodeBetweenLayers': '22',
      'elk.layered.mergeEdges': 'true',
      'elk.padding': '[top=24,left=24,bottom=24,right=24]',
    },
    children: diagram.nodes.map((node) => ({
      id: node.id,
      width: node.width,
      height: node.height,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
      ports: node.pins.map((pin) => ({
        id: pin.id,
        x: pin.out ? node.width : 0,
        y: pin.y,
        width: 0,
        height: 0,
        layoutOptions: { 'elk.port.side': pin.out ? 'EAST' : 'WEST' },
      })),
    })),
    edges: diagram.links.map((link) => ({ id: link.id, sources: [link.a], targets: [link.b] })),
  }
  const placed = await layout.layout(graph)
  const positions = new Map(placed.children?.map((child) => [child.id, child]))
  const paths = new Map(placed.edges?.map((edge) => [edge.id, edge.sections]))
  for (const node of diagram.nodes) {
    const point = positions.get(node.id)
    node.x = point?.x ?? 0
    node.y = point?.y ?? 0
  }
  for (const link of diagram.links) {
    const parts = paths.get(link.id)
    if (!parts?.length) throw Error('Routing failed: ' + link.id)
    link.path = parts
      .map(
        (part) =>
          'M' +
          [part.startPoint, ...(part.bendPoints ?? []), part.endPoint]
            .map((p) => p.x + ',' + p.y)
            .join(' L'),
      )
      .join(' ')
  }
  diagram.width = placed.width ?? 1
  diagram.height = placed.height ?? 1
  return diagram
}

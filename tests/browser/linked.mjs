import {bind} from "../../browser/crelt.mjs"
import bytes from "../../zig-out/bin/crelt.wasm"

// Module initialization finishes before the editor can open a dialog.
const create = await bind(bytes)
window.created = new Set()
export default function crelt(...args) {
  const node = create(...args)
  window.created.add(node)
  return node
}

// Keep DOM values in the original realm. Every invocation owns its table,
// including calls nested inside a getter, setter or custom element callback.
export async function bind(bytes) {
  let frame
  const lookup = id => frame.values[id]
  const keep = value => frame.values.push(value) - 1

  function* ownKeys(object) {
    for (const key in object) {
      if (Object.prototype.hasOwnProperty.call(object, key)) yield key
    }
  }

  const dom = {
    isText: id => typeof lookup(id) === "string",
    isEmpty: id => lookup(id) == null,
    isNode: id => lookup(id).nodeType != null,
    isArray: id => Array.isArray(lookup(id)),
    isObject: id => lookup(id) !== null && typeof lookup(id) === "object",
    item: (id, i) => i < lookup(id).length ? keep(lookup(id)[i]) : 0,
    keys: id => keep(ownKeys(lookup(id))),
    nextKey(id) {
      const entry = lookup(id).next()
      return entry.done ? 0 : keep(entry.value)
    },
    get: (id, key) => keep(lookup(id)[lookup(key)]),
    newElement: tag => keep(document.createElement(lookup(tag))),
    newText: text => keep(document.createTextNode(lookup(text))),
    setAttribute: (id, key, value) => lookup(id).setAttribute(lookup(key), lookup(value)),
    setProperty(id, key, value) {
      lookup(id)[lookup(key)] = lookup(value)
    },
    appendChild: (id, child) => lookup(id).appendChild(lookup(child)),
    unsupported(id) {
      throw new RangeError("Unsupported child node: " + lookup(id))
    }
  }

  // Let WebAssembly unwind normally even if a DOM operation throws. Preserve
  // the first exception (including throw undefined), skipping all later calls.
  for (const [name, invoke] of Object.entries(dom)) {
    dom[name] = (a, b, c) => {
      if (frame.failed) return 0
      try {
        return invoke(a, b, c)
      } catch (error) {
        frame.failed = true
        frame.error = error
        return 0
      }
    }
  }

  const {instance} = await WebAssembly.instantiate(bytes, {dom})
  const {create} = instance.exports
  if (typeof create !== "function") throw new TypeError("Expected crelt.wasm")

  return function crelt(target, ...args) {
    const outer = frame
    frame = {values: [undefined, target, args], failed: false}
    try {
      const result = create(1, 2)
      if (frame.failed) throw frame.error
      if (!result) throw new RangeError("Child arrays exceed 128 levels")
      return lookup(result)
    } finally {
      frame = outer
    }
  }
}

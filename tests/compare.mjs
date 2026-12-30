import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {join} from "node:path"
import {pathToFileURL} from "node:url"
import {bind} from "../browser/crelt.mjs"

const folder = join(process.argv[2], "node_modules/crelt")
const pkg = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"))
assert.equal(pkg.version, process.argv[3])
const {default: reference} = await import(pathToFileURL(join(folder, "index.js")))
const bytes = readFileSync("zig-out/bin/crelt.wasm")
const candidate = await bind(bytes)
await assert.rejects(bind(new Uint8Array()), WebAssembly.CompileError)

// Compare exact operation order. The separate Chromium tests check what the
// browser does with these calls, including form submission and focus changes.
function record(create, seed) {
  let state = seed
  const random = n => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 8) % n
  const trace = []
  const stable = [{}, () => {}, 0, false, true, [], NaN, 2n, Symbol("id")]
  const existing = {nodeType: 1, id: 7}
  let counter = 8
  function element(tag) {
    const id = counter++
    trace.push(["element", id, tag])
    return new Proxy({
      nodeType: 1, id,
      setAttribute(key, value) { trace.push(["attr", id, key, value]) },
      appendChild(child) {
        assert.ok(child.id !== 7 || child === existing)
        trace.push(["append", id, child.id])
      }
    }, {
      set(_, key, value) {
        const index = stable.findIndex(item => Object.is(item, value))
        assert.notEqual(index, -1)
        trace.push(["prop", id, key, index])
        return true
      }
    })
  }
  globalThis.document = {
    createElement: element,
    createTextNode(value) {
      trace.push(["text", counter, value])
      return {nodeType: 3, id: counter++}
    }
  }
  const strings = ["", "\u0000", "<label>&", "文💾", "\ud800", "\udcfe", "ok"]
  const values = [...strings, ...stable, undefined, null]
  const attrs = Object.create(seed % 2 ? {inherited: "skip"} : null)
  for (const key of ["class", "0", "2", "value", "hasOwnProperty", "disabled", "onclick"]) {
    attrs[key] = values[random(values.length)]
  }
  Object.defineProperty(attrs, "hidden", {value: "skip"})
  attrs[Symbol("skip")] = 17
  function child(depth) {
    if (depth && random(3) === 1) return Array.from({length: random(5)}, () => child(depth - 1))
    return [existing, undefined, null, ...strings][random(3 + strings.length)]
  }
  const parent = seed % 3 ? "div" : element("existing")
  const args = seed % 5 ? [attrs] : []
  args.push(child(4), child(3), child(2), existing)
  if (seed % 4 === 0) args.push([null, [false, "unreachable"]])
  try {
    const result = create(parent, ...args)
    if (typeof parent !== "string") assert.equal(result, parent)
    trace.push(["return", result.id])
  } catch (error) {
    assert.ok(error instanceof RangeError)
    trace.push(["throw", error.message])
  }
  return trace
}

for (let i = 1; i <= 4096; i++) {
  const expected = record(reference, i)
  assert.equal(expected.at(-1)[0], i % 4 === 0 ? "throw" : "return")
  assert.deepEqual(record(candidate, i), expected, "case " + i)
}

function callbacks(create) {
  const results = []
  const parent = {
    nodeType: 1,
    setAttribute(key, value) { results.push([key, value]) },
    set listener(value) {
      value()
      assert.equal(create(parent, {inner: "yes"}), parent)
    },
    appendChild(node) { results.push(node.data) }
  }
  globalThis.document = {createTextNode: data => ({nodeType: 3, data})}
  const attrs = {
    get first() {
      delete this.removed
      return "get"
    },
    removed: "skip",
    listener() { results.push("callback") },
    last: "ok"
  }
  const changing = ["one"]
  Object.defineProperty(changing, 1, {get() { changing.push("three"); return "two" }})
  create(parent, attrs, changing)
  for (const invalid of [1, false, {}, Symbol("bad")]) {
    try {
      create(parent, null, invalid)
      assert.fail("Invalid child accepted")
    } catch (error) {
      assert.ok(error instanceof RangeError || error instanceof TypeError)
      results.push([error.name, error.message])
    }
  }
  return results
}

assert.deepEqual(callbacks(candidate), callbacks(reference))

// Hold onto the exact exception, even when it is undefined. No late getter
// should run. Repeated failures must not exhaust the Wasm stack.
for (let i = 0; i < 4096; i++) {
  const token = i % 2 ? {i} : undefined
  let late = false
  let caught = false
  try {
    candidate({nodeType: 1}, {
      get stop() { throw token },
      get late() { late = true }
    }, "never")
  } catch (error) {
    assert.equal(error, token)
    caught = true
  }
  assert.equal(caught, true)
  assert.equal(late, false)
}

const node = {nodeType: 1}
let nested = [null]
for (let depth = 1; depth < 128; depth++) nested = [nested]
assert.equal(candidate(node, nested), node)
assert.throws(() => candidate(node, [nested]), /128 levels/)
const cycle = []
cycle.push(cycle)
assert.throws(() => candidate(node, cycle), /128 levels/)
assert.equal(candidate(node), node)
console.log("PASS", process.version, "crelt", pkg.version, bytes.length, "Wasm bytes,",
  "4096 traces, callbacks, 4096 abrupt completions, depth limit and recovery")

import assert from "node:assert/strict"
import {readFileSync, realpathSync} from "node:fs"
import {createRequire} from "node:module"
import {join, resolve, sep} from "node:path"

const src = import.meta.dirname
const editor = readFileSync(join(src, "editor.js"), "utf8")
const linked = join(src, "linked.mjs")
const adapter = resolve(src, "../../browser/crelt.mjs")
const wasm = resolve(src, "../../zig-out/bin/crelt.wasm")

async function bundle(root, esbuild, zig) {
  const dir = name => join(root, "node_modules", name) + sep
  const redirect = {
    name: "zig-crelt",
    setup(build) {
      build.onResolve({filter: /^crelt$/}, args => {
        assert.ok(args.importer.startsWith(dir("@codemirror/view")), args.importer)
        return {path: linked}
      })
    }
  }
  const result = await esbuild.build({
    absWorkingDir: root, stdin: {contents: editor, sourcefile: "editor.js", resolveDir: root},
    platform: "browser", format: "esm", bundle: true, write: false, metafile: true,
    loader: {".wasm": "binary"}, plugins: zig ? [redirect] : []
  })
  const inputs = Object.keys(result.metafile.inputs).map(file => resolve(root, file))
  for (const name of ["@codemirror/view", "@codemirror/state", "crelt"]) {
    const used = inputs.filter(file => file.includes(sep + "node_modules" + sep + name + sep))
    assert.equal(used.length > 0, name !== "crelt" || !zig, name)
    assert.ok(used.every(file => file.startsWith(dir(name))), "unexpected dependency " + used)
  }
  for (const file of [linked, adapter, wasm]) assert.equal(inputs.includes(file), zig, file)
  return result.outputFiles[0].text
}

function inspectForm(form) {
  const panel = form.parentElement
  const field = form.elements.namedItem("location")
  const label = form.querySelector("label")
  const submit = form.querySelector("button")
  const close = panel.querySelector(":scope > button")
  const nodes = [panel, form, label, field, submit, close]
  const linkedNodes = window.created && nodes.filter(node => window.created.has(node)).length
  window.created?.clear()
  return {
    linkedNodes,
    labelText: label.firstChild.nodeType === Node.TEXT_NODE && label.firstChild.nodeValue,
    labeled: label.control === field,
    buttonText: submit.firstChild.nodeType === Node.TEXT_NODE && submit.firstChild.nodeValue,
    submitType: submit.type,
    closeButton: [close.type, close.getAttribute("aria-label"), close.textContent],
    inputType: field.type,
    value: field.value,
    required: field.required,
    maxLength: field.maxLength,
    focused: document.activeElement === field,
    selected: field.value.slice(field.selectionStart, field.selectionEnd)
  }
}

const editorState = {
  doc: "Original text", focused: true, neighbor: "Other editor",
  neighborFocused: false, neighborDialog: false
}

async function checkDialogs(page, zig) {
  const records = []
  const form = page.locator("#editor form")
  await page.locator("#editor .cm-content").click()
  for (const action of ["Enter", "confirm", "Escape", "close"]) {
    const submitted = action === "Enter" || action === "confirm"
    assert.deepEqual(await page.evaluate(() => window.editorState()), editorState)
    await page.keyboard.press("F2")
    await form.waitFor({state: "visible"})
    const {linkedNodes, ...opened} = await form.evaluate(inspectForm)
    assert.equal(linkedNodes, zig ? 6 : undefined, "CodeMirror must display the bound nodes")
    assert.deepEqual(opened, {
      labelText: "<em>Line & column</em>: ", labeled: true,
      buttonText: "Go <now>", submitType: "submit", inputType: "text",
      closeButton: ["button", "close", "×"],
      value: "seed", required: true, maxLength: 12, focused: true, selected: "seed"
    })
    assert.deepEqual(await page.evaluate(() => window.editorState()), {...editorState, focused: false})
    await page.keyboard.type("17:3")
    assert.equal(await form.locator("input").inputValue(), "17:3")
    if (action === "confirm") await form.getByRole("button", {name: "Go <now>", exact: true}).click()
    else if (action === "close") await page.getByRole("button", {name: "close", exact: true}).click()
    else await page.keyboard.press(action)

    await page.waitForFunction(() => window.outcome != null)
    await form.waitFor({state: "detached"})
    const {events, ...outcome} = await page.evaluate(() => window.outcome)
    // CodeMirror handles Enter on keydown. Only the button triggers native submit.
    assert.deepEqual(events, action === "confirm" ? ["F2", "confirm", "submit"] : ["F2", action])
    assert.deepEqual(outcome, {
      value: submitted ? "17:3" : null, originalForm: submitted, typedInField: true
    })
    assert.deepEqual(await page.evaluate(() => window.editorState()), editorState)
    records.push({action, opened, events, outcome})
  }
  return records
}

async function exercise(browser, source, zig) {
  const page = await browser.newPage({offline: true})
  const errors = []
  page.on("pageerror", error => errors.push(error.message))
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()) })
  try {
    await page.setContent('<!doctype html><main id="editor"></main><aside id="neighbor"></aside>')
    // Await the whole module graph, including the candidate's WebAssembly binding.
    await page.evaluate(async code => {
      const url = URL.createObjectURL(new Blob([code], {type: "text/javascript"}))
      try {
        await import(url)
      } finally {
        URL.revokeObjectURL(url)
      }
    }, source)
    const records = await checkDialogs(page, zig)
    assert.deepEqual(errors, [])
    return records
  } finally {
    await page.close()
  }
}

const roots = process.argv.slice(2).map(root => realpathSync(root))
assert.equal(roots.length, 4)
for (const root of roots) {
  const require = createRequire(join(root, "package.json"))
  const deps = require("./package.json").dependencies
  for (const [name, version] of Object.entries(deps)) {
    const installed = require("./node_modules/" + name + "/package.json")
    assert.equal(installed.name, name)
    assert.equal(installed.version, version, name)
  }
  console.log("Verifying", deps)
  const esbuild = require("esbuild")
  const reference = await bundle(root, esbuild, false)
  const candidate = await bundle(root, esbuild, true)
  const browser = await require("playwright-core").chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH
  })
  try {
    const npm = await exercise(browser, reference, false)
    const zig = await exercise(browser, candidate, true)
    assert.deepEqual(zig, npm)
    console.log("PASS", deps["@codemirror/view"], "Chromium", browser.version(),
      "crelt", deps.crelt, "and Zig dialogs")
  } finally {
    await browser.close()
  }
}

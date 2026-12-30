import {bind, type Child} from "../browser/crelt.mjs"

const h = await bind(new Uint8Array())
const input: HTMLInputElement = h("input", {name: "email", required: true})
const children: readonly Child[] = ["Name", input, null, [undefined, "ok"]]
const label: HTMLLabelElement = h("label", children)
const same: HTMLInputElement = h(input, {disabled: false})
const form: HTMLFormElement = h("form", label, ["test", null] as const)
const custom: HTMLElement = h("my-container", {form}, same)

// @ts-expect-error a numeric child is invalid even after valid attributes
h("div", {class: "row"}, 42)
// @ts-expect-error a label is not an option
const invalid: HTMLOptionElement = h("label")
// @ts-expect-error only a tag name or an element can be a target
h(document, custom)
// @ts-expect-error bind expects bytes, not a path
await bind("crelt.wasm")

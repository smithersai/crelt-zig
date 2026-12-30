import {EditorView, keymap, showDialog} from "@codemirror/view"

const root = document.querySelector("#editor")
const neighbor = new EditorView({parent: document.querySelector("#neighbor"), doc: "Other editor"})
const view = new EditorView({
  parent: root,
  doc: "Original text",
  extensions: [keymap.of([{key: "F2", run: openDialog}])]
})

// Record trusted actions in capture phase, before a dialog can remove its nodes.
const events = []
root.addEventListener("keydown", event => {
  if (event.isTrusted && ["F2", "Enter", "Escape"].includes(event.key)) events.push(event.key)
}, true)
root.addEventListener("click", event => {
  const button = event.target.closest("button")
  if (event.isTrusted && button) events.push(button.form ? "confirm" : "close")
}, true)
root.addEventListener("submit", event => {
  if (event.isTrusted) events.push("submit")
}, true)

function openDialog() {
  let lastInput
  const {result} = showDialog(view, {
    focus: true,
    label: "<em>Line & column</em>",
    input: {
      type: "text", name: "location", value: "seed", required: true, maxLength: 12,
      oninput(event) { if (event.isTrusted) lastInput = event.target }
    },
    submitLabel: "Go <now>"
  })
  const original = root.querySelector("form")
  const field = original.querySelector("input")
  window.outcome = null
  result.then(form => {
    const value = form === null ? null : new FormData(form).get("location")
    window.outcome = {
      value,
      originalForm: form === original,
      typedInField: lastInput === field,
      events: events.splice(0)
    }
  })
  return true
}

window.editorState = () => ({
  doc: view.state.doc.toString(),
  focused: document.activeElement === view.contentDOM,
  neighbor: neighbor.state.doc.toString(),
  neighborFocused: neighbor.hasFocus,
  neighborDialog: !!neighbor.dom.querySelector("form")
})

# crelt for Zig

Create a form, attach a handler or add text to an existing element. Zig walks the children and applies attributes in order. The host owns the nodes, the property values and the browser calls. A WebAssembly binding lets a browser use the same traversal without serializing DOM nodes or event listeners.

This package targets the public behavior of [crelt](https://github.com/marijnh/crelt) 1.0.6 and 1.0.7. The two ESM entry points have identical code. Their TypeScript declarations differ. This binding infers the element type from a tag name as in 1.0.7.

## Try it locally

Install Zig 0.17.1. From the checkout root, run the example and the tests.

```sh
zig build run
zig build test
zig build test -Doptimize=ReleaseSafe
zig build
```

The [example](examples/button.zig) prints the operations for a button. The host issues node IDs 1 and 2 and holds the listener under handle 42.

```text
element button
attribute 1 type button
property 1 onclick 42
text Save
append 1 2
```

Change `"Save"` to `"Publish"` in the example and run `zig build run` again. Only the text line should change. To see an error, move the attribute group after the text. The command should fail with `UnsupportedChild` after adding the text. Put the attribute group first to recover.

## Use the browser adapter

Run `zig build`. Create an empty directory for the demo and copy `browser/crelt.mjs` and `zig-out/bin/crelt.wasm` there. For TypeScript, add `browser/crelt.d.mts` alongside the adapter. Save this page as `index.html` in the demo directory.

```html
<!doctype html>
<meta charset="utf-8">
<title>Save with crelt</title>
<link rel="icon" href="data:,">
<body>
<script type="module" src="./example.mjs"></script>
</body>
```

Save the following code as `example.mjs` next to the HTML file.

```js
import {bind} from "./crelt.mjs"

const response = await fetch(new URL("./crelt.wasm", import.meta.url))
if (!response.ok) throw new Error("Cannot load crelt.wasm")
const h = await bind(await response.arrayBuffer())
const output = h("output", "Ready")
const save = h("button", {
  type: "button",
  onclick() { output.textContent = "Saved" }
}, "Save")
document.body.append(h("section", [save, " ", output]))
```

In the demo directory, run `python3 -m http.server 8000 --bind 127.0.0.1` or use your own static server. Open [the local example](http://127.0.0.1:8000/) with the Python server running. Click **Save** to change **Ready** to **Saved**. Bind once before first use. Each call to `h` is synchronous. A string target creates an element. For an existing target, `h(output, " again")` appends a text node and returns the same element. The adapter uses the current global document for new nodes.

Keep the npm path available if the browser blocks WebAssembly or loading fails. Load the adapter before replacing a working control. Avoid registering a second listener when retrying. The [CodeMirror test](tests/browser/linked.mjs) shows a bundler setup that embeds the bytes and waits for initialization. Its node tracking belongs only in tests.

## Pass data to the builder

- An optional attribute object goes immediately after the target. The adapter enumerates its own enumerable string keys in order. String values use `setAttribute`. Other non-null values, including `false`, numbers, functions and objects, are assigned directly as properties. Omit a key or pass `null` or `undefined` to leave it unchanged.
- Children can be strings, DOM nodes, nested arrays or nullish values. A string creates a text node even if empty. Existing nodes move according to browser rules. Arrays flatten from left to right. A number, boolean or later attribute object raises a `RangeError`.
- Child arrays may nest up to 128 levels. This explicit bound differs from upstream's runtime-dependent limit. Cycles also hit this bound. Earlier changes are kept if a later operation fails. A throwing getter, setter or DOM method stops the operation and its exception reaches the caller.
- Use trusted tags, attribute names and properties. Provide user text as a child. The builder does not sanitize HTML properties, handler attributes, URLs or CSS.

## Use the native module

In a Zig project, fetch a reviewed release or a checkout with `zig fetch --save=crelt /path/to/crelt-zig`. In `build.zig`, attach the module to your executable.

```zig
const dep = b.dependency("crelt", .{ .target = target, .optimize = optimize });
exe.root_module.addImport("crelt", dep.module("crelt"));
```

Copy [the complete example](examples/button.zig) into your project to try a host. Implement `element` and `text` to return handles, then `attribute`, `property` and `append` to consume them. The host retains ownership. A handle is a `usize`, including zero. Supply strings and child slices that live until the call returns. Copy anything your host needs afterwards.

Use `create(&host, .{ .tag = "button" }, args)` for a new node. Use `.{ .node = id }` instead to append to an existing node. Native arguments explicitly distinguish text, handles, attribute groups, lists and omitted values. Host errors propagate unchanged. The [native tests](src/tests.zig) show operation ordering, reuse, failure and the depth limit.

## Check compatibility

Use Node 24.22.2 or 26.15.1, npm and a Chromium executable on Linux. The comparison and browser scripts install their reference dependencies into temporary directories. Run these from the repository root after `zig build`.

```sh
bash tests/compare.sh
export CHROMIUM_EXECUTABLE_PATH="${CHROMIUM_EXECUTABLE_PATH:-$(command -v google-chrome)}"
bash tests/browser/verify.sh
```

Set `CHROMIUM_EXECUTABLE_PATH` to your browser's actual binary if its name differs. The [comparison](tests/compare.mjs) checks operation traces, property identity, getter side effects, nested calls, invalid inputs and recovery against both npm versions. The [browser tests](tests/browser/verify.mjs) use CodeMirror View 6.43.1, 6.43.7, 6.43.11 and 6.44.3. They check the displayed nodes, literal labels, typing, keyboard and pointer completion, focus and a neighboring editor.

The DOM still lives in JavaScript. This is an optional compatibility port. The small upstream helper can cost less to download and run than a separate adapter and WebAssembly instance. Measure the complete application before changing a default.

## License

[MIT](LICENSE). Based on the behavior of Marijn Haverbeke's crelt.

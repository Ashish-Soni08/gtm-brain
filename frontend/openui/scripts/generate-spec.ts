import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, resolve } from "node:path"

import { gtmOpenUILibrary } from "../src/lib/openui-library"

const outPath = resolve(process.cwd(), "src/generated/spec.json")
mkdirSync(dirname(outPath), { recursive: true })

const spec = {
  ...gtmOpenUILibrary.toSpec(),
  schema: gtmOpenUILibrary.toJSONSchema(),
}

writeFileSync(outPath, `${JSON.stringify(spec, null, 2)}\n`, "utf8")
const count = Object.keys(spec.components).length
console.log(`Generated OpenUI spec (${count} components, root=${spec.root}) -> src/generated/spec.json`)

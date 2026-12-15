import { createParser, type LibraryJSONSchema, type LibrarySpec } from "@openuidev/lang-core"
import rawSpec from "@/src/generated/spec.json"

const typedSpec = rawSpec as unknown as LibrarySpec & { schema: LibraryJSONSchema }

let cachedParser: ReturnType<typeof createParser> | null = null

function getParser() {
  if (!cachedParser) {
    cachedParser = createParser(typedSpec.schema, typedSpec.root)
  }
  return cachedParser
}

export function getGeneratedLibrarySpec(): LibrarySpec & { schema: LibraryJSONSchema } {
  return typedSpec
}

export function stripOpenUIFences(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/^```(?:openui(?:-lang)?|text)?\s*\n([\s\S]*?)\n```$/i)
  return (fenced ? fenced[1] : trimmed).trim()
}

export interface OpenUIValidationResult {
  valid: boolean
  code: string
  errors: string[]
  rootComponent: string | null
}

export function validateOpenUIProgram(rawCode: string): OpenUIValidationResult {
  const code = stripOpenUIFences(rawCode)
  if (!code) {
    return {
      valid: false,
      code: "",
      errors: ["Empty OpenUI Lang response."],
      rootComponent: null,
    }
  }

  try {
    const result = getParser().parse(code)
    const metaErrors = (result.meta?.errors ?? [])
      .filter((err) => (err as { severity?: string }).severity !== "warning")
      .map((err) => err.message || String(err))

    const rootNode = result.root
    if (!rootNode) {
      return {
        valid: false,
        code,
        errors:
          metaErrors.length > 0
            ? metaErrors
            : ["Program did not define a valid `root = Col(...)` statement."],
        rootComponent: null,
      }
    }

    return {
      valid: metaErrors.length === 0,
      code,
      errors: metaErrors,
      rootComponent: rootNode.typeName ?? null,
    }
  } catch (error) {
    return {
      valid: false,
      code,
      errors: [error instanceof Error ? error.message : String(error)],
      rootComponent: null,
    }
  }
}

export async function validateWithSingleRetry(options: {
  initialCode: string
  retry: (errors: string[], badCode: string) => Promise<string>
  fallbackCode: string
}): Promise<{
  code: string
  retried: boolean
  usedFallback: boolean
  errors: string[]
}> {
  const first = validateOpenUIProgram(options.initialCode)
  if (first.valid) {
    return { code: first.code, retried: false, usedFallback: false, errors: [] }
  }

  try {
    const correctedRaw = await options.retry(first.errors, first.code)
    const second = validateOpenUIProgram(correctedRaw)
    if (second.valid) {
      return { code: second.code, retried: true, usedFallback: false, errors: [] }
    }
    return {
      code: options.fallbackCode,
      retried: true,
      usedFallback: true,
      errors: second.errors,
    }
  } catch (error) {
    return {
      code: options.fallbackCode,
      retried: true,
      usedFallback: true,
      errors: [
        ...first.errors,
        error instanceof Error ? error.message : String(error),
      ],
    }
  }
}

/// <reference types="node" />
// Test helper: parses styles/tokens.css (ADR 0014) for contrast and palette tests.
import { readFileSync } from 'node:fs'

/**
 * `--name: #rrggbb` pairs of the dark (`:root`, the default) and paper (`[data-theme='paper']`)
 * blocks of tokens.css; paper is dark overridden by the paper block. `var(--x)` aliases are
 * resolved within the same theme.
 */
export function readTokens(): {
  dark: Map<string, string>
  paper: Map<string, string>
  paperNames: string[]
} {
  // Read from disk: Vitest replaces imported CSS (also `?raw`) with an empty module.
  const tokensCss = readFileSync(`${import.meta.dirname}/../styles/tokens.css`, 'utf8')
  const paperStart = tokensCss.indexOf(":root[data-theme='paper']")
  if (paperStart < 0) throw new Error('tokens.css has no paper block')
  const decls = (css: string) =>
    [...css.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6}\b|var\((--[\w-]+)\))/g)].map((m) => ({
      name: m[1]!,
      hex: m[3] ? undefined : m[2]!,
      ref: m[3],
    }))
  const build = (blocks: ReturnType<typeof decls>[]) => {
    const all = blocks.flat()
    const tokens = new Map<string, string>()
    for (const d of all) if (d.hex) tokens.set(d.name, d.hex)
    for (const d of all) if (d.ref) tokens.delete(d.name)
    // Aliases: the last declaration of a name wins, as in CSS.
    const last = new Map(all.map((d) => [d.name, d]))
    for (const [name, d] of last) {
      if (d.hex) tokens.set(name, d.hex)
      else if (d.ref && tokens.has(d.ref)) tokens.set(name, tokens.get(d.ref)!)
    }
    return tokens
  }
  const darkDecls = decls(tokensCss.slice(0, paperStart))
  const paperDecls = decls(tokensCss.slice(paperStart))
  return {
    dark: build([darkDecls]),
    paper: build([darkDecls, paperDecls]),
    paperNames: paperDecls.map((d) => d.name),
  }
}

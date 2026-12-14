import { describe, expect, it } from 'vitest'

import { NO_LIST, TOOL_BY_NAME, TOOLS } from './_shared.mcp-tools'

describe('MCP tool catalog', () => {
  it('has unique tool names', () => {
    const names = TOOLS.map((tool) => tool.name)

    expect(new Set(names).size).toBe(names.length)
  })

  it('indexes every tool by its name', () => {
    expect(Object.keys(TOOL_BY_NAME).sort()).toEqual(
      TOOLS.map((tool) => tool.name).sort(),
    )
    for (const tool of TOOLS) expect(TOOL_BY_NAME[tool.name]).toBe(tool)
  })

  it('closes every input schema and requires only declared properties', () => {
    for (const tool of TOOLS) {
      expect(tool.inputSchema.type).toBe('object')
      expect(tool.inputSchema.additionalProperties).toBe(false)
      const declared = Object.keys(tool.inputSchema.properties)
      for (const required of tool.inputSchema.required ?? [])
        expect(declared).toContain(required)
    }
  })

  it('describes every tool for the model', () => {
    for (const tool of TOOLS) expect(tool.description.length).toBeGreaterThan(0)
  })

  it('uses a sentinel that no column id can take', () => {
    expect(NO_LIST).toBe('__sem_lista__')
  })
})

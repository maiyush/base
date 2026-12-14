import { defineConfig } from 'vitest/config'

// Unit specs sit next to the code they cover (`<x>.test.ts`,
// _standards/architecture.md §8).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})

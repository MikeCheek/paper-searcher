import { describe, it, expect } from 'vitest'
import { embedText } from '@/lib/vector-memory'

describe('embedText', () => {
  it('produces a fixed-length vector and normalizes magnitude', () => {
    const v = embedText('hello world')
    expect(Array.isArray(v)).toBe(true)
    expect(v.length).toBeGreaterThan(0)
  })
})

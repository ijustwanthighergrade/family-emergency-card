import { describe, expect, it } from 'vitest'
import { DRAFT_KEY, loadDraft, removeDraft, saveDraft } from '../src/storage'
import { fictional } from './fixtures'

function memory(overrides: Partial<Storage> = {}) {
  const map = new Map<string, string>()
  const s = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    ...overrides,
  }
  return { map, get: () => s }
}
const blocked = () => {
  throw new Error('SecurityError')
}

describe('草稿生命週期', () => {
  it('保存、讀回、移除', () => {
    const { map, get } = memory()
    const data = fictional()
    expect(loadDraft(get)).toEqual({ status: 'none' })
    expect(saveDraft(data, get)).toBe(true)
    expect(loadDraft(get)).toEqual({ status: 'loaded', data })
    expect(removeDraft(get)).toBe(true)
    expect(map.size).toBe(0)
  })
  it('損壞的草稿回報 invalid，而且不會被自動刪除', () => {
    const { map, get } = memory()
    map.set(DRAFT_KEY, '{bad')
    expect(loadDraft(get).status).toBe('invalid')
    expect(map.get(DRAFT_KEY)).toBe('{bad')
  })
  it('儲存被停用時不丟例外，也不謊報成功', () => {
    expect(loadDraft(blocked)).toEqual({ status: 'unavailable' })
    expect(saveDraft(fictional(), blocked)).toBe(false)
    expect(removeDraft(blocked)).toBe(false)
  })
  it('空間不足或寫入無效時回傳失敗', () => {
    expect(saveDraft(fictional(), memory({ setItem: blocked }).get)).toBe(false)
    expect(saveDraft(fictional(), memory({ setItem: () => {} }).get)).toBe(false)
  })
  it('移除無效時回傳失敗', () => {
    const m = memory({ removeItem: () => {} })
    saveDraft(fictional(), m.get)
    expect(removeDraft(m.get)).toBe(false)
  })
})

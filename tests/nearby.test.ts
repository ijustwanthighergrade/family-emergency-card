import { afterEach, describe, expect, it, vi } from 'vitest'
import { byDistance, distance, locate, roughly } from '../src/nearby'
import { loadShelters, locatedShelters } from '../src/shelters'

afterEach(() => void vi.useRealTimers())
const at = { lat: 25, lng: 121.5, accuracy: 10 }

describe('距離', () => {
  it('已知兩點', () => {
    // 緯度差 1 度約 111.2 公里；北緯 25 度的經度差 1 度約 100.8 公里
    expect(distance(at, { lat: 26, lng: 121.5 }) / 1000).toBeCloseTo(111.19, 1)
    expect(distance(at, { lat: 25, lng: 122.5 }) / 1000).toBeCloseTo(100.77, 1)
    expect(distance(at, at)).toBe(0)
  })
  it.each([[0, '10', 'm'], [347, '350', 'm'], [994, '990', 'm'], [996, '1.0', 'km'], [12345, '12.3', 'km']] as const)('%d 公尺 → %s %s', (m, value, unit) =>
    expect(roughly(m)).toEqual({ value, unit }))
  it('由近到遠，不改動原陣列', () => {
    const items = [{ item: '遠', lat: 24, lng: 121 }, { item: '近', lat: 25.001, lng: 121.5 }, { item: '中', lat: 25.1, lng: 121.5 }]
    expect(byDistance(at, items).map((x) => x.item)).toEqual(['近', '中', '遠'])
    expect(items[0].item).toBe('遠')
  })
  it('收容處所：沒有座標的不列入，也不把座標帶進場所資料', async () => {
    const data = await loadShelters()
    const located = locatedShelters(data)
    expect(located.length).toBeLessThan(data.count)
    expect(located.length).toBeGreaterThan(data.count * 0.95)
    expect(Object.keys(located[0].item)).not.toContain('lat')
  })
})

describe('定位', () => {
  const geo = (run: (ok: any, fail: any) => void) => ({ getCurrentPosition: vi.fn(run) }) as unknown as Geolocation
  const coords = (latitude: number, longitude: number) => ({ coords: { latitude, longitude, accuracy: 30 } })
  it('成功', async () => expect(await locate(geo((ok) => ok(coords(25, 121.5))))).toEqual({ lat: 25, lng: 121.5, accuracy: 30 }))
  it.each<[string, Geolocation | undefined]>([
    ['denied', geo((_, no) => no({ code: 1 }))],
    ['unavailable', geo((_, no) => no({ code: 2 }))],
    ['timeout', geo((_, no) => no({ code: 3 }))],
    ['outside', geo((ok) => ok(coords(35.6, 139.7)))],
    ['unsupported', geo(() => { throw new Error('blocked') })],
  ])('%s', async (error, g) => expect(await locate(g)).toBe(error))
  it('沒有定位功能', async () => expect(await locate(undefined)).toBe('unsupported'))
  it('使用者一直不回答權限詢問，也會在上限後結束', async () => {
    vi.useFakeTimers()
    const r = locate(geo(() => {}))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await r).toBe('timeout')
  })
})

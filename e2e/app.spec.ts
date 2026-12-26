import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { serializeBackup } from '../src/backup'
import { fictional } from '../tests/fixtures'

const KEY = 'family-emergency-card:draft'
const EVIL = `<script>window.pwned=1</script><img src=x onerror="window.pwned=1">"'&`

const card = (p: Page) => p.getByTestId('card')
const row = (p: Page, name: string) => p.getByRole('group', { name, exact: true })
const stored = (p: Page) => p.evaluate(() => JSON.stringify({ ...localStorage }))
const upload = (p: Page, body: string) =>
  p.getByLabel('匯入備份檔').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(body) })
/** 展開所有收合的段落 */
async function openAll(p: Page) {
  const closed = p.locator('details:not([open]) > summary')
  while (await closed.count()) await closed.first().click()
}
async function download(p: Page, button: string) {
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: button }).click()])
  return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') }
}
const importData = async (p: Page, body: string) => {
  await upload(p, body)
  await p.getByRole('button', { name: '取代並匯入' }).click()
}

/** 每個測試都檢查：沒有對外請求、沒有 console 輸出、網址不含資料 */
test.beforeEach(async ({ page }, info) => {
  const bad: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.protocol !== 'blob:' && u.protocol !== 'data:' && (u.origin !== 'http://localhost:4183' || r.method() !== 'GET' || u.search)) bad.push(r.url())
  })
  page.on('console', (m) => bad.push(`console: ${m.text()}`))
  page.on('pageerror', (e) => bad.push(`error: ${e.message}`))
  ;(info as any).bad = bad
  await page.goto('/')
  if (!info.title.includes('[收合]')) await openAll(page)
})
test.afterEach(async ({ page }, info) => {
  expect((info as any).bad).toEqual([])
  if (!page.isClosed()) expect(new URL(page.url()).href).toBe('http://localhost:4183/')
})

test('AC1 空白狀態沒有假聯絡資訊', async ({ page }) => {
  await expect(card(page)).toContainText('尚未填寫')
  expect(await card(page).innerText()).not.toMatch(/\d{3}/)
  await expect(page.getByTestId('completion')).not.toContainText('已填')
})

test('AC2 新增、修改、刪除成員與聯絡人，預覽同步', async ({ page }) => {
  await row(page, '成員 1').getByLabel('姓名或暱稱').fill('虛構甲')
  await page.getByRole('button', { name: '新增成員' }).click()
  await expect(row(page, '成員 2').getByLabel('姓名或暱稱')).toBeFocused()
  await page.keyboard.type('虛構乙')
  await expect(card(page)).toContainText('虛構甲')
  await expect(card(page)).toContainText('虛構乙')
  await row(page, '成員 1').getByLabel('姓名或暱稱').fill('虛構丙')
  await expect(card(page)).not.toContainText('虛構甲')
  await page.getByRole('button', { name: '刪除成員 1' }).click()
  await page.getByRole('button', { name: '刪除', exact: true }).last().click()
  await expect(card(page)).not.toContainText('虛構丙')
  await expect(row(page, '成員 1')).toBeFocused()
  await expect(row(page, '成員 1').getByLabel('姓名或暱稱')).toHaveValue('虛構乙')

  const c1 = row(page, '聯絡人 1')
  await c1.getByLabel('姓名或稱呼').fill('虛構一')
  await c1.getByLabel('電話').fill('+886 2-0000-0000 #12')
  await c1.getByLabel('設為外地聯絡人').check()
  await expect(card(page)).toContainText('虛構一【外地聯絡人】')
  await expect(card(page)).toContainText('+886 2-0000-0000 #12')
  await page.getByRole('button', { name: '新增聯絡人' }).click()
  const c2 = row(page, '聯絡人 2')
  await c2.getByLabel('姓名或稱呼').fill('虛構二')
  await c2.getByLabel('設為外地聯絡人').check()
  await expect(c1.getByLabel('設為外地聯絡人')).not.toBeChecked()
  await page.getByRole('button', { name: '刪除聯絡人 2' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
  await expect(card(page)).toContainText('虛構二')
  await page.getByRole('button', { name: '刪除聯絡人 2' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '刪除' }).click()
  await expect(card(page)).not.toContainText('虛構二')
})

test('AC3 AC4 未啟用不寫入；啟用可還原；取消即移除並保留畫面', async ({ page }) => {
  const name = row(page, '成員 1').getByLabel('姓名或暱稱')
  await name.fill('虛構甲')
  expect(await stored(page)).toBe('{}')
  await page.getByLabel('在此裝置保存草稿').check()
  await expect(page.getByTestId('save-status')).toContainText('已儲存')
  await name.fill('虛構乙')
  await page.reload()
  await expect(name).toHaveValue('虛構乙')
  await expect(page.getByLabel('在此裝置保存草稿')).toBeChecked()
  await openAll(page)
  await page.getByLabel('在此裝置保存草稿').uncheck()
  expect(await stored(page)).toBe('{}')
  await expect(name).toHaveValue('虛構乙')
  await name.fill('虛構丙')
  expect(await stored(page)).toBe('{}')
})

test('AC5 清除全部資料後重新整理不復原', async ({ page }) => {
  await row(page, '成員 1').getByLabel('姓名或暱稱').fill('虛構甲')
  await page.getByLabel('在此裝置保存草稿').check()
  await page.getByRole('button', { name: '清除全部資料' }).click()
  await page.getByRole('button', { name: '全部清除' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  expect(await stored(page)).toBe('{}')
  await page.reload()
  await expect(row(page, '成員 1').getByLabel('姓名或暱稱')).toHaveValue('')
  await expect(card(page)).not.toContainText('虛構甲')
})

test('AC6 JSON 往返；錯誤檔案與取消匯入不改變現有內容', async ({ page }) => {
  await importData(page, serializeBackup(fictional()))
  await expect(card(page)).toContainText('虛構阿姨')
  const before = await card(page).innerText()
  const file = await download(page, '匯出備份檔')
  expect(file.name).not.toContain('虛構')
  for (const [body, msg] of [
    ['{oops', '不是有效的 JSON'],
    ['{"app":"family-emergency-card","schemaVersion":99}', '不支援的備份版本'],
    [file.text.replace('"members": [', '"members": [5,'), '家庭成員'],
    ['x'.repeat(2 * 1024 * 1024 + 1), '檔案太大'],
  ]) {
    await upload(page, body)
    await expect(page.getByRole('alert')).toContainText(msg)
    expect(await card(page).innerText()).toBe(before)
  }
  await upload(page, serializeBackup({ ...fictional(), title: '另一張' }))
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
  expect(await card(page).innerText()).toBe(before)
  await page.getByRole('button', { name: '清除全部資料' }).click()
  await page.getByRole('button', { name: '全部清除' }).click()
  await importData(page, file.text)
  await expect.poll(() => card(page).innerText()).toBe(before)
})

test('AC7 AC10 特殊字元只當文字；離線 HTML 斷網可讀', async ({ page, browser }) => {
  await page.getByLabel('卡片名稱').fill('虛構卡 <b>')
  await row(page, '聯絡人 1').getByLabel('姓名或稱呼').fill('<img src=x onerror=alert(1)>')
  await page.getByLabel('聯絡不到彼此時').fill(EVIL)
  await expect(card(page)).toContainText(EVIL)
  await expect(card(page).locator('script, img')).toHaveCount(0)
  for (const v of ['家庭完整版', '隨身精簡版']) {
    await page.getByRole('radio', { name: v }).check()
    const f = await download(page, '下載離線 HTML 卡片')
    const ctx = await browser.newContext({ offline: true, viewport: { width: 320, height: 640 } })
    const p = await ctx.newPage()
    const requests: string[] = []
    p.on('request', (r) => requests.push(r.url()))
    await p.setContent(f.text)
    await expect(p.locator('body')).toContainText(EVIL)
    await expect(p.locator('script, img')).toHaveCount(0)
    expect(await p.evaluate(() => (window as any).pwned)).toBeUndefined()
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    expect(requests).toEqual([])
    await ctx.close()
  }
  expect(await page.evaluate(() => (window as any).pwned)).toBeUndefined()
})

test('AC8 照護資訊只在選擇納入時出現', async ({ page }) => {
  await importData(page, serializeBackup(fictional()))
  for (const [v, other] of [['家庭完整版', '隨身精簡版'], ['隨身精簡版', '家庭完整版']]) {
    await page.getByRole('radio', { name: v }).check()
    await expect(card(page)).not.toContainText('虛構過敏原')
    expect((await download(page, '下載離線 HTML 卡片')).text).not.toContain('虛構過敏原')
    const toggle = page.getByLabel(/版放入照護需求/)
    await toggle.check()
    await expect(card(page)).toContainText('虛構過敏原')
    expect((await download(page, '下載離線 HTML 卡片')).text).toContain('虛構過敏原')
    await page.getByRole('radio', { name: other }).check()
    await expect(card(page)).not.toContainText('虛構過敏原')
    await page.getByRole('radio', { name: v }).check()
    await toggle.uncheck()
  }
})

function longData() {
  const d = fictional()
  const long = '很長的虛構地址與說明 Mixed ABC-123 '.repeat(8) + 'Unbroken'.repeat(12)
  d.members = Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, name: `虛構成員${i}${'長'.repeat(30)}` }))
  d.contacts = Array.from({ length: 12 }, (_, i) => ({
    id: `c${i}`, name: `虛構聯絡${i}${'Long'.repeat(6)}`, relation: '關係'.repeat(10), phone: `+886 2-0000-00${String(i).padStart(2, '0')} ext. 12345`, note: long.slice(0, 300), inCompact: true,
  }))
  d.outOfAreaContactId = 'c5'
  d.primaryPlace = { name: long.slice(0, 120), detail: long.slice(0, 300) }
  d.lostContactPlan = Array.from({ length: 40 }, (_, i) => `第${i}步虛構約定內容`).join('\n') + '計畫結尾'
  d.care = [{ ...d.care[0], memberId: 'm0', careNotes: long + '照護結尾' }]
  d.careInFull = d.careInCompact = true
  return d
}

test('AC9 長內容：手機不橫捲、無裁切，列印版面完整', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await importData(page, serializeBackup(longData()))
  const noScroll = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await noScroll()
  await page.getByRole('button', { name: '預覽與列印' }).click()
  for (const v of ['家庭完整版', '隨身精簡版']) {
    await page.getByRole('radio', { name: v }).check()
    await noScroll()
    for (const t of ['虛構聯絡11', '計畫結尾', '照護結尾']) await expect(card(page)).toContainText(t)
    // 沒有任何元素把內容藏起來
    expect(await card(page).evaluate((el) => [...el.querySelectorAll('*')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline').length)).toBe(0)
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('.edit-pane')).toBeHidden()
    await expect(page.getByRole('button', { name: '列印／另存 PDF' })).toBeHidden()
    await expect(card(page)).toBeVisible()
    // 黑白版式：紙本上的文字只用灰階
    expect(await card(page).evaluate((el) => [...el.querySelectorAll('*')].map((x) => getComputedStyle(x).color.match(/\d+/g)!).filter(([r, g, b]) => r !== g || g !== b).length)).toBe(0)
    await page.pdf({ path: info.outputPath(`${v}.pdf`), preferCSSPageSize: true })
    await page.emulateMedia({ media: 'screen' })
  }
  await expect(page.getByTestId('pocket-notice')).toBeVisible()
})

test('隨身卡列印尺寸固定為 90 × 65 mm', async ({ page }) => {
  await importData(page, serializeBackup(longData()))
  await page.getByRole('radio', { name: '隨身精簡版' }).check()
  await page.setViewportSize({ width: 794, height: 1123 })
  await page.emulateMedia({ media: 'print' })
  const boxes = await page.locator('.pocket').evaluateAll((els) => els.map((e) => ({ w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height })))
  expect(boxes.length).toBeGreaterThan(4)
  const mm = 96 / 25.4
  for (const b of boxes) {
    expect(Math.abs(b.w - 90 * mm)).toBeLessThan(1)
    expect(Math.abs(b.h - 65 * mm)).toBeLessThan(1)
  }
})

test('AC11 列印按鈕呼叫瀏覽器列印；手機可切換編輯與預覽', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  await page.evaluate(() => { (window as any).printed = 0; window.print = () => { (window as any).printed++ } })
  await expect(card(page)).toBeHidden()
  await page.getByRole('button', { name: '預覽與列印' }).click()
  await expect(card(page)).toBeVisible()
  await expect(page.getByLabel('卡片名稱')).toBeHidden()
  await page.getByRole('button', { name: '列印／另存 PDF' }).click()
  expect(await page.evaluate(() => (window as any).printed)).toBe(1)
  await page.getByRole('button', { name: '編輯', exact: true }).click()
  await expect(page.getByLabel('卡片名稱')).toBeVisible()
})

test('AC11 準備清單可勾選、新增、刪除，填入今天可用', async ({ page }) => {
  await page.getByLabel('已準備：手電筒').check()
  await expect(card(page)).toContainText('☑ 已準備　手電筒')
  await page.getByRole('button', { name: '新增項目' }).click()
  await page.keyboard.type('虛構哨子')
  await expect(card(page)).toContainText('☐ 未準備　虛構哨子')
  await page.getByRole('button', { name: '刪除手電筒' }).click()
  await expect(card(page)).not.toContainText('手電筒')
  await page.getByRole('button', { name: '填入今天' }).click()
  await expect(card(page)).toContainText(/最後確認：\d{4}-\d{2}-\d{2}/)
})

test('AC12 只用鍵盤完成主要流程 [收合]', async ({ page }) => {
  const tabTo = async (match: string) => {
    for (let i = 0; i < 90; i++) {
      await page.keyboard.press('Tab')
      const name = await page.evaluate(() => {
        const e = document.activeElement as HTMLInputElement
        return (e?.labels?.[0]?.textContent ?? '') + '|' + (e?.textContent ?? '')
      })
      if (name.includes(match)) {
        // 焦點必須看得見
        expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).toBe('solid')
        return
      }
    }
    throw new Error(`Tab 找不到：${match}`)
  }
  await tabTo('姓名或暱稱')
  await page.keyboard.type('虛構甲')
  await tabTo('姓名或稱呼')
  await page.keyboard.type('虛構乙')
  await tabTo('電話')
  await page.keyboard.type('0900-000-000')
  await tabTo('設為外地聯絡人')
  await page.keyboard.press('Space')
  await tabTo('地點')
  await page.keyboard.type('虛構公園')
  await tabTo('6. 保存')
  await page.keyboard.press('Enter')
  await tabTo('在此裝置保存草稿')
  await page.keyboard.press('Space')
  await tabTo('清除全部資料')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').getByRole('button', { name: '取消' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: '清除全部資料' })).toBeFocused()
  await tabTo('家庭完整版')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.pocket')).toHaveCount(1)
  await expect(card(page)).toContainText('虛構乙【外地聯絡人】')
  await tabTo('下載離線 HTML 卡片')
  const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  expect(d.suggestedFilename()).toContain('精簡版')
})

test('AC13 CSP 擋下任何對外傳送', async ({ page }, info) => {
  const blocked = await page.evaluate(() => fetch('https://example.com/?x=1').then(() => false, () => true))
  expect(blocked).toBe(true)
  ;(info as any).bad.length = 0 // 上面的探測刻意觸發了 CSP 訊息
})

test('離頁提醒：有未保存變更才出現，匯出後解除', async ({ page }) => {
  const asks = () =>
    page.evaluate(() => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    })
  expect(await asks()).toBe(false)
  await page.getByLabel('卡片名稱').fill('虛構')
  await expect(page.getByTestId('save-line')).toContainText('會遺失')
  expect(await asks()).toBe(true)
  await download(page, '匯出備份檔')
  await expect.poll(asks).toBe(false)
})

test('寫入失敗時顯示錯誤，不顯示已儲存', async ({ page }) => {
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('q', 'QuotaExceededError') } })
  await page.getByLabel('在此裝置保存草稿').click()
  await expect(page.getByRole('alert')).toContainText('草稿沒有存下來')
  await expect(page.getByLabel('在此裝置保存草稿')).not.toBeChecked()
  await expect(page.getByTestId('save-status')).not.toContainText('已儲存')
})

test('另一個分頁清除後，這個分頁不會把資料寫回去', async ({ page, context }) => {
  await page.getByLabel('在此裝置保存草稿').check()
  const other = await context.newPage()
  await other.goto('/')
  await openAll(other)
  await other.getByRole('button', { name: '清除全部資料' }).click()
  await other.getByRole('button', { name: '全部清除' }).click()
  await expect(page.getByLabel('在此裝置保存草稿')).not.toBeChecked()
  await page.getByLabel('卡片名稱').fill('虛構')
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull()
})

test('刪除有照護資料的成員會先說明並一起刪除', async ({ page }) => {
  await importData(page, serializeBackup({ ...fictional(), careInFull: true }))
  await page.getByRole('button', { name: '刪除成員 1' }).click()
  await expect(page.getByRole('dialog')).toContainText('1 筆照護需求也會一起刪除')
  await page.getByRole('dialog').getByRole('button', { name: '刪除' }).click()
  await expect(card(page)).not.toContainText('虛構過敏原')
})

test('互動目標至少 44px，表單欄位都有標籤', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.getByRole('button', { name: '新增照護需求' }).click()
  const issues = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('summary, button, input, select, textarea')].filter((e) => e.offsetParent).flatMap((e) => {
      const i = e as HTMLInputElement
      const target = i.type === 'checkbox' || i.type === 'radio' ? i.labels![0] : e
      const out = target.getBoundingClientRect().height < 43.5 ? [`小：${e.outerHTML.slice(0, 80)}`] : []
      if (!['BUTTON', 'SUMMARY'].includes(e.tagName) && !i.labels?.length) out.push(`無標籤：${e.outerHTML.slice(0, 80)}`)
      return out
    }),
  )
  expect(issues).toEqual([])
})

test('段落標題顯示填寫狀態，保存失敗時自動展開 [收合]', async ({ page }) => {
  const summary = (t: string) => page.locator('summary', { hasText: t })
  await expect(summary('2. 緊急聯絡人')).toContainText('尚未填寫')
  await row(page, '聯絡人 1').getByLabel('電話').fill('0900-000-000')
  await expect(summary('2. 緊急聯絡人')).toContainText('已填 1 位')
  await expect(page.getByLabel('在此裝置保存草稿')).toBeHidden()
  await summary('6. 保存').click()
  await page.getByLabel('在此裝置保存草稿').check()
  await summary('6. 保存').click()
  await expect(page.getByLabel('在此裝置保存草稿')).toBeHidden()
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('q') } })
  await page.getByLabel('卡片名稱').fill('虛構')
  await expect(page.getByRole('alert')).toBeVisible()
})

for (const [size, px] of [['標準', 18], ['大', 21], ['特大', 24]] as const) {
  test(`可讀性：320px 手機、${size}字`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await importData(page, serializeBackup(longData()))
    await page.getByRole('button', { name: size, exact: true }).click()
    const check = () =>
      page.evaluate(() => {
        const lum = (c: number[]) => {
          const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const rgb = (s: string) => s.match(/[\d.]+/g)!.map(Number)
        const issues: string[] = []
        let min = 999
        if (document.documentElement.scrollWidth > innerWidth) issues.push(`橫向捲動 ${document.documentElement.scrollWidth}`)
        for (const e of document.querySelectorAll<HTMLElement>('body *')) {
          if (!e.offsetParent || e.closest('.sr-only')) continue
          if (e.tagName === 'TEXTAREA' && e.scrollHeight > e.clientHeight + 1) issues.push(`欄位看不到全部內容 ${e.scrollHeight}>${e.clientHeight}`)
          const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) || /INPUT|TEXTAREA|SELECT/.test(e.tagName)
          if (!own) continue
          const st = getComputedStyle(e)
          min = Math.min(min, parseFloat(st.fontSize))
          let bg: HTMLElement | null = e
          while (bg && rgb(getComputedStyle(bg).backgroundColor)[3] === 0) bg = bg.parentElement
          const a = lum(rgb(st.color).slice(0, 3))
          const b = lum(bg ? rgb(getComputedStyle(bg).backgroundColor).slice(0, 3) : [255, 255, 255])
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
          if (ratio < 4.5) issues.push(`對比 ${ratio.toFixed(1)} ${e.textContent!.slice(0, 20)}`)
          if (e.getBoundingClientRect().right > innerWidth + 1) issues.push(`超出畫面 ${e.textContent!.slice(0, 20)}`)
        }
        return { issues, min }
      })
    for (const tab of ['編輯', '預覽與列印']) {
      await page.getByRole('button', { name: tab, exact: true }).click()
      for (const v of tab === '編輯' ? [''] : ['家庭完整版', '隨身精簡版']) {
        if (v) await page.getByRole('radio', { name: v }).check()
        const r = await check()
        expect(r.issues).toEqual([])
        expect(r.min).toBeGreaterThanOrEqual(px * 0.94)
      }
    }
    // 固定在頂端的切換列只能有一行，不然會遮住太多內容
    expect((await page.locator('.tabs').boundingBox())!.height).toBeLessThan(px * 4.5)
    // 放大畫面字級不能改變紙本尺寸
    await page.setViewportSize({ width: 794, height: 1123 })
    await page.emulateMedia({ media: 'print' })
    const pocket = await page.locator('.pocket').first().evaluate((e) => ({ h: e.getBoundingClientRect().height, f: parseFloat(getComputedStyle(e).fontSize) }))
    expect(Math.abs(pocket.h - (65 * 96) / 25.4)).toBeLessThan(1)
    expect(pocket.f).toBeCloseTo((9.5 * 96) / 72, 1)
  })
}

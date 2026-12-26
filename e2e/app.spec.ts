import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { serializeBackup } from '../src/backup'
import { LANGS } from '../src/i18n'
import { fictional } from '../tests/fixtures'

const KEY = 'family-emergency-card:draft'
const EVIL = `<script>window.pwned=1</script><img src=x onerror="window.pwned=1">"'&`

const card = (p: Page) => p.getByTestId('card')
const row = (p: Page, name: string) => p.getByRole('group', { name, exact: true })
const stored = (p: Page) => p.evaluate(() => JSON.stringify({ ...localStorage }))
const upload = (p: Page, body: string) =>
  p.getByLabel('匯入備份檔').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(body) })
/** 用進度軸跳到第 n 步；窄版要先展開「所有步驟」 */
async function go(p: Page, n: number) {
  const menu = p.getByRole('button', { name: '所有步驟' })
  if (await menu.isVisible()) await menu.click()
  await p.getByRole('button', { name: new RegExp(`^${n}\\. `) }).click()
}
async function download(p: Page, button: string) {
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: button }).click()])
  return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') }
}
const importData = async (p: Page, body: string) => {
  await go(p, 6)
  await upload(p, body)
  await p.getByRole('button', { name: '取代並匯入' }).click()
}

/** 每個測試都檢查：沒有對外請求、沒有 console 輸出、網址不含資料 */
test.beforeEach(async ({ page }, info) => {
  const bad: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.protocol !== 'blob:' && u.protocol !== 'data:' && (u.origin !== 'http://localhost:4183' || r.method() !== 'GET' || !/^(\?lang=[a-z]+)?$/.test(u.search))) bad.push(r.url())
  })
  page.on('console', (m) => bad.push(`console: ${m.text()}`))
  page.on('pageerror', (e) => bad.push(`error: ${e.message}`))
  ;(info as any).bad = bad
  await page.goto('/')
  // 標題有 [手機] 的測試自行決定何時打開預覽
  if (!info.title.includes('[手機]')) await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
})
test.afterEach(async ({ page }, info) => {
  expect((info as any).bad).toEqual([])
  // 網址最多只會多出語言代碼
  if (!page.isClosed()) expect(page.url()).toMatch(info.title.includes('[語言]') ? /^http:\/\/localhost:4183\/\?lang=[a-z]+$/ : /^http:\/\/localhost:4183\/$/)
})

test('AC1 空白狀態沒有假聯絡資訊', async ({ page }) => {
  await expect(card(page)).toContainText('尚未填寫')
  expect(await card(page).innerText()).not.toMatch(/\d{3}/)
  await expect(page.getByRole('navigation', { name: '填寫進度' })).not.toContainText('已填')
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

  await go(page, 2)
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
  await go(page, 6)
  await page.getByLabel('在此裝置保存草稿').check()
  await expect(page.getByTestId('save-status')).toContainText('已儲存')
  await go(page, 1)
  await name.fill('虛構乙')
  await page.reload()
  await expect(name).toHaveValue('虛構乙')
  await go(page, 6)
  await expect(page.getByLabel('在此裝置保存草稿')).toBeChecked()
  await page.getByLabel('在此裝置保存草稿').uncheck()
  expect(await stored(page)).toBe('{}')
  await go(page, 1)
  await expect(name).toHaveValue('虛構乙')
  await name.fill('虛構丙')
  expect(await stored(page)).toBe('{}')
})

test('AC5 清除全部資料後重新整理不復原', async ({ page }) => {
  await row(page, '成員 1').getByLabel('姓名或暱稱').fill('虛構甲')
  await go(page, 6)
  await page.getByLabel('在此裝置保存草稿').check()
  await page.getByRole('button', { name: '清除全部資料' }).click()
  await page.getByRole('button', { name: '全部清除' }).click()
  await expect(page.getByRole('heading', { level: 2, name: '家庭基本資訊' })).toBeFocused()
  expect(await stored(page)).toBe('{}')
  await page.reload()
  await expect(row(page, '成員 1').getByLabel('姓名或暱稱')).toHaveValue('')
  await expect(card(page)).not.toContainText('虛構甲')
})

test('AC6 JSON 往返；錯誤檔案與取消匯入不改變現有內容', async ({ page }) => {
  await importData(page, serializeBackup(fictional()))
  await expect(card(page)).toContainText('虛構阿姨')
  const before = await card(page).innerText()
  await go(page, 6)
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
  await go(page, 2)
  await row(page, '聯絡人 1').getByLabel('姓名或稱呼').fill('<img src=x onerror=alert(1)>')
  await go(page, 3)
  await page.getByLabel('聯絡不到彼此時').fill(EVIL)
  await expect(card(page)).toContainText(EVIL)
  await expect(card(page).locator('script, img')).toHaveCount(0)
  for (const v of ['完整版', '精簡版']) {
    await page.getByRole('radio', { name: v }).check()
    const f = await download(page, '下載離線 HTML')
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
  for (const [v, other] of [['完整版', '精簡版'], ['精簡版', '完整版']]) {
    await page.getByRole('radio', { name: v }).check()
    await expect(card(page)).not.toContainText('虛構過敏原')
    expect((await download(page, '下載離線 HTML')).text).not.toContain('虛構過敏原')
    const toggle = page.getByLabel(/版放入照護需求/)
    await toggle.check()
    await expect(card(page)).toContainText('虛構過敏原')
    expect((await download(page, '下載離線 HTML')).text).toContain('虛構過敏原')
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

test('AC9 長內容：手機不橫捲、無裁切，列印版面完整 [手機]', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await importData(page, serializeBackup(longData()))
  const noScroll = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await noScroll()
  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  for (const v of ['完整版', '精簡版']) {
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
  await page.getByRole('radio', { name: '精簡版' }).check()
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

test('AC11 列印按鈕呼叫瀏覽器列印；手機可開關預覽 [手機]', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  await page.evaluate(() => { (window as any).printed = 0; window.print = () => { (window as any).printed++ } })
  await expect(card(page)).toBeHidden()
  await expect(page.getByText(/填好後按「預覽、列印與下載」/)).toBeVisible()
  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  // 差異說明預設收起，點開才顯示
  await expect(page.getByText(/適合放皮夾/)).toBeHidden()
  await page.getByText('不知道選哪個？').click()
  await expect(page.getByText(/適合放皮夾/)).toBeVisible()
  await expect(card(page)).toBeVisible()
  await expect(page.locator('.edit-pane')).toHaveJSProperty('inert', true)
  await page.getByRole('button', { name: '列印／另存 PDF' }).click()
  expect(await page.evaluate(() => (window as any).printed)).toBe(1)
  await page.getByRole('button', { name: '關閉' }).click()
  await expect(card(page)).toBeHidden()
  await expect(page.getByRole('button', { name: '預覽、列印與下載', exact: true })).toBeFocused()
})

test('AC11 準備清單可勾選、新增、刪除，填入今天可用', async ({ page }) => {
  await go(page, 5)
  await page.getByLabel('已準備：手電筒').check()
  await expect(card(page)).toContainText('☑ 已準備　手電筒')
  await page.getByRole('button', { name: '新增項目' }).click()
  await page.keyboard.type('虛構哨子')
  await expect(card(page)).toContainText('☐ 未準備　虛構哨子')
  await page.getByRole('button', { name: '刪除手電筒' }).click()
  await expect(card(page)).not.toContainText('手電筒')
  await go(page, 1)
  await page.getByRole('button', { name: '填入今天' }).click()
  await expect(card(page)).toContainText(/最後確認：\d{4}-\d{2}-\d{2}/)
})

test('AC12 只用鍵盤完成主要流程', async ({ page }) => {
  const tabTo = async (match: string) => {
    for (let i = 0; i < 90; i++) {
      await page.keyboard.press('Tab')
      const name = await page.evaluate(() => {
        const e = document.activeElement as HTMLInputElement
        if (e === document.body) return ''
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
  await tabTo('下一步：緊急聯絡人')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '緊急聯絡人', level: 2 })).toBeFocused()
  await tabTo('姓名或稱呼')
  await page.keyboard.type('虛構乙')
  await tabTo('電話')
  await page.keyboard.type('0900-000-000')
  await tabTo('設為外地聯絡人')
  await page.keyboard.press('Space')
  await tabTo('下一步：集合')
  await page.keyboard.press('Enter')
  await tabTo('地點')
  await page.keyboard.type('虛構公園')
  await tabTo('所有步驟')
  await page.keyboard.press('Enter')
  await tabTo('6. 保存')
  await page.keyboard.press('Enter')
  await tabTo('在此裝置保存草稿')
  await page.keyboard.press('Space')
  await tabTo('清除全部資料')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').getByRole('button', { name: '取消' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: '清除全部資料' })).toBeFocused()
  await tabTo('完整版')
  await page.keyboard.press('ArrowDown')
  await expect(page.locator('.pocket')).toHaveCount(1)
  await expect(card(page)).toContainText('虛構乙【外地聯絡人】')
  await tabTo('下載離線 HTML')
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
  await go(page, 6)
  await download(page, '匯出備份檔')
  await expect.poll(asks).toBe(false)
})

test('寫入失敗時顯示錯誤，不顯示已儲存', async ({ page }) => {
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('q', 'QuotaExceededError') } })
  await go(page, 6)
  await page.getByLabel('在此裝置保存草稿').click()
  await expect(page.getByRole('alert')).toContainText('草稿沒有存下來')
  await expect(page.getByLabel('在此裝置保存草稿')).not.toBeChecked()
  await expect(page.getByTestId('save-status')).not.toContainText('已儲存')
})

test('另一個分頁清除後，這個分頁不會把資料寫回去', async ({ page, context }) => {
  await go(page, 6)
  await page.getByLabel('在此裝置保存草稿').check()
  const other = await context.newPage()
  await other.goto('/')
  await go(other, 6)
  await other.getByRole('button', { name: '清除全部資料' }).click()
  await other.getByRole('button', { name: '全部清除' }).click()
  await expect(page.getByLabel('在此裝置保存草稿')).not.toBeChecked()
  await go(page, 1)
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

test('每一步的互動目標至少 44px，表單欄位都有標籤 [手機]', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  for (let n = 1; n <= 6; n++) {
    await go(page, n)
    if (n === 4) await page.getByRole('button', { name: '新增照護需求' }).click()
    await page.getByRole('button', { name: '所有步驟' }).click()
    const issues = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('summary, .link-button, button, input, select, textarea')].filter((e) => e.offsetParent).flatMap((e) => {
        const i = e as HTMLInputElement
        const target = i.type === 'checkbox' || i.type === 'radio' ? i.labels![0] : e
        const out = target.getBoundingClientRect().height < 43.5 ? [`小：${e.outerHTML.slice(0, 80)}`] : []
        if (/INPUT|SELECT|TEXTAREA/.test(e.tagName) && !i.labels?.length) out.push(`無標籤：${e.outerHTML.slice(0, 80)}`)
        return out
      }),
    )
    expect(issues).toEqual([])
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: '所有步驟' })).toHaveAttribute('aria-expanded', 'false')
  }
})

test('頁首有意見表單連結，不帶出來源與填寫內容', async ({ page }) => {
  await page.getByLabel('卡片名稱').fill('虛構')
  const link = page.getByRole('link', { name: /填寫意見表單/ })
  await expect(link).toHaveAttribute('href', /^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform$/)
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  // 手機與電腦一打開就看得到，不必捲動
  for (const width of [320, 1280]) {
    // 用全新分頁量；重新整理會還原先前的捲動位置
    const fresh = await page.context().newPage()
    await fresh.setViewportSize({ width, height: 640 })
    await fresh.goto('/')
    const button = fresh.getByRole('link', { name: /填寫意見表單/ })
    await expect(button).toBeInViewport({ ratio: 1 })
    const box = (await button.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(43.5)
    // 上方要留白，不貼著畫面頂端
    expect(box.y).toBeGreaterThanOrEqual(16)
    await fresh.close()
  }
})

test('步驟：下一步、上一步、進度軸、返回鍵都正確，內容不遺失 [手機]', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  const title = (t: string) => page.getByRole('heading', { level: 2, name: t })
  await row(page, '成員 1').getByLabel('姓名或暱稱').fill('虛構甲')
  await expect(page.getByRole('button', { name: '上一步' })).toHaveCount(0)
  await page.getByRole('button', { name: '下一步：緊急聯絡人' }).click()
  await expect(title('緊急聯絡人')).toBeFocused()
  await expect(title('緊急聯絡人')).toBeInViewport()
  await expect(page.getByText('第 2 步，共 6 步')).toBeVisible()
  await expect(page.getByRole('button', { name: '去預覽、列印與下載' })).toHaveCount(0)
  await page.getByRole('button', { name: '下一步：集合與失聯計畫' }).click()
  await page.getByRole('button', { name: '去預覽、列印與下載' }).click()
  await expect(title('預覽、列印與下載')).toBeFocused()
  await expect(card(page)).toContainText('虛構甲')
  // 手機「返回」依序回到上一個畫面，不會離開網站
  await page.goBack()
  await expect(title('集合與失聯計畫')).toBeVisible()
  await expect(card(page)).toBeHidden()
  await page.goBack()
  await expect(title('緊急聯絡人')).toBeVisible()
  await page.goBack()
  await expect(row(page, '成員 1').getByLabel('姓名或暱稱')).toHaveValue('虛構甲')
  await page.getByRole('button', { name: '所有步驟' }).click()
  await expect(page.getByRole('button', { name: /^1\. / })).toContainText('還缺：最後確認日期')
  await expect(page.getByRole('button', { name: /^1\. / })).toHaveAttribute('aria-current', 'step')
  await expect(page.getByRole('button', { name: /^2\. / })).toContainText('還缺：聯絡人電話、外地聯絡人')
  await page.getByRole('button', { name: /^2\. / }).click()
  await page.getByRole('button', { name: '上一步' }).click()
  await expect(title('家庭基本資訊')).toBeFocused()
  // 瀏覽紀錄不含填寫內容
  expect(await page.evaluate(() => JSON.stringify(history.state))).toBe('{"step":0,"view":"edit"}')
})

test('在其他步驟時保存失敗，也看得到提醒並可前往處理', async ({ page }) => {
  await go(page, 6)
  await page.getByLabel('在此裝置保存草稿').check()
  await go(page, 1)
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('q') } })
  await page.getByLabel('卡片名稱').fill('虛構')
  await expect(page.getByRole('alert')).toContainText('沒有存成功')
  await page.getByRole('button', { name: '前往保存與備份' }).click()
  await expect(page.getByRole('alert')).toHaveCount(1)
  await expect(page.getByRole('alert')).toContainText('匯出備份檔')
})

test('官方建議：每一步都有內容、出處與查核日期，且不會印在卡片上', async ({ page }) => {
  for (let n = 1; n <= 6; n++) {
    await go(page, n)
    const box = page.getByRole('complementary', { name: '官方怎麼建議' })
    await box.locator('summary').click()
    await expect(box).toContainText(/\d{4}-\d{2}-\d{2} 查核/)
    for (const a of await box.getByRole('link').all()) {
      expect(new URL((await a.getAttribute('href'))!).hostname).toMatch(/\.(gov|edu)\.tw$/)
      expect(await a.getAttribute('rel')).toContain('noreferrer')
    }
  }
  await go(page, 3)
  await expect(page.getByRole('link', { name: /空襲用/ })).toHaveAttribute('href', 'https://adr.npa.gov.tw/')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.guidance')).toBeHidden()
  await expect(card(page)).not.toContainText('官方怎麼建議')
})

test('電腦版：預覽從右側開關，邊填邊更新，不遮住編輯區 [手機]', async ({ page }) => {
  for (const width of [960, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(card(page)).toBeHidden()
    // 主畫面不放版本與列印選項，但入口與說明固定在頂端，捲動後仍看得到
    await page.mouse.wheel(0, 2000)
    await expect(page.getByRole('button', { name: '列印／另存 PDF' })).toBeHidden()
    await expect(page.getByRole('radio', { name: '完整版' })).toBeHidden()
    await expect(page.getByText(/按右邊的「預覽、列印與下載」按鈕/)).toBeInViewport()
    await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
    await expect.poll(async () => Math.round((await page.locator('.drawer').boundingBox())!.x + (await page.locator('.drawer').boundingBox())!.width)).toBe(width)
    await expect(page.getByText(/按右邊的「收起預覽」/)).toBeVisible()
    if (width === 1280) {
      // 選版本與列印、下載在同一行
      const tops = await page.locator('.output > *').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2) }))
      expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(4)
    }
    const edit = (await page.locator('.edit-pane').boundingBox())!
    expect(edit.x + edit.width).toBeLessThanOrEqual((await page.locator('.drawer').boundingBox())!.x)
    await page.getByLabel('卡片名稱').fill(`虛構${width}`)
    await expect(card(page)).toContainText(`虛構${width}`)
    // 換步驟時預覽維持打開
    await go(page, 2)
    await expect(card(page)).toBeVisible()
    await go(page, 1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('button', { name: '收起預覽' }).click()
  }
})

for (const [size, px] of [['標準', 18], ['大', 21], ['特大', 24]] as const) {
  test(`可讀性：320px 手機、${size}字 [手機]`, async ({ page }) => {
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
          if (!e.checkVisibility({ visibilityProperty: true }) || e.closest('.sr-only')) continue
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
    for (const tab of ['1', '2', '3', '4', '5', '6', '預覽、列印與下載']) {
      if (tab.length === 1) {
        await go(page, Number(tab))
        await page.locator('.guidance summary').click()
        await page.getByRole('button', { name: '所有步驟' }).click()
      } else {
        await page.getByRole('button', { name: tab, exact: true }).click()
        // 等滑入動畫結束再量測
        await expect.poll(async () => (await page.locator('.drawer').boundingBox())!.x).toBe(0)
      }
      for (const v of tab.length === 1 ? [''] : ['完整版', '精簡版']) {
        if (v) await page.getByRole('radio', { name: v }).check()
        const r = await check()
        expect(r.issues).toEqual([])
        expect(r.min).toBeGreaterThanOrEqual(px * 0.89)
      }
      if (tab.length === 1) await page.keyboard.press('Escape')
    }
    // 預覽面板的固定列不能遮住太多卡片；太高時必須跟著捲動
    const head = await page.locator('.drawer-head').evaluate((e) => ({ h: e.getBoundingClientRect().height, sticky: getComputedStyle(e).position === 'sticky' }))
    expect(!head.sticky || head.h < 640 * 0.4).toBe(true)
    // 固定在頂端的列只能有一行，不然會遮住太多內容
    expect((await page.locator('.top-bar').boundingBox())!.height).toBeLessThan(px * 4.5)
    // 放大畫面字級不能改變紙本尺寸
    await page.setViewportSize({ width: 794, height: 1123 })
    await page.emulateMedia({ media: 'print' })
    const pocket = await page.locator('.pocket').first().evaluate((e) => ({ h: e.getBoundingClientRect().height, f: parseFloat(getComputedStyle(e).fontSize) }))
    expect(Math.abs(pocket.h - (65 * 96) / 25.4)).toBeLessThan(1)
    expect(pocket.f).toBeCloseTo((9.5 * 96) / 72, 1)
  })
}

for (const { code, tag, name } of LANGS.filter((l) => l.code !== 'zh')) {
  test(`${name}：每一步都已翻譯、不溢出，自己填的內容不變 [手機] [語言]`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await page.getByLabel('姓名或暱稱').fill('虛構小安')
    await page.getByLabel(/語言/).selectOption(code)
    await expect(page.locator('html')).toHaveAttribute('lang', tag)
    await page.locator('.text-size button').last().click()
    const check = async (where: string) => {
      const r = await page.evaluate(() => {
        document.querySelectorAll('details').forEach((d) => (d.open = true))
        // 語言選單本身保留「語言」「中文」；標示牌的「防空避難」與使用者填的內容也允許
        const text = [...document.querySelectorAll('.app > *')].map((e) => (e as HTMLElement).innerText).join('\n')
        const labels = [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join('\n')
        return {
          cjk: (text + labels + document.title).replace(/語言|中文|「防空避難」|虛構小安|｜|＋/g, '').match(/.{0,12}[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef].{0,12}/g),
          fits: document.documentElement.scrollWidth <= innerWidth,
        }
      })
      expect(r, where).toEqual({ cjk: null, fits: true })
    }
    for (let i = 1; i <= 6; i++) {
      await check(`step ${i}`)
      if (i === 1) await expect(page.locator('[data-row] input').first()).toHaveValue('虛構小安')
      if (i < 6) await page.locator('.step-buttons .primary').click()
    }
    await page.locator('.step-buttons .primary').click()
    await expect(card(page)).toContainText('虛構小安')
    await check('preview')
    await page.locator('.output input').last().check()
    await check('pocket')
    const cut = await page.locator('.pocket').evaluateAll((els) => els.some((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1))
    expect(cut).toBe(false)
    expect(await stored(page)).toBe('{}')
    // 重新整理後語言還在；上一頁不會跳回中文
    page.on('dialog', (d) => d.accept())
    await page.goBack()
    await expect(page.locator('html')).toHaveAttribute('lang', tag)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', tag)
  })
}

test('切回中文後預設內容還原，已保存的草稿也跟著語言 [手機] [語言]', async ({ page }) => {
  await go(page, 6)
  await page.getByLabel('在此裝置保存草稿').check()
  await page.getByLabel(/語言/).selectOption('en')
  await expect(page.getByTestId('save-status')).toContainText('Saved on this device')
  await page.getByLabel(/語言/).selectOption('zh')
  await go(page, 1)
  await expect(page.getByLabel('卡片名稱')).toHaveValue('我們家的應變卡')
  await expect(page.getByTestId('save-line')).toContainText('草稿保存在此裝置')
})

test('換語言後按返回再重新整理，語言不會跳掉 [手機] [語言]', async ({ page }) => {
  await go(page, 2)
  await page.getByLabel(/語言/).selectOption('vi')
  await page.goBack()
  await expect(page.locator('#step-title')).toHaveText('Thông tin gia đình')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')
})

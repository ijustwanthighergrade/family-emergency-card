import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { serializeBackup } from '../src/backup'
import { GUIDANCE, MND_POLICY } from '../src/guidance'
import { LANGS } from '../src/i18n'
import { createEmptyData, newChecklistItem, newContact } from '../src/model'
import { fictional, withAirRaid, withShelters } from '../tests/fixtures'

const KEY = 'family-emergency-card:draft'
const EVIL = `<script>window.pwned=1</script><img src=x onerror="window.pwned=1">"'&`

const card = (p: Page) => p.getByTestId('card')
const row = (p: Page, name: string) => p.getByRole('group', { name, exact: true })
/** 卡片上的一項：勾選框符號、替代文字與品項文字都要對，而且看不到「已準備／未準備」 */
const cardItem = (p: Page, text: string, checked: boolean) =>
  card(p)
    .locator('.check-item', { has: p.getByRole('img', { name: checked ? '已準備' : '未準備', exact: true }) })
    .filter({ hasText: new RegExp(`^${checked ? '☑' : '☐'}${text}$`) })
const group = (p: Page, id: string) => p.locator(`details[data-category=${id}]`)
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
  // 官方建議的「每瓶 600 毫升」不是聯絡資訊，其餘不得有三位以上的數字
  expect((await card(page).innerText()).replace('每瓶 600 毫升', '')).not.toMatch(/\d{3}/)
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
  d.members = Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, name: `虛構成員${i}${'長'.repeat(30)}`, role: 'roommate' as const, roleOther: '' }))
  d.contacts = Array.from({ length: 12 }, (_, i) => ({
    id: `c${i}`, name: `虛構聯絡${i}${'Long'.repeat(6)}`, relation: '關係'.repeat(10), phone: `+886 2-0000-00${String(i).padStart(2, '0')} ext. 12345`, note: long.slice(0, 300), inCompact: true,
  }))
  d.outOfAreaContactId = 'c5'
  d.primaryPlace = { name: long.slice(0, 120), detail: long.slice(0, 300) }
  d.lostContactPlan = Array.from({ length: 40 }, (_, i) => `第${i}步虛構約定內容`).join('\n') + '計畫結尾'
  d.care = [{ ...d.care[0], memberId: 'm0', careNotes: long + '照護結尾' }]
  d.shelters = Array.from({ length: 10 }, (_, i) => ({ ...withShelters().shelters[0], id: `s${i}`, name: `虛構場所${i}${'長'.repeat(40)}`, address: `虛構路${i}號No.${i},${'Fictional'.repeat(8)}` }))
  d.airRaidShelters = Array.from({ length: 3 }, (_, i) => ({ id: `a${i}`, name: `虛構地下室${i}${'長'.repeat(60)}`, address: long.slice(0, 150) }))
  d.careInFull = d.careInCompact = d.sheltersInCompact = true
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
    for (const t of ['虛構聯絡11', '計畫結尾', '虛構場所9', '虛構地下室2', '以政府當時公告為準', '照護結尾']) await expect(card(page)).toContainText(t)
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
  await group(page, 'power').locator('summary').click()
  await page.getByLabel('已準備：手電筒、頭燈（含電池）').check()
  await expect(cardItem(page, '手電筒、頭燈（含電池）', true)).toHaveCount(1)
  await group(page, 'power').getByRole('button', { name: '新增自訂品項' }).click()
  await page.keyboard.type('虛構哨子')
  await expect(cardItem(page, '虛構哨子', false)).toHaveCount(1)
  await page.getByRole('button', { name: '刪除虛構哨子' }).click()
  await expect(card(page)).not.toContainText('虛構哨子')
  await expect(group(page, 'power').getByRole('button', { name: '新增自訂品項' })).toBeFocused()
  await go(page, 1)
  await page.getByRole('button', { name: '填入今天' }).click()
  await expect(card(page)).toContainText(/最後確認：\d{4}-\d{2}-\d{2}/)
})

test('準備清單：分類收合、選擇需要的品項、自訂品項換類別 [手機]', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await go(page, 5)
  const isOpen = (id: string) => group(page, id).evaluate((e) => (e as HTMLDetailsElement).open)
  expect([await isOpen('food'), await isOpen('medicine'), await isOpen('care')]).toEqual([true, false, false])
  await expect(group(page, 'food').locator('summary')).toContainText('已準備 0／3')
  await expect(group(page, 'care').locator('summary')).toContainText('還沒選品項')
  await expect(group(page, 'other').locator('summary')).toContainText('還沒選品項')
  expect(await isOpen('other')).toBe(false)

  // 整格都能點，鍵盤也能勾
  const cell = group(page, 'food').locator('.tick').first()
  const box = (await cell.boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(44)
  await cell.click({ position: { x: box.width - 4, y: box.height - 4 } })
  await expect(group(page, 'food').locator('summary')).toContainText('已準備 1／3')
  await group(page, 'food').getByRole('checkbox').nth(1).focus()
  await page.keyboard.press('Space')
  await expect(group(page, 'food').locator('summary')).toContainText('已準備 2／3')

  // 不需要的拿掉；編輯時只列清單裡的，不會冒出別的
  const food = group(page, 'food')
  await expect(food.getByRole('button')).toHaveText(['編輯清單', '加入放在家裡的物品（3 項）', '＋ 新增自訂品項'])
  await food.getByRole('button', { name: '編輯清單' }).click()
  await expect(food.getByRole('button', { name: '編輯完成' })).toBeFocused()
  await expect(food.getByRole('checkbox')).toHaveCount(3)
  await expect(food).not.toContainText('放在家裡')
  await food.getByLabel('留在清單：能量點心').uncheck()
  await food.getByRole('button', { name: '編輯完成' }).click()
  await expect(food.getByText('能量點心')).toHaveCount(0)

  // 按鈕寫明會出現什麼；加入時上面的格線不變動，收起後才排進去
  await food.getByRole('button', { name: '加入放在家裡的物品（3 項）' }).click()
  await expect(food.getByRole('button', { name: '收起放在家裡的物品' })).toBeFocused()
  await expect(food.getByRole('heading', { name: '放在家裡的物品' })).toBeVisible()
  await expect(food.getByLabel(/^加入清單：/)).toHaveCount(3)
  await expect(food.getByLabel('加入清單：能量點心')).toHaveCount(0)
  await food.getByLabel(/^加入清單：飲用水：每人每日/).check()
  await expect(food.locator('summary')).toContainText('已準備 2／3')
  await food.getByRole('button', { name: '收起放在家裡的物品' }).click()
  await expect(food.getByLabel(/^已準備：飲用水：每人每日.*（放在家裡）$/)).toBeVisible()
  await expect(food.getByRole('button', { name: '加入放在家裡的物品（2 項）' })).toBeFocused()

  // 拿掉的找得回來，和放在家裡的分開；全部加入後按鈕消失，焦點到新增按鈕
  await food.getByRole('button', { name: '加入清單裡沒有的避難包物品（1 項）' }).click()
  await food.getByLabel('加入清單：能量點心').check()
  await food.getByRole('button', { name: '收起清單裡沒有的避難包物品' }).click()
  await expect(food.getByRole('button', { name: /避難包物品/ })).toHaveCount(0)
  await expect(food.getByRole('button', { name: '新增自訂品項' })).toBeFocused()
  await food.getByRole('button', { name: '編輯清單' }).click()
  await food.getByLabel('留在清單：能量點心').uncheck()
  await food.getByRole('button', { name: '編輯完成' }).click()

  // 依需求的品項也寫明；沒有可加入的類別不顯示
  await page.getByRole('button', { name: '全部展開' }).click()
  await expect(group(page, 'care').getByRole('button')).toHaveText(['加入依家人需求準備的物品（4 項）', '＋ 新增自訂品項'])
  await expect(group(page, 'hygiene').getByRole('button', { name: '加入依家人需求準備的物品（1 項）' })).toBeVisible()
  await expect(group(page, 'clothes').getByRole('button')).toHaveText(['編輯清單', '＋ 新增自訂品項'])
  await expect(page.getByText('選擇需要的品項')).toHaveCount(0)
  await page.getByRole('button', { name: '全部收合' }).click()

  // 自訂品項加在「其他」，可換到別類
  await group(page, 'other').locator('summary').click()
  await group(page, 'other').getByRole('button', { name: '新增自訂品項' }).click()
  await page.keyboard.type('虛構奶嘴')
  await expect(group(page, 'other').locator('summary')).toContainText('已準備 0／1')
  await group(page, 'other').getByLabel('項目 1 的類別').selectOption({ label: '依家人需求準備' })
  await group(page, 'other').getByRole('button', { name: '移到這一類' }).click()
  await expect(group(page, 'other').locator('summary')).toContainText('還沒選品項')
  await page.getByRole('button', { name: '全部展開' }).click()
  for (const id of ['food', 'medicine', 'care']) expect(await isOpen(id)).toBe(true)
  await group(page, 'care').getByLabel('已準備：虛構奶嘴').check()
  await page.getByRole('button', { name: '全部收合' }).click()
  for (const id of ['food', 'medicine', 'care']) expect(await isOpen(id)).toBe(false)

  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  await expect(cardItem(page, '虛構奶嘴', true)).toHaveCount(1)
  await expect(card(page)).not.toContainText('能量點心')
  await expect(card(page)).not.toContainText('寵物：')
})

test('準備清單：在類別內新增、修改、換類別、刪除自訂品項 [手機]', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await go(page, 5)
  await expect(page.getByRole('heading', { name: '自訂品項' })).toHaveCount(0)
  const food = group(page, 'food')
  const care = group(page, 'care')
  const add = food.getByRole('button', { name: '新增自訂品項' })
  await page.getByRole('button', { name: '全部展開' }).click()
  await expect(page.getByRole('button', { name: '新增自訂品項' })).toHaveCount(8)

  // 新增後焦點在新欄位；沒填文字不算
  await add.focus()
  await page.keyboard.press('Enter')
  await expect(food.getByRole('textbox', { name: '項目 1', exact: true })).toBeFocused()
  await expect(food.locator('summary')).toContainText('已準備 0／3')
  await page.keyboard.type('虛構開罐器')
  await expect(food.locator('summary')).toContainText('已準備 0／4')
  await expect(food.getByLabel('項目 1 的類別')).toHaveValue('food')
  await add.click()
  await expect(food.getByRole('textbox', { name: '項目 2', exact: true })).toBeFocused()
  for (const x of await food.locator('.custom :is(input, select, button)').all()) expect((await x.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // 選好了：沒填文字的不留下；其餘和建議品項在同一個格線
  await food.getByRole('button', { name: '編輯完成' }).click()
  await expect(food.locator('.ticks > li')).toHaveCount(4)
  await food.getByLabel('已準備：虛構開罐器').check()
  await food.getByRole('button', { name: '編輯清單' }).click()
  await expect(food.locator('.custom')).toHaveCount(1)

  // 換類別：只改選單不會移動；按下才移，已準備保留，焦點跟著品項
  await page.getByRole('button', { name: '全部收合' }).click()
  await food.locator('summary').click()
  await food.getByLabel('項目 1 的類別').selectOption({ label: '依家人需求準備' })
  await expect(food.locator('.custom')).toHaveCount(1)
  await food.getByRole('button', { name: '移到這一類' }).focus()
  await page.keyboard.press('Enter')
  await expect(food.locator('.custom')).toHaveCount(0)
  await expect(care.getByLabel('已準備：虛構開罐器')).toBeFocused()
  await expect(care.getByLabel('已準備：虛構開罐器')).toBeChecked()
  await expect(page.getByRole('status').filter({ hasText: '已把虛構開罐器移到「依家人需求準備」' })).toHaveCount(1)
  await expect(care.locator('summary')).toContainText('已準備 1／1')

  // 刪除後焦點到相鄰品項，沒有了就到同一類的新增按鈕
  await care.getByRole('button', { name: '新增自訂品項' }).click()
  await page.keyboard.type('虛構乙')
  await care.getByRole('button', { name: '刪除虛構開罐器' }).click()
  await expect(care.locator('.custom')).toBeFocused()
  await care.getByRole('button', { name: '刪除虛構乙' }).click()
  await expect(care.getByRole('button', { name: '新增自訂品項' })).toBeFocused()
})

test('準備清單：沒填文字就離開不印出來；滿 50 項時在類別內說明 [手機]', async ({ page }) => {
  await go(page, 5)
  const food = group(page, 'food')
  await food.getByRole('button', { name: '新增自訂品項' }).click()
  await go(page, 1)
  await go(page, 5)
  await expect(food.locator('summary')).toContainText('已準備 0／3')
  await expect(food).toContainText('有 1 項自訂品項還沒填文字')
  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  await expect(card(page).locator('.check-item')).toHaveCount(createEmptyData().checklist.length)
  await expect(card(page)).not.toContainText(/已準備|未準備/)

  const full = { ...createEmptyData(), checklist: Array.from({ length: 50 }, (_, i) => ({ ...newChecklistItem(), text: `虛構${i}` })) }
  await page.getByRole('button', { name: '關閉' }).click()
  await importData(page, serializeBackup(full))
  await go(page, 5)
  const add = food.getByRole('button', { name: '新增自訂品項' })
  await expect(add).toHaveAttribute('aria-disabled', 'true')
  await expect(add).toHaveAccessibleDescription('自訂品項所有類別合計最多 50 項，已經到上限。')
  await add.click({ force: true })
  await expect(food.locator('.custom')).toHaveCount(0)
  await expect(group(page, 'other').locator('summary')).toContainText('已準備 0／50')
})

test('準備清單：同一次選擇中取消再勾回，恢復已準備；選好後或清除資料後不帶回 [手機]', async ({ page }) => {
  await go(page, 5)
  const food = group(page, 'food')
  const snack = () => food.getByLabel('留在清單：能量點心')
  const ready = () => food.getByLabel('已準備：能量點心')
  const choose = () => food.getByRole('button', { name: '編輯清單' }).click()
  const done = () => food.getByRole('button', { name: '編輯完成' }).click()
  await ready().check()
  await choose()
  await snack().uncheck()
  await snack().check()
  await done()
  await expect(ready()).toBeChecked()
  // 未準備的勾回來仍是未準備
  await ready().uncheck()
  await choose()
  await snack().uncheck()
  await snack().check()
  await done()
  await expect(ready()).not.toBeChecked()
  // 選好了才重新加入，算新的一項
  await ready().check()
  await choose()
  await snack().uncheck()
  await done()
  await food.getByRole('button', { name: /^加入清單裡沒有的避難包物品/ }).click()
  await food.getByLabel('加入清單：能量點心').check()
  // 同一次加入期間取消再加回，也保留原狀態
  await food.getByLabel('加入清單：能量點心').uncheck()
  await food.getByLabel('加入清單：能量點心').check()
  await food.getByRole('button', { name: /^收起/ }).click()
  await expect(ready()).not.toBeChecked()

  // 取消後直接去清除資料或匯入備份，都不帶回
  for (const reset of ['clear', 'import'] as const) {
    await ready().check()
    await choose()
    await snack().uncheck()
    await go(page, 6)
    if (reset === 'clear') {
      await page.getByRole('button', { name: '清除全部資料' }).click()
      await page.getByRole('dialog').getByRole('button', { name: /清除/ }).click()
    } else await importData(page, serializeBackup(createEmptyData()))
    await go(page, 5)
    await expect(ready()).not.toBeChecked()
    await choose()
    await snack().uncheck()
    await snack().check()
    await done()
    await expect(ready()).not.toBeChecked()
  }
})

test('準備清單：一列兩項，放不下就變一欄，不溢出 [手機]', async ({ page }) => {
  await go(page, 5)
  await page.getByRole('button', { name: '全部展開' }).click()
  const columns = () => page.locator('.ticks').first().evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length)
  const sizes = page.getByRole('group', { name: '文字大小' }).getByRole('button')
  for (const [size, widths] of [[0, { 320: 1, 375: 2, 768: 2, 1280: 2 }], [1, { 320: 1, 375: 1, 768: 2, 1280: 2 }], [2, { 320: 1, 375: 1, 768: 2, 1280: 2 }]] as const) {
    await page.setViewportSize({ width: 1280, height: 800 })
    await sizes.nth(size).click()
    for (const [width, want] of Object.entries(widths)) {
      await page.setViewportSize({ width: Number(width), height: 800 })
      expect(await columns(), `${width}px 字級 ${size}`).toBe(want)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      expect(await page.locator('.tick').evaluateAll((all) => all.every((e) => e.scrollWidth <= e.clientWidth && e.clientHeight >= 42))).toBe(true)
    }
  }
})

test('準備清單：版本 3 的草稿保留文字與勾選，不當成整類都準備好 [手機]', async ({ page }) => {
  const root = JSON.parse(serializeBackup(fictional()))
  root.schemaVersion = 3
  root.data.checklist = [
    { id: 'a', text: '飲水與食物', checked: true },
    { id: 'b', text: '虛構自訂', checked: true },
  ]
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(root)])
  await page.reload()
  await go(page, 5)
  await expect(group(page, 'food').locator('summary')).toContainText('已準備 1／1')
  await expect(group(page, 'food').getByLabel('已準備：飲水與食物')).toBeChecked()
  await expect(group(page, 'food')).toContainText('加入清單裡沒有的避難包物品（3 項）')
  // 「其他」裡有東西時預設展開，看得出來
  await expect(group(page, 'other').locator('summary')).toContainText('已準備 1／1')
  await expect(group(page, 'other').getByLabel('已準備：虛構自訂')).toBeVisible()
  await group(page, 'other').getByRole('button', { name: '編輯清單' }).click()
  await expect(group(page, 'other').getByLabel('項目 1', { exact: true })).toHaveValue('虛構自訂')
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
    if (n === 3) {
      await openList(page)
      await page.getByRole('button', { name: '新增防空避難處所' }).click()
    }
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

/** 同一個步驟裡，每個來源網址與提醒最多一次；查詢用的按鈕是功能，另外計算 */
async function noRepeats(page: Page) {
  const urls = await page.locator('.panel a:not(.link-button)').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))
  expect(urls.filter((u, i) => urls.indexOf(u) !== i)).toEqual([])
  const tools = await page.locator('.panel a.link-button').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))
  expect(tools.filter((u, i) => tools.indexOf(u) !== i)).toEqual([])
  const text = (await page.locator('.panel').textContent())!
  for (const x of ['未經官方認可', '不是官方分類', '以政府當時公告為準', '座標可能有誤，前往前請核對地址', '7438', '73242', '距離是直線距離']) expect(text.split(x).length - 1, x).toBeLessThanOrEqual(1)
}

test('官方建議：每一步都有內容、出處與查核日期，且不會印在卡片上', async ({ page }) => {
  for (let n = 1; n <= 6; n++) {
    await go(page, n)
    const guidance = page.getByRole('complementary', { name: '官方怎麼建議' })
    await expect(guidance).toContainText(/出處：.*(署|部)/)
    // 詳細出處在該步驟最下方唯一的框；頁內連結會展開它並移動焦點
    const box = page.getByTestId('sources')
    await expect(box).toHaveCount(1)
    await expect(box).not.toHaveAttribute('open')
    expect(await box.evaluate((e) => e.parentElement!.lastElementChild === e)).toBe(true)
    await guidance.getByRole('button', { name: '看資料來源與授權' }).click()
    await expect(box).toHaveAttribute('open')
    await expect(box.locator('summary').first()).toBeFocused()
    await expect(box).toContainText(/查核日期：\d{4}-\d{2}-\d{2}/)
    for (const x of GUIDANCE[n - 1].sources) await expect(box.locator(`a[href="${x.url}"]`)).toHaveCount(1)
    await noRepeats(page)
    for (const a of await box.getByRole('link').all()) {
      expect(new URL((await a.getAttribute('href'))!).hostname).toMatch(/\.(gov|edu)\.tw$/)
      expect(await a.getAttribute('rel')).toContain('noreferrer')
    }
  }
  await go(page, 3)
  await expect(page.getByRole('link', { name: /^查防空避難處所（空襲用）/ })).toHaveAttribute('href', 'https://adr.npa.gov.tw/')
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

const LIST = '**/assets/shelters-*.js'
const list = (p: Page) => p.getByTestId('shelter-list')
/** 打開官方清單並選地區。用真實的官方資料，只核對畫面行為，不寫死場所名稱 */
async function openList(p: Page, county = '桃園市', town = '中壢區') {
  await go(p, 3)
  await p.getByRole('button', { name: '打開官方清單' }).click()
  await p.getByLabel('縣市', { exact: true }).selectOption(county)
  await p.getByLabel('鄉鎮市區').selectOption(town)
}

test('避難地點：官方清單可篩選、勾選，印在完整版；精簡版由使用者決定', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (r) => loaded.push(r.url()))
  await go(page, 3)
  expect(loaded).toEqual([]) // 沒打開就不下載
  await openList(page)
  expect(loaded).toHaveLength(1) // 只有一個檔案，看不出選了哪個縣市
  const total = await list(page).getByRole('listitem').count()
  expect(total).toBeGreaterThan(50)
  await expect(page.getByText(`共 ${total} 處`)).toBeVisible()
  await page.getByLabel('災害類別').selectOption('海嘯')
  const tsunami = await list(page).getByRole('listitem').count().catch(() => 0)
  expect(tsunami).toBeLessThan(total)
  await page.getByLabel('災害類別').selectOption('震災')
  for (const text of await list(page).getByRole('listitem').allInnerTexts()) expect(text).toMatch(/適用災害：.*震災/)

  const first = list(page).getByRole('listitem').first()
  const name = await first.locator('strong').innerText()
  await first.getByRole('checkbox').check()
  await expect(card(page)).toContainText(name)
  await expect(card(page)).toContainText(/避難收容處所（地震、水災等用，官方清單）/)
  await expect(card(page)).toContainText(/消防署.*\d{4}-\d{2}-\d{2} 下載.*以政府當時公告為準/)
  expect((await download(page, '下載離線 HTML')).text).toContain(name)

  await page.getByRole('radio', { name: '精簡版' }).check()
  await expect(card(page)).not.toContainText(name)
  await expect(page.getByText('你填寫的避難地點目前不會出現在這個版本。')).toBeVisible()
  await page.getByLabel('在精簡版放入避難地點').check()
  await expect(card(page)).toContainText(name)
  await expect(card(page)).toContainText('以政府當時公告為準')

  // 收起清單後仍看得到已選的；刪除後焦點不會遺失
  await page.getByRole('button', { name: '收起官方清單' }).click()
  await page.getByTestId('picked-shelters').getByRole('button', { name: `刪除${name}` }).click()
  await expect(card(page)).not.toContainText(name)
  await expect(page.getByRole('button', { name: '打開官方清單' })).toBeFocused()
  expect(await stored(page)).toBe('{}')
})

test('避難地點：達到上限後不能再勾，取消一處就能換', async ({ page }) => {
  await openList(page)
  const boxes = list(page).getByRole('checkbox')
  for (let i = 0; i < 10; i++) await boxes.nth(i).check()
  await expect(boxes.nth(10)).toBeDisabled()
  await expect(page.getByText('已達 10 筆上限。')).toBeVisible()
  await boxes.nth(0).uncheck()
  await boxes.nth(10).check()
  await expect(page.getByTestId('picked-shelters').getByRole('listitem')).toHaveCount(10)
  // 換縣市不影響已選的，也不會留著舊的鄉鎮市區
  await page.getByLabel('縣市', { exact: true }).selectOption('連江縣')
  await expect(page.getByLabel('鄉鎮市區')).toHaveValue('')
  await expect(list(page)).toHaveCount(0)
  await expect(page.getByTestId('picked-shelters').getByRole('listitem')).toHaveCount(10)
})

test('避難地點：官方清單載入失敗有說明、不影響已填內容、可以重試', async ({ page }, info) => {
  await go(page, 3)
  await page.getByLabel('聯絡不到彼此時').fill('虛構約定')
  await page.route(LIST, (r) => r.abort())
  await page.getByRole('button', { name: '打開官方清單' }).click()
  await expect(page.getByRole('alert')).toContainText('官方清單沒有載入成功')
  await expect(page.getByLabel('聯絡不到彼此時')).toHaveValue('虛構約定')
  await expect(page.getByRole('button', { name: '再試一次' })).toBeFocused()
  await page.unroute(LIST)
  await page.getByRole('button', { name: '再試一次' }).click()
  await expect(page.getByLabel('縣市', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  ;(info as any).bad.length = 0 // 刻意中斷下載，瀏覽器會自己記錄一則錯誤
})

test('成員身分：只選身分也算有填，照護選單、卡片、刪除確認都看得懂 [手機] [語言]', async ({ page }) => {
  const m = (n: number) => row(page, `成員 ${n}`)
  const role = (n: number) => m(n).getByLabel('身分（選填）')
  await page.setViewportSize({ width: 375, height: 800 })
  await expect(role(1)).toHaveValue('')
  await role(1).selectOption('女兒')
  await page.getByRole('button', { name: '新增成員' }).click()
  await expect(m(2).getByLabel('姓名或暱稱')).toBeFocused()
  await role(2).selectOption('女兒')
  await page.getByRole('button', { name: '新增成員' }).click()
  await page.keyboard.type('小安')
  await role(3).selectOption('其他（自己填）')
  await m(3).getByLabel('自己填身分').fill('字'.repeat(30))
  await expect(m(3).getByLabel('自己填身分')).toHaveValue('字'.repeat(20))
  await m(3).getByLabel('自己填身分').fill('虛構房客')
  await page.getByRole('button', { name: '新增成員' }).click()
  await page.keyboard.type('小黑')
  await role(4).selectOption('寵物')
  await expect(m(4).getByLabel('自己填身分')).toHaveCount(0)
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect((await role(3).boundingBox())!.height).toBeGreaterThanOrEqual(44)
  }
  const labels = ['女兒（成員 1）', '女兒（成員 2）', '小安（虛構房客）', '小黑（寵物）']
  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  for (const x of labels) await expect(card(page)).toContainText(x)
  await go(page, 4)
  await page.locator('section.panel [data-add]').click()
  const who = row(page, '照護需求 1').getByLabel('這是誰的需求')
  expect(await who.locator('option').allInnerTexts()).toEqual(['請選擇', ...labels, '全家／寵物'])
  await expect(page.getByText('寵物已經列在成員裡')).toBeVisible()
  await who.selectOption('女兒（成員 2）')
  await row(page, '照護需求 1').getByLabel('過敏').fill('虛構過敏原')
  await go(page, 1)
  await page.getByRole('button', { name: '刪除成員 2' }).click()
  await expect(page.getByRole('dialog')).toContainText('刪除「女兒（成員 2）」？')
  await expect(page.getByRole('dialog')).toContainText('1 筆照護需求也會一起刪除')
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
  // 代碼跟著語言走，自己填的不翻譯
  await page.getByLabel(/語言/).selectOption('en')
  await expect(card(page)).toContainText('Daughter (Member 1)')
  await expect(card(page)).toContainText('小安 (虛構房客)')
  await page.getByLabel(/語言/).selectOption('zh')
})

test('聯絡人從家庭成員帶入：複製一次、先確認才覆寫、不影響其他欄位 [手機]', async ({ page }) => {
  await go(page, 2)
  const c = row(page, '聯絡人 1')
  const from = c.getByLabel('從家庭成員帶入（選填）')
  await expect(from).toHaveCount(0) // 還沒有可選的成員
  await go(page, 1)
  await row(page, '成員 1').getByLabel('姓名或暱稱').fill('小安')
  await row(page, '成員 1').getByLabel('身分（選填）').selectOption('女兒')
  for (const [n, role] of [[2, '爸爸'], [3, '寵物']] as const) {
    await page.getByRole('button', { name: '新增成員' }).click()
    await row(page, `成員 ${n}`).getByLabel('身分（選填）').selectOption(role)
  }
  await go(page, 2)
  expect(await from.locator('option').allInnerTexts()).toEqual(['請選擇', '小安（女兒）', '爸爸'])
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const e of [from, c.getByRole('button', { name: '帶入聯絡人 1' })]) expect((await e.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  }
  const name = c.getByLabel('姓名或稱呼')
  const relation = c.getByLabel('關係')
  const phone = c.getByLabel('電話')
  const values = () => Promise.all([name, relation, phone, c.getByLabel('備註（選填）')].map((x) => x.inputValue()))
  // 純鍵盤：選了還不會動作，按「帶入」才複製，焦點接到電話
  await from.focus()
  await page.keyboard.press('ArrowDown')
  expect(await values()).toEqual(['', '', '', ''])
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(phone).toBeFocused()
  await page.keyboard.type('0900-000-000')
  await c.getByLabel('備註（選填）').fill('虛構備註')
  expect(await values()).toEqual(['小安', '女兒', '0900-000-000', '虛構備註'])
  await expect(c.getByLabel('設為外地聯絡人')).not.toBeChecked()

  // 內容不同要先確認；取消完全不變
  await from.selectOption('爸爸')
  const apply = c.getByRole('button', { name: '帶入聯絡人 1' })
  await apply.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('關係：「女兒」會換成「爸爸」。')
  await expect(dialog).toContainText('姓名或稱呼：「小安」不會改變。')
  await expect(dialog).toContainText('會保留原本的：電話、備註。')
  await expect(dialog).toContainText('請核對電話是不是這個人的。')
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(apply).toBeFocused()
  expect(await values()).toEqual(['小安', '女兒', '0900-000-000', '虛構備註'])
  await name.fill('')
  await apply.click()
  await dialog.getByRole('button', { name: '換掉' }).click()
  await expect(phone).toBeFocused()
  expect(await values()).toEqual(['', '爸爸', '0900-000-000', '虛構備註'])

  // 沒有要換掉的文字，但會變成「王阿姨（爸爸）」或新姓名配舊電話，也要先確認
  await name.fill('王阿姨')
  await relation.fill('')
  await c.getByLabel('設為外地聯絡人').check()
  await apply.click()
  await expect(dialog).toContainText('帶入「爸爸」？')
  await expect(dialog).toContainText('關係：會填入「爸爸」。')
  await expect(dialog).toContainText('會保留原本的：電話、備註、外地聯絡人。')
  await dialog.getByRole('button', { name: '取消' }).click()
  expect(await values()).toEqual(['王阿姨', '', '0900-000-000', '虛構備註'])
  await name.fill('')
  await relation.fill('爸爸')
  await c.getByLabel('設為外地聯絡人').uncheck()

  // 之後改或刪成員，聯絡人不變；新增聯絡人時焦點仍在姓名
  await go(page, 1)
  await row(page, '成員 2').getByLabel('身分（選填）').selectOption('兄弟')
  await page.getByRole('button', { name: '刪除成員 2' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '刪除' }).click()
  await go(page, 2)
  expect(await values()).toEqual(['', '爸爸', '0900-000-000', '虛構備註'])
  await page.getByRole('button', { name: '新增聯絡人' }).click()
  await expect(row(page, '聯絡人 2').getByLabel('姓名或稱呼')).toBeFocused()
  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  await expect(card(page)).toContainText('爸爸')
  await expect(card(page)).not.toContainText('姓名尚未填寫')
})

const AIR_LIST = '**/assets/air-raid-*.js'
const air = (p: Page) => p.getByRole('region', { name: '防空避難處所（空襲用）' })
const airList = (p: Page) => p.getByTestId('air-raid-list').getByRole('listitem')
async function openAirRaid(p: Page, county: string, town?: string) {
  await go(p, 3)
  await air(p).getByRole('button', { name: /載入防空避難清單（約 [\d.]+ MB）/ }).click()
  await air(p).getByLabel('縣市', { exact: true }).selectOption(county)
  if (town) await air(p).getByLabel('鄉鎮市區').selectOption(town)
}

test('防空清單：大型行政區分批顯示、可篩選，勾選後標明來源與日期', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (r) => loaded.push(r.url()))
  await openAirRaid(page, '臺北市', '大安區')
  expect(loaded).toHaveLength(1)
  await expect(airList(page)).toHaveCount(30)
  await expect(page.getByTestId('air-raid-source')).toContainText(/臺北市政府警察局.*資料日期：\d{4}/s)
  await air(page).getByRole('button', { name: '再顯示 30 處' }).click()
  await expect(airList(page)).toHaveCount(60)
  await expect(airList(page).nth(30).getByRole('checkbox')).toBeFocused()
  const village = await air(page).getByLabel('村里').locator('option').nth(1).innerText()
  await air(page).getByLabel('村里').selectOption(village)
  await expect(airList(page).first()).toContainText('臺北市')
  await air(page).getByLabel('用名稱或路名篩選').fill('查無此路名')
  await expect(air(page).getByText('沒有符合的場所。')).toBeVisible()
  await air(page).getByLabel('用名稱或路名篩選').fill('')
  const name = await airList(page).first().locator('strong').innerText()
  await airList(page).first().getByRole('checkbox').check()
  const official = card(page).locator('section', { hasText: '防空避難處所（空襲用，官方清單）' })
  await expect(official).toContainText(name)
  await expect(official).toContainText(/來源機關：臺北市政府警察局.*資料日期：\d{4}/)
  await expect(card(page)).not.toContainText('家人自填')
  // 已選的可以刪除，焦點回到清單按鈕
  await page.getByTestId('picked-air-raid').getByRole('button', { name: `刪除${name}` }).click()
  await expect(official).toHaveCount(0)
  await expect(air(page).getByRole('button', { name: '收起防空避難清單' })).toBeFocused()
  expect(loaded).toHaveLength(1) // 換地區不會再下載
})

test('防空清單：沒有清單、資料較舊、日期不明、不對外開放都看得出來；上限 10 處', async ({ page }) => {
  await openAirRaid(page, '金門縣')
  const status = air(page).getByRole('status')
  await expect(status.filter({ hasText: '沒有找到可用的公開清單' })).toBeVisible()
  await expect(air(page).getByLabel('鄉鎮市區')).toBeDisabled()
  await expect(air(page).getByRole('link', { name: /到警政署網站查/ })).toBeVisible()
  await expect(air(page).getByRole('button', { name: '新增防空避難處所' })).toBeVisible()
  await air(page).getByLabel('縣市', { exact: true }).selectOption('雲林縣')
  await expect(status.filter({ hasText: '網站不讓程式下載' })).toBeVisible()
  await air(page).getByLabel('縣市', { exact: true }).selectOption('高雄市')
  await expect(page.getByTestId('air-raid-source')).toContainText('這份資料較舊')
  await air(page).getByLabel('縣市', { exact: true }).selectOption('嘉義縣')
  await expect(page.getByTestId('air-raid-source')).toContainText('資料日期：不知道')
  await air(page).getByLabel('鄉鎮市區').selectOption('民雄鄉')
  await air(page).getByLabel('用名稱或路名篩選').fill('農會')
  await expect(airList(page).filter({ hasText: '不對外開放' }).first()).toBeVisible()
  await air(page).getByLabel('用名稱或路名篩選').fill('')
  for (let i = 0; i < 10; i++) await airList(page).nth(i).getByRole('checkbox').check()
  await expect(airList(page).nth(10).getByRole('checkbox')).toBeDisabled()
  await expect(air(page).getByText('已達 10 筆上限。')).toBeVisible()
  // 選滿後再顯示，焦點落在新的一筆，不掉回頁首
  await air(page).getByRole('button', { name: /再顯示/ }).click()
  await expect(airList(page).nth(30)).toBeFocused()
  await page.context().grantPermissions(['geolocation'])
  await page.context().setGeolocation({ latitude: 25.0478, longitude: 121.517, accuracy: 20 })
  await air(page).getByRole('button', { name: '用我現在的位置排序' }).click()
  await expect(page.getByText('座標可能有誤，前往前請核對地址。')).toBeVisible()
  await noRepeats(page)
  await air(page).getByRole('button', { name: '再顯示 20 處' }).click()
  await expect(page.getByTestId('air-raid-nearby').getByRole('listitem').nth(20)).toBeFocused()
  await page.getByRole('radio', { name: '精簡版' }).check()
  await page.getByLabel('在精簡版放入避難地點').check()
  await expect(page.getByTestId('pocket-notice')).toContainText(/已分成 \d+ 張小卡/)
})

test('卡片要放什麼：只在預覽裡選，預設與舊備份的選擇不變 [手機]', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  const d = withShelters()
  d.contacts = [
    { ...newContact(), name: '虛構甲', relation: '姑姑', phone: '0900-000-001' },
    { ...newContact(), phone: '0900-000-002', inCompact: false },
    { ...newContact() },
  ]
  d.outOfAreaContactId = null
  await importData(page, serializeBackup(d))

  // 填寫畫面只有說明，沒有開關
  await go(page, 2)
  await expect(page.locator('.panel').getByLabel(/放進|放入/)).toHaveCount(0)
  await expect(page.locator('.panel')).toContainText('完整版會印出所有聯絡人。精簡版目前放 1／2 位')
  await go(page, 3)
  await expect(page.locator('.panel').getByLabel(/放進|放入/)).toHaveCount(0)
  await expect(page.locator('.panel')).toContainText('避難地點目前會印在完整版，不會印在精簡版。')
  await go(page, 4)
  await expect(page.locator('.panel').getByLabel(/放進|放入/)).toHaveCount(0)
  await expect(page.locator('.panel')).toContainText('照護需求目前不會印在卡片上。')

  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  const options = page.getByRole('group', { name: '這張卡片要放什麼' })
  await expect(options.getByRole('checkbox')).toHaveCount(1)
  await expect(options.getByLabel('在完整版放入照護需求')).not.toBeChecked()

  await page.getByRole('radio', { name: '精簡版' }).check()
  await expect(options.getByRole('checkbox')).toHaveCount(2)
  await expect(options.getByLabel('在精簡版放入照護需求')).not.toBeChecked()
  await expect(options.getByLabel('在精簡版放入避難地點')).not.toBeChecked()
  const summary = options.locator('summary')
  await expect(summary).toHaveText('要放的聯絡人（已選 1／2 位）')
  // 收合時選項不把卡片推出第一個畫面
  expect((await card(page).boundingBox())!.y).toBeLessThan(800)
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(options.getByRole('checkbox')).toHaveCount(4)
  await expect(options.getByLabel('虛構甲（姑姑）')).toBeChecked()
  await expect(card(page)).not.toContainText('0900-000-002')
  await options.getByLabel('0900-000-002').focus()
  await page.keyboard.press('Space')
  await expect(card(page)).toContainText('0900-000-002')
  await expect(summary).toHaveText('要放的聯絡人（已選 2／2 位）')
  await options.getByLabel('虛構甲（姑姑）').uncheck()
  await expect(card(page)).not.toContainText('虛構甲')
  for (const x of [summary, ...(await options.locator('label').all())]) expect((await x.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  expect((await download(page, '下載離線 HTML')).text).not.toContain('這張卡片要放什麼')
  await page.emulateMedia({ media: 'print' })
  await expect(options).toBeHidden()
})

test('填寫畫面照目前設定說明會不會印；同名的聯絡人分得出來 [手機]', async ({ page }) => {
  const d = withShelters()
  d.contacts = [
    { ...newContact(), name: '虛構甲', phone: '0900-000-001' },
    { ...newContact(), name: '虛構甲', phone: '0900-000-002' },
    { ...newContact(), name: '虛構乙' },
    { ...newContact(), name: '虛構乙' },
  ]
  d.outOfAreaContactId = null
  for (const [careInFull, careInCompact, sheltersInCompact, care, shelters] of [
    [true, false, false, '照護需求目前會印在完整版，不會印在精簡版。', '避難地點目前會印在完整版，不會印在精簡版。'],
    [false, true, true, '照護需求目前會印在精簡版，不會印在完整版。', '避難地點目前兩個版本都會印。'],
    [true, true, true, '照護需求目前兩個版本都會印。', '避難地點目前兩個版本都會印。'],
  ] as const) {
    await importData(page, serializeBackup({ ...d, careInFull, careInCompact, sheltersInCompact }))
    await go(page, 4)
    await expect(page.locator('.panel')).toContainText(care)
    await expect(page.locator('.panel')).not.toContainText('不會印在卡片上')
    await go(page, 3)
    await expect(page.locator('.panel')).toContainText(shelters)
  }
  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  await page.getByRole('radio', { name: '精簡版' }).check()
  const options = page.getByRole('group', { name: '這張卡片要放什麼' })
  await options.locator('summary').click()
  for (const x of ['虛構甲（0900-000-001）', '虛構甲（0900-000-002）', '虛構乙（聯絡人 3）', '虛構乙（聯絡人 4）']) await expect(options.getByLabel(x, { exact: true })).toHaveCount(1)
})

test('來源框：清單沒打開也列出已選場所的來源；沒有清單的縣市才多一個查詢連結', async ({ page }) => {
  const d = withAirRaid()
  d.airRaidPicked = d.airRaidPicked.map((x) => ({ ...x, dataset: 151681 }))
  await importData(page, serializeBackup(d))
  await go(page, 3)
  await expect(page.getByTestId('picked-air-raid')).toContainText('2022（較舊，請再確認）')
  const box = page.getByTestId('sources')
  await box.locator('summary').first().click()
  await expect(box.getByRole('link', { name: /^資料集編號 151681/ })).toHaveCount(1)
  await expect(box).toContainText('虛構縣警察局')
  await expect(box).toContainText('資料名稱：打開清單後會顯示')
  await expect(box.getByRole('link', { name: /^資料集編號 73242/ })).toHaveCount(1)
  await expect(box).not.toContainText('村里界線')
  await noRepeats(page)
  await expect(page.getByRole('link', { name: /到警政署網站查/ })).toHaveCount(0)
})

test('準備清單：選了新類別沒按移動，編輯完成或換步驟時仍會套用 [手機]', async ({ page }) => {
  await go(page, 5)
  const food = group(page, 'food')
  const care = group(page, 'care')
  await food.getByRole('button', { name: '新增自訂品項' }).click()
  await page.keyboard.type('虛構甲物')
  await food.getByRole('button', { name: '新增自訂品項' }).click()
  await page.keyboard.type('虛構乙物')
  // 只用鍵盤瀏覽選單，品項不會跳走
  await food.getByLabel('項目 1 的類別').focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(food.locator('.custom')).toHaveCount(2)
  await food.getByLabel('項目 1 的類別').selectOption('care')
  await food.getByRole('button', { name: '編輯完成' }).click()
  await expect(food.getByRole('button', { name: '編輯清單' })).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: '已把虛構甲物移到「依家人需求準備」' })).toHaveCount(1)
  await expect(care.locator('summary')).toContainText('已準備 0／1')
  await expect(food.locator('summary')).toContainText('已準備 0／4')

  await food.getByRole('button', { name: '編輯清單' }).click()
  await food.getByLabel('項目 1 的類別').selectOption('care')
  await go(page, 1)
  await go(page, 5)
  await expect(care.locator('summary')).toContainText('已準備 0／2')
  await expect(food.locator('summary')).toContainText('已準備 0／3')
})

test('官方資料的問題：逐筆標示查到的事實，說明可收合，卡片只印地區不一致 [手機]', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await openList(page, '高雄市', '林園區')
  const item = (name: string) => list(page).getByRole('listitem').filter({ hasText: name })
  await expect(item('汕尾國民小學').first()).toContainText('座標位置不在高雄市林園區內，所以沒有列入距離排序。前往前請核對地址。')
  await expect(item('汕尾國民小學').first()).not.toContainText('地址錯誤')
  await item('汕尾國民小學').first().getByRole('checkbox').check()
  await expect(page.getByTestId('picked-shelters')).toContainText('官方座標可能有誤')

  await page.getByLabel('縣市', { exact: true }).selectOption('基隆市')
  await page.getByLabel('鄉鎮市區').selectOption('中正區')
  await expect(item('台北世貿一館')).toContainText('官方清單列在基隆市，但地址寫的是臺北市，請向公所確認。')
  await expect(item('台北世貿一館')).not.toContainText('座標')
  await expect(item('台北世貿一館')).not.toContainText('基隆市中正區')
  await item('台北世貿一館').getByRole('checkbox').check()

  await page.getByLabel('縣市', { exact: true }).selectOption('臺東縣')
  await page.getByLabel('鄉鎮市區').selectOption('臺東市')
  await expect(item('空軍第737戰術戰鬥機聯隊')).toContainText('營區位置恕不敘明')
  await expect(item('空軍第737戰術戰鬥機聯隊')).not.toContainText('座標')

  const about = page.getByTestId('sources')
  await expect(about).toHaveCount(1)
  await expect(about.getByRole('link', { name: /^資料集編號 7438/ })).toBeHidden()
  await about.locator('summary').first().focus()
  await page.keyboard.press('Enter')
  await expect(about.getByRole('link', { name: /^資料集編號 7438/ })).toBeVisible()
  await noRepeats(page)
  await expect(about).toContainText(/資料名稱：避難收容處所點位檔來源機關：內政部消防署官方頁面：資料集編號 73242.*資料日期：不知道下載日期：\d{4}-\d{2}-\d{2}/)
  await expect(about).toContainText('村里界圖(TWD97經緯度)')
  await expect(about).toContainText('也未經官方認可')
  await expect(about).toContainText(/檢查日期：\d{4}-\d{2}-\d{2}。這份清單共 \d+ 筆/)
  await expect(about).toContainText('沒有被標示的，也不代表資料正確')
  expect((await about.locator('summary').first().boundingBox())!.height).toBeGreaterThanOrEqual(44)
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  // 清單收起後查不到座標問題，就不標示；草稿也不存
  await page.getByRole('button', { name: '收起官方清單' }).click()
  await expect(page.getByTestId('picked-shelters')).not.toContainText('官方座標可能有誤')
  await expect(page.getByTestId('picked-shelters')).toContainText('地址寫的是臺北市')
  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  await expect(card(page)).toContainText('地址寫的地區（和清單不同，請向公所確認）')
  await expect(card(page)).toContainText('汕尾國民小學')
  await expect(card(page)).not.toContainText('座標')
})

test('公開資料說明：防空清單只列目前縣市，可展開看全部；連結不帶來源網址 [手機]', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await go(page, 3)
  await page.getByTestId('air-raid-open').click()
  const box = page.getByTestId('sources')
  await expect(box).toHaveCount(1)
  await expect(box).not.toHaveAttribute('open')
  const summary = box.locator('summary').first()
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(box).toContainText('選了有清單的縣市，這裡會顯示該縣市的來源。')
  await air(page).getByLabel('縣市', { exact: true }).selectOption('臺北市')
  // 換縣市不會把說明收起來
  await expect(box.getByRole('link', { name: /^資料集編號 151681/ }).first()).toBeVisible()
  await expect(box.getByRole('link', { name: /^資料集編號 151751/ })).toBeHidden()
  await box.getByText('看其他縣市的來源（19 個）').click()
  await noRepeats(page)
  await expect(box.getByRole('link', { name: /^資料集編號 151751/ })).toBeVisible()
  await expect(box.getByText('高雄市111年防空疏散避難設施')).toBeVisible()
  for (const s of await box.locator('summary').all()) expect((await s.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const links = await box.getByRole('link').evaluateAll((all) => all.map((a) => [(a as HTMLAnchorElement).href, (a as HTMLAnchorElement).rel, a.getBoundingClientRect().height] as const))
  // 20 個縣市、村里界線、授權，加上這一步官方建議的來源與授權
  expect(links).toHaveLength(20 + 2 + GUIDANCE[2].sources.length + 1)
  for (const [href, rel, height] of links) {
    if (![...GUIDANCE[2].sources, MND_POLICY].some((x) => x.url === href)) expect(href).toMatch(/^https:\/\/data\.gov\.tw\/(dataset\/\d+|license)$/)
    expect(rel).toBe('noopener noreferrer')
    expect(height).toBeGreaterThanOrEqual(44)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await go(page, 5)
  await expect(box).toHaveCount(1)
  await expect(box.getByText('官方建議來自網頁，沒有資料集編號，也不知道資料日期。')).toBeHidden()
  await summary.click()
  await noRepeats(page)
  await expect(box.getByRole('link', { name: /緊急避難包/ })).toBeVisible()
  await expect(box).toContainText('政府資料開放授權條款第 1 版')
  await expect(box.getByRole('link', { name: /國防部網站的授權說明/ })).toHaveAttribute('href', 'https://prepare.mnd.gov.tw/policies')
})

test('防空清單：載入失敗可重試', async ({ page }, info) => {
  await go(page, 3)
  await page.route(AIR_LIST, (r) => r.abort())
  await air(page).getByRole('button', { name: /載入防空避難清單/ }).click()
  await expect(air(page).getByRole('alert')).toContainText('官方清單沒有載入成功')
  await page.unroute(AIR_LIST)
  await air(page).getByRole('button', { name: '再試一次' }).click()
  await expect(air(page).getByLabel('縣市', { exact: true })).toBeVisible()
  ;(info as any).bad.length = 0 // 刻意中斷下載，瀏覽器會自己記錄一則錯誤
})

/** 記錄定位被呼叫幾次；其餘交給瀏覽器 */
const countGeo = (p: Page) =>
  p.addInitScript(() => {
    const w = window as any
    w.geoCalls = 0
    for (const k of ['getCurrentPosition', 'watchPosition'] as const) {
      const real = Geolocation.prototype[k] as any
      Geolocation.prototype[k] = function (this: Geolocation, ...a: any[]) {
        w.geoCalls++
        return real.apply(this, a)
      } as any
    }
  })
const geoCalls = (p: Page) => p.evaluate(() => (window as any).geoCalls)
const meters = (texts: string[]) =>
  texts.map((x) => {
    const [, n, unit] = /直線約 ([\d.]+) (公尺|公里)/.exec(x)!
    return Number(n) * (unit === '公里' ? 1000 : 1)
  })

test('依位置排序：按了才定位，跨縣市由近到遠，座標不留在任何地方', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  // 新北與臺北交界附近的公開地點（永福橋一帶）
  await context.setGeolocation({ latitude: 25.01357, longitude: 121.52468, accuracy: 35 })
  await countGeo(page)
  await page.reload()
  for (const n of [1, 2, 3, 4, 3]) await go(page, n)
  await page.getByRole('button', { name: '打開官方清單' }).click()
  await air(page).getByRole('button', { name: /載入防空避難清單/ }).click()
  await expect(page.getByText('不一定是家裡；要找家附近的，請在家裡按。').first()).toBeVisible()
  expect(await geoCalls(page)).toBe(0)

  await page.getByRole('button', { name: '用我現在的位置排序' }).first().click()
  const near = page.getByTestId('air-raid-nearby').getByRole('listitem')
  await expect(near).toHaveCount(20)
  expect(await geoCalls(page)).toBe(1)
  await expect(page.getByText('定位誤差約 40 公尺').first()).toBeVisible()
  await expect(page.getByText('定位誤差很大')).toHaveCount(0)
  await expect(air(page).getByText(/不會出現在下面，不代表附近沒有：雲林縣、金門縣$/)).toBeVisible()
  await expect(air(page).getByText(/整份沒有座標，請用縣市查找：花蓮縣/).last()).toBeVisible()
  await expect(air(page).getByText(/官方沒有提供座標的有 \d+ 筆/)).toBeVisible()
  await expect(air(page).getByText(/官方座標可能有誤的有 \d+ 筆/)).toBeVisible()
  await expect(page.getByText(/官方不公開位置的有 1 筆/)).toBeVisible()
  await expect(page.getByText('不是步行距離，也不代表能走到、安全或有開放')).toBeVisible()
  // 兩份清單都打開、混合各縣市時：每筆看得出縣市、日期與較舊，機關與編號只在來源框
  await noRepeats(page)
  for (const x of await near.allInnerTexts()) expect(x).toMatch(/[縣市]、資料日期：.*\d{4}/)
  await expect(page.getByTestId('air-raid-nearby')).not.toContainText(/下載|資料集編號|來源機關/)
  for (let i = 0; i < 4; i++) await air(page).getByRole('button', { name: '再顯示 20 處' }).click()
  await expect(near).toHaveCount(100)
  const texts = await near.allInnerTexts()
  const d = meters(texts)
  expect(d).toEqual([...d].sort((a, b) => a - b))
  expect(new Set(texts.map((x) => /(臺北市|新北市)/.exec(x)?.[1]))).toEqual(new Set(['臺北市', '新北市']))

  const shelters = page.getByTestId('shelter-nearby').getByRole('listitem')
  await expect(shelters).toHaveCount(20)
  await page.getByLabel('災害類別').selectOption('震災')
  for (const x of await shelters.allInnerTexts()) expect(x).toMatch(/適用災害：.*震災/)
  await shelters.first().getByRole('checkbox').check()
  await near.first().getByRole('checkbox').check()

  // 保存草稿、備份、離線卡片都沒有座標或距離
  await page.getByRole('button', { name: '預覽、列印與下載', exact: true }).click()
  await go(page, 6)
  await page.getByLabel(/在此裝置保存草稿/).check()
  const saved = [await stored(page), (await download(page, '匯出備份檔')).text, (await download(page, '下載離線 HTML')).text, await card(page).innerText()]
  for (const x of saved) expect(x).not.toMatch(/25\.01|121\.52|2501357|12152468|直線約|accuracy|"lat"/)

  // 離開再回來要重新按；清除後回到縣市選單
  await go(page, 3)
  expect(await geoCalls(page)).toBe(1)
  await page.getByRole('button', { name: '打開官方清單' }).click()
  await page.getByRole('button', { name: '用我現在的位置排序' }).click()
  await page.getByRole('button', { name: '清除位置，回到縣市選單' }).click()
  await expect(page.getByLabel('縣市', { exact: true })).toBeVisible()
  await expect(page.getByTestId('shelter-nearby')).toHaveCount(0)
  await page.reload()
  await go(page, 3)
  expect(await geoCalls(page)).toBe(0)
})

test('依位置排序：誤差大、不在台灣、拒絕、不支援都有說明，縣市選單仍可用', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 25.05, longitude: 121.5, accuracy: 3000 })
  await go(page, 3)
  await page.getByRole('button', { name: '打開官方清單' }).click()
  const ask = page.getByRole('button', { name: '用我現在的位置排序' })
  await ask.click()
  await expect(page.getByText(/定位誤差約 3\.0 公里/)).toBeVisible()
  await expect(page.getByText(/定位誤差很大/)).toBeVisible()
  await page.getByRole('button', { name: '清除位置，回到縣市選單' }).click()

  await context.setGeolocation({ latitude: 35.68, longitude: 139.76 })
  await ask.click()
  await expect(page.getByText('取得的位置不在台灣範圍內')).toBeVisible()
  await context.clearPermissions()
  await ask.click()
  await expect(page.getByText('沒有取得定位權限')).toBeVisible()
  await page.evaluate(() => Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true }))
  await ask.click()
  await expect(page.getByText('不支援定位')).toBeVisible()
  await expect(ask).toBeFocused()
  await page.getByLabel('縣市', { exact: true }).selectOption('連江縣')
  await page.getByLabel('鄉鎮市區').selectOption('南竿鄉')
  await expect(list(page).getByRole('listitem').first()).toBeVisible()
})

for (const width of [320, 375, 1280]) {
  test(`防空清單與距離排序在 ${width}px 不溢出、按鈕夠大 [手機]`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 800 })
    await context.grantPermissions(['geolocation'])
    await context.setGeolocation({ latitude: 25.05, longitude: 121.5, accuracy: 3000 })
    await openAirRaid(page, '臺北市', '大安區')
    const check = async () =>
      expect(
        await page.evaluate(() => ({
          wide: document.documentElement.scrollWidth > innerWidth,
          small: [...document.querySelectorAll<HTMLElement>('section.row button, section.row select, section.row label.check, section.row .link-button')].filter((e) => e.offsetHeight < 44).map((e) => e.innerText),
        })),
      ).toEqual({ wide: false, small: [] })
    await airList(page).first().getByRole('checkbox').check()
    await check()
    await air(page).getByRole('button', { name: '用我現在的位置排序' }).click()
    await expect(page.getByTestId('air-raid-nearby')).toBeVisible()
    await check()
  })
}

test('防空避難處所：連到警政署、最多 3 處、標明不是官方確認', async ({ page }) => {
  await go(page, 3)
  const link = page.getByRole('link', { name: /^查防空避難處所（空襲用）/ })
  await expect(link).toHaveAttribute('href', 'https://adr.npa.gov.tw/')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  const add = page.getByRole('button', { name: '新增防空避難處所' })
  for (let i = 1; i <= 3; i++) {
    await add.click()
    await expect(row(page, `防空避難處所 ${i}`).getByLabel('名稱')).toBeFocused()
    await page.keyboard.type(`虛構地下室${i}`)
  }
  await expect(add).toHaveAttribute('aria-disabled', 'true')
  await row(page, '防空避難處所 1').getByLabel('地址').fill(EVIL)
  const section = card(page).locator('section', { hasText: '防空避難處所（空襲用，家人自填）' })
  await expect(section).toContainText('虛構地下室3')
  await expect(section).toContainText(EVIL)
  await expect(section).toContainText('不是官方確認的資料')
  await expect(section).not.toContainText('消防署')
  await page.getByRole('button', { name: '刪除防空避難處所 2' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '刪除' }).click()
  await expect(section).not.toContainText('虛構地下室2')
  await expect(section).toContainText('虛構地下室3')
})

test('舊版備份與舊版草稿都能讀入；匯入的場所不在官方清單時會提醒', async ({ page }) => {
  const v1 = await readFile('tests/fixtures/backup-v1.json', 'utf8')
  await importData(page, v1)
  await expect(card(page)).toContainText('虛構公園東門')
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, v1])
  await page.reload()
  await expect(row(page, '成員 1').getByLabel('姓名或暱稱')).toHaveValue('虛構小安')
  await expect(page.getByTestId('save-line')).toContainText('草稿保存在此裝置')
  await go(page, 3)
  await page.getByRole('button', { name: '新增防空避難處所' }).click()
  await page.keyboard.type('虛構地下室')
  await page.reload()
  await go(page, 3)
  await expect(row(page, '防空避難處所 1').getByLabel('名稱')).toHaveValue('虛構地下室')

  await importData(page, serializeBackup(withShelters()))
  await go(page, 3)
  await expect(page.getByText(/和目前的官方清單不一致/)).toHaveCount(0)
  await page.getByRole('button', { name: '打開官方清單' }).click()
  await expect(page.getByText(/和目前的官方清單不一致/)).toHaveCount(2)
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
        if (tab === '3') {
          // 全國筆數最多的一區，加上最長的英文地址
          await page.getByRole('button', { name: '打開官方清單' }).click()
          await page.getByLabel('縣市', { exact: true }).selectOption('臺東縣')
          await page.getByLabel('鄉鎮市區').selectOption('成功鎮')
          await expect(list(page)).toBeVisible()
        }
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
  test(`${name}：每一步都已翻譯、不溢出，自己填的內容不變 [手機] [語言]`, async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await page.getByLabel('姓名或暱稱').fill('虛構小安')
    await page.getByLabel(/語言/).selectOption(code)
    await expect(page.locator('html')).toHaveAttribute('lang', tag)
    await page.locator('.text-size button').last().click()
    const check = async (where: string) => {
      const r = await page.evaluate(() => {
        document.querySelectorAll('details').forEach((d) => (d.open = true))
        // 語言選單本身保留「語言」「中文」；標示牌的「防空避難」與使用者填的內容也允許
        const official = [...document.querySelectorAll<HTMLElement>('[lang="zh-Hant-TW"]:not(option)')].map((e) => e.innerText).filter(Boolean)
        const chosen = [...document.querySelectorAll<HTMLElement>('option[lang="zh-Hant-TW"]')].map((e) => e.textContent!)
        let text = [...document.querySelectorAll('.app > *')].map((e) => (e as HTMLElement).innerText).join('\n')
        for (const o of [...official, ...chosen].sort((a, b) => b.length - a.length)) text = text.replaceAll(o, '')
        const labels = [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join('\n').replaceAll('五峰活動中心', '').replaceAll('一般建築', '')
        return {
          cjk: (text + labels + document.title).replace(/語言|中文|「防空避難」|虛構小安|｜|＋/g, '').match(/.{0,12}[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef].{0,12}/g),
          fits: document.documentElement.scrollWidth <= innerWidth,
        }
      })
      expect(r, where).toEqual({ cjk: null, fits: true })
    }
    for (let i = 1; i <= 6; i++) {
      await check(`step ${i}`)
      if (i === 5) {
        await page.locator('.panel .inline button').first().click()
        await group(page, 'food').getByRole('button').first().click()
        await group(page, 'food').getByRole('button').last().click()
        await group(page, 'food').locator('.custom select').selectOption('care')
        await check('checklist editing')
        await group(page, 'food').getByRole('button', { expanded: true }).click()
        await group(page, 'food').getByRole('button', { expanded: false }).nth(1).click()
        await expect(group(page, 'food').locator('h3')).toBeVisible()
        await check('checklist adding')
      }
      if (i === 3) {
        // 打開清單後，只有標明 lang 的官方原文可以是中文
        await page.locator('section.row [data-add]').first().click()
        const selects = page.locator('.shelter-filters select')
        await selects.nth(0).selectOption('高雄市')
        await selects.nth(1).selectOption('林園區')
        await check('point issue')
        await selects.nth(0).selectOption('基隆市')
        await selects.nth(1).selectOption('中正區')
        await check('area issue')
        await selects.nth(0).selectOption('新竹縣')
        await selects.nth(1).selectOption('-')
        await list(page).getByRole('checkbox').first().check()
        await page.locator('section.row [data-add]').last().click()
        await check('step 3 list')
        // 防空避難清單，以及兩份清單的距離排序
        await page.getByTestId('air-raid-open').click()
        await expect(page.locator('.shelter-filters')).toHaveCount(2)
        const air = page.locator('.shelter-filters').last().locator('select')
        await air.nth(0).selectOption('雲林縣')
        await check('no list')
        await air.nth(0).selectOption('高雄市')
        await air.nth(1).selectOption('三民區')
        await page.getByTestId('air-raid-list').getByRole('checkbox').first().check()
        await check('air raid list')
        await context.grantPermissions(['geolocation'])
        await context.setGeolocation({ latitude: 22.63, longitude: 120.3, accuracy: 5000 })
        await page.getByTestId('locate').first().click()
        await expect(page.getByTestId('air-raid-nearby').getByRole('checkbox')).toHaveCount(20)
        await check('nearby')
        await page.getByTestId('locate').first().click()
        await context.clearPermissions()
        await page.getByTestId('locate').first().click()
        await expect(page.getByTestId('locate-error').first()).toBeVisible()
        await check('denied')
      }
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

test('語言和文字大小在同一行；最右邊是意見表單', async ({ page }) => {
  for (const [width, query, group, largest] of [
    [375, '?lang=en', 'Text size', 'Extra large'],
    [1280, '', '文字大小', '特大'],
    [768, '', '文字大小', '特大'],
    [375, '', '文字大小', '特大'],
  ] as const) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(`/${query}`)
    const lang = (await page.getByRole('combobox', { name: '語言 Language' }).boundingBox())!
    const sizes = page.getByRole('group', { name: group }).getByRole('button')
    await expect(sizes).toHaveCount(3)
    await expect(sizes.last()).toHaveAccessibleName(largest)
    const row = (await page.locator('.title-row').boundingBox())!
    const last = (await sizes.last().boundingBox())!
    const feedback = (await page.locator('.feedback').boundingBox())!
    expect(Math.abs(feedback.x + feedback.width - (row.x + row.width))).toBeLessThan(2)
    if (width === 1280) {
      const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!
      expect(lang.x).toBeGreaterThan(title.x + title.width)
      const gap = feedback.x - (last.x + last.width)
      expect(gap).toBeGreaterThan(0)
      expect(gap).toBeLessThan(40)
      expect(Math.abs(title.y + title.height / 2 - (lang.y + lang.height / 2))).toBeLessThan(12)
    }
    for (const b of await sizes.all()) {
      const box = (await b.boundingBox())!
      expect(Math.abs(box.y + box.height / 2 - (lang.y + lang.height / 2)), `${width}px`).toBeLessThan(4)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
  }
})

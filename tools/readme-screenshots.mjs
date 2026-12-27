/**
 * 重拍 README 的截圖（docs/images/）。先 npm run build，再執行：node tools/readme-screenshots.mjs
 * 填寫內容全部是虛構的；避難處所畫面是公開的官方資料，定位固定在臺北車站。
 */
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const OUT = 'docs/images'
/** [成員, 聯絡人, 關係, 集合地點, 備用地點, 約定] */
const SAMPLES = {
  zh: ['小安（範例）', '王阿姨（範例）', '阿姨', '範例公園東門', '範例圖書館', '先傳訊息給王阿姨，再到集合地點等。'],
  en: ['Sam (sample)', 'Aunt Wang (sample)', 'Aunt', 'Sample Park, east gate', 'Sample Library', 'Message Aunt Wang first, then wait at the meeting place.'],
  id: ['Sari (contoh)', 'Bibi Wang (contoh)', 'Bibi', 'Taman Contoh, gerbang timur', 'Perpustakaan Contoh', 'Kirim pesan ke Bibi Wang dulu, lalu tunggu di titik kumpul.'],
  vi: ['An (ví dụ)', 'Cô Vương (ví dụ)', 'Cô', 'Công viên Ví Dụ, cổng đông', 'Thư viện Ví Dụ', 'Nhắn cho cô Vương trước, rồi chờ ở điểm hẹn.'],
  th: ['อัน (ตัวอย่าง)', 'น้าหวัง (ตัวอย่าง)', 'น้า', 'สวนตัวอย่าง ประตูตะวันออก', 'ห้องสมุดตัวอย่าง', 'ส่งข้อความหาน้าหวังก่อน แล้วรอที่จุดนัดพบ'],
  fil: ['Ana (halimbawa)', 'Tita Wang (halimbawa)', 'Tita', 'Halimbawang Park, silangang gate', 'Halimbawang Aklatan', 'Mag-message muna kay Tita Wang, saka maghintay sa tagpuan.'],
}
/** 官方建議品項的代碼，文字會跟著語言走 */
const CHECKLIST = [
  ['bag-water', 'food', true], ['bag-food', 'food', true], ['bag-snack', 'food', false], ['home-water', 'food', false],
  ['bag-prescription', 'medicine', true], ['bag-torch', 'power', true], ['bag-power-bank', 'power', false],
]
const draft = ([name, contact, relation, place, backup, plan]) => ({
  app: 'family-emergency-card', schemaVersion: 4, exportedAt: '2026-12-27T00:00:00.000Z',
  data: {
    title: '我們家的應變卡', confirmedOn: '2026-12-27',
    members: [{ id: 'm1', name, role: 'daughter', roleOther: '' }],
    contacts: [{ id: 'c1', name: contact, relation, phone: '0900-000-000', note: '', inCompact: true }],
    outOfAreaContactId: 'c1',
    primaryPlace: { name: place, detail: '' }, backupPlace: { name: backup, detail: '' }, lostContactPlan: plan,
    shelters: [], airRaidPicked: [], airRaidShelters: [], sheltersInCompact: false, care: [],
    checklist: CHECKLIST.map(([key, category, checked], i) => ({ id: `k${i}`, key, text: '', category, checked })),
    careInFull: false, careInCompact: false,
  },
})

const server = await preview({ preview: { port: 4190, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  await mkdir(OUT, { recursive: true })
  await Promise.all(Object.entries(SAMPLES).map(async ([lang, sample]) => {
    const open = async (width, height) => {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1, locale: 'zh-TW', geolocation: { latitude: 25.0478, longitude: 121.517, accuracy: 20 }, permissions: ['geolocation'] })
      await context.addInitScript((d) => localStorage.setItem('family-emergency-card:draft', d), JSON.stringify(draft(sample)))
      const page = await context.newPage()
      await page.goto('http://localhost:4190/')
      // 先以中文載入再切換，預設標題與清單才會跟著翻譯
      await page.locator('#language').selectOption(lang)
      return page
    }
    const shot = (page, name) => page.screenshot({ path: `${OUT}/${lang}-${name}.png` })

    const wide = await open(1200, 760)
    await shot(wide, 'fill')
    await wide.locator('.top-bar button').last().click()
    await wide.getByTestId('card').waitFor()
    await wide.waitForTimeout(400)
    await shot(wide, 'preview')

    const list5 = await open(1200, 900)
    await list5.locator('.timeline-now button').click({ timeout: 1500 }).catch(() => {})
    await list5.getByRole('button', { name: /^5\. / }).click()
    const food = list5.locator('[data-category="food"]')
    if (!(await food.evaluate((e) => e.open))) await food.locator('summary').click()
    await food.evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 160))
    await list5.waitForTimeout(200)
    await shot(list5, 'checklist')

    const phone = await open(390, 780)
    await phone.locator('.timeline-now button').click()
    await phone.getByRole('button', { name: /^3\. / }).click()
    await phone.getByTestId('air-raid-open').click()
    await phone.getByTestId('locate').first().click()
    const list = phone.getByTestId('air-raid-nearby')
    await list.locator('input').first().check()
    await list.evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 130))
    await phone.waitForTimeout(200)
    await shot(phone, 'shelters')
  }))
} finally {
  await browser.close()
  await server.close()
}

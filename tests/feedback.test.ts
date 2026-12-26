import { expect, it } from 'vitest'
import { FEEDBACK_URL } from '../src/feedback'

it('回饋連結只能是空白或 Google 表單的填答連結，不能誤放編輯連結', () => {
  expect(FEEDBACK_URL).toMatch(/^$|^https:\/\/(forms\.gle\/\w+|docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform)$/)
})

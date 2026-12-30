import { test, expect } from '@playwright/test'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'

test('single-use browser invitation authenticates real frames and refuses a replay', async ({
  page,
  browser,
}) => {
  const phone = await browser.newPage()
  const third = await browser.newPage()
  for (const tab of [page, phone, third]) {
    tab.on('pageerror', (error) => console.log('Runtime error', error.name, error.message.slice(0, 60)))
  }
  await page.goto('/')
  await expect(page.locator('.qr')).toBeVisible()
  const image = PNG.sync.read(await page.locator('.qr').screenshot())
  const link = jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data
  expect(Boolean(link?.includes('/camera/#'))).toBeTruthy()
  await phone.goto(link)
  await expect(phone.getByText('Start camera')).toBeVisible()
  await phone.getByText('Start camera').click()
  await expect(page.getByText('Phone connected')).toBeVisible()
  await expect
    .poll(() => page.locator('.monitor video').evaluate((v) => v.videoWidth > 0 && v.currentTime > 0.4))
    .toBe(true)
  await third.goto(link)
  await third.getByText('Start camera').click()
  await expect(third.getByRole('alert')).toBeVisible()
  await expect(page.getByText('Phone connected')).toBeVisible()
  await page.getByText('Disconnect', { exact: true }).click()
  await expect(phone.getByText('Back to pairing')).toBeVisible()
  await phone.close()
  await third.close()
})

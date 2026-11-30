import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
const browser = await chromium.launch({ channel: 'chrome' })
await fs.mkdir('screenshots', { recursive: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
await page.goto('http://127.0.0.1:5187/'); await page.evaluate(() => document.fonts.ready)
for (const name of ['experience', 'toolkit', 'offline', 'studio', 'download', 'questions']) {
  await page.locator(`#${name}`).scrollIntoViewIfNeeded(); await page.waitForTimeout(650)
  await page.locator(`#${name}`).screenshot({ path: `screenshots/${name}.png` })
}
await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(650)
await page.screenshot({ path: 'screenshots/desktop.png' })
await page.getByRole('button', { name: 'Switch to light theme' }).click(); await page.screenshot({ path: 'screenshots/desktop-light.png' })
await page.setViewportSize({ width: 375, height: 812 }); await page.getByRole('button', { name: 'Switch to dark theme' }).click()
console.log(JSON.stringify(await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, overflow: [...document.querySelectorAll('body *')].map(e => ({ tag: e.tagName, cls: e.className?.toString(), x: e.getBoundingClientRect().x, right: e.getBoundingClientRect().right })).filter(e => e.right > innerWidth + 1 || e.x < -1).slice(0, 30) })), null, 2))
await page.screenshot({ path: 'screenshots/mobile.png' }); await page.locator('#experience').screenshot({ path: 'screenshots/mobile-experience.png' })
await browser.close()

import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test.use({ reducedMotion: 'reduce' })
for (const width of [375, 1440]) {
  test('accessible names, contrast and structure at ' + width + 'px', async ({ page }) => {
    test.setTimeout(110000)
    await page.setViewportSize({ width, height: width === 375 ? 667 : 900 })
    await page.goto('/')
    await expect(page.locator('h1')).toHaveText('Overview', { timeout: 25000 })
    const scan = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      for (const v of violations) {
        const examples = [...new Set(v.nodes.map((n) => String(n.target) + ' ' + n.failureSummary))].slice(
          0,
          3,
        )
        expect.soft(examples, name + ' · ' + v.id + ' (' + v.nodes.length + ')').toEqual([])
      }
    }
    await scan('Overview')
    if (width < 970) await page.getByRole('button', { name: 'Open navigation' }).click()
    await page
      .getByRole('navigation', { name: 'Studio' })
      .getByRole('button', { name: 'Decision brief', exact: true })
      .click()
    await expect(page.locator('h1')).toHaveText('Decision brief')
    await scan('Decision brief')
    await page.getByRole('button', { name: 'Review finding' }).click()
    await scan('Finding')
    await page.keyboard.press('Escape')
    for (const name of ['Competitors', 'Customer evidence', 'Decisions', 'Sources', 'Settings', 'Pricing']) {
      if (width < 970) await page.getByRole('button', { name: 'Open navigation' }).click()
      await page.getByRole('navigation', { name: 'Studio' }).getByRole('button', { name }).click()
      await expect(page.locator('h1')).toHaveText(name)
      await scan(name)
      if (name === 'Customer evidence') {
        await page.getByRole('button', { name: 'Add evidence' }).first().click()
        await scan('Add evidence')
        await page.keyboard.press('Escape')
      }
    }
  })
}

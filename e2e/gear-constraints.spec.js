import { expect, test } from '@playwright/test';

test('resistance search and blacklist work across Search and Settings', async({ page }, testInfo) => {
    await page.goto('./');
    await page.getByLabel('Dragon minimum').fill('20');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const row = page.getByRole('row', { name: 'View armor set Unnamed Set' }).first();
    await expect(row).toBeVisible({ timeout: 30000 });
    await row.click();
    await expect(page.getByText('Resistances:', { exact: true })).toBeVisible();
    const piece = page.getByRole('button', { name: /^Blacklist / }).first();
    const name = (await piece.getAttribute('aria-label')).replace('Blacklist ', '');
    await piece.click();
    await expect(page.getByRole('region', { name: 'Gear blacklist' }).getByText('1 excluded')).toBeVisible();
    await page.getByRole('tab', { name: 'Settings', exact: true }).click();
    const blacklist = page.getByRole('region', { name: 'Gear blacklist' });
    await expect(blacklist.getByText('1 excluded')).toBeVisible();
    await blacklist.locator('.MuiChip-deleteIcon').click();
    await expect(blacklist.getByText('0 excluded')).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('blacklistedArmor')))).not.toContain(name);
    await page.reload();
    await page.getByRole('tab', { name: 'Search', exact: true }).click();
    await expect(page.getByLabel('Dragon minimum')).toHaveValue('20');
    for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.screenshot({ path: testInfo.outputPath(`constraints-${width}.png`), fullPage: true });
    }
});

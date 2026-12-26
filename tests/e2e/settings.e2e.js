const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { makeBoard, makeItem, withApp } = require('./launcher');

const boards = () => [
  makeBoard('a', 'Alpha', [makeItem('1', 'one'), makeItem('2', 'two', true), makeItem('3', 'three')])
];
const openSettings = (page) => page.locator('.menu-actions-row .action-icon').last().click();
const option = (page, text) => page.locator('.ivu-checkbox-wrapper', { hasText: text });

test('changes the theme and keeps it', async () => {
  await withApp({ boards: boards() }, async ({ page, read }) => {
    const body = page.locator('body');
    const button = (name) => page.locator('.theme-button', { hasText: name });
    await openSettings(page);
    await expect(button('System')).toHaveAttribute('aria-pressed', 'true');

    await button('Dark').click();
    await expect(body).toHaveClass(/dark-theme/);
    await expect.poll(() => read().appSettings.theme).toBe('dark');
    await page.emulateMedia({ colorScheme: 'dark' });
    await button('Light').click();
    await expect(body).not.toHaveClass(/dark-theme/);
    await expect.poll(() => read().appSettings.theme).toBe('light');
  });
});

test('follows the theme of the desktop', async () => {
  await withApp({ boards: boards() }, async ({ page }) => {
    const body = page.locator('body');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(body).toHaveClass(/dark-theme/);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(body).not.toHaveClass(/dark-theme/);
  });
});

test('keeps the dark mode chosen in an older version', async () => {
  await withApp({ boards: boards(), settings: { darkTheme: true } }, async ({ page }) => {
    await expect(page.locator('body')).toHaveClass(/dark-theme/);
  });
});

test('shows no cloud button and no updates section', async () => {
  await withApp({ boards: boards() }, async ({ page }) => {
    await expect(page.locator('.menu-actions-row .action-icon')).toHaveCount(2);
    await openSettings(page);
    await expect(page.locator('.theme-button')).toHaveCount(3);
    await expect(page.getByText('Updates', { exact: true })).toHaveCount(0);
  });
});

test('hides the creation dates', async () => {
  await withApp({ boards: boards() }, async ({ page, read }) => {
    await expect(page.locator('.board-item-calendar')).toHaveCount(3);
    await openSettings(page);
    await option(page, 'Show creation date').click();
    await expect(page.locator('.board-item-calendar')).toHaveCount(0);
    await expect.poll(() => read().appSettings.itemCreationDate).toBe(false);
  });
});

test('exports a backup and imports it', async () => {
  await withApp({ boards: boards() }, async (app) => {
    const { page, folder, read } = app;
    const backup = path.join(folder, 'backup.json');
    await app.answerDialogs({ save: backup, open: backup });
    await openSettings(page);
    await page.getByText('Create backup').click();
    await expect(page.getByText('File saved successfully')).toBeVisible();
    expect(JSON.parse(fs.readFileSync(backup, 'utf-8')).boards).toEqual(read().boards);

    await page.getByText('Import backup').click();
    await expect(page.getByText('File imported successfully')).toBeVisible();
    await expect(page.locator('.board-row')).toHaveText([/Alpha/, /Alpha/]);
    const contents = ({ items }) => items.map(({ text, isDone, created }) => ({ text, isDone, created }));
    expect(contents(read().boards[1])).toEqual(contents(read().boards[0]));
  });
});

test('refuses to import a file that is not a backup', async () => {
  await withApp({ boards: boards() }, async (app) => {
    const wrong = path.join(app.folder, 'wrong.json');
    fs.writeFileSync(wrong, 'not json');
    const before = fs.readFileSync(app.file, 'utf-8');
    await app.answerDialogs({ open: wrong });
    await openSettings(app.page);
    await app.page.getByText('Import backup').click();
    await expect(app.page.locator('.ivu-message-error')).toContainText('JSON');
    expect(fs.readFileSync(app.file, 'utf-8')).toBe(before);
  });
});

test('hides done items and shows the progress', async () => {
  await withApp({ boards: boards() }, async ({ page, read }) => {
    await option(page, 'Show done').click();
    await expect(page.locator('.item-text')).toHaveText(['one', 'three']);
    await option(page, 'Show progress').click();
    await expect(page.locator('.board-row .progress')).toHaveText('33%');
    await page.locator('.item[data-id="1"] input[type=checkbox]').click();
    await expect(page.locator('.board-row .progress')).toHaveText('67%');
    await expect(page.locator('.item-text')).toHaveText(['three']);
    await expect.poll(() => read().boards[0]).toMatchObject({ showDone: false, showProgress: true });
  });
});

test('adds new items at the top once asked to', async () => {
  await withApp({ boards: boards() }, async ({ page, read, itemTexts }) => {
    await page.locator('.input-switch .ivu-switch').click();
    await expect.poll(() => read().boards[0].prependNewItem).toBe(true);
    await page.locator('#newItem-a').fill('zero');
    await page.keyboard.press('Enter');
    await expect.poll(() => itemTexts('a')).toEqual(['zero', 'one', 'two', 'three']);
  });
});

test('filters the items and clears the filter', async () => {
  await withApp({ boards: boards() }, async ({ page }) => {
    await page.locator('.findItem').fill('T');
    await expect(page.locator('.item-text')).toHaveText(['two', 'three']);
    await page.locator('.clear-btn').click();
    await expect(page.locator('.item-text')).toHaveText(['one', 'two', 'three']);
    await expect(page.locator('.findItem')).toBeFocused();
  });
});

test('moves an item to the bottom from its menu', async () => {
  await withApp({ boards: boards() }, async ({ page, itemTexts }) => {
    await page.locator('.item[data-id="1"]').hover();
    await page.locator('.item[data-id="1"] .icon-more').hover();
    await page.locator('.ivu-dropdown-item:visible', { hasText: 'Move to bottom' }).click();
    await expect.poll(() => itemTexts('a')).toEqual(['two', 'three', 'one']);
    await expect(page.locator('.item-text')).toHaveText(['two', 'three', 'one']);
  });
});

test('opens links outside the app', async () => {
  const linked = [makeBoard('a', 'Alpha', [makeItem('1', 'see https://example.com/page and [docs](https://example.org/)')])];
  await withApp({ boards: linked }, async ({ page, openedLinks }) => {
    await page.locator('.item-text .link').click();
    await page.locator('.item-text a').click();
    await expect.poll(openedLinks).toEqual(['https://example.com/page', 'https://example.org/']);
    expect(page.url()).toContain('/board/a');
  });
});

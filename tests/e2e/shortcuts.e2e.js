const { test, expect } = require('@playwright/test');
const { makeBoard, makeItem, withApp } = require('./launcher');

const boards = () => [
  makeBoard('a', 'Alpha', [makeItem('1', 'one')]),
  makeBoard('b', 'Beta', [makeItem('2', 'two')])
];
const newItem = (page) => page.locator('#newItem-a');

test('moves the focus with the keyboard', async () => {
  await withApp({ boards: boards() }, async ({ page }) => {
    await page.keyboard.press('Control+f');
    await expect(page.locator('.findItem')).toBeFocused();
    await page.keyboard.press('Control+n');
    await expect(newItem(page)).toBeFocused();
    await expect(newItem(page)).toHaveValue('');
    await page.keyboard.press('Control+Shift+N');
    await expect(page.locator('#newBoardNameInput:visible')).toBeVisible();
  });
});

test('switches boards with the keyboard and stops at the ends', async () => {
  await withApp({ boards: boards() }, async ({ page, read }) => {
    const active = page.locator('.router-link-active');
    await page.keyboard.press('Control+Shift+{');
    await expect(active).toHaveText(/Alpha/);
    await page.keyboard.press('Control+Shift+}');
    await expect(active).toHaveText(/Beta/);
    await expect(page.locator('.item-text')).toHaveText(['two']);
    await expect.poll(() => read().activeBoard).toBe('b');
    await page.keyboard.press('Control+Shift+}');
    await expect(active).toHaveText(/Beta/);
  });
});

test('accepts and cancels an edit with the keyboard', async () => {
  await withApp({ boards: boards() }, async ({ page, itemTexts }) => {
    const text = page.locator('.item-text');
    const draft = page.locator('.draftText');
    await text.dblclick();
    await draft.fill('dropped');
    await page.keyboard.press('Escape');
    await expect(draft).toHaveCount(0);
    await expect(text).toHaveText('one');
    await text.dblclick();
    await expect(draft).toHaveValue('one');
    await draft.fill('kept');
    await page.keyboard.press('Control+Enter');
    await expect(draft).toHaveCount(0);
    await expect.poll(() => itemTexts('a')).toEqual(['kept']);
  });
});

test('a changed shortcut works at once and the old one stops', async () => {
  await withApp({ boards: boards() }, async ({ page, read }) => {
    await page.keyboard.press('Control+k');
    const row = page.locator('.keymap tr', { hasText: 'Add New Item' });
    await row.click();
    await expect(row).toContainText('Recording');
    await page.keyboard.press('Control+j');
    await expect(row).toContainText(/ctrl.*j/is);
    await expect.poll(() => read().appSettings.keyBindings.newItemFocus.win).toEqual(['ctrl', 'j']);
    await page.keyboard.press('Escape');
    await expect(page.locator('.keymap:visible')).toHaveCount(0);

    await page.locator('.findItem').focus();
    await page.keyboard.press('Control+n');
    await expect(page.locator('.findItem')).toBeFocused();
    await page.keyboard.press('Control+j');
    await expect(newItem(page)).toBeFocused();
  });
});

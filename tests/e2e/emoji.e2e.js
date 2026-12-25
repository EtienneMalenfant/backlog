const { test, expect } = require('@playwright/test');
const { makeBoard, makeItem, withApp } = require('./launcher');

const boards = () => [makeBoard('a', 'Alpha', [makeItem('1', 'one')])];
const picker = (page) => page.locator('.emoji-container');
const search = (page) => picker(page).locator('input');

test('inserts an emoji at the caret of the new item and remembers it', async () => {
  await withApp({ boards: boards() }, async ({ page }) => {
    const input = page.locator('#newItem-a');
    await input.click();
    await page.keyboard.type('ab');
    await page.keyboard.press('ArrowLeft');
    await page.locator('.new-item-input .emoji-btn button').click();
    await expect(search(page)).toBeFocused();
    await expect(picker(page).locator('.emoji-icon.fav')).toHaveCount(0);

    await page.keyboard.type('heart_eyes');
    await expect(picker(page).locator('.emoji-icon').first()).toHaveText('😍');
    await page.keyboard.press('Enter');
    await expect(input).toHaveValue('a😍b');
    await expect(picker(page)).toHaveCount(0);
    await expect(input).toBeFocused();

    await page.keyboard.press('Control+e');
    await expect(picker(page).locator('.emoji-icon.fav')).toHaveText(['😍']);
    await expect(search(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(picker(page)).toHaveCount(0);
  });
});

test('moves in the emoji list with the arrow keys', async () => {
  await withApp({ boards: boards() }, async ({ page }) => {
    await page.locator('.new-item-input .emoji-btn button').click();
    const active = picker(page).locator('.emoji-icon.active');
    await expect(active).toHaveAttribute('data-name', 'smile');
    await page.keyboard.press('ArrowRight');
    await expect(active).toHaveAttribute('data-name', 'smiley');
    await page.keyboard.press('ArrowLeft');
    await expect(active).toHaveAttribute('data-name', 'smile');
    for (let i = 0; i < 30; i += 1) await page.keyboard.press('ArrowDown');
    // the list follows the active emoji
    await expect(active).toBeInViewport();
  });
});

test('inserts an emoji in an item being edited', async () => {
  await withApp({ boards: boards() }, async ({ page, itemTexts }) => {
    await page.locator('.item[data-id="1"] .item-text').dblclick();
    await page.locator('.item .emoji-btn button').click();
    await page.keyboard.type('heart_eyes');
    await picker(page).locator('.emoji-icon').first().click();
    await expect(page.locator('.draftText')).toHaveValue('one😍');
    await page.locator('.draftText').press('Enter');
    await expect.poll(() => itemTexts('a')).toEqual(['one😍']);
  });
});

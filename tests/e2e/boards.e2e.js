const { test, expect } = require('@playwright/test');
const { makeBoard, makeItem, withApp } = require('./launcher');

test('creates a board and switches between boards', async () => {
  const boards = [
    makeBoard('a', 'Alpha', [makeItem('1', 'one'), makeItem('2', 'two'), makeItem('3', 'three')]),
    makeBoard('b', 'Beta', [makeItem('4', 'four')])
  ];
  await withApp({ boards }, async ({ page, read }) => {
    const rows = page.locator('.board-row');
    const items = page.locator('.item-text');

    await page.locator('.menu-title-row .add-icon').first().click();
    // the rename and duplicate dialogs use the same ids
    await page.locator('#newBoardNameInput:visible').fill('Gamma');
    await page.locator('#saveNewBoardBtn:visible').click();
    await expect(rows).toHaveText(['Alpha', 'Beta', 'Gamma'].map((label) => new RegExp(label)));
    await expect(items).toHaveCount(0);
    await expect.poll(() => read().boards.map((board) => board.label)).toEqual(['Alpha', 'Beta', 'Gamma']);
    const { id } = read().boards[2];
    await expect(page.locator(`#newItem-${id}`)).toBeVisible();
    await expect.poll(() => read().activeBoard).toBe(id);

    await page.locator('.board-row[data-id="a"]').click();
    await expect(items).toHaveText(['one', 'two', 'three']);
    await expect(page.locator('#newItem-a')).toBeFocused();
    await expect.poll(() => read().activeBoard).toBe('a');

    await page.locator('.board-row[data-id="b"]').click();
    await expect(items).toHaveText(['four']);
    await expect.poll(() => read().activeBoard).toBe('b');
  });
});

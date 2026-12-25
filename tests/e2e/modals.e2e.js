const { test, expect } = require('@playwright/test');
const { makeBoard, makeItem, withApp } = require('./launcher');

const boards = () => [
  makeBoard('a', 'Alpha', [makeItem('1', 'one'), makeItem('2', 'two', true)]),
  makeBoard('b', 'Beta', [makeItem('3', 'three')])
];
const row = (page, id) => page.locator(`.board-row[data-id="${id}"]`);
const nameInput = (page) => page.locator('#newBoardNameInput:visible');
const labels = (app) => app.read().boards.map((board) => board.label);

async function boardMenu(page, id, name) {
  await row(page, id).hover();
  await row(page, id).locator('.icon-more').hover();
  await page.locator('.ivu-dropdown-item:visible', { hasText: name }).click();
}

test('refuses a board without a name, then adds one with Enter', async () => {
  await withApp({ boards: boards() }, async (app) => {
    const { page } = app;
    await page.locator('.menu-title-row .add-icon').first().click();
    await expect(nameInput(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.ivu-message-warning')).toBeVisible();
    expect(labels(app)).toEqual(['Alpha', 'Beta']);
    await page.keyboard.type('Gamma');
    await page.keyboard.press('Enter');
    await expect.poll(() => labels(app)).toEqual(['Alpha', 'Beta', 'Gamma']);
    await expect(nameInput(page)).toHaveCount(0);
  });
});

test('renames a board after a double click', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await row(app.page, 'b').dblclick();
    await expect(nameInput(app.page)).toHaveValue('Beta');
    // the board opens behind the window, which must keep the focus
    await expect(app.page.locator('#newItem-b')).toBeVisible();
    await app.page.waitForTimeout(200);
    await expect(nameInput(app.page)).toBeFocused();
    await app.page.keyboard.press('Control+a');
    await app.page.keyboard.type('Renamed');
    await app.page.keyboard.press('Enter');
    await expect.poll(() => labels(app)).toEqual(['Alpha', 'Renamed']);
    await expect(row(app.page, 'b')).toContainText('Renamed');
  });
});

test('duplicates a board with its items', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await boardMenu(app.page, 'a', 'Duplicate');
    await nameInput(app.page).fill('Copy');
    await app.page.keyboard.press('Enter');
    await expect.poll(() => labels(app)).toEqual(['Alpha', 'Beta', 'Copy']);
    expect(app.read().boards[2].items.map((item) => item.text)).toEqual(['one', 'two']);
  });
});

test('deletes a board only once confirmed', async () => {
  await withApp({ boards: boards() }, async (app) => {
    const { page } = app;
    const confirm = page.locator('.ivu-modal-confirm');
    await boardMenu(page, 'a', 'Delete');
    await expect(confirm).toContainText('"Alpha"');
    await confirm.getByText('Cancel', { exact: true }).click();
    await expect(confirm).toHaveCount(0);
    expect(labels(app)).toEqual(['Alpha', 'Beta']);

    await boardMenu(page, 'a', 'Delete');
    await confirm.getByText('Yes, remove it').click();
    await expect.poll(() => labels(app)).toEqual(['Beta']);
    await expect(page.locator('.item-text')).toHaveText(['three']);
  });
});

test('reorders boards by dragging', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await row(app.page, 'b').dragTo(row(app.page, 'a'), { targetPosition: { x: 60, y: 2 } });
    await expect.poll(() => labels(app)).toEqual(['Beta', 'Alpha']);
    await expect(app.page.locator('.board-row')).toHaveText([/Beta/, /Alpha/]);
  });
});

test('finds an item of another board, then returns with the keyboard', async () => {
  await withApp({ boards: boards() }, async ({ page, read }) => {
    await page.keyboard.press('Control+Shift+F');
    await expect(page.locator('.search-input')).toBeFocused();
    await page.keyboard.type('THR');
    await page.locator('.ivu-modal .item', { hasText: 'three' }).click();
    await expect(page.locator('.item-text')).toHaveText(['three']);
    await expect(page.locator('.router-link-active')).toHaveText(/Beta/);
    await expect.poll(() => read().activeBoard).toBe('b');
    await page.keyboard.press('Control+Shift+{');
    await expect(page.locator('.router-link-active')).toHaveText(/Alpha/);
    await expect(page.locator('.item-text')).toHaveText(['one', 'two']);
    await expect(page.locator('#newItem-a')).toBeFocused();
  });
});

test('changes the language', async () => {
  await withApp({ boards: boards() }, async ({ page, read }) => {
    await page.locator('.menu-actions-row .action-icon').last().click();
    await page.getByText('Change application language').click();
    await expect(page.locator('.lang-pick .flag-icon')).toHaveCount(5);
    await page.locator('.lang-pick', { hasText: 'Polish' }).click();
    await expect(page.locator('.menu-title-row')).toContainText('Tablice');
    await expect.poll(() => read().appSettings.language).toBe('pl');
  });
});

test('closes a window with Escape and opens it again', async () => {
  await withApp({ boards: boards() }, async ({ page }) => {
    for (let i = 0; i < 2; i += 1) {
      await page.locator('.menu-title-row .add-icon').first().click();
      await expect(nameInput(page)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(nameInput(page)).toHaveCount(0);
    }
  });
});

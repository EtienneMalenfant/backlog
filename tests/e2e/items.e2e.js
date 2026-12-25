const { test, expect } = require('@playwright/test');
const { makeBoard, makeItem, withApp } = require('./launcher');

const boards = () => [
  makeBoard('a', 'Alpha', [makeItem('1', 'one'), makeItem('2', 'two'), makeItem('3', 'three')]),
  makeBoard('b', 'Beta', [makeItem('4', 'four')])
];

const itemRow = (page, id) => page.locator(`.item[data-id="${id}"]`);
const newItemInput = (page) => page.locator('#newItem-a');

async function expectItems({ page, itemTexts }, texts) {
  await expect(page.locator('.item-text')).toHaveText(texts);
  await expect.poll(() => itemTexts('a')).toEqual(texts);
}

async function dragAbove(page, sourceId, targetId) {
  await itemRow(page, sourceId).hover();
  const handle = await itemRow(page, sourceId).locator('.drag').boundingBox();
  const target = await itemRow(page, targetId).boundingBox();
  const x = handle.x + handle.width / 2;
  const y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 10, { steps: 5 });
  await page.mouse.move(x, target.y + 3, { steps: 15 });
  // let the list make room for the item
  await page.waitForTimeout(300);
  await page.mouse.up();
}

test('adds an item', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await newItemInput(app.page).click();
    await app.page.keyboard.type('five');
    await app.page.keyboard.press('Enter');
    await expectItems(app, ['one', 'two', 'three', 'five']);
    await expect(newItemInput(app.page)).toHaveValue('');
  });
});

test('edits an item', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await itemRow(app.page, '2').locator('.item-text').dblclick();
    await app.page.locator('.draftText').fill('two changed');
    await app.page.keyboard.press('Enter');
    await expectItems(app, ['one', 'two changed', 'three']);
    await expect(app.page.locator('.draftText')).toHaveCount(0);
  });
});

test('ticks an item', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await itemRow(app.page, '1').locator('input[type=checkbox]').click();
    await expect(app.page.locator('.item.doneItem')).toHaveCount(1);
    await expect(itemRow(app.page, '1')).toHaveClass(/doneItem/);
    await expect.poll(() => app.read().boards[0].items.map((item) => item.isDone)).toEqual([true, false, false]);
  });
});

test('deletes an item', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await itemRow(app.page, '2').hover();
    await itemRow(app.page, '2').locator('.icon-more').hover();
    await app.page.locator('.delete-btn:visible').click();
    await expectItems(app, ['one', 'three']);
  });
});

test('reorders items by dragging', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await dragAbove(app.page, '3', '1');
    await expectItems(app, ['three', 'one', 'two']);
  });
});

test('cancels a drag when the list changed outside', async () => {
  await withApp({ boards: boards() }, async (app) => {
    app.changeOutside((state) => state.boards[0].items.unshift(makeItem('9', 'nine')));
    await dragAbove(app.page, '3', '1');
    await expectItems(app, ['nine', 'one', 'two', 'three']);
  });
});

test('Enter in an item editor does not add leftover new-item text', async () => {
  await withApp({ boards: boards() }, async (app) => {
    await newItemInput(app.page).fill('leftover');
    await itemRow(app.page, '2').locator('.item-text').dblclick();
    await app.page.locator('.draftText').fill('two changed');
    // held long enough to be released in the new-item input, which gets the focus back
    await app.page.keyboard.press('Enter', { delay: 100 });
    await expectItems(app, ['one', 'two changed', 'three']);
    await app.page.waitForTimeout(500);
    await expectItems(app, ['one', 'two changed', 'three']);
    await expect(newItemInput(app.page)).toHaveValue('leftover');
  });
});

test('the item editor grows and shrinks with its text', async () => {
  await withApp({ boards: boards() }, async (app) => {
    const draft = app.page.locator('.draftText');
    const height = async () => (await draft.boundingBox()).height;
    await itemRow(app.page, '2').locator('.item-text').dblclick();
    await expect(draft).toBeFocused();
    const oneLine = await height();
    await app.page.keyboard.press('Shift+Enter');
    await app.page.keyboard.press('Shift+Enter');
    await app.page.keyboard.type('end');
    await expect.poll(height).toBeGreaterThan(oneLine + 20);
    await draft.fill('short');
    await expect.poll(height).toBeCloseTo(oneLine, 0);
    await draft.fill('two\nlines');
    await app.page.keyboard.press('Enter');
    await expect.poll(() => app.itemTexts('a')).toEqual(['one', 'two\nlines', 'three']);
  });
});

test('reorders around a hidden done item, which keeps its place', async () => {
  const items = [makeItem('1', 'one'), makeItem('2', 'two', true), makeItem('3', 'three'), makeItem('4', 'four')];
  await withApp({ boards: [{ ...makeBoard('a', 'Alpha', items), showDone: false }] }, async (app) => {
    await expect(app.page.locator('.item-text')).toHaveText(['one', 'three', 'four']);
    await dragAbove(app.page, '4', '3');
    await expect.poll(() => app.itemTexts('a')).toEqual(['one', 'two', 'four', 'three']);
    await expect(app.page.locator('.item-text')).toHaveText(['one', 'four', 'three']);
  });
});

test('reorders the items shown by a filter', async () => {
  const items = [makeItem('1', 'other'), makeItem('2', 'x two'), makeItem('3', 'another'), makeItem('4', 'x four')];
  await withApp({ boards: [makeBoard('a', 'Alpha', items)] }, async (app) => {
    await app.page.locator('.findItem').fill('x');
    await expect(app.page.locator('.item-text')).toHaveText(['x two', 'x four']);
    await dragAbove(app.page, '4', '2');
    await expect.poll(() => app.itemTexts('a')).toEqual(['other', 'x four', 'x two', 'another']);
  });
});

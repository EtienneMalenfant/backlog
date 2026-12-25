// Takes a picture of each part of the app, to compare its look before and after a change:
// node tests/e2e/screens.js <folder>

const fs = require('fs');
const path = require('path');
const { makeBoard, makeItem, withApp } = require('./launcher');

const boards = () => [
  makeBoard('a', 'Alpha', [
    makeItem('1', 'A **bold** item with a [link](https://example.org/) and https://example.com/page'),
    makeItem('2', 'A done item', true),
    makeItem('3', 'A list:\n- first\n- second')
  ]),
  { ...makeBoard('b', 'Beta', [makeItem('4', 'four', true)]), showProgress: true },
  makeBoard('c', 'Empty')
];

const item = (page, id) => page.locator(`.item[data-id="${id}"]`);
const board = (page, id) => page.locator(`.board-row[data-id="${id}"]`);
const action = (page, index) => page.locator('.menu-actions-row .action-icon').nth(index).click();

async function openBoardMenu(page) {
  await board(page, 'a').hover();
  await board(page, 'a').locator('.icon-more').hover();
  await page.locator('.ivu-dropdown-item:visible').first().waitFor();
}

const SCENES = {
  main: async () => {},
  itemHover: (page) => item(page, '1').hover(),
  itemDate: (page) => item(page, '1').locator('.creationDate').hover(),
  itemMenu: async (page) => {
    await item(page, '1').hover();
    await item(page, '1').locator('.icon-more').hover();
    await page.locator('.ivu-dropdown-item:visible').first().waitFor();
  },
  itemEditor: (page) => item(page, '3').locator('.item-text').dblclick(),
  emojiPicker: (page) => page.locator('.new-item-input .emoji-btn button').click(),
  itemAdded: async (page) => {
    await page.locator('#newItem-a').fill('new');
    await page.keyboard.press('Enter');
    await page.locator('.ivu-message-success').waitFor();
  },
  boardMenu: openBoardMenu,
  boardDelete: async (page) => {
    await openBoardMenu(page);
    await page.locator('.ivu-dropdown-item:visible', { hasText: 'Delete' }).click();
  },
  boardRename: (page) => board(page, 'a').dblclick(),
  boardProgress: (page) => board(page, 'b').click(),
  boardEmpty: (page) => board(page, 'c').click(),
  newBoard: (page) => page.locator('.menu-title-row .add-icon').first().click(),
  findItem: async (page) => {
    await page.keyboard.press('Control+Shift+F');
    await page.locator('.search-input').fill('f');
  },
  noResult: (page) => page.locator('.findItem').fill('xyz'),
  keymap: (page) => action(page, 0),
  cloud: (page) => action(page, 1),
  settings: (page) => action(page, 2),
  language: async (page) => {
    await action(page, 2);
    await page.getByText('Change application language').click();
  }
};

async function take(folder, name, darkTheme) {
  await withApp({ boards: boards(), settings: { darkTheme } }, async (app) => {
    await app.page.setViewportSize({ width: 1000, height: 800 });
    await SCENES[name](app.page);
    // delays before tooltips and menus, which are not animations yet
    await app.page.waitForTimeout(400);
    const theme = darkTheme ? 'dark' : 'light';
    const taken = await app.screenshot(`screens-${theme}-${name}`);
    fs.renameSync(taken, path.join(folder, `${name}-${theme}.png`));
  });
}

async function takeAll(folder) {
  const left = Object.keys(SCENES).flatMap((name) => [[name, false], [name, true]]);
  const worker = async () => {
    while (left.length) await take(folder, ...left.pop());
  };
  // never more than three apps at once
  await Promise.all([worker(), worker(), worker()]);
}

if (require.main === module) {
  const folder = process.argv[2];
  if (!folder) throw new Error('Usage: node tests/e2e/screens.js <folder>');
  fs.mkdirSync(folder, { recursive: true });
  takeAll(folder).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

import boardsRepository from "./../../repositories/boardsRepository";
import itemsRepository from "./../../repositories/itemsRepository";
import EmojiIcons from "./../../assets/emojiIcons";

const state = {
  activeBoard: {},
  addItemEmoji: {
    search: "",
    icons: EmojiIcons,
    activeIndex: 0
  },
  boardItems: [],
  boardsList: [],
  findItem: {
    itemText: ""
  },
  isSubmittingNewItem: false,
  rawBoards: []
};

// items of the board that are being edited but no longer in the fetched list,
// with their position on screen, in ascending order
function missingEditedItems(busy, boardId, shown, fetched) {
  const editedIds = Object.values(busy)
    .filter((value) => value.boardId === boardId)
    .map((value) => value.itemId);
  return shown
    .map((item, index) => ({item, index}))
    .filter(({item}) => editedIds.includes(item.id) && !fetched.some((i) => i.id === item.id));
}

// A cancelled move never changes the active board. If the current one was deleted,
// the reload stays pending, for the screen to refresh and redirect.
async function refreshAfterCancelledMove({dispatch, rootState}, currentBoardId) {
  await dispatch("fetchBoards");
  if (rootState.boards.boardsList.some((board) => board.id === currentBoardId)) {
    await dispatch("refreshFromDatabase", currentBoardId);
  }
}

const mutations = {
  SET_ACTIVE_BOARD(state, board) {
    if (!board) {
      state.activeBoard = state.boardsList[0] || {};
      return;
    }
    const activeBoard = state.boardsList.find((b) => b.id === board.id);
    state.activeBoard = activeBoard || state.boardsList[0] || {};
  },
  SET_BOARD_ITEMS(state, items) {
    state.boardItems = items;
  },
  SET_BOARDS(state, boardsArray) {
    state.boardsList = boardsArray;
    // addItem reads the list and the switches change activeBoard: keep them the same object
    const activeBoard = boardsArray.find((board) => board.id === state.activeBoard.id);
    state.activeBoard = activeBoard || state.activeBoard;
  },
  SET_FIND_ITEM_TEXT(state, val) {
    state.findItem.itemText = val;
  },
  SET_IS_SUBMITTING_NEW_ITEM(state, val) {
    state.isSubmittingNewItem = val;
  },
  SET_RAW_BOARDS(state, boards) {
    state.rawBoards = boards;
  },
  SWITCH_PREPEND_NEW_ITEM(state, {prependNewItem}) {
    state.activeBoard.prependNewItem = prependNewItem;
  },
  SWITCH_SHOW_DONE(state, {showDone}) {
    state.activeBoard.showDone = showDone;
  },
  SWITCH_SHOW_PROGRESS(state, val) {
    state.activeBoard.showProgress = val;
  }
};

const actions = {
  async addItem({state}, {boardId, newItem}) {
    const activeBoard = state.boardsList.find((board) => board.id === boardId);
    // not listed if deleted elsewhere: the save then fails with its own message
    if (activeBoard && activeBoard.prependNewItem === true) {
      return await boardsRepository.addItemToBegin(boardId, newItem);
    } else {
      return await boardsRepository.addItemToEnd(boardId, newItem);
    }
  },
  async changeBoardsOrder({dispatch, state, rootState}, moved) {
    // positions from an outdated list would move the wrong board
    if (rootState.reload.isPending) {
      await refreshAfterCancelledMove({dispatch, rootState}, state.activeBoard.id);
      return;
    }
    await boardsRepository.changeBoardsOrder(moved);
  },
  changeFindItem({commit}, val) {
    commit("SET_FIND_ITEM_TEXT", val);
  },
  async changeIsDone(context, {boardId, itemId, newVal}) {
    await itemsRepository.switchIsDone(boardId, itemId, newVal);
  },
  async changeItemVal(context, {boardId, itemId, newVal}) {
    await itemsRepository.changeItemValue(boardId, itemId, newVal);
  },
  async fetchActiveBoard({commit}) {
    const activeBoardId = await boardsRepository.getActiveBoard();
    const board = await boardsRepository.getBoardById(activeBoardId);
    commit("SET_ACTIVE_BOARD", board);
  },
  // resolves true if an item being edited had to be kept on screen
  async fetchBoardItems({commit, state, rootState}, boardId) {
    const items = await boardsRepository.getBoardItems(boardId);
    // SortableList puts the dragged element back where it was in the old list
    if (rootState.reload.busy.dragItems) {
      commit("SET_RELOAD_PENDING", true);
      return false;
    }
    const kept = missingEditedItems(rootState.reload.busy, boardId, state.boardItems, items);
    kept.forEach(({item, index}) => items.splice(index, 0, item));
    commit("SET_BOARD_ITEMS", items);
    return kept.length > 0;
  },
  async fetchBoards({commit, rootState}) {
    const list = await boardsRepository.getList();
    // as in fetchBoardItems; a new showDone of the active board also changes the items shown
    if (rootState.reload.busy.dragBoards || rootState.reload.busy.dragItems) {
      commit("SET_RELOAD_PENDING", true);
      return;
    }
    commit("SET_BOARDS", list);
  },
  async fetchRawBoards({commit}) {
    const boards = await boardsRepository.getRawBoards();
    commit("SET_RAW_BOARDS", boards);
  },
  async itemsOrderChanged({dispatch, rootState}, {moved, boardId}) {
    // positions from an outdated list would move the wrong item
    if (rootState.reload.isPending) {
      await refreshAfterCancelledMove({dispatch, rootState}, boardId);
      return;
    }
    await boardsRepository.changeItemsOrder(boardId, moved);
  },
  async moveItemToBoard({dispatch}, {srcBoardId, dstBoardId, itemId}) {
    await boardsRepository.moveItemToBoard(srcBoardId, dstBoardId, itemId);
    await dispatch("fetchBoards");
  },
  async moveItemToBottom(context, {boardId, itemId}) {
    await boardsRepository.moveItemToBottom(boardId, itemId);
  },
  async moveItemToTop(context, {boardId, itemId}) {
    await boardsRepository.moveItemToTop(boardId, itemId);
  },
  async removeBoard(context, boardId) {
    await boardsRepository.removeBoard(boardId);
  },
  async removeItem({dispatch}, {boardId, itemId}) {
    await itemsRepository.removeItem(boardId, itemId);
    await dispatch("fetchBoards");
  },
  async renameBoard(context, {boardId, newName}) {
    await boardsRepository.renameBoard(boardId, newName);
  },
  async saveNewBoard({commit, dispatch, rootState}, boardName) {
    // the store's objects are proxies, which cannot be sent to the main process
    const {prependNewItems} = rootState.settings;
    const savedBoard = await boardsRepository.addNewBoard(boardName, {prependNewItems});
    await dispatch("fetchBoards");
    commit("SET_ACTIVE_BOARD", savedBoard);
    return savedBoard.id;
  },
  async setActiveBoard({commit}, boardId) {
    try {
      await boardsRepository.setActiveBoard(boardId);
    } finally {
      // the route shows this board even if remembering it failed
      const board = await boardsRepository.getBoardById(boardId);
      commit("SET_ACTIVE_BOARD", board);
    }
  },
  async setFirstBoardAsActiveBoard({commit}) {
    const activeBoard = await boardsRepository.getFirstBoard();
    await boardsRepository.setActiveBoard(activeBoard.id);
    commit("SET_ACTIVE_BOARD", activeBoard);
    return activeBoard.id;
  },
  setIsSubmittingNewItem({commit}, val) {
    commit("SET_IS_SUBMITTING_NEW_ITEM", val);
  },
  async switchPrependNewItem({commit}, {boardId, prependNewItem}) {
    await itemsRepository.switchPrependNewItem(boardId, prependNewItem);
    commit("SWITCH_PREPEND_NEW_ITEM", {boardId, prependNewItem});
  },
  async switchShowDone({commit}, {boardId, showDone}) {
    await boardsRepository.switchShowDone(boardId, showDone);
    commit("SWITCH_SHOW_DONE", {boardId, showDone});
  },
  async switchShowProgress({commit}, {boardId, val}) {
    await itemsRepository.switchShowProgress(boardId, val);
    commit("SWITCH_SHOW_PROGRESS", val);
  },
  async syncBoardsDone({dispatch}, boards) {
    await boardsRepository.saveBoardsArray(boards, true);
    await dispatch("fetchBoards");
    await dispatch("fetchRawBoards");
  },
  async updateLastSync({commit}, syncDate) {
    commit("SET_CLOUD_LAST_SYNC", syncDate);
    await window.electronAPI.db.sync.updateLastSync(syncDate);
  }
};

export default {
  state,
  mutations,
  actions
};

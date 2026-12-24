// Tracks changes made to the data file outside the app, and holds the screen
// refresh while something is being typed or dragged.

const state = {
  isPending: false,
  failedSaves: 0,
  // source name -> true, or {boardId, itemId} for an item editor
  busy: {}
};

const DRAG_SOURCES = ["dragItems", "dragBoards"];

const mutations = {
  SET_RELOAD_PENDING(state, val) {
    state.isPending = val;
  },
  ADD_FAILED_SAVE(state) {
    state.failedSaves += 1;
  },
  SET_BUSY(state, {source, value}) {
    const busy = {...state.busy};
    if (value) {
      busy[source] = value;
    } else {
      delete busy[source];
    }
    state.busy = busy;
  }
};

const getters = {
  canRefresh: (state) => state.isPending && Object.keys(state.busy).length === 0
};

const actions = {
  // resolves the id of the board to show
  async refreshFromDatabase({commit, dispatch, state, rootState}, currentBoardId) {
    const idleDrags = DRAG_SOURCES.filter((source) => !state.busy[source]);
    // cleared first, so a reload arriving during the refresh is not lost
    commit("SET_RELOAD_PENDING", false);
    try {
      await dispatch("fetchSettings");
      await dispatch("fetchBoards");
      await dispatch("fetchRawBoards");

      const {boardsList} = rootState.boards;
      const exists = boardsList.some((board) => board.id === currentBoardId);
      if (!exists && Object.keys(state.busy).length > 0) {
        commit("SET_RELOAD_PENDING", true);
        return currentBoardId;
      }

      const boardId = exists ? currentBoardId : boardsList[0] && boardsList[0].id;
      commit("SET_ACTIVE_BOARD", {id: boardId});
      if (!boardId) {
        commit("SET_BOARD_ITEMS", []);
        return boardId;
      }
      if (await dispatch("fetchBoardItems", boardId)) {
        commit("SET_RELOAD_PENDING", true);
      }
      return boardId;
    } finally {
      // a drag begun midway holds positions from the old list: cancel its drop
      if (idleDrags.some((source) => state.busy[source])) {
        commit("SET_RELOAD_PENDING", true);
      }
    }
  }
};

export default {
  state,
  mutations,
  getters,
  actions
};

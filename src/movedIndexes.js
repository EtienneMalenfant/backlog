// A list shows some of the items only. Turns a move inside what is shown into the same move
// inside all the items: right before the item it was dropped above, or right after the last
// one shown. Returns null when nothing moves.
export function toFullIndexes({oldIndex, newIndex}, shown, all) {
  if (oldIndex === newIndex) return null;
  const moved = shown[oldIndex];
  const others = shown.filter((item) => item !== moved);
  const rest = all.filter(({id}) => id !== moved.id);
  const indexIn = (list, {id}) => list.findIndex((item) => item.id === id);

  const from = indexIn(all, moved);
  const next = others[newIndex];
  const to = next ? indexIn(rest, next) : indexIn(rest, others[others.length - 1]) + 1;
  return from === -1 || to === -1 || from === to ? null : {oldIndex: from, newIndex: to};
}

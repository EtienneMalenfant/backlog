import { describe, it, expect } from 'vitest';
import { toFullIndexes } from '@/movedIndexes';

const list = (ids) => ids.split('').map((id) => ({ id }));
const all = list('abcd');

describe('toFullIndexes', () => {
  it('keeps the indexes when nothing is hidden', () => {
    expect(toFullIndexes({ oldIndex: 3, newIndex: 1 }, all, all)).to.eql({ oldIndex: 3, newIndex: 1 });
    expect(toFullIndexes({ oldIndex: 0, newIndex: 2 }, all, all)).to.eql({ oldIndex: 0, newIndex: 2 });
    expect(toFullIndexes({ oldIndex: 0, newIndex: 3 }, all, all)).to.eql({ oldIndex: 0, newIndex: 3 });
  });

  it('places the item right before the one it was dropped above', () => {
    // d above c, b hidden
    expect(toFullIndexes({ oldIndex: 2, newIndex: 1 }, list('acd'), all)).to.eql({ oldIndex: 3, newIndex: 2 });
  });

  it('places the item right after the last one shown when dropped at the end', () => {
    // a below c, b and d hidden
    expect(toFullIndexes({ oldIndex: 0, newIndex: 1 }, list('ac'), all)).to.eql({ oldIndex: 0, newIndex: 2 });
  });

  it('ignores a move that changes nothing', () => {
    expect(toFullIndexes({ oldIndex: 1, newIndex: 1 }, all, all)).to.equal(null);
  });

  it('ignores an item that is no longer there', () => {
    expect(toFullIndexes({ oldIndex: 0, newIndex: 1 }, list('xa'), all)).to.equal(null);
  });
});

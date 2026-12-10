import { describe, it, expect } from 'vitest';
import { moveItem, dropIndex } from '../list-order';

describe('list-order', () => {
  it('moving an item up, down, to the top and past the end keeps every item exactly once', () => {
    const list = ['a', 'b', 'c', 'd'];
    expect(moveItem(list, 2, 1)).toEqual(['a', 'c', 'b', 'd']);
    expect(moveItem(list, 1, 2)).toEqual(['a', 'c', 'b', 'd']);
    expect(moveItem(list, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(list, 0, 99)).toEqual(['b', 'c', 'd', 'a']);
    expect(moveItem(list, 2, -5)).toEqual(['c', 'a', 'b', 'd']);
    expect(moveItem(list, 7, 0)).toEqual(list);
    expect(list).toEqual(['a', 'b', 'c', 'd']);
    for (let from = 0; from < 4; from++) {
      for (let to = -1; to < 6; to++) {
        expect([...moveItem(list, from, to)].sort()).toEqual(list);
      }
    }
  });

  it('a drop before or after a row yields the final index of the dragged item', () => {
    expect(dropIndex(0, 2, 'before')).toBe(1);
    expect(dropIndex(0, 2, 'after')).toBe(2);
    expect(dropIndex(3, 1, 'before')).toBe(1);
    expect(dropIndex(3, 1, 'after')).toBe(2);
  });
});

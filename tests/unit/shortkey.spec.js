import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { bind, unbind } from '@/shortkey';

describe('shortkey', () => {
  let bound;
  let fired;

  const element = (name) => {
    const el = document.createElement('button');
    el.addEventListener('shortkey', () => fired.push(name));
    return el;
  };
  const add = (el, keys) => {
    bind(el, keys);
    bound.push([el, keys]);
  };
  const press = (key, modifiers = {}) => {
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers });
    document.body.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    bound = [];
    fired = [];
  });

  afterEach(() => {
    bound.forEach(([el, keys]) => unbind(el, keys));
  });

  it('fires on the exact combination and keeps the event from the page', () => {
    add(element('new'), ['ctrl', 'shift', 'n']);
    const event = press('N', { ctrlKey: true, shiftKey: true });
    expect(fired).to.eql(['new']);
    expect(event.defaultPrevented).to.equal(true);
  });

  it('leaves other keys alone', () => {
    add(element('new'), ['ctrl', 'n']);
    const events = [press('n'), press('n', { ctrlKey: true, shiftKey: true }), press('Control', { ctrlKey: true })];
    expect(fired).to.eql([]);
    expect(events.some((event) => event.defaultPrevented)).to.equal(false);
  });

  it('knows the names of special keys, as saved in the settings', () => {
    add(element('escape'), ['esc']);
    add(element('accept'), ['ctrl', 'enter']);
    add(element('next'), ['ctrl', 'shift', '}']);
    add(element('up'), ['meta', 'arrowup']);
    press('Escape');
    press('Enter', { ctrlKey: true });
    press('}', { ctrlKey: true, shiftKey: true });
    press('ArrowUp', { metaKey: true });
    expect(fired).to.eql(['escape', 'accept', 'next', 'up']);
  });

  it('accepts one combination for each system', () => {
    add(element('new'), { mac: ['meta', 'n'], win: ['ctrl', 'n'] });
    press('n', { ctrlKey: true });
    press('n', { metaKey: true });
    expect(fired).to.eql(['new', 'new']);
  });

  it('fires on the last element bound, then on the one before', () => {
    const last = element('last');
    add(element('first'), ['ctrl', 'enter']);
    bind(last, ['ctrl', 'enter']);
    press('Enter', { ctrlKey: true });
    unbind(last, ['ctrl', 'enter']);
    press('Enter', { ctrlKey: true });
    expect(fired).to.eql(['last', 'first']);
  });

  it('frees the keys once unbound', () => {
    const el = element('new');
    bind(el, ['ctrl', 'n']);
    unbind(el, ['ctrl', 'n']);
    expect(press('n', { ctrlKey: true }).defaultPrevented).to.equal(false);
    expect(fired).to.eql([]);
  });

  it('ignores a missing combination', () => {
    const el = element('new');
    bind(el, undefined);
    bind(el, { win: undefined });
    press('n');
    unbind(el, undefined);
    unbind(el, { win: undefined });
    expect(fired).to.eql([]);
  });
});

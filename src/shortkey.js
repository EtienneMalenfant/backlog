// Keyboard shortcuts: v-shortkey="['ctrl', 'n']" or v-shortkey="{mac: [...], win: [...]}"
// sends a `shortkey` event to the element when the keys are pressed anywhere in the page.

const MODIFIERS = ['shift', 'ctrl', 'meta', 'alt'];

// Names used in the saved settings, by KeyboardEvent.key.
const KEY_NAMES = {
  Escape: 'esc',
  Delete: 'del',
  ' ': 'space'
};
const MODIFIER_KEYS = ['Shift', 'Control', 'Meta', 'Alt'];

// Oldest first: the last element bound to a combination gets it.
const bindings = [];

function encode(isPressed, key) {
  return [...MODIFIERS.filter(isPressed), key].join('+');
}

export function encodeKeys(keys) {
  return encode((name) => keys.includes(name), keys.filter((name) => !MODIFIERS.includes(name)).join(''));
}

export function decodeEvent(event) {
  const key = MODIFIER_KEYS.includes(event.key) ? '' : KEY_NAMES[event.key] || String(event.key).toLowerCase();
  return encode((name) => event[`${name}Key`], key);
}

function combinations(value) {
  return (Array.isArray(value) ? [value] : Object.values(value || {}))
    .filter(Array.isArray)
    .map(encodeKeys);
}

export function bind(el, value) {
  combinations(value).forEach((combination) => bindings.push({el, combination}));
}

export function unbind(el, value) {
  combinations(value).forEach((combination) => {
    const index = bindings.findIndex((binding) => binding.el === el && binding.combination === combination);
    if (index !== -1) bindings.splice(index, 1);
  });
}

function onKeydown(event) {
  const pressed = decodeEvent(event);
  const {el} = bindings.filter(({combination}) => combination === pressed).pop() || {};
  if (el) {
    event.preventDefault();
    event.stopPropagation();
    el.dispatchEvent(new CustomEvent('shortkey', {bubbles: false}));
  }
}

// before the field that has the focus
document.addEventListener('keydown', onKeydown, true);

export const shortkeyDirective = {
  beforeMount: (el, {value}) => bind(el, value),
  updated(el, {value, oldValue}) {
    if (JSON.stringify(value) !== JSON.stringify(oldValue)) {
      unbind(el, oldValue);
      bind(el, value);
    }
  },
  unmounted: (el, {value}) => unbind(el, value)
};

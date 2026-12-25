// Events between components that are far apart, as this.$bus.

const listeners = {};

export default {
  $on(name, listener) {
    listeners[name] = [...(listeners[name] || []), listener];
  },
  $off(name, listener) {
    listeners[name] = (listeners[name] || []).filter((other) => other !== listener);
  },
  $emit(name, ...args) {
    (listeners[name] || []).forEach((listener) => listener(...args));
  }
};

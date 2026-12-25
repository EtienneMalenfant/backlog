import {createApp} from 'vue';
import {createRouter, createWebHashHistory} from 'vue-router';
import {createI18n} from 'vue-i18n';
import {
  Button,
  Checkbox,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  Icon,
  Input,
  Message,
  Modal,
  Progress,
  Switch,
  Tooltip,
} from 'view-ui-plus';
import 'autolink-js';
import store from './store';
import eventBus from './eventBus';
import {shortkeyDirective} from './shortkey';
import App from './App.vue';
import BoardContent from './components/board/BoardContent.vue';
import en from './i18n/en.json';
import zh from './i18n/zh.json';
import pl from './i18n/pl.json';
import ptBR from './i18n/pt-BR.json';
import hr from './i18n/hr.json';

const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: 'en',
  fallbackLocale: 'en',
  messages: {en, zh, pl, ptBR, hr},
});

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {path: '/board/:boardId/:itemId?', component: BoardContent},
    // the address at startup, before MainPage.vue opens a board
    {path: '/', component: {render: () => null}},
  ],
});

const app = createApp(App);

Object.entries({
  Button, Checkbox, Dropdown, DropdownItem, DropdownMenu, Icon, Input, Modal, Progress, Tooltip, 'i-switch': Switch,
}).forEach(([name, component]) => app.component(name, component));

app.directive('shortkey', shortkeyDirective);

Object.assign(app.config.globalProperties, {$bus: eventBus, $Message: Message, $Modal: Modal});

app.use(i18n).use(store).use(router).mount('#app');

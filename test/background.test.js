// Runs background.js against a small in-memory stand-in for the chrome API.
import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

let tabs, groups, windows, enabled, nextGroupId, failingWindow;
const listeners = {};
const event = (name) => ({ addListener: (fn) => { listeners[name] = fn; } });
const matching = (items, query) => items
  .filter(item => Object.entries(query).every(([key, value]) => item[key] === value))
  .map(item => ({ ...item }));

globalThis.chrome = {
  runtime: { onInstalled: event('installed') },
  storage: {
    sync: {
      get: async () => ({ autoGroupingEnabled: enabled }),
      onChanged: event('settingChanged'),
    },
  },
  windows: {
    onCreated: event('windowCreated'),
    get: async (id) => windows.find(w => w.id === id),
    getAll: async ({ windowTypes }) => windows.filter(w => windowTypes.includes(w.type)),
  },
  tabs: {
    onUpdated: event('updated'),
    onAttached: event('attached'),
    onDetached: event('detached'),
    onRemoved: event('removed'),
    query: async (query) => matching(tabs, query),
    get: async (id) => {
      const tab = tabs.find(t => t.id === id);
      if (!tab) throw new Error(`No tab with id: ${id}`);
      return { ...tab };
    },
    group: async ({ groupId, tabIds, createProperties }) => {
      if (createProperties?.windowId === failingWindow) throw new Error('window failed');
      if (groupId === undefined) {
        groupId = nextGroupId++;
        groups.push({ id: groupId, windowId: createProperties.windowId, title: '' });
      } else if (!groups.some(g => g.id === groupId)) {
        throw new Error(`No group with id: ${groupId}`);
      }
      tabs.filter(t => tabIds.includes(t.id)).forEach(t => { t.groupId = groupId; });
      groups = groups.filter(g => tabs.some(t => t.groupId === g.id));
      return groupId;
    },
  },
  tabGroups: {
    query: async (query) => matching(groups, query),
    update: async (id, change) => Object.assign(groups.find(g => g.id === id), change),
  },
};

const logged = mock.method(console, 'error', () => {});
await import('../background.js');

// Lets the queue finish; nothing in the stand-in waits on real I/O.
const fire = async (name, ...args) => {
  listeners[name](...args);
  await new Promise(resolve => setImmediate(resolve));
};
const titles = () => groups.map(g => g.title).sort();
const tab = (id, url, groupId = -1, windowId = 1) => ({ id, url, groupId, windowId });

beforeEach(() => {
  tabs = [];
  groups = [];
  windows = [{ id: 1, type: 'normal' }];
  enabled = undefined;
  nextGroupId = 100;
  failingWindow = null;
  logged.mock.resetCalls();
});

const threeGithubTabs = () => {
  tabs = [1, 2, 3].map(id => tab(id, 'https://github.com/', 10));
  groups = [{ id: 10, windowId: 1, title: 'Github [3]' }];
};

test('the old group is recounted when a tab navigates to another site', async () => {
  threeGithubTabs();
  tabs[2].url = 'https://youtube.com/';
  await fire('updated', 3, { status: 'complete' });
  assert.deepEqual(titles(), ['Github [2]', 'Youtube [1]']);
});

test('the old group is recounted when a tab is taken out by hand', async () => {
  threeGithubTabs();
  tabs[2].groupId = -1;
  await fire('updated', 3, { groupId: -1 });
  assert.deepEqual(titles(), ['Github [2]']);
  assert.equal(tabs[2].groupId, -1);
});

test('only the loaded tab is moved', async () => {
  threeGithubTabs();
  tabs.push(tab(4, 'https://github.com/'), tab(5, 'https://youtube.com/'));
  await fire('updated', 5, { status: 'complete' });
  assert.equal(tabs[3].groupId, -1);
  assert.deepEqual(titles(), ['Github [3]', 'Youtube [1]']);
});

test('groups can swap sites without using a group that has gone', async () => {
  tabs = [tab(1, 'https://youtube.com/', 10), tab(2, 'https://github.com/', 11)];
  groups = [{ id: 10, windowId: 1, title: 'Github [1]' }, { id: 11, windowId: 1, title: 'Youtube [1]' }];
  await fire('installed');
  assert.deepEqual(titles(), ['Github [1]', 'Youtube [1]']);
  assert.equal(logged.mock.callCount(), 0);
});

test('a failure in one window is logged and the next window is still grouped', async () => {
  windows = [{ id: 1, type: 'normal' }, { id: 2, type: 'normal' }];
  tabs = [tab(1, 'https://github.com/', -1, 1), tab(2, 'https://github.com/', -1, 2)];
  failingWindow = 1;
  await fire('installed');
  assert.deepEqual(groups.map(g => g.windowId), [2]);
  assert.equal(logged.mock.callCount(), 1);
});

test('an error in the queue is logged and later events still run', async () => {
  tabs = [tab(1, 'https://github.com/')];
  failingWindow = 1;
  await fire('updated', 1, { status: 'complete' });
  assert.equal(logged.mock.callCount(), 1);
  failingWindow = null;
  await fire('updated', 1, { status: 'complete' });
  assert.deepEqual(titles(), ['Github [1]']);
});

test('a tab that closed while queued is not an error', async () => {
  threeGithubTabs();
  tabs.pop();
  await fire('updated', 3, { groupId: -1 });
  await fire('removed', 3, { isWindowClosing: false });
  assert.deepEqual(titles(), ['Github [2]']);
  assert.equal(logged.mock.callCount(), 0);
});

test('popup windows are never grouped', async () => {
  windows = [{ id: 1, type: 'popup' }];
  tabs = [tab(1, 'https://github.com/')];
  await fire('updated', 1, { status: 'complete' });
  await fire('installed');
  assert.deepEqual(groups, []);
});

test('no event changes tabs or groups while grouping is off', async () => {
  enabled = false;
  tabs = [tab(1, 'https://github.com/', 10), tab(2, 'https://youtube.com/')];
  groups = [{ id: 10, windowId: 1, title: 'Work' }];
  const before = structuredClone({ tabs, groups });
  await fire('installed');
  await fire('windowCreated', { id: 1 });
  await fire('updated', 2, { status: 'complete' });
  await fire('updated', 1, { groupId: 10 });
  await fire('attached', 1, {});
  await fire('detached', 1, {});
  await fire('removed', 3, { isWindowClosing: false });
  await fire('settingChanged', { autoGroupingEnabled: { oldValue: true, newValue: false } });
  assert.deepEqual({ tabs, groups }, before);
});

test('turning grouping on groups the open tabs', async () => {
  enabled = true;
  tabs = [tab(1, 'https://github.com/'), tab(2, 'https://github.com/'), tab(3, 'https://youtube.com/')];
  await fire('settingChanged', { autoGroupingEnabled: { oldValue: false, newValue: true } });
  assert.deepEqual(titles(), ['Github [2]', 'Youtube [1]']);
});

test('a change to another setting does not group tabs', async () => {
  tabs = [tab(1, 'https://github.com/')];
  await fire('settingChanged', { somethingElse: { newValue: true } });
  assert.deepEqual(groups, []);
});

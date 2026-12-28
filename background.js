// Connects browser events to the grouping rules in grouping.js.
import { findGroup, formatTitle, staleTitles, tabIdsByGroupName } from './grouping.js';

// Tab groups only exist in normal windows. Popups (e.g. OAuth login windows)
// must never be touched: grouping them crashes the browser process.
const isNormalWindow = async (windowId) => {
  try {
    const win = await chrome.windows.get(windowId);
    return win.type === 'normal';
  } catch (e) {
    return false;
  }
};

// All grouping work runs through one queue so concurrent tab events can't
// race each other into creating duplicate groups.
let queue = Promise.resolve();
const enqueue = (task) => {
  queue = queue.then(task).catch(e => console.error('Grouping failed:', e));
  return queue;
};

const isEnabled = async () => {
  const data = await chrome.storage.sync.get('autoGroupingEnabled');
  return data.autoGroupingEnabled !== false;
};

// Runs the task for each normal window. A failure in one doesn't stop the others.
const forEachWindow = async (task) => {
  const windows = await chrome.windows.getAll({ windowTypes: ['normal'] });
  for (const win of windows) {
    try {
      await task(win.id);
    } catch (e) {
      console.error(`Grouping failed in window ${win.id}:`, e);
    }
  }
};

// Moves the given tabs into their groups in the window, creating groups as needed.
const groupTabs = async (windowId, tabs) => {
  for (const [name, tabIds] of tabIdsByGroupName(tabs)) {
    // Read the groups each time: a group disappears when its last tab moves out.
    const existing = findGroup(await chrome.tabGroups.query({ windowId }), name);
    if (existing) {
      await chrome.tabs.group({ groupId: existing.id, tabIds });
    } else {
      const groupId = await chrome.tabs.group({ tabIds, createProperties: { windowId } });
      await chrome.tabGroups.update(groupId, { color: 'grey', title: formatTitle(name, tabIds.length) });
    }
  }
};

const updateTitles = async (windowId) => {
  const groups = await chrome.tabGroups.query({ windowId });
  const tabs = await chrome.tabs.query({ windowId });
  for (const { groupId, title } of staleTitles(groups, tabs)) {
    await chrome.tabGroups.update(groupId, { title });
  }
};

const updateAllTitles = () => enqueue(() => forEachWindow(updateTitles));

const groupAllTabs = () => enqueue(async () => {
  if (!(await isEnabled())) return;

  await forEachWindow(async (windowId) => {
    await groupTabs(windowId, await chrome.tabs.query({ windowId }));
    await updateTitles(windowId);
  });
});

chrome.runtime.onInstalled.addListener(groupAllTabs);
chrome.windows.onCreated.addListener(groupAllTabs);

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  const loaded = changeInfo.status === 'complete';
  const changedGroup = changeInfo.groupId !== undefined;
  if (!loaded && !changedGroup) return;

  enqueue(async () => {
    if (!(await isEnabled())) return;

    // The tab may have changed or closed while queued, so fetch its current state.
    // Closing is not an error: onRemoved updates the titles.
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || !(await isNormalWindow(tab.windowId))) return;

    if (loaded) await groupTabs(tab.windowId, [tab]);
    await updateTitles(tab.windowId);
  });
});

chrome.tabs.onAttached.addListener(updateAllTitles);
chrome.tabs.onDetached.addListener(updateAllTitles);

chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  if (!removeInfo.isWindowClosing) {
    updateAllTitles();
  }
});

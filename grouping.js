// The grouping rules. Everything here works on plain tab and group objects and
// never calls chrome.*, so it can be tested without a browser.

const formatHostname = (hostname) => {
  let domain = hostname;
  if (domain.startsWith('www.')) {
    domain = domain.substring(4);
  }
  const parts = domain.split('.');
  if (parts.length > 2) {
    domain = parts[parts.length - 2];
  } else if (parts.length > 1) {
    domain = parts[0];
  }
  return domain.charAt(0).toUpperCase() + domain.slice(1);
};

// Returns the group name for a tab, or null if the tab must not be grouped
// (non-web URLs, pinned tabs, or tabs without a hostname).
const getGroupName = (tab) => {
  if (!tab.url || tab.pinned) return null;
  try {
    const url = new URL(tab.url);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return formatHostname(url.hostname) || null;
  } catch (e) {
    return null;
  }
};

export const formatTitle = (name, count) => `${name} [${count}]`;

// Group titles look like "Name [3]"; extracts "Name".
const parseTitle = (title) => {
  const match = /^(.*) \[\d+\]$/.exec(title || '');
  return match ? match[1] : null;
};

// Returns a Map from group name to the ids of the tabs that belong in it.
// Tabs that must not be grouped are left out.
export const tabIdsByGroupName = (tabs) => {
  const result = new Map();
  for (const tab of tabs) {
    const name = getGroupName(tab);
    if (!name) continue;
    if (!result.has(name)) result.set(name, []);
    result.get(name).push(tab.id);
  }
  return result;
};

export const findGroup = (groups, name) => groups.find(g => parseTitle(g.title) === name);

// A group is named after the most common site in it.
const titleFor = (tabs) => {
  let name = 'Group';
  let most = 0;
  for (const [candidate, ids] of tabIdsByGroupName(tabs)) {
    if (ids.length > most) {
      name = candidate;
      most = ids.length;
    }
  }
  return formatTitle(name, tabs.length);
};

// Returns { groupId, title } for each group whose title no longer matches its tabs.
export const staleTitles = (groups, tabs) => {
  const changes = [];
  for (const group of groups) {
    const members = tabs.filter(t => t.groupId === group.id);
    if (members.length === 0) continue;
    const title = titleFor(members);
    if (title !== group.title) changes.push({ groupId: group.id, title });
  }
  return changes;
};

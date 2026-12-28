// The grouping rules. Everything here works on plain tab and group objects and
// never calls chrome.*, so it can be tested without a browser.

// Endings that sites are registered under, so the site's name is the part before
// them. This is a short selection from the Public Suffix List, not all of it.
const SHARED_ENDINGS = new Set([
  // Country-specific
  'me.uk', 'nhs.uk', 'ne.jp', 'or.jp', 'go.jp', 'or.kr', 'go.kr', 'govt.nz', 'gob.mx', 'gob.ar', 'gob.es', 'gouv.fr',
  // Hosting services, where each subdomain is somebody else's site
  'github.io', 'gitlab.io', 'pages.dev', 'workers.dev', 'vercel.app', 'netlify.app', 'web.app', 'firebaseapp.com',
  'herokuapp.com', 'onrender.com', 'fly.dev', 'azurewebsites.net', 'blogspot.com',
]);

// Matches endings like co.uk, com.au and ac.nz.
const COUNTRY_ENDING = /^(ac|co|com|edu|gov|net|org)\.[a-z]{2}$/;

const IPV4_ADDRESS = /^\d+\.\d+\.\d+\.\d+$/;

// Returns the name of the site a hostname belongs to: "Github" for
// docs.github.com, "Bbc" for www.bbc.co.uk. Sites that differ only in their
// ending, like amazon.com and amazon.co.uk, share a name on purpose.
const formatHostname = (hostname) => {
  if (IPV4_ADDRESS.test(hostname)) return hostname;
  const parts = hostname.replace(/^www\./, '').split('.');
  const lastTwo = parts.slice(-2).join('.');
  const endingLength = SHARED_ENDINGS.has(lastTwo) || COUNTRY_ENDING.test(lastTwo) ? 2 : 1;
  // A hostname that is nothing but an ending (gov.uk, localhost) uses its first part.
  const name = parts[Math.max(parts.length - endingLength - 1, 0)];
  return name.charAt(0).toUpperCase() + name.slice(1);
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

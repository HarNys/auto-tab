// The on/off setting for automatic grouping, shared by the popup and the
// background worker. Grouping is on until the user turns it off.
const KEY = 'autoGroupingEnabled';
const toEnabled = (stored) => stored !== false;

export const isEnabled = async () => toEnabled((await chrome.storage.sync.get(KEY))[KEY]);

export const setEnabled = (enabled) => chrome.storage.sync.set({ [KEY]: enabled });

// Calls the listener when grouping is turned on.
export const onEnabled = (listener) => {
  chrome.storage.sync.onChanged.addListener((changes) => {
    if (KEY in changes && toEnabled(changes[KEY].newValue)) listener();
  });
};

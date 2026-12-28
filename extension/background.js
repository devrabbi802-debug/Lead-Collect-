// MapLead service worker: opens/focuses the dashboard tab.

const APP_URL = chrome.runtime.getURL('app.html');

async function openOrFocusApp() {
  try {
    const tabs = await chrome.tabs.query({ url: APP_URL });
    if (tabs.length) {
      const tab = tabs[0];
      await chrome.tabs.update(tab.id, { active: true });
      if (tab.windowId !== undefined) {
        try { await chrome.windows.update(tab.windowId, { focused: true }); } catch { /* window may be gone */ }
      }
      return tab;
    }
  } catch {
    // Fall through to creating a fresh tab.
  }
  return chrome.tabs.create({ url: APP_URL });
}

chrome.action.onClicked.addListener(() => {
  openOrFocusApp().catch(() => {});
});

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    openOrFocusApp().catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'MAPLEAD_FOCUS_APP') {
    openOrFocusApp()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || 'Could not open MapLead' }));
    return true;
  }
  return false;
});

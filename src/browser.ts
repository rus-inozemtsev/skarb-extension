/**
 * @see https://developer.chrome.com/docs/extensions/reference/api
 * @see https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Browser_support_for_JavaScript_APIs
 */

/** Extension API with promises. Safari has them only in "browser". */
export const api =
  (globalThis as { browser?: typeof chrome }).browser ?? chrome;

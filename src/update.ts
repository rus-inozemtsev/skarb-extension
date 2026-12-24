/**
 * Looks for a new version of an extension that was installed by hand.
 * The stores and the Mac app update their copies themselves.
 *
 * @see https://developer.chrome.com/docs/extensions/reference/api/management#method-getSelf
 * @see https://docs.github.com/en/rest/releases/releases#get-the-latest-release
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage
 */
import { api } from "./browser";

/** Address of the data about the latest release. */
const RELEASE_URL =
  "https://api.github.com/repos/rus-inozemtsev/skarb-extension/releases/latest";

/** Shortest time between two requests, in milliseconds. */
const CHECK_INTERVAL = 24 * 60 * 60 * 1000;

/** Key of the last check in the storage. */
const STORAGE_KEY = "update";

/** Latest version and the time when it was requested. */
type Check = { version: string; time: number };

/** Returns whether the user loaded the extension from a folder. Safari has no such data. */
async function isInstalledByHand(): Promise<boolean> {
  const info = await api.management?.getSelf?.();
  return info?.installType === "development";
}

/** Returns whether the first version is newer than the second one. */
export function isNewer(version: string, current: string): boolean {
  return version.localeCompare(current, "en", { numeric: true }) > 0;
}

/**
 * Returns the latest version.
 *
 * - returns the saved version until the interval ends
 * - requests the latest release from GitHub
 * - saves its version and the time
 */
async function getLatestVersion(): Promise<string> {
  const saved: Check | null = JSON.parse(
    localStorage.getItem(STORAGE_KEY) ?? "null",
  );
  if (saved && Date.now() - saved.time < CHECK_INTERVAL) {
    return saved.version;
  }
  const response = await fetch(RELEASE_URL);
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status}`);
  }
  const release: { tag_name: string } = await response.json();
  const check: Check = {
    version: release.tag_name.replace(/^v/, ""),
    time: Date.now(),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(check));
  return check.version;
}

/**
 * Returns the new version, if there is one.
 *
 * - skips the copies that update themselves
 * - compares the latest version with the installed one
 * - returns nothing if the latest version is unavailable
 */
export async function findUpdate(): Promise<string | undefined> {
  try {
    if (!(await isInstalledByHand())) {
      return undefined;
    }
    const version = await getLatestVersion();
    return isNewer(version, api.runtime.getManifest().version)
      ? version
      : undefined;
  } catch (error) {
    console.warn(error);
    return undefined;
  }
}

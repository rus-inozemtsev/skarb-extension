/**
 * @see https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging
 * @see https://developer.apple.com/documentation/safariservices/messaging-between-the-app-and-javascript-in-a-safari-web-extension
 */
import { api } from "./browser";

/** Name of the app in the browser. */
const APP = "by.plotno.skarb";

/** Login that the app found for a site. */
export type Login = {
  id: string;
  name: string;
  login: string;
  has_password: boolean;
};

/** New entry for a site. */
export type NewEntry = {
  url: string;
  name: string;
  login: string;
  password: string;
};

/** Error with a code of the app, or with the code of a missing app. */
export class SkarbError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * Sends a request to the app.
 *
 * - returns the successful answer
 * - throws the code of the error from the app
 * - throws "not_installed" if the browser does not find the app
 */
async function ask<T>(request: Record<string, unknown>): Promise<T> {
  let answer: { Ok?: T; Err?: string } | undefined;
  try {
    answer = await api.runtime.sendNativeMessage(APP, request);
  } catch (error) {
    console.error(error);
    const isMissing = /not found/i.test(String(error));
    throw new SkarbError(isMissing ? "not_installed" : "failed");
  }
  if (answer?.Ok === undefined) {
    throw new SkarbError(answer?.Err ?? "failed");
  }
  return answer.Ok;
}

/** Finds the logins of the site of a page. */
export async function findLogins(url: string): Promise<Login[]> {
  const { entries } = await ask<{ entries: Login[] }>({ type: "list", url });
  return entries;
}

/** Returns the login and the password of an entry of the site of a page. */
export async function getCredentials(
  id: string,
  url: string,
): Promise<{ login: string; password: string }> {
  const { credentials } = await ask<{
    credentials: { login: string; password: string };
  }>({ type: "fill", id, url });
  return credentials;
}

/** Copies the password of an entry. The app removes it from the clipboard later. */
export async function copyPassword(id: string, url: string) {
  await ask({ type: "copy_password", id, url });
}

/** Copies a generated password. The app removes it from the clipboard later. */
export async function copyText(text: string) {
  await ask({ type: "copy_text", text });
}

/** Saves a new entry in the app. */
export async function saveEntry(entry: NewEntry) {
  await ask({ type: "save", ...entry });
}

/** Shows the window of the app. */
export async function showApp() {
  await ask({ type: "show" });
}

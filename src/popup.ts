/**
 * Window that opens when the user clicks the icon of the extension.
 *
 * @see https://developer.chrome.com/docs/extensions/develop/concepts/activeTab
 * @see https://developer.chrome.com/docs/extensions/reference/api/scripting#method-executeScript
 * @see https://developer.chrome.com/docs/extensions/reference/api/tabs#method-query
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 */
import { api } from "./browser";
import { generatePassword, LENGTHS, loadLength, saveLength } from "./generator";
import { actOnPage, type PageRequest, type PageResult } from "./page";
import {
  copyPassword,
  copyText,
  findLogins,
  getCredentials,
  type Login,
  saveEntry,
  showApp,
  SkarbError,
} from "./skarb";

/** Address from which the app can be downloaded. */
const DOWNLOAD_URL =
  "https://github.com/rus-inozemtsev/skarb-desktop/releases/latest";

/** Largest number of characters in a title. */
const TITLE_LIMIT = 200;

/** Screens of the window. */
type Screen = "message" | "logins" | "editor" | "generator";

/** Page on which the user clicked the icon. */
type Page = { tabId: number; url: string; host: string } & PageResult;

/** Explanations of the errors that the user can fix. */
const MESSAGES: Record<string, string> = {
  not_installed:
    "Logins are kept in the Skarb app. Install it, open it once and click the icon again.",
  not_running: "Skarb is closed. Open it and unlock the vault.",
  locked: "The vault is locked. Unlock it in Skarb and click the icon again.",
  no_vault: "Create a vault in Skarb first.",
};

function get<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`There is no element "${id}"`);
  }
  return element as T;
}

const list = get("list");
const nameInput = get<HTMLInputElement>("name");
const loginInput = get<HTMLInputElement>("login");
const passwordInput = get<HTMLInputElement>("password");
const generated = get("generated");
const saveButton = get<HTMLButtonElement>("save");

let screen: Screen = "logins";
/** Screen to which the user returns. */
let home: Screen = "logins";
let page: Page | undefined;
let logins: Login[] = [];
let selected = 0;
let length = loadLength();
/** Whether an action is running, so that a repeated key does not start it again. */
let isBusy = false;

function setStatus(text: string, isError = false) {
  const status = get("status");
  status.textContent = text;
  status.classList.toggle("error", isError);
  status.setAttribute("role", isError ? "alert" : "status");
}

/** Shows one screen with its buttons and moves the focus to it. */
function show(next: Screen) {
  screen = next;
  for (const id of ["message", "logins", "editor", "generator"]) {
    get(id).hidden = id !== next;
  }
  const isHome = next === home;
  const hasGenerator = next === "editor" || next === "generator";
  get("back").hidden = isHome;
  get("mark").hidden = !isHome;
  get("tools").hidden = !hasGenerator;
  get("new").hidden = next !== "logins";
  get("open-generator").hidden = hasGenerator;
  saveButton.hidden = next !== "editor";
  get("hint").hidden = next !== "logins" || logins.length === 0;
  get("title").textContent = {
    message: "Skarb",
    logins: page?.host ?? "Skarb",
    editor: "New password",
    generator: "Password generator",
  }[next];
  setStatus("");
  const focused = {
    message: get("message-action"),
    logins: logins.length > 0 ? list : get("new"),
    editor: loginInput,
    generator: get("copy"),
  }[next];
  focused.focus();
}

/** Shows an explanation with a button. */
function showMessage(text: string, label: string, action: () => void) {
  get("message-text").textContent = text;
  const button = get("message-action");
  button.textContent = label;
  button.onclick = action;
  home = "message";
  show("message");
}

/** Shows what the user can do about an error of the app. */
function showProblem(code: string) {
  if (code === "not_installed") {
    showMessage(MESSAGES[code], "Get Skarb for Mac", () => {
      void api.tabs.create({ url: DOWNLOAD_URL }).then(() => window.close());
    });
  } else if (code in MESSAGES) {
    showMessage(MESSAGES[code], "Open Skarb", () => {
      void run(async () => {
        await showApp();
        window.close();
      });
    });
  } else {
    setStatus("Something went wrong. Try again.", true);
  }
}

/** Runs one action at a time and shows its error. */
async function run(action: () => Promise<void>) {
  if (isBusy) {
    return;
  }
  isBusy = true;
  try {
    await action();
  } catch (error) {
    if (!(error instanceof SkarbError)) {
      console.error(error);
    }
    showProblem(error instanceof SkarbError ? error.code : "failed");
  } finally {
    isBusy = false;
  }
}

/** Runs the function of the page in its main frame. Embedded frames are never touched. */
async function callPage(
  tabId: number,
  request: PageRequest,
): Promise<PageResult> {
  const [injection] = await api.scripting.executeScript({
    target: { tabId },
    func: actOnPage,
    args: [request],
  });
  if (!injection?.result) {
    throw new Error("The page did not answer");
  }
  return injection.result;
}

/** Puts a login and a password in the page and returns whether anything was filled. */
async function fillPage(
  { tabId, origin }: Page,
  credentials: { login: string; password: string },
  isNew: boolean,
): Promise<boolean> {
  const result = await callPage(tabId, {
    type: "fill",
    origin,
    isNew,
    ...credentials,
  });
  return isNew
    ? result.filledPasswords > 0
    : result.filledLogins + result.filledPasswords > 0;
}

function select(index: number) {
  selected = Math.max(0, Math.min(index, logins.length - 1));
  [...list.children].forEach((item, position) => {
    item.setAttribute("aria-selected", String(position === selected));
  });
  const item = list.children[selected];
  if (item) {
    list.setAttribute("aria-activedescendant", item.id);
    item.scrollIntoView({ block: "nearest" });
  }
}

function renderLogins() {
  list.replaceChildren(
    ...logins.map(({ login, name }, index) => {
      const item = document.createElement("li");
      item.id = `login-${index}`;
      item.setAttribute("role", "option");
      const title = document.createElement("p");
      title.textContent = login || "No login";
      const details = document.createElement("p");
      details.className = "muted";
      details.textContent = name;
      item.append(title, details);
      item.addEventListener("click", () => {
        select(index);
        void run(fillSelected);
      });
      return item;
    }),
  );
  list.hidden = logins.length === 0;
  get("empty").hidden = logins.length > 0;
  select(0);
}

/** Fills the page with the selected login and closes the window. */
async function fillSelected() {
  const login = logins[selected];
  if (!page || !login) {
    return;
  }
  const credentials = await getCredentials(login.id, page.url);
  if (await fillPage(page, credentials, false)) {
    window.close();
  } else {
    setStatus("There is no login form here. Press C to copy the password.");
  }
}

async function copySelected() {
  const login = logins[selected];
  if (!page || !login) {
    return;
  }
  await copyPassword(login.id, page.url);
  setStatus("Password copied. It leaves the clipboard in 30 seconds.");
}

/** Copies a generated password through the app, or directly if the app is not available. */
async function copyGenerated() {
  const text =
    screen === "editor" ? passwordInput.value : (generated.textContent ?? "");
  try {
    await copyText(text);
    setStatus("Password copied. It leaves the clipboard in 30 seconds.");
  } catch {
    await navigator.clipboard.writeText(text);
    setStatus("Password copied. It stays in the clipboard.");
  }
}

function regenerate() {
  const password = generatePassword(length);
  passwordInput.value = password;
  generated.textContent = password;
  setStatus("");
}

function setLength(next: (typeof LENGTHS)[number]) {
  length = next;
  saveLength(next);
  renderLengths();
  regenerate();
}

function renderLengths() {
  [...get("lengths").children].forEach((button, index) => {
    button.setAttribute("aria-pressed", String(LENGTHS[index] === length));
  });
}

function openEditor() {
  if (!page) {
    return;
  }
  regenerate();
  nameInput.value = (page.title || page.host).slice(0, TITLE_LIMIT);
  get<HTMLInputElement>("site").value = page.origin;
  loginInput.value = page.login;
  show("editor");
}

function openGenerator() {
  regenerate();
  show("generator");
}

/**
 * Saves a new entry and fills the page with it.
 *
 * - saves first, so that the page never has a password that is not saved
 * - fills the login and the password fields
 * - closes the window, or shows the list if the page has no suitable fields
 */
async function save() {
  if (!page) {
    return;
  }
  const { url } = page;
  const credentials = {
    login: loginInput.value.trim(),
    password: passwordInput.value,
  };
  await saveEntry({ url, name: nameInput.value.trim(), ...credentials });
  if (await fillPage(page, credentials, true).catch(() => false)) {
    window.close();
    return;
  }
  logins = await findLogins(url);
  renderLogins();
  show("logins");
  setStatus("Saved. There is no password field here to fill in.");
}

/** Finds out on which page the user clicked the icon. Returns nothing for a page of the browser. */
async function readPage(): Promise<Page | undefined> {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) {
    return undefined;
  }
  try {
    const result = await callPage(tab.id, { type: "inspect" });
    const { host } = new URL(tab.url);
    return { tabId: tab.id, url: tab.url, host, ...result };
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

async function start() {
  page = await readPage();
  if (!page || page.origin !== new URL(page.url).origin) {
    page = undefined;
    home = "generator";
    openGenerator();
    return;
  }
  logins = await findLogins(page.url);
  renderLogins();
  show("logins");
}

/** Returns to the first screen, or closes the window if it is already there. */
function goBack() {
  if (screen === home) {
    window.close();
  } else {
    show(home);
  }
}

/** Runs the action of a letter or a digit and returns whether there is one. */
function handleKey(code: string): boolean {
  const hasGenerator = screen === "editor" || screen === "generator";
  const index = ["Digit1", "Digit2", "Digit3"].indexOf(code);
  if (code === "KeyG") {
    if (hasGenerator) {
      regenerate();
    } else {
      openGenerator();
    }
  } else if (code === "KeyC" && hasGenerator) {
    void run(copyGenerated);
  } else if (code === "KeyC" && screen === "logins") {
    void run(copySelected);
  } else if (code === "KeyN" && screen === "logins") {
    openEditor();
  } else if (index >= 0 && hasGenerator) {
    setLength(LENGTHS[index]);
  } else {
    return false;
  }
  return true;
}

function handleListKey(event: KeyboardEvent) {
  if (event.key === "ArrowDown") {
    select(selected + 1);
  } else if (event.key === "ArrowUp") {
    select(selected - 1);
  } else if (event.key === "Enter") {
    void run(fillSelected);
  } else {
    return;
  }
  event.preventDefault();
}

for (const value of LENGTHS) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = String(value);
  button.addEventListener("click", () => setLength(value));
  get("lengths").append(button);
}
renderLengths();

list.addEventListener("keydown", handleListKey);
get("back").addEventListener("click", goBack);
get("new").addEventListener("click", openEditor);
get("open-generator").addEventListener("click", openGenerator);
get("regenerate").addEventListener("click", regenerate);
get("copy").addEventListener("click", () => void run(copyGenerated));
get("editor").addEventListener("submit", (event) => {
  event.preventDefault();
  void run(save);
});
document.addEventListener("keydown", (event) => {
  const { altKey, ctrlKey, metaKey, shiftKey, code } = event;
  if (event.key === "Escape") {
    event.preventDefault();
    goBack();
  } else if (event.key === "Enter" && metaKey !== ctrlKey) {
    if (screen === "editor") {
      event.preventDefault();
      get<HTMLFormElement>("editor").requestSubmit();
    }
  } else if (!ctrlKey && !metaKey && !shiftKey) {
    const isTyping = event.target instanceof HTMLInputElement;
    if ((altKey || !isTyping) && handleKey(code)) {
      event.preventDefault();
    }
  }
});

void run(start);

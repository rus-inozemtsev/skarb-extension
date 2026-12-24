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
import {
  type Language,
  LANGUAGES,
  loadLanguage,
  saveLanguage,
  type TextKey,
  TEXTS,
} from "./texts";
import { findUpdate } from "./update";

/** Address from which the app can be downloaded. */
const DOWNLOAD_URL =
  "https://github.com/rus-inozemtsev/skarb-desktop/releases/latest";

/** Addresses of the website of Skarb. */
const WEBSITE_URLS: Record<Language, string> = {
  en: "https://skarb.plotno.by",
  be: "https://skarb.plotno.by/be",
  ru: "https://skarb.plotno.by/ru",
};

/** Addresses of the website of plotno. */
const STUDIO_URLS: Record<Language, string> = {
  en: "https://plotno.by",
  be: "https://plotno.by/be",
  ru: "https://plotno.by/ru",
};

/** Path of the steps of the update on the website of plotno. */
const UPDATE_PATH = "/docs/skarb/browser-extension#update";

/** Largest number of characters in a title. */
const TITLE_LIMIT = 200;

/** Screens of the window. */
type Screen = "message" | "logins" | "editor" | "generator";

/** Page on which the user clicked the icon. */
type Page = { tabId: number; url: string; host: string } & PageResult;

/** Text and button of the message about an error. */
type Problem = { text: TextKey; button: TextKey };

/** Messages about the errors that the user can fix. */
const PROBLEMS: Record<string, Problem> = {
  not_installed: { text: "notInstalled", button: "getApp" },
  not_running: { text: "notRunning", button: "openApp" },
  locked: { text: "locked", button: "openApp" },
  no_vault: { text: "noVault", button: "openApp" },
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

let language = loadLanguage();
/** Text below the buttons. */
let status: { key: TextKey; isError: boolean } | undefined;
let problem: Problem = PROBLEMS.not_running;
let screen: Screen = "logins";
/** Screen to which the user returns. */
let home: Screen = "logins";
let page: Page | undefined;
let logins: Login[] = [];
let selected = 0;
let length = loadLength();
/** Whether an action is running, so that a repeated key does not start it again. */
let isBusy = false;
/** New version of the extension. */
let update: string | undefined;

function setStatus(key?: TextKey, isError = false) {
  status = key && { key, isError };
  renderStatus();
}

function renderStatus() {
  const element = get("status");
  element.textContent = status ? TEXTS[language][status.key] : "";
  element.classList.toggle("error", status?.isError ?? false);
  element.setAttribute("role", status?.isError ? "alert" : "status");
}

/** Shows the button of the new version, if there is one. */
function renderUpdate() {
  const button = get("update");
  button.hidden = !update;
  const label = button.querySelector("span");
  if (label && update) {
    label.textContent = `${TEXTS[language].update} ${update}`;
  }
}

/** Writes all texts of the window in the chosen language. */
function renderTexts() {
  const texts = TEXTS[language];
  document.documentElement.lang = language;
  for (const element of document.querySelectorAll<HTMLElement>("[data-text]")) {
    element.textContent = texts[element.dataset.text as TextKey];
  }
  for (const element of document.querySelectorAll<HTMLElement>(
    "[data-label]",
  )) {
    element.ariaLabel = texts[element.dataset.label as TextKey];
  }
  get("back").ariaLabel = texts.back;
  get("back").title = `${texts.back} (Esc)`;
  get("languages").title = `${texts.language} (⌥L)`;
  get("message-text").textContent = texts[problem.text];
  get("message-action").textContent = texts[problem.button];
  get("title").textContent = {
    message: "",
    logins: page?.host ?? "",
    editor: texts.editor,
    generator: texts.generator,
  }[screen];
  get<HTMLAnchorElement>("website").href = WEBSITE_URLS[language];
  get<HTMLAnchorElement>("studio").href = STUDIO_URLS[language];
  [...get("languages").children].forEach((button, index) => {
    button.ariaPressed = String(LANGUAGES[index] === language);
  });
  for (const [index, { login }] of logins.entries()) {
    const title = list.children[index]?.firstElementChild;
    if (title) {
      title.textContent = login || texts.noLogin;
    }
  }
  renderStatus();
  renderUpdate();
}

function setLanguage(next: Language) {
  language = next;
  saveLanguage(next);
  renderTexts();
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
  get("section").hidden = next === "message";
  get("tools").hidden = !hasGenerator;
  get("new").hidden = next !== "logins";
  get("open-generator").hidden = hasGenerator;
  get("actions").hidden = next === "generator";
  saveButton.hidden = next !== "editor";
  get("hint").hidden = next !== "logins" || logins.length === 0;
  setStatus();
  renderTexts();
  const focused = {
    message: get("message-action"),
    logins: logins.length > 0 ? list : get("new"),
    editor: loginInput,
    generator: get("copy"),
  }[next];
  focused.focus();
}

/** Shows what the user can do about an error of the app. */
function showProblem(code: string) {
  if (code in PROBLEMS) {
    problem = PROBLEMS[code];
    home = "message";
    show("message");
  } else {
    setStatus("failed", true);
  }
}

/** Opens a page in a new tab and closes the window. */
async function openTab(url: string) {
  await api.tabs.create({ url });
  window.close();
}

/** Looks for a new version and shows its button. */
async function checkUpdate() {
  update = await findUpdate();
  renderUpdate();
}

/** Opens the steps of the update. */
function openUpdate() {
  return openTab(STUDIO_URLS[language] + UPDATE_PATH);
}

/** Does what the button of the message says. */
async function solveProblem() {
  if (problem.button === "getApp") {
    await openTab(DOWNLOAD_URL);
  } else {
    await showApp();
    window.close();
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
      title.textContent = login || TEXTS[language].noLogin;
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
    setStatus("noForm");
  }
}

async function copySelected() {
  const login = logins[selected];
  if (!page || !login) {
    return;
  }
  await copyPassword(login.id, page.url);
  setStatus("copied");
}

/** Copies a generated password through the app, or directly if the app is not available. */
async function copyGenerated() {
  const text =
    screen === "editor" ? passwordInput.value : (generated.textContent ?? "");
  try {
    await copyText(text);
    setStatus("copied");
  } catch {
    await navigator.clipboard.writeText(text);
    setStatus("copiedForever");
  }
}

function regenerate() {
  const password = generatePassword(length);
  passwordInput.value = password;
  generated.textContent = password;
  setStatus();
}

function setLength(next: (typeof LENGTHS)[number]) {
  length = next;
  saveLength(next);
  renderLengths();
  regenerate();
}

function renderLengths() {
  [...get("lengths").children].forEach((button, index) => {
    const isChosen = LENGTHS[index] === length;
    button.ariaPressed = String(isChosen);
    button.classList.toggle("ui-selected", isChosen);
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
  setStatus("saved");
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
  } else if (code === "KeyL") {
    const position = LANGUAGES.indexOf(language) + 1;
    setLanguage(LANGUAGES[position % LANGUAGES.length]);
  } else if (code === "KeyU" && update) {
    void run(openUpdate);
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

for (const [index, value] of LENGTHS.entries()) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ui-button ui-button-quiet";
  button.textContent = String(value);
  button.title = `⌥${index + 1}`;
  button.addEventListener("click", () => setLength(value));
  get("lengths").append(button);
}
renderLengths();
for (const value of LANGUAGES) {
  const button = document.createElement("button");
  button.type = "button";
  button.lang = value;
  button.textContent = value;
  button.addEventListener("click", () => setLanguage(value));
  get("languages").append(button);
}
renderTexts();

for (const id of ["website", "studio"]) {
  get(id).addEventListener("click", (event) => {
    event.preventDefault();
    void run(() => openTab(get<HTMLAnchorElement>(id).href));
  });
}
get("message-action").addEventListener("click", () => void run(solveProblem));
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
get("update").addEventListener("click", () => void run(openUpdate));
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
void checkUpdate();

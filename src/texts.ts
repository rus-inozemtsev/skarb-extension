/**
 * Languages of the window and its texts.
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Navigator/languages
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage
 */

/** Languages of the window in the order of the switcher. */
export const LANGUAGES = ["en", "be", "ru"] as const;

/** Language of the window. */
export type Language = (typeof LANGUAGES)[number];

/** Key under which the browser keeps the chosen language. */
const STORAGE_KEY = "language";

const en = {
  back: "Back",
  copied: "Password copied. It leaves the clipboard in 30 seconds.",
  copiedForever: "Password copied. It stays in the clipboard.",
  copy: "Copy",
  copyPassword: "Copy password",
  editor: "New password",
  empty: "No logins for this site yet.",
  failed: "Something went wrong. Try again.",
  fill: "Fill in",
  generate: "Generate",
  generator: "Password generator",
  getApp: "Get Skarb for Mac",
  language: "Language",
  length: "Password length",
  locked: "The vault is locked. Unlock it in Skarb and click the icon again.",
  login: "Login",
  logins: "Logins",
  noForm: "There is no login form here. Press C to copy the password.",
  noLogin: "No login",
  noVault: "Create a vault in Skarb first.",
  notInstalled:
    "Logins are kept in the Skarb app. Install it, open it once and click the icon again.",
  notRunning: "Skarb is closed. Open it and unlock the vault.",
  openApp: "Open Skarb",
  openGenerator: "Generator",
  password: "Password",
  save: "Save and fill in",
  saved: "Saved. There is no password field here to fill in.",
  site: "Website",
  title: "Title",
  update: "New version",
};

/** Name of a text. */
export type TextKey = keyof typeof en;

/** Texts of the window in each language. */
export const TEXTS: Record<Language, Record<TextKey, string>> = {
  en,
  be: {
    back: "Назад",
    copied: "Пароль скапіяваны. Праз 30 секунд ён знікне з буфера абмену.",
    copiedForever: "Пароль скапіяваны. Ён застанецца ў буферы абмену.",
    copy: "Скапіяваць",
    copyPassword: "Скапіяваць пароль",
    editor: "Новы пароль",
    empty: "Для гэтага сайта лагінаў яшчэ няма.",
    failed: "Нешта пайшло не так. Паспрабуйце яшчэ раз.",
    fill: "Падставіць",
    generate: "Згенераваць",
    generator: "Генератар пароляў",
    getApp: "Спампаваць Skarb для Mac",
    language: "Мова",
    length: "Даўжыня пароля",
    locked:
      "Сховішча заблакаванае. Разблакуйце яго ў Skarb і націсніце на значок яшчэ раз.",
    login: "Лагін",
    logins: "Лагіны",
    noForm: "Тут няма формы ўваходу. Націсніце C, каб скапіяваць пароль.",
    noLogin: "Без лагіна",
    noVault: "Спачатку стварыце сховішча ў Skarb.",
    notInstalled:
      "Лагіны захоўвае праграма Skarb. Усталюйце яе, адкрыйце адзін раз і націсніце на значок зноў.",
    notRunning: "Skarb закрыты. Адкрыйце яго і разблакуйце сховішча.",
    openApp: "Адкрыць Skarb",
    openGenerator: "Генератар",
    password: "Пароль",
    save: "Захаваць і падставіць",
    saved: "Захавана. Тут няма поля для пароля.",
    site: "Сайт",
    title: "Назва",
    update: "Новая версія",
  },
  ru: {
    back: "Назад",
    copied: "Пароль скопирован. Через 30 секунд он исчезнет из буфера обмена.",
    copiedForever: "Пароль скопирован. Он останется в буфере обмена.",
    copy: "Скопировать",
    copyPassword: "Скопировать пароль",
    editor: "Новый пароль",
    empty: "Для этого сайта логинов ещё нет.",
    failed: "Что-то пошло не так. Попробуйте ещё раз.",
    fill: "Подставить",
    generate: "Сгенерировать",
    generator: "Генератор паролей",
    getApp: "Скачать Skarb для Mac",
    language: "Язык",
    length: "Длина пароля",
    locked:
      "Хранилище заблокировано. Разблокируйте его в Skarb и нажмите на значок ещё раз.",
    login: "Логин",
    logins: "Логины",
    noForm: "Здесь нет формы входа. Нажмите C, чтобы скопировать пароль.",
    noLogin: "Без логина",
    noVault: "Сначала создайте хранилище в Skarb.",
    notInstalled:
      "Логины хранит приложение Skarb. Установите его, откройте один раз и нажмите на значок снова.",
    notRunning: "Skarb закрыт. Откройте его и разблокируйте хранилище.",
    openApp: "Открыть Skarb",
    openGenerator: "Генератор",
    password: "Пароль",
    save: "Сохранить и подставить",
    saved: "Сохранено. Здесь нет поля для пароля.",
    site: "Сайт",
    title: "Название",
    update: "Новая версия",
  },
};

/**
 * Returns the language of the window.
 *
 * - returns the language that the user chose last
 * - otherwise returns the first supported language of the browser
 * - otherwise returns English
 */
export function loadLanguage(): Language {
  const saved = localStorage.getItem(STORAGE_KEY);
  const preferred = [saved, ...navigator.languages].map((tag) =>
    LANGUAGES.find((language) => language === tag?.split("-")[0]),
  );
  return preferred.find(Boolean) ?? "en";
}

/** Remembers the language that the user chose. */
export function saveLanguage(language: Language) {
  localStorage.setItem(STORAGE_KEY, language);
}

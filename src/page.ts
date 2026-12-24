/**
 * Works with the fields of a web page. The browser runs the function in the page, separately from the scripts of the page.
 *
 * @see https://developer.chrome.com/docs/extensions/reference/api/scripting#runtime-functions
 * @see https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/checkVisibility
 */

/** What the extension does with a page. */
export type PageRequest =
  | { type: "inspect" }
  | {
      type: "fill";
      /** Origin of the page for which the user chose the password. */
      origin: string;
      login: string;
      password: string;
      /** Whether the password was generated for the page. */
      isNew: boolean;
    };

/** Description of a page and the number of the fields that were filled. */
export type PageResult = {
  origin: string;
  title: string;
  login: string;
  filledLogins: number;
  filledPasswords: number;
};

/**
 * Describes a page or fills its fields. It must not use anything from outside of its body.
 *
 * - collects visible fields, also from open shadow trees
 * - finds the password fields and the login field next to them
 * - if the origin is the expected one, puts the values in and notifies the scripts of the page
 * - returns the description of the page
 */
export function actOnPage(request: PageRequest): PageResult {
  const PASSWORD = /pass(?!port)|pwd|парол/i;
  const CURRENT = /current|old[-_ ]?(pass|pwd)|стар|текущ/i;
  const LOGIN = /user|login|e-?mail|phone|account|логин|почт|телефон/i;
  const SEARCH = /search|query|поиск/i;
  const TEXT_TYPES = ["text", "email", "tel"];

  function collectInputs(root: Document | ShadowRoot): HTMLInputElement[] {
    return [...root.querySelectorAll("*")].flatMap((element) => {
      const own = element instanceof HTMLInputElement ? [element] : [];
      const inner = element.shadowRoot ? collectInputs(element.shadowRoot) : [];
      return [...own, ...inner];
    });
  }

  function isUsable(input: HTMLInputElement): boolean {
    const { width, height } = input.getBoundingClientRect();
    return (
      !input.disabled &&
      !input.readOnly &&
      width > 1 &&
      height > 1 &&
      input.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    );
  }

  function describe(input: HTMLInputElement): string {
    const { name, id, placeholder, autocomplete } = input;
    const label = input.getAttribute("aria-label") ?? "";
    return [name, id, placeholder, autocomplete, label].join(" ");
  }

  function hasPurpose(input: HTMLInputElement, purpose: string): boolean {
    return input.autocomplete.split(/\s+/).includes(purpose);
  }

  function isPassword(input: HTMLInputElement): boolean {
    if (hasPurpose(input, "one-time-code") || input.maxLength === 1) {
      return false;
    }
    return (
      input.type === "password" ||
      (input.type === "text" && PASSWORD.test(describe(input)))
    );
  }

  function isText(input: HTMLInputElement): boolean {
    return (
      TEXT_TYPES.includes(input.type) &&
      !isPassword(input) &&
      !hasPurpose(input, "one-time-code") &&
      !SEARCH.test(describe(input))
    );
  }

  /** Returns the focused element, also inside open shadow trees. */
  function findFocused(): Element | null {
    let element = document.activeElement;
    while (element?.shadowRoot?.activeElement) {
      element = element.shadowRoot.activeElement;
    }
    return element;
  }

  /** Returns the password fields of one form: of the focused one, or of the first one. */
  function findPasswords(isNew: boolean): HTMLInputElement[] {
    const passwords = inputs.filter(isPassword);
    const focused = findFocused();
    const form = focused instanceof HTMLInputElement ? focused.form : null;
    const isWanted = (input: HTMLInputElement) =>
      hasPurpose(input, isNew ? "new-password" : "current-password");
    const main =
      passwords.find((input) => input === focused) ??
      passwords.find((input) => form && input.form === form) ??
      passwords.find(isWanted) ??
      passwords[0];
    return passwords.filter((input) => input.form === main?.form);
  }

  /** Returns the fields of the form that receive the password. */
  function chooseTargets(isNew: boolean): HTMLInputElement[] {
    const passwords = findPasswords(isNew);
    if (!isNew) {
      const current = passwords.find((input) =>
        hasPurpose(input, "current-password"),
      );
      return [current ?? passwords[0]].filter(Boolean);
    }
    const marked = passwords.filter((input) =>
      hasPurpose(input, "new-password"),
    );
    if (marked.length > 0) {
      return marked;
    }
    const fresh = passwords.filter((input) => !CURRENT.test(describe(input)));
    const suitable = fresh.length > 0 ? fresh : passwords;
    return suitable.slice(-2);
  }

  /** Returns the login field before a password field, or the login field of a page without passwords. */
  function findLogin(
    password: HTMLInputElement | undefined,
  ): HTMLInputElement | undefined {
    const candidates = inputs.filter(
      (input) => isText(input) && (!password || input.form === password.form),
    );
    const known =
      candidates.find((input) => hasPurpose(input, "username")) ??
      candidates.find((input) => hasPurpose(input, "email")) ??
      candidates.find((input) => LOGIN.test(describe(input)));
    if (known || !password) {
      return known;
    }
    const end = inputs.indexOf(password);
    return candidates.filter((input) => inputs.indexOf(input) < end).at(-1);
  }

  function setValue(input: HTMLInputElement, value: string) {
    input.focus();
    input.value = value;
    input.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        composed: true,
        inputType: "insertReplacementText",
        data: value,
      }),
    );
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function readTitle(): string {
    const names = ["og:site_name", "application-name"];
    const values = names.map((name) =>
      document
        .querySelector(`meta[property="${name}"], meta[name="${name}"]`)
        ?.getAttribute("content")
        ?.trim(),
    );
    return values.find(Boolean) ?? document.title.trim();
  }

  const inputs = collectInputs(document).filter(isUsable);
  const isNew = request.type === "inspect" || request.isNew;
  const targets = chooseTargets(isNew);
  const loginField = findLogin(targets[0]);
  const result = {
    origin: location.origin,
    title: readTitle(),
    login: loginField?.value.trim() ?? "",
    filledLogins: 0,
    filledPasswords: 0,
  };
  if (request.type === "fill" && request.origin === location.origin) {
    if (loginField && request.login && loginField.value !== request.login) {
      setValue(loginField, request.login);
    }
    result.filledLogins = loginField && request.login ? 1 : 0;
    if (request.password) {
      for (const target of targets) {
        setValue(target, request.password);
        result.filledPasswords++;
      }
    }
  }
  return result;
}

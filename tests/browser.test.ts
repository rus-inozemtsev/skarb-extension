/**
 * Tests the extension in Google Chrome with a temporary profile.
 * SKARB_APP is the path of the executable of a running Skarb app with an empty vault.
 * Without it a small program stands in for the app.
 *
 * @see https://pptr.dev/guides/chrome-extensions
 * @see https://pptr.dev/api/puppeteer.extension
 * @see https://bun.com/docs/test/writing-tests
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import puppeteer, {
  type Browser,
  type Extension,
  type Page,
} from "puppeteer-core";

setDefaultTimeout(30_000);

const CHROME =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const HOST = process.env.SKARB_APP ?? resolve(import.meta.dir, "host.ts");
const SCREENSHOTS = process.env.SCREENSHOTS;

const PAGES: Record<string, string> = {
  "/login": `<title>Sign in to Shop</title>
    <input type="search" name="q">
    <form><input name="user"><input type="password" name="pass"><button>Go</button></form>`,
  "/register": `<title>Join</title><meta property="og:site_name" content="Shop">
    <form><input type="email" name="email" value="ann@example.com">
    <input type="password" id="one"><input type="password" id="two">
    <input type="password" id="trap" style="display:none"></form>`,
  "/change": `<form><input type="password" name="current"><input type="password" id="one"><input type="password" id="two"></form>`,
  "/current": `<form><input name="login"><input type="password" autocomplete="current-password"></form>`,
  "/step": `<form><input type="email" autocomplete="username" id="email"></form>`,
  "/shadow": `<div id="host"></div><script>
    document.querySelector("#host").attachShadow({ mode: "open" }).innerHTML =
      '<input autocomplete="username"><input type="password">';</script>`,
  "/frame": `<p>Nothing here</p><iframe src="http://127.0.0.1:PORT/login" width="400" height="200"></iframe>`,
  "/empty": `<p>Nothing here</p>`,
};

let directory: string;
let browser: Browser;
let extension: Extension;
let page: Page;
const server: Bun.Server<undefined> = Bun.serve({
  port: 0,
  fetch(request): Response {
    const html = PAGES[new URL(request.url).pathname];
    return new Response(html?.replace("PORT", String(server.port)), {
      status: html ? 200 : 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  },
});

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "skarb-extension-"));
  const { key } = await Bun.file("dist/chrome/manifest.json").json();
  const hash = new Bun.CryptoHasher("sha256")
    .update(Buffer.from(key, "base64"))
    .digest("hex");
  const id = hash
    .slice(0, 32)
    .replace(/./g, (digit) =>
      String.fromCharCode("a".charCodeAt(0) + Number.parseInt(digit, 16)),
    );
  const hosts = join(directory, "NativeMessagingHosts");
  await mkdir(hosts, { recursive: true });
  await Bun.write(
    join(hosts, "by.plotno.skarb.json"),
    JSON.stringify({
      name: "by.plotno.skarb",
      description: "Skarb",
      path: HOST,
      type: "stdio",
      allowed_origins: [`chrome-extension://${id}/`],
    }),
  );
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    pipe: true,
    args: SCREENSHOTS ? ["--screen-info={1600x1200 devicePixelRatio=2}"] : [],
    enableExtensions: true,
    userDataDir: directory,
    env: { ...process.env, SKARB_TEST_DIR: directory },
  });
  const installed = await browser.installExtension(resolve("dist/chrome"));
  extension = installed;
  expect(extension.id).toBe(id);
  page = await browser.newPage();
});

afterAll(async () => {
  await browser?.close();
  server.stop(true);
  await rm(directory, { recursive: true, force: true });
});

async function open(path: string) {
  await page.goto(`http://localhost:${server.port}${path}`);
}

/** Clicks the icon of the extension and returns its window. */
async function click(): Promise<Page> {
  await extension.triggerAction(page);
  const target = await browser.waitForTarget((candidate) =>
    candidate.url().startsWith(`chrome-extension://${extension.id}/popup`),
  );
  const popup = await target.asPage();
  await popup.waitForSelector(
    ":is(#logins, #message, #editor, #generator):not([hidden])",
  );
  return popup;
}

async function press(
  popup: Page,
  code: "KeyN" | "KeyG" | "KeyC" | "KeyL" | "Digit1",
) {
  await popup.keyboard.down("Alt");
  await popup.keyboard.press(code);
  await popup.keyboard.up("Alt");
}

/** Presses Enter and waits until the window closes itself. */
async function finish(popup: Page) {
  const closed = new Promise((done) => popup.once("close", done));
  await popup.keyboard.press("Enter").catch(() => undefined);
  await closed;
}

async function shoot(popup: Page, name: string) {
  if (SCREENSHOTS) {
    await Bun.sleep(300);
    await popup.screenshot({
      path: `${SCREENSHOTS}/${name}.png`,
      fullPage: true,
    });
  }
}

/** Returns the values of the fields of the page, also from shadow trees. */
async function values(): Promise<string[]> {
  return page.evaluate(() => {
    const root = document.querySelector("#host")?.shadowRoot ?? document;
    return [...root.querySelectorAll("input")].map((input) => input.value);
  });
}

test("does nothing before a click", async () => {
  await open("/login");
  expect(await extension.workers()).toEqual([]);
  expect(await extension.pages()).toEqual([]);
  expect(await values()).toEqual(["", "", ""]);
});

test("saves a new password and fills both fields of a form", async () => {
  await open("/register");
  const popup = await click();
  await shoot(popup, "empty");
  await press(popup, "KeyN");
  const read = (id: string) =>
    popup.$eval(id, (input) => (input as HTMLInputElement).value);
  expect(await read("#name")).toBe("Shop");
  expect(await read("#site")).toBe(`http://localhost:${server.port}`);
  expect(await read("#login")).toBe("ann@example.com");
  await press(popup, "Digit1");
  expect(await read("#password")).toHaveLength(8);
  await press(popup, "KeyG");
  const password = await read("#password");
  await shoot(popup, "new");
  await finish(popup);
  expect(await values()).toEqual(["ann@example.com", password, password, ""]);

  await open("/login");
  const second = await click();
  await second.waitForSelector("#list li");
  await shoot(second, "logins");
  await finish(second);
  expect(await values()).toEqual(["", "ann@example.com", password]);
});

test("fills a login without a password field and fields in a shadow tree", async () => {
  await open("/step");
  await finish(await click());
  expect(await values()).toEqual(["ann@example.com"]);
  await open("/shadow");
  await finish(await click());
  const [login, password] = await values();
  expect(login).toBe("ann@example.com");
  expect(password).toHaveLength(8);
});

test("keeps the current password when the user changes it", async () => {
  await open("/change");
  const popup = await click();
  await press(popup, "KeyN");
  await finish(popup);
  const [current, one, two] = await values();
  expect(current).toBe("");
  expect(one).toHaveLength(8);
  expect(two).toBe(one);
});

test("fills a new password in a form that asks for the current one", async () => {
  await open("/current");
  const popup = await click();
  await press(popup, "KeyN");
  await finish(popup);
  expect((await values())[1]).toHaveLength(8);
});

test("does not fill a frame of another site", async () => {
  await open("/frame");
  const frame = await page.waitForFrame((item) => item.url().includes("127."));
  await frame.waitForSelector("[type=password]");
  const popup = await click();
  await popup.waitForSelector("#list li");
  await popup.keyboard.press("Enter");
  await popup.waitForFunction(() =>
    document.querySelector("#status:not(:empty)"),
  );
  const inside = await frame.$$eval("input", (inputs) =>
    inputs.map((input) => input.value),
  );
  expect(inside).toEqual(["", "", ""]);
  await popup.close();
});

test("does not show the logins to another site", async () => {
  await page.goto(`http://127.0.0.1:${server.port}/login`);
  const popup = await click();
  await popup.waitForSelector("#empty:not([hidden])");
  expect(await popup.$$("#list li")).toHaveLength(0);
  await popup.close();
});

test("generates a password on a page of the browser", async () => {
  await page.goto("about:blank");
  const popup = await click();
  await popup.waitForSelector("#generator:not([hidden])");
  await shoot(popup, "generator");
  const text = await popup.$eval("#generated", (item) => item.textContent);
  expect(text).toMatch(/^\w{8,16}$/);
  await press(popup, "KeyC");
  await popup.waitForSelector("#status:not(:empty):not(.error)");
  await popup.close();
});

test("remembers the language and links to the website in it", async () => {
  const read = (popup: Page) =>
    popup.evaluate(() => ({
      language: document.documentElement.lang,
      heading: document.querySelector("h1")?.textContent,
      section: document.querySelector("#title")?.textContent,
      website: document.querySelector<HTMLAnchorElement>("#website")?.href,
    }));
  const expected = {
    en: ["Password generator", "https://skarb.plotno.by/"],
    be: ["Генератар пароляў", "https://skarb.plotno.by/be"],
    ru: ["Генератор паролей", "https://skarb.plotno.by/ru"],
  };
  await page.goto("about:blank");
  for (const [language, [section, website]] of Object.entries(expected)) {
    const popup = await click();
    await popup.click(`#languages [lang=${language}]`);
    await shoot(popup, `generator-${language}`);
    await popup.close();
    const next = await click();
    expect(await read(next)).toEqual({
      language,
      heading: "Skarb",
      section,
      website,
    });
    await next.close();
  }
  await open("/login");
  const popup = await click();
  await popup.waitForSelector("#list li");
  await shoot(popup, "logins-ru");
  await press(popup, "KeyN");
  await shoot(popup, "new-ru");
  await popup.close();
});

test("has equal space around its content on every screen", async () => {
  await page.goto("about:blank");
  const popup = await click();
  const spaces = await popup.evaluate(() => {
    const { bottom, left } = document
      .querySelector("footer")!
      .getBoundingClientRect();
    const visible = [...document.body.children].filter(
      (item) => item.getClientRects().length > 0,
    );
    return {
      below: document.body.getBoundingClientRect().bottom - bottom,
      left,
      empty: visible.filter((item) => item.clientHeight === 0).length,
    };
  });
  expect(spaces).toEqual({ below: 16, left: 16, empty: 0 });
  await popup.close();
});

test.skipIf(Boolean(process.env.SKARB_APP))(
  "explains in the chosen language that the vault is locked",
  async () => {
    const mark = Bun.file(join(directory, "locked"));
    await mark.write("");
    await open("/login");
    const popup = await click();
    await popup.waitForSelector("#message:not([hidden])");
    await press(popup, "KeyL");
    const read = () => popup.$eval("#message-text", (item) => item.textContent);
    expect(await read()).toStartWith("The vault is locked.");
    await shoot(popup, "locked");
    await popup.close();
    await mark.delete();
  },
);

test("offers a new version and hides the button when there is none", async () => {
  await open("/login");
  const remember = (popup: Page, version: string) =>
    popup.evaluate((version) => {
      const check = { version, time: Date.now() };
      localStorage.setItem("update", JSON.stringify(check));
    }, version);
  const first = await click();
  await remember(first, "99.1.0");
  await first.close();

  const popup = await click();
  await popup.waitForSelector("#update:not([hidden])");
  expect(await popup.$eval("#update", (item) => item.textContent)).toContain(
    "99.1.0",
  );
  await shoot(popup, "update");
  const opened = browser.waitForTarget((target) =>
    target.url().includes("/docs/skarb/browser-extension#update"),
  );
  await popup.keyboard.press("KeyU").catch(() => undefined);
  await (await (await opened).asPage()).close();
  await page.bringToFront();

  const next = await click();
  await remember(next, "0.0.1");
  await next.close();
  const last = await click();
  await Bun.sleep(500);
  expect(await last.$("#update:not([hidden])")).toBeNull();
  await last.close();
});

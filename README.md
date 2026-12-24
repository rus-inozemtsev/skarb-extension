# Skarb for Chrome and Safari

A browser extension of the [Skarb](https://github.com/rus-inozemtsev/skarb) password manager. It fills in logins, saves new passwords and generates random ones. It does nothing until you click its icon, so it does not conflict with another password manager.

The extension has no vault of its own. It asks the [Skarb app for Mac](https://github.com/rus-inozemtsev/skarb-desktop), which works without a connection and without an account.

## Install

You need Skarb for Mac 0.6.0 or newer. Open it once, so that the browsers find it.

### Chrome

1. Download [`skarb-extension-chrome.zip`](https://github.com/rus-inozemtsev/skarb-extension/releases/latest/download/skarb-extension-chrome.zip) and unpack it into a folder that you will keep.
2. Open `chrome://extensions` and turn on "Developer mode".
3. Click "Load unpacked" and choose the folder.
4. Pin Skarb with the puzzle icon in the toolbar.

When there is a new version, the window of the extension shows a button with its number, which opens [the steps of the update](https://plotno.by/docs/skarb/browser-extension#update): replace the files in the folder and click the reload icon of Skarb on `chrome://extensions`.

### Safari

The extension is inside Skarb for Mac and needs Safari 18.4 or newer. Open Safari, then Settings → Extensions, and turn on Skarb. The app updates it.

## Use

Click the icon, or press `⌃⇧P`, on a page with a login form. The keys can be changed on `chrome://extensions/shortcuts` in Chrome.

| Keys           | Action                                              |
| -------------- | --------------------------------------------------- |
| `↑` `↓`        | Selects a login of the site                         |
| `Enter`        | Fills in the selected login and its password        |
| `C`            | Copies the password of the selected login           |
| `N`            | Creates a password for the site                     |
| `G`            | Opens the generator, then generates another one     |
| `⌥1` `⌥2` `⌥3` | Generates a password of 8, 12 or 16 characters      |
| `⌥G` `⌥C`      | Generates or copies a password while you are typing |
| `L` `⌥L`       | Changes the language                                |
| `U` `⌥U`       | Opens the steps of the update                       |
| `⌘Enter`       | Saves the new password and fills it in              |
| `Esc`          | Goes back, then closes the window                   |

- The title and the address of a new entry come from the page. The entry is saved before the page receives the password.
- A generated password has lowercase and uppercase letters, digits and `_`, at least one of each.
- The generator also works when Skarb is closed or locked, and on pages without forms.
- A form is never submitted for you.
- The window is in English, Belarusian and Russian. It starts in the language of the browser and remembers the one you choose.

## Security

- The extension can read a page only after a click, and only that page: it has the permission `activeTab` and no access to websites. It has no background script and stores nothing except the length of the last password, the chosen language and the latest version.
- When you open the window, an extension that was installed by hand asks GitHub for the latest version, at most once a day. GitHub sees your IP address, but nothing about the page or your logins. The extension from Safari or from a store makes no network requests, because it is updated for you.
- The app chooses the entries. It returns only those with the same registrable domain as the page, according to the [Public Suffix List](https://publicsuffix.org), so a similar address gets nothing. Pages without HTTPS get only entries that were saved without HTTPS.
- Frames inside a page are never filled.
- The master password is entered only in the app. When the vault is locked, the extension gets no logins.
- The list has no passwords. The extension receives one password when you choose an entry, and forgets it when its window closes.
- Chrome starts the Skarb executable, which passes the message to the running app through a socket. The app accepts only programs with the signature of Skarb, and the executable answers only to Google Chrome. In Safari the extension inside the app uses the same socket.
- The page receives the password that you fill in, so its scripts can read it. A program that runs as your user and controls Chrome can ask an unlocked vault for passwords too.

## Development

```bash
bun install
bun run build
```

`dist/chrome` is the extension for Chrome. The `key` in `src/manifest.json` keeps its identifier the same on every computer. The app accepts only this identifier, see `native_host.rs` in skarb-desktop.

`bun run build:safari` makes `dist/SkarbExtension.appex` for skarb-desktop. It needs the command line tools of Xcode and the Developer ID certificate in `APPLE_SIGNING_IDENTITY`.

`bun icons` makes the icons from the icon of the Mac app. `src/generator.ts` is the same as in skarb and skarb-desktop.

## Checks

`bun install` sets up a pre-commit hook that runs the linter, the formatter and the type checker of Bun:

```bash
bun run check
```

```bash
bun run test
```

The tests in Google Chrome use a temporary profile and pages of a local server. A small program stands in for the app:

```bash
bun run test:browser
```

Set `SKARB_APP` to the executable of a running Skarb with an empty vault to test with the app itself.

## License

[PolyForm Strict License 1.0.0](LICENSE) with [additional permissions](ADDITIONAL-PERMISSIONS.md). The font Commissioner has its own license, `src/fonts/OFL.txt`.

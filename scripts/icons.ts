/**
 * Generates the icons of the extension from the icon of the Mac app.
 *
 * - removes the margin around the icon
 * - converts it to every size of the manifest
 *
 * @see https://developer.chrome.com/docs/extensions/reference/manifest/icons
 * @see https://ss64.com/mac/sips.html
 * @see https://bun.sh/docs/runtime/shell
 */
import { $ } from "bun";
import manifest from "../src/manifest.json";

const SOURCE = "../skarb-desktop/src-tauri/icons/icon.svg";
const CROPPED = "icons/icon.svg";

const source = await Bun.file(SOURCE).text();
await Bun.write(
  CROPPED,
  source.replace('viewBox="0 0 1024 1024"', 'viewBox="100 100 824 824"'),
);
for (const [size, path] of Object.entries(manifest.icons)) {
  await $`sips -s format png -z ${size} ${size} ${CROPPED} --out ${path}`.quiet();
}

/**
 * Builds the extension for Chrome and the files of the extension for Safari.
 *
 * - bundles the window
 * - copies the icons
 * - writes the manifest with the version of the package
 * - packs the extension for Chrome into an archive
 *
 * @see https://bun.sh/docs/bundler/html-static
 * @see https://bun.sh/docs/runtime/shell
 * @see https://developer.chrome.com/docs/extensions/reference/manifest
 */
import { $ } from "bun";
import { version } from "../package.json";
import manifest from "../src/manifest.json";

const { key, ...common } = manifest;
const manifests = {
  chrome: { ...common, version, key, minimum_chrome_version: "120" },
  safari: { ...common, version },
};

await $`rm -rf dist`;
for (const [browser, content] of Object.entries(manifests)) {
  const directory = `dist/${browser}`;
  const result = await Bun.build({
    entrypoints: ["src/popup.html"],
    outdir: directory,
    minify: { whitespace: true, syntax: true },
  });
  if (!result.success) {
    throw new AggregateError(result.logs, "The build failed");
  }
  await $`cp -R icons ${directory}/icons && rm ${directory}/icons/icon.svg`;
  await Bun.write(
    `${directory}/manifest.json`,
    JSON.stringify(content, null, 2),
  );
}
const archive = `../skarb-extension-chrome-${version}.zip`;
await $`cd dist/chrome && zip -qr -X ${archive} .`;

/**
 * Builds the extension for Safari, which the Mac app carries inside.
 *
 * - compiles the program that passes the messages to the app
 * - adds the files of the extension and the version of the package
 * - signs the result with the certificate from APPLE_SIGNING_IDENTITY
 *
 * @see https://developer.apple.com/documentation/safariservices/safari-web-extensions
 * @see https://developer.apple.com/documentation/xcode/creating-distribution-signed-code-for-the-mac
 * @see https://bun.sh/docs/runtime/shell
 */
import { $ } from "bun";
import { version } from "../package.json";

/** Oldest supported system and the processor of the released app. */
const TARGET = "arm64-apple-macos13.0";

const BUNDLE = "dist/SkarbExtension.appex";
const CONTENTS = `${BUNDLE}/Contents`;
const PLIST = `${CONTENTS}/Info.plist`;

const identity = process.env.APPLE_SIGNING_IDENTITY;
if (!identity) {
  throw new Error("APPLE_SIGNING_IDENTITY is not set");
}

await $`rm -rf ${BUNDLE} && mkdir -p ${CONTENTS}/MacOS`;
await $`xcrun swiftc -O -swift-version 5 -target ${TARGET} -parse-as-library -application-extension -module-name SkarbExtension -Xlinker -e -Xlinker _NSExtensionMain safari/SafariWebExtensionHandler.swift -o ${CONTENTS}/MacOS/SkarbExtension`;
await $`cp -R dist/safari ${CONTENTS}/Resources && cp safari/Info.plist ${PLIST}`;
await $`plutil -replace CFBundleShortVersionString -string ${version} ${PLIST}`;
await $`plutil -replace CFBundleVersion -string ${version} ${PLIST}`;
await $`codesign --force --timestamp --options runtime --entitlements safari/Entitlements.plist --sign ${identity} ${BUNDLE}`;
await $`codesign --verify --strict ${BUNDLE}`;

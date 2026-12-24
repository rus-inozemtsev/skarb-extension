#!/usr/bin/env bun
/**
 * Stands in for the Skarb app in the tests of the window. It keeps entries in a file next to its description.
 *
 * @see https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging#native-messaging-host-protocol
 * @see https://bun.sh/docs/runtime/file-io
 */
import { join } from "node:path";

type Entry = {
  id: string;
  origin: string;
  name: string;
  login: string;
  password: string;
};

const directory = process.env.SKARB_TEST_DIR ?? ".";
const file = Bun.file(join(directory, "entries.json"));

function answer(request: Record<string, string>, entries: Entry[]): unknown {
  const entry = entries.find(({ id }) => id === request.id);
  switch (request.type) {
    case "list": {
      const { origin } = new URL(request.url);
      const found = entries.filter((item) => item.origin === origin);
      return {
        entries: found.map(({ id, name, login }) => ({
          id,
          name,
          login,
          has_password: true,
        })),
      };
    }
    case "fill":
      return {
        credentials: { login: entry?.login, password: entry?.password },
      };
    default:
      return "done";
  }
}

const reader = Bun.stdin.stream().getReader();
let input = Buffer.alloc(0);
while (input.length < 4 || input.length < 4 + input.readUInt32LE(0)) {
  const { value, done } = await reader.read();
  if (done) {
    process.exit(1);
  }
  input = Buffer.concat([input, value]);
}
const request = JSON.parse(input.subarray(4).toString());
const entries: Entry[] = (await file.exists()) ? await file.json() : [];
if (request.type === "save") {
  const { url, name, login, password } = request;
  const { origin } = new URL(url);
  entries.push({ id: crypto.randomUUID(), origin, name, login, password });
  await file.write(JSON.stringify(entries));
}
const isLocked = await Bun.file(join(directory, "locked")).exists();
const output = Buffer.from(
  JSON.stringify(
    isLocked ? { Err: "locked" } : { Ok: answer(request, entries) },
  ),
);
const size = Buffer.alloc(4);
size.writeUInt32LE(output.length);
await Bun.write(Bun.stdout, Buffer.concat([size, output]));
process.exit(0);

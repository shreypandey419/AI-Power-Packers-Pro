import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Guards against reintroducing production logs that dump credentials,
// tokens, authorization headers, password material, or full user records.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function sourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== "dist") out.push(...sourceFiles(full));
    } else if (/\.(js|jsx)$/.test(entry.name) && !/\.test\./.test(entry.name) && !/test_route/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const SENSITIVE_DUMP = /console\.(log|warn|error|info|debug)\(\s*(err|error|req\.(body|headers|user|file)|decoded|booking|lead|data)\s*\)/;
const SENSITIVE_NAMED = /console\.(log|warn|error|info|debug)\([^)]*(token|authorization|password|secret|credential)/i;

test("no production source logs tokens, credentials, headers, or raw sensitive objects", () => {
  const offenders = [];
  for (const base of ["client/src", "server"]) {
    for (const file of sourceFiles(join(ROOT, base))) {
      const text = readFileSync(file, "utf8");
      text.split("\n").forEach((line, i) => {
        if (SENSITIVE_DUMP.test(line) || SENSITIVE_NAMED.test(line)) {
          offenders.push(`${file.replace(ROOT, "")}:${i + 1}: ${line.trim()}`);
        }
      });
    }
  }
  assert.deepEqual(offenders, []);
});

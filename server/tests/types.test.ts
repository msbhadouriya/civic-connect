import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the backend declaration matches the generated public schema types", () => {
  const frontend = readFileSync(new URL("../../src/lib/database.types.ts", import.meta.url), "utf8");
  const backend = readFileSync(new URL("../src/types/database.types.d.ts", import.meta.url), "utf8");
  assert.equal(backend.replaceAll("\r\n", "\n"), frontend.replaceAll("\r\n", "\n"));
});

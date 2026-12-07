import { test } from "node:test";
import assert from "node:assert/strict";
import { activeTheme, resolveTheme } from "../src/theme.js";

// The nav's theme switch shows and flips the theme on show, so System has
// to resolve to whichever theme the device is asking for.
test("a theme preference resolves to the theme on show", () => {
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  // Anything unrecognized falls back to light rather than throwing.
  assert.equal(resolveTheme(undefined, true), "light");
});

test("without a browser the theme on show is light", () => {
  assert.equal(resolveTheme("system"), "light");
  assert.equal(activeTheme(), "light");
});

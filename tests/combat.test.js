import test from "node:test";
import assert from "node:assert/strict";
import { getTheme, themeKeys } from "../src/themes/index.js";

test("all three legacy theme keys supply narration independently of combat math", () => {
  assert.deepEqual([...themeKeys].sort(), ["bad-girls-club", "street", "underground"]);
  for (const key of themeKeys) {
    const theme = getTheme(key);
    assert.match(theme.opening({name:"Alpha"},{name:"Beta"}), /Alpha.*Beta/);
    assert.ok(theme.exchange.length > 0);
  }
  assert.equal(getTheme("missing").name,"Underground");
});

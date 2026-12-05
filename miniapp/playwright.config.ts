import { defineConfig, devices } from "@playwright/test";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const persist=mkdtempSync(join(tmpdir(),"guest-list-playwright-"));
const port=8797;
const baseURL=`http://127.0.0.1:${port}`;
const executablePath=process.env.MINIAPP_CHROMIUM || (existsSync("/usr/bin/chromium")?"/usr/bin/chromium":undefined);
const preview=process.env.MINIAPP_TEST_GENERATION_II==="1" ? " --var MINIAPP_GENERATION_II:1" : "";

export default defineConfig({
  testDir:".",testMatch:"arcade.spec.ts",workers:1,timeout:45_000,
  use:{baseURL,launchOptions:{executablePath},trace:"retain-on-failure"},
  projects:[{name:"desktop",use:{...devices["Desktop Chrome"]}},{
    name:"mobile",use:{...devices["iPhone 13"],browserName:"chromium",defaultBrowserType:"chromium"}
  }],
  webServer:{cwd:fileURLToPath(new URL("..",import.meta.url)),command:`npx wrangler d1 migrations apply DB --local --persist-to "${persist}" && npx wrangler dev --local --port ${port} --var MINIAPP_DEVELOPMENT:1${preview} --persist-to "${persist}"`,
    url:baseURL+"/api/miniapp/config",reuseExistingServer:false,timeout:70_000}
});

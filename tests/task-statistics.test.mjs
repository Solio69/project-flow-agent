import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { build } from "esbuild";
import { statisticsCases } from "./fixtures/task-statistics.mjs";

const require = createRequire(import.meta.url);
const { outputFiles: [bundle] } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  entryPoints: ["src/pages/current-tasks/model/task-statistics/index.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  write: false,
});
const module = { exports: {} };
new Function("module", "exports", "require", bundle.text)(module, module.exports, require);
const { calculateTaskStatistics } = module.exports;

test("оба режима статистики учитывают границы, дубли, проект и задачи без даты", () => {
  for (const { groups, period, summarize, expected } of statisticsCases) {
    assert.deepEqual(summarize(calculateTaskStatistics(groups, period)), expected);
  }
});

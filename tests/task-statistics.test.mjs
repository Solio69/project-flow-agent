import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { build } from "esbuild";
import { statisticsCases } from "./fixtures/task-statistics.mjs";
import { historyStatisticsCase } from "./fixtures/task-history.mjs";

const require = createRequire(import.meta.url);
const { outputFiles: [bundle] } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  entryPoints: ["src/pages/current-tasks/model/task-statistics/index.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  write: false,
});

test("статистика сохраняет перенос, объединяет ID и путь и не объединяет названия", () => {
  const { current, historical, after, ranged, all, period } = historyStatisticsCase;
  for (const [groups, history] of [[current, historical], [after, historical]]) {
    const stats = calculateTaskStatistics(groups, period, history);
    assert.deepEqual([stats.total, stats.completed, stats.projects[0].completed], ranged);
    const full = calculateTaskStatistics(groups, undefined, history);
    assert.deepEqual([full.total, full.completed, full.projects.find(({title}) => title === "Мастерская").completed], all);
  }
});
const module = { exports: {} };
new Function("module", "exports", "require", bundle.text)(module, module.exports, require);
const { calculateTaskStatistics } = module.exports;

test("оба режима статистики учитывают границы, дубли, проект и задачи без даты", () => {
  for (const { groups, period, summarize, expected } of statisticsCases) {
    assert.deepEqual(summarize(calculateTaskStatistics(groups, period)), expected);
  }
});

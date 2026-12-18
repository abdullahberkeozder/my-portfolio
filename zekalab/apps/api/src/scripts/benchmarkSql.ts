import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INIT_SQL = path.resolve(__dirname, "../../../../infra/postgres/001_init.sql");

async function runBenchmark() {
  const db = new PGlite();
  await db.waitReady;
  await db.exec(fs.readFileSync(INIT_SQL, "utf8"));

  // Seed 200 synthetic users & 20,000 elo_history rows
  await db.exec(`
    INSERT INTO users (firebase_uid, display_name, role, current_elo)
    SELECT 'bench-u-' || g, 'Bench Player ' || g, 'player', 1000 + (g % 800)
    FROM generate_series(1, 200) AS g;
  `);

  const firstUser = await db.query<{ id: string }>(
    "SELECT id FROM users WHERE firebase_uid = 'bench-u-1'"
  );
  const targetUserId = firstUser.rows[0].id;

  await db.exec(`
    INSERT INTO elo_history (user_id, category, elo_before, elo_after, delta, recorded_at)
    SELECT
      u.id,
      (ARRAY['logic','numeric','verbal','spatial'])[1 + (g % 4)],
      1200,
      1100 + ((g * 17) % 600),
      15,
      NOW() - (g || ' minutes')::interval
    FROM generate_series(1, 100) AS g
    CROSS JOIN users u;
  `);

  const analyticsQuery = `
    WITH latest_cat_elo AS (
      SELECT DISTINCT ON (user_id, category) user_id, category, elo_after
      FROM elo_history
      ORDER BY user_id, category, recorded_at DESC
    )
    SELECT
      user_id, category, elo_after,
      DENSE_RANK() OVER (PARTITION BY category ORDER BY elo_after DESC) AS category_rank,
      ROUND((PERCENT_RANK() OVER (PARTITION BY category ORDER BY elo_after ASC) * 100)::numeric, 1) AS percentile
    FROM latest_cat_elo
    WHERE user_id = $1;
  `;

  // 1. Baseline WITHOUT composite index
  await db.exec("DROP INDEX IF EXISTS idx_elo_user_cat_time;");
  await db.exec("ANALYZE elo_history;");

  const runs = 5;
  const baselineTimes: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await db.query(analyticsQuery, [targetUserId]);
    baselineTimes.push(performance.now() - t0);
  }

  // 2. Optimized WITH composite index (user_id, category, recorded_at DESC)
  await db.exec("CREATE INDEX idx_elo_user_cat_time ON elo_history (user_id, category, recorded_at DESC);");
  await db.exec("ANALYZE elo_history;");

  const indexedTimes: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await db.query(analyticsQuery, [targetUserId]);
    indexedTimes.push(performance.now() - t0);
  }

  const median = (arr: number[]) => {
    const s = [...arr].sort((a, b) => a - b);
    return Number(s[Math.floor(s.length / 2)].toFixed(2));
  };

  const baseMed = median(baselineTimes);
  const idxMed = median(indexedTimes);
  const speedup = Number((baseMed / Math.max(0.01, idxMed)).toFixed(2));

  console.log(
    JSON.stringify(
      {
        rowsInEloHistory: 20000,
        baselineMedianMs: baseMed,
        indexedMedianMs: idxMed,
        speedupFactor: `${speedup}x`,
      },
      null,
      2
    )
  );

  await db.close();
}

runBenchmark().catch((err) => {
  console.error(err);
  process.exit(1);
});

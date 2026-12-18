import { env } from "./config/env.js";
import { initDatabase } from "./db/client.js";
import { createApp } from "./app.js";

async function bootstrap() {
  const db = await initDatabase();
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    console.log(
      `[zekalab-api] listening on http://localhost:${env.PORT} (db=${db.mode}, ai=${env.AI_MODE})`
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[zekalab-api] ${signal} received, closing gracefully...`);
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("[zekalab-api] fatal startup error:", err);
  process.exit(1);
});

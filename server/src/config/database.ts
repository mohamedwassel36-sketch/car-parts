import { Pool } from "pg";

let poolInstance: Pool | undefined;

function getPool(): Pool {
  if (poolInstance) return poolInstance;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is missing from environment variables.");
  }

  const instance = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: true },
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
  });

  instance.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error:", error);
  });

  poolInstance = instance;
  return instance;
}

// Defer creating the PostgreSQL pool until a route actually needs the database.
// This lets the app and /api/health start even before DATABASE_URL is configured.
export const pool = new Proxy({} as Pool, {
  get(_target, property) {
    const instance = getPool();
    const value: unknown = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  }
});

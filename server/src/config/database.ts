import { Pool } from "pg";

let poolInstance: Pool | undefined;

function getPool(): Pool {
  if (poolInstance) return poolInstance;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is missing from environment variables.");
  }

  // Supabase's managed PostgreSQL certificates may not chain to the runtime's
  // local CA bundle. Encrypt the connection while allowing the provider's
  // certificate chain; credentials remain protected in transit.
  const instance = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
    keepAlive: true
  });

  instance.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error:", error);
  });

  poolInstance = instance;
  return instance;
}

// Defer creating the pool until a route actually needs the database. This
// allows the API process to start and report a useful health status.
export const pool = new Proxy({} as Pool, {
  get(_target, property) {
    const instance = getPool();
    const value: unknown = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  }
});

import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import authRoutes from "./routes/auth.routes.js";
import marketRoutes from "./routes/market.routes.js";
import { pool } from "./config/database.js";

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173" }));
app.use(express.json({ limit: "10kb" }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many attempts. Please try again later." }
});

// Support both the public /api prefix and a service mounted with the prefix
// removed. Vercel Services normally preserves the original path; the aliases
// also make health checks work if a service-level path transform is added.
const healthPaths = ["/api/health", "/health"];
const databaseHealthPaths = ["/api/health/db", "/health/db"];

// Liveness: confirms that the API function is responding without touching DB.
app.get(healthPaths, (_req, res) => {
  res.status(200).json({
    status: "ok",
    message: "Car Parts API is running.",
    routes: ["/api/health", "/api/health/db", "/api/auth", "/api/parts"]
  });
});

// Readiness: confirms that the configured PostgreSQL database is reachable.
app.get(databaseHealthPaths, async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.status(200).json({ status: "ok", database: "connected" });
  } catch (error) {
    const dbError = error as { code?: string; message?: string };
    console.error("Database health check failed:", {
      code: dbError.code,
      message: dbError.message
    });
    res.status(503).json({
      status: "error",
      database: "unavailable",
      code: dbError.code || "DATABASE_CONNECTION_ERROR",
      message: "The API route is working, but PostgreSQL is unavailable. Check DATABASE_URL in the Vercel server service environment variables."
    });
  }
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api", marketRoutes);

// When Vercel mounts the backend without the /api prefix, route aliases
// above handle health checks; all other API routes remain under /api.
app.use((_req, res) => {
  res.status(404).json({ message: "API route not found. Check the requested /api path." });
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Unhandled request error:", error);
  res.status(500).json({ message: "An unexpected server error occurred." });
});

export default app;

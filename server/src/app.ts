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

// Liveness: confirms that the API function is responding.
app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok", message: "Car Parts API is running." });
});

// Readiness: confirms that the configured PostgreSQL database is reachable.
app.get("/api/health/db", async (_req, res) => {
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
      message: "The API is running, but it cannot connect to PostgreSQL. Check DATABASE_URL in the deployment environment."
    });
  }
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api", marketRoutes);

app.use((_req, res) => {
  res.status(404).json({ message: "Route not found." });
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Unhandled request error:", error);
  res.status(500).json({ message: "An unexpected server error occurred." });
});

export default app;

import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import authRoutes from "./routes/auth.routes.js";
import marketRoutes from "./routes/market.routes.js";

const app = express();

// Vercel runs behind a trusted proxy. This also lets rate limiting use the
// original client IP rather than treating every request as the same proxy.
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

// Keep health checks independent of Supabase so deployment/runtime health can
// be verified even when database credentials have not yet been configured.
app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok", message: "Car Parts API is running." });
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

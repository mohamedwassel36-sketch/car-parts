import express from "express";
import cors from "cors";
import { createRequire } from "node:module";
import authRoutes from "./routes/auth.routes.js";
import marketRoutes from "./routes/market.routes.js";

const require = createRequire(import.meta.url);

type MiddlewareFactory = (options?: any) => express.RequestHandler;

function loadMiddlewareFactory(moduleValue: unknown, exportName?: string): MiddlewareFactory {
  if (typeof moduleValue === "function") {
    return moduleValue as MiddlewareFactory;
  }

  if (moduleValue && typeof moduleValue === "object") {
    const exports = moduleValue as Record<string, unknown>;
    const candidate = (exportName ? exports[exportName] : undefined) ?? exports.default;
    if (typeof candidate === "function") {
      return candidate as MiddlewareFactory;
    }
  }

  throw new TypeError("Could not load middleware factory.");
}

const helmet = loadMiddlewareFactory(require("helmet"));
const rateLimit = loadMiddlewareFactory(require("express-rate-limit"), "rateLimit");

const app = express();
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

app.get("/api/health", (_req, res) => res.json({ message: "Car Parts API is running." }));
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api", marketRoutes);

app.use((_req, res) => res.status(404).json({ message: "Route not found." }));
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Unhandled request error:", error);
  res.status(500).json({ message: "An unexpected server error occurred." });
});

export default app;

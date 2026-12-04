import "dotenv/config";
import app from "./app.js";
import { pool } from "./config/database.js";
import { default as helmet } from "helmet";
import { rateLimit } from "express-rate-limit";
const port = Number(process.env.PORT) || 5000;

async function startServer(): Promise<void> {
  try {
    await pool.query("SELECT 1");
    console.log("Connected to Supabase PostgreSQL.");

    app.listen(port, () => {
      console.log(`Car Parts API listening on port ${port}`);
    });
  } catch (error) {
    console.error("Could not start the API:", error);
    process.exit(1);
  }
}

void startServer();

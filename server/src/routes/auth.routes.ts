import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { PoolClient } from "pg";
import { SignJWT } from "jose";
import { pool } from "../config/database.js";
import {
  authenticateToken,
  type AuthUser,
  type UserRole
} from "../middleware/auth.js";

const router = Router();
const scrypt = promisify(scryptCallback);

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derivedKey = await scrypt(password, salt, 64) as Buffer;
  return `scrypt:${salt.toString("base64url")}:${derivedKey.toString("base64url")}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [scheme, saltText, keyText] = storedHash.split(":");
  if (storedHash.startsWith("$argon2")) {
    try {
      const argon2 = await import("argon2");
      return await argon2.default.verify(storedHash, password);
    } catch (error) {
      console.error("Legacy Argon2 verification is unavailable:", error);
      return false;
    }
  }
  if (scheme !== "scrypt" || !saltText || !keyText) return false;

  const salt = Buffer.from(saltText, "base64url");
  const expected = Buffer.from(keyText, "base64url");
  const actual = await scrypt(password, salt, expected.length) as Buffer;
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  phone: z.string().trim().max(20).optional(),
  role: z.enum(["customer", "seller"])
}).strict();

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128)
}).strict();

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

async function createToken(user: AuthUser): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(getJwtSecret());
}

function respondToRegistrationError(error: unknown, res: Response): void {
  const dbError = error as { code?: string; message?: string };
  console.error("Registration error:", {
    code: dbError.code,
    message: dbError.message,
    error
  });

  if (dbError.code === "23505") {
    res.status(409).json({ message: "This email is already registered." });
    return;
  }

  if (dbError.code === "42P01" || dbError.code === "42703") {
    res.status(503).json({
      message: "The registration tables or columns are missing. Run server/sql/registration_schema.sql in Supabase SQL Editor, then try again."
    });
    return;
  }

  if (["28P01", "3D000", "08000", "08003", "08006", "57P03"].includes(dbError.code || "")) {
    res.status(503).json({
      message: "The API cannot connect to the database. Check DATABASE_URL in Vercel and confirm that the Supabase database is active."
    });
    return;
  }

  if (dbError.code === "23503" || dbError.code === "23502" || dbError.code === "22P02") {
    res.status(400).json({
      message: "The database schema does not match the registration data. Check the customer and seller table columns and foreign keys."
    });
    return;
  }

  res.status(500).json({
    message: "Account creation failed. Open /api/health/db and check the Vercel function logs for the database error."
  });
}

// POST /api/auth/register
router.post("/register", async (req: Request, res: Response): Promise<void> => {
  const validation = registerSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({
      message: "Please check your registration details.",
      errors: validation.error.flatten().fieldErrors
    });
    return;
  }

  const { fullName, email, password, phone, role } = validation.data;
  const normalizedEmail = email.toLowerCase();
  let client: PoolClient | undefined;
  let transactionStarted = false;

  try {
    client = await pool.connect();
    await client.query("BEGIN");
    transactionStarted = true;

    const passwordHash = await hashPassword(password);
    const userResult = await client.query<{
      id: string;
      email: string;
      role: UserRole;
      created_at: string;
    }>(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, $2, $3)
       RETURNING id, email, role, created_at`,
      [normalizedEmail, passwordHash, role]
    );

    const user = userResult.rows[0];
    if (role === "customer") {
      await client.query(
        `INSERT INTO customer (user_id, full_name, email, phone)
         VALUES ($1, $2, $3, $4)`,
        [user.id, fullName, normalizedEmail, phone ?? null]
      );
    } else {
      await client.query(
        `INSERT INTO seller (user_id, full_name, email, phone)
         VALUES ($1, $2, $3, $4)`,
        [user.id, fullName, normalizedEmail, phone ?? null]
      );
    }

    await client.query("COMMIT");
    transactionStarted = false;

    const token = await createToken({ id: user.id, role: user.role });
    res.status(201).json({
      message: "Account created successfully.",
      token,
      user: { id: user.id, email: user.email, role: user.role, createdAt: user.created_at }
    });
  } catch (error: unknown) {
    if (transactionStarted && client) {
      await client.query("ROLLBACK").catch(() => undefined);
    }
    respondToRegistrationError(error, res);
  } finally {
    client?.release();
  }
});

// POST /api/auth/login
router.post("/login", async (req: Request, res: Response): Promise<void> => {
  const validation = loginSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({
      message: "Please enter a valid email and password.",
      errors: validation.error.flatten().fieldErrors
    });
    return;
  }

  try {
    const email = validation.data.email.toLowerCase();
    const result = await pool.query<{
      id: string;
      email: string;
      password_hash: string;
      role: UserRole;
    }>(
      `SELECT id, email, password_hash, role
       FROM users
       WHERE LOWER(email) = $1`,
      [email]
    );

    const user = result.rows[0];
    if (!user) {
      res.status(401).json({ message: "Incorrect email or password." });
      return;
    }

    const passwordMatches = await verifyPassword(validation.data.password, user.password_hash);
    if (!passwordMatches) {
      res.status(401).json({ message: "Incorrect email or password." });
      return;
    }

    const token = await createToken({ id: user.id, role: user.role });
    res.json({
      message: "Login successful.",
      token,
      user: { id: user.id, email: user.email, role: user.role }
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Could not log in right now." });
  }
});

// GET /api/auth/me
router.get("/me", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<{
      id: string;
      email: string;
      role: UserRole;
      created_at: string;
    }>(
      `SELECT id, email, role, created_at
       FROM users
       WHERE id = $1`,
      [req.authUser!.id]
    );

    const user = result.rows[0];
    if (!user) {
      res.status(404).json({ message: "Account not found." });
      return;
    }

    res.json({
      user: { id: user.id, email: user.email, role: user.role, createdAt: user.created_at }
    });
  } catch (error) {
    console.error("Current-user lookup error:", error);
    res.status(500).json({ message: "Could not retrieve your account." });
  }
});

export default router;

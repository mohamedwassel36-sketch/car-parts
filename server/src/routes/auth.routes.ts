import { Router, type Request, type Response } from "express";
import { z } from "zod";
import argon2 from "argon2";
import { SignJWT } from "jose";
import { pool } from "../config/database.js";
import {
  authenticateToken,
  type AuthUser,
  type UserRole
} from "../middleware/auth.js";

const router = Router();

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
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id
    });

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
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        createdAt: user.created_at
      }
    });
  } catch (error: unknown) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => undefined);
    }

    const dbError = error as { code?: string };
    if (dbError.code === "23505") {
      res.status(409).json({ message: "This email is already registered." });
      return;
    }

    console.error("Registration error:", error);
    res.status(500).json({ message: "Could not create your account." });
  } finally {
    client.release();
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

    const passwordMatches = await argon2.verify(
      user.password_hash,
      validation.data.password
    );

    if (!passwordMatches) {
      res.status(401).json({ message: "Incorrect email or password." });
      return;
    }

    const token = await createToken({ id: user.id, role: user.role });
    res.json({
      message: "Login successful.",
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Could not log in right now." });
  }
});

// GET /api/auth/me
router.get(
  "/me",
  authenticateToken,
  async (req: Request, res: Response): Promise<void> => {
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
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          createdAt: user.created_at
        }
      });
    } catch (error) {
      console.error("Current-user lookup error:", error);
      res.status(500).json({ message: "Could not retrieve your account." });
    }
  }
);

export default router;

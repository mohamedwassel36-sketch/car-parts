import type { Request, Response, NextFunction } from "express";
import { jwtVerify } from "jose";

export type UserRole = "customer" | "seller" | "customer_service";

export interface AuthUser {
  id: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must contain at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

export async function authenticateToken(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith("Bearer ")) {
      res.status(401).json({ message: "Login required." });
      return;
    }

    const token = authorization.slice("Bearer ".length).trim();
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      algorithms: ["HS256"]
    });

    const roles: UserRole[] = ["customer", "seller", "customer_service"];
    if (
      typeof payload.sub !== "string" ||
      typeof payload.role !== "string" ||
      !roles.includes(payload.role as UserRole)
    ) {
      res.status(401).json({ message: "Invalid login token." });
      return;
    }

    req.authUser = {
      id: payload.sub,
      role: payload.role as UserRole
    };
    next();
  } catch {
    res.status(401).json({
      message: "Your login session is invalid or has expired. Please log in again."
    });
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ message: "Login required." });
      return;
    }

    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({
        message: "You do not have permission to perform this action."
      });
      return;
    }

    next();
  };
}

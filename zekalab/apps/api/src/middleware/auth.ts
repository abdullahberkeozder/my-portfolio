import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "@zekalab/shared";
import { env } from "../config/env.js";
import { getDb } from "../db/client.js";
import { firebaseProjection } from "../firebase/admin.js";

export interface AuthenticatedUser {
  id: string;
  firebaseUid: string;
  displayName: string;
  role: UserRole;
  currentElo: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

const DEMO_ROLE_UIDS: Record<UserRole, string> = {
  player: "demo-player-uid",
  editor: "demo-editor-uid",
  admin: "demo-admin-uid",
};

/**
 * Supports both production Firebase JWT (Authorization: Bearer <token>)
 * and 1-click Recruiter Demo Mode (X-Demo-Role: player | editor | admin).
 */
export async function authMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const db = getDb();
    let firebaseUid: string | null = null;
    let fallbackName = "ZekaLab Player";

    const authHeader = req.header("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      const verified = await firebaseProjection.verifyIdToken(token);
      if (verified) {
        firebaseUid = verified.uid;
        fallbackName = verified.name ?? verified.email ?? fallbackName;
      }
    }

    if (!firebaseUid) {
      if (!env.ENABLE_DEMO_AUTH) {
        res.status(401).json({ error: "Unauthorized: valid Firebase ID token required" });
        return;
      }
      const demoRole = (req.header("x-demo-role") ?? "player") as UserRole;
      firebaseUid = DEMO_ROLE_UIDS[demoRole] ?? DEMO_ROLE_UIDS.player;
    }

    const existing = await db.query<{
      id: string;
      firebase_uid: string;
      display_name: string;
      role: UserRole;
      current_elo: number;
    }>(
      "SELECT id, firebase_uid, display_name, role, current_elo FROM users WHERE firebase_uid = $1",
      [firebaseUid]
    );

    if (existing.rows.length > 0) {
      const u = existing.rows[0];
      req.user = {
        id: u.id,
        firebaseUid: u.firebase_uid,
        displayName: u.display_name,
        role: u.role,
        currentElo: u.current_elo,
      };
      next();
      return;
    }

    const created = await db.query<{
      id: string;
      firebase_uid: string;
      display_name: string;
      role: UserRole;
      current_elo: number;
    }>(
      `INSERT INTO users (firebase_uid, display_name, role)
       VALUES ($1, $2, 'player')
       RETURNING id, firebase_uid, display_name, role, current_elo`,
      [firebaseUid, fallbackName]
    );

    const u = created.rows[0];
    req.user = {
      id: u.id,
      firebaseUid: u.firebase_uid,
      displayName: u.display_name,
      role: u.role,
      currentElo: u.current_elo,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: "Forbidden: insufficient role permissions" });
      return;
    }
    next();
  };
}

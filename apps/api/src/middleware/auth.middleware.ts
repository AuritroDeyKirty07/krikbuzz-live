import type { NextFunction, Request, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { environment } from "../config";
import { prisma } from "../lib/prisma";

const unauthorizedResponse = { error: "Unauthorized." };

function bearerToken(request: Request): string | null {
    const header = request.header("authorization");
    if (!header) {
        return null;
    }

    const [scheme, token, ...extraParts] = header.trim().split(/\s+/);
    if (scheme?.toLowerCase() !== "bearer" || !token || extraParts.length > 0) {
        return null;
    }

    return token;
}

export async function authenticate(
    request: Request,
    response: Response,
    next: NextFunction
): Promise<void> {
    const token = bearerToken(request);
    if (!token) {
        response.status(401).json(unauthorizedResponse);
        return;
    }

    try {
        const decoded = jwt.verify(token, environment.JWT_SECRET);
        if (typeof decoded === "string") {
            response.status(401).json(unauthorizedResponse);
            return;
        }

        const subject = (decoded as JwtPayload).sub;
        if (typeof subject !== "string" || subject.trim().length === 0) {
            response.status(401).json(unauthorizedResponse);
            return;
        }

        let user;
        try {
            user = await prisma.user.findUnique({
                where: { id: subject },
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                    createdAt: true,
                    deletedAt: true
                }
            });
        } catch {
            response.status(500).json({ error: "Unable to authenticate request." });
            return;
        }

        if (!user || user.deletedAt !== null) {
            response.status(401).json(unauthorizedResponse);
            return;
        }

        request.authenticatedUser = {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            createdAt: user.createdAt
        };
        next();
    } catch {
        response.status(401).json(unauthorizedResponse);
    }
}

export function requireAdmin(
    request: Request,
    response: Response,
    next: NextFunction
): void {
    const user = request.authenticatedUser;
    if (!user) {
        response.status(401).json(unauthorizedResponse);
        return;
    }

    if (user.role !== "ADMIN") {
        response.status(403).json({ error: "Forbidden." });
        return;
    }

    next();
}

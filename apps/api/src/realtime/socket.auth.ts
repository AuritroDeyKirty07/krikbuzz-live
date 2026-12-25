import jwt, { type JwtPayload } from "jsonwebtoken";
import type { Socket } from "socket.io";
import { environment } from "../config";
import { prisma } from "../lib/prisma";
import type { AuthenticatedUser } from "../types/auth.types";

export async function authenticateSocket(socket: Socket): Promise<AuthenticatedUser> {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string" || token.trim().length === 0) {
        throw new Error("Unauthorized");
    }

    const decoded = jwt.verify(token, environment.JWT_SECRET);
    if (typeof decoded === "string") {
        throw new Error("Unauthorized");
    }
    const subject = (decoded as JwtPayload).sub;
    if (typeof subject !== "string" || subject.trim().length === 0) {
        throw new Error("Unauthorized");
    }

    const user = await prisma.user.findUnique({
        where: { id: subject },
        select: { id: true, name: true, email: true, role: true, createdAt: true, deletedAt: true }
    });
    if (!user || user.deletedAt !== null) {
        throw new Error("Unauthorized");
    }

    return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt
    };
}

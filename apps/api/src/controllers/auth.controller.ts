import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { environment } from "../config";
import { prisma } from "../lib/prisma";
import { loginSchema, signupSchema } from "../schemas/auth.schema";

const PASSWORD_SALT_ROUNDS = 12;

export async function signup(req: Request, res: Response): Promise<void> {
    const parsed = signupSchema.safeParse(req.body);

    if (!parsed.success) {
        res.status(400).json({ error: "Invalid signup input." });
        return;
    }

    const { name, email, password } = parsed.data;

    try {
        const passwordHash = await bcrypt.hash(password, PASSWORD_SALT_ROUNDS);
        const user = await prisma.user.create({
            data: {
                name,
                email,
                passwordHash
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true
            }
        });

        const token = jwt.sign(
            { sub: user.id, role: user.role },
            environment.JWT_SECRET,
            { expiresIn: "7d" }
        );

        res.status(201).json({ token, user });
    } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
            res.status(409).json({ error: "An account with that email already exists." });
            return;
        }

        console.error("Signup failed.", error);
        res.status(500).json({ error: "Unable to create account." });
    }
}

export async function login(req: Request, res: Response): Promise<void> {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
        res.status(400).json({ error: "Invalid login input." });
        return;
    }

    const { email, password } = parsed.data;
    const invalidCredentials = { error: "Invalid email or password." };

    try {
        const user = await prisma.user.findUnique({
            where: { email },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true,
                deletedAt: true,
                passwordHash: true
            }
        });

        if (!user || user.deletedAt !== null || !(await bcrypt.compare(password, user.passwordHash))) {
            res.status(401).json(invalidCredentials);
            return;
        }

        const token = jwt.sign(
            { sub: user.id, role: user.role },
            environment.JWT_SECRET,
            { expiresIn: "7d" }
        );

        res.status(200).json({
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                createdAt: user.createdAt
            }
        });
    } catch (error) {
        console.error("Login failed.", error);
        res.status(500).json({ error: "Unable to log in." });
    }
}

export function me(req: Request, res: Response): void {
    res.status(200).json({ user: req.authenticatedUser });
}

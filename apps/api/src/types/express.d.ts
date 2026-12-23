import type { AuthenticatedUser } from "./auth.types";

declare global {
    namespace Express {
        interface Request {
            authenticatedUser?: AuthenticatedUser;
        }
    }
}

export {};

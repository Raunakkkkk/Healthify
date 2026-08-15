import { z } from "zod";

/**
 * Email is lower-cased here, at the edge, so everything downstream — the unique
 * constraint, the lookup, the duplicate check — compares like with like. The
 * database has a matching check constraint, so a code path that skips this
 * schema fails loudly rather than creating an account nobody can sign in to.
 */
export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required")
  .max(254, "Email is too long")
  .email("Enter a valid email address")
  .toLowerCase();

/**
 * Length is the only requirement. Composition rules (a digit, a symbol, a
 * capital) measurably push people toward `Password1!` and are not worth the
 * friction; length is what actually resists guessing.
 */
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(200, "Password is too long");

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(100, "Name is too long"),
    email: emailSchema,
    password: passwordSchema,
  })
  .strict();

export type RegisterInput = z.output<typeof registerSchema>;

export const loginSchema = z
  .object({
    email: emailSchema,
    // Deliberately not `passwordSchema`: rejecting a short password at login
    // with "must be at least 8 characters" tells an attacker their guess was
    // the wrong shape rather than simply wrong.
    password: z.string().min(1, "Password is required"),
  })
  .strict();

export type LoginInput = z.output<typeof loginSchema>;

export interface UserDto {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: UserDto;
}

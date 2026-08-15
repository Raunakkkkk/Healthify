import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { AuthResponse, LoginInput, RegisterInput, UserDto } from "@healthify/shared";
import { env } from "../config/env.js";
import { EmailAlreadyRegisteredError, UnauthorizedError } from "../errors/AppError.js";
import * as repo from "../repositories/userRepository.js";
import { asUserId, type UserId } from "../repositories/types.js";
import { toUserDto } from "./mappers.js";

const BCRYPT_ROUNDS = 12;

/**
 * A hash of a value nobody can supply.
 *
 * Used to keep the timing of a failed login roughly constant: without it, a
 * request for an unknown email returns immediately while a wrong password pays
 * for a bcrypt comparison, and the difference reveals which emails are
 * registered.
 */
const DUMMY_HASH = bcrypt.hashSync("timing-equalisation-placeholder", BCRYPT_ROUNDS);

function issueToken(userId: string): string {
  // The cast is narrowed to the non-undefined half of the option's type:
  // JWT_EXPIRES_IN always has a value (the schema defaults it to "7d"), but
  // jsonwebtoken types `expiresIn` as optional, and under
  // exactOptionalPropertyTypes an `X | undefined` cannot fill an optional slot.
  const options: jwt.SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as NonNullable<jwt.SignOptions["expiresIn"]>,
  };

  // env.JWT_SECRET is validated at boot to be at least 32 characters, so there
  // is no non-null assertion and no possibility of signing with undefined.
  return jwt.sign({ userId }, env.JWT_SECRET, options);
}

export async function register(input: RegisterInput): Promise<AuthResponse> {
  // The email arrives already lower-cased from the schema, matching how it is
  // stored, so this lookup cannot miss on casing.
  const existing = await repo.findUserByEmail(input.email);
  if (existing !== undefined) throw new EmailAlreadyRegisteredError();

  const user = await repo.insertUser({
    name: input.name,
    email: input.email,
    passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS),
  });

  return { token: issueToken(user.id), user: toUserDto(user) };
}

export async function login(input: LoginInput): Promise<AuthResponse> {
  const user = await repo.findUserByEmail(input.email);

  // Compare against the dummy hash when the account does not exist, so both
  // branches take comparable time.
  const valid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);

  // One message for both failures. Saying "no account with that email" would
  // turn the login form into an account-enumeration oracle.
  if (user === undefined || !valid) throw new UnauthorizedError("Invalid email or password.");

  return { token: issueToken(user.id), user: toUserDto(user) };
}

export async function getCurrentUser(userId: UserId): Promise<UserDto> {
  const user = await repo.findUserById(userId);
  // A valid signature over a deleted user must not be treated as authenticated.
  if (user === undefined) throw new UnauthorizedError();
  return toUserDto(user);
}

/**
 * Verifies a bearer token and returns the user id it names.
 *
 * Signature validity is not identity: a token signed with the right secret but
 * carrying a different payload shape must be rejected, not silently produce an
 * undefined user id that then filters every query.
 */
export function verifyToken(token: string): UserId {
  let payload: string | jwt.JwtPayload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET);
  } catch {
    throw new UnauthorizedError("Invalid or expired token.");
  }

  if (typeof payload === "string" || typeof payload.userId !== "string") {
    throw new UnauthorizedError("Invalid or expired token.");
  }

  return asUserId(payload.userId);
}

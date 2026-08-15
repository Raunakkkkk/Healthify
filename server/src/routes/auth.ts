import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from "@healthify/shared";
import { authenticate, requireUserId } from "../middleware/auth.js";
import { validateBody, validated } from "../middleware/validate.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { isTest } from "../config/env.js";
import * as service from "../services/authService.js";

export const authRouter: Router = Router();

/**
 * Rate limited per IP, because these are the two endpoints worth guessing at.
 * Registration is included so the same limiter also slows bulk account
 * creation. In-memory is adequate here: a single API process, and the goal is
 * to blunt scripted guessing rather than to survive a distributed attack.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  // The suite registers a fresh user per test to prove isolation, which would
  // otherwise trip the limiter and produce failures unrelated to the code.
  // `tests/integration/rateLimit.test.ts` loads the app with `isTest` forced
  // false so the real limiter runs against it.
  //
  // What the limiter counts is `req.ip`, which is only trustworthy if
  // `TRUST_PROXY` matches the deployment — see the note in `app.ts`.
  skip: () => isTest,
  // Errors must use the same envelope as everything else, not this library's
  // default JSON body.
  handler: (_req, res) => {
    res.status(429).json({
      error: {
        code: "RATE_LIMITED",
        message: "Too many attempts. Please wait a few minutes and try again.",
        details: null,
      },
    });
  },
});

authRouter.post(
  "/register",
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const result = await service.register(validated<RegisterInput>(req, "body"));
    res.status(201).json(result);
  }),
);

authRouter.post(
  "/login",
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    res.json(await service.login(validated<LoginInput>(req, "body")));
  }),
);

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    res.json(await service.getCurrentUser(requireUserId(req)));
  }),
);

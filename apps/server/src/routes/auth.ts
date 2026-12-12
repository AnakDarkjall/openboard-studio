import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../auth/crypto';
import {
  requireAuthenticatedUser,
  resolveAuthFromCookies,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
} from '../auth/middleware';
import type { BoardRepository } from '../repositories/types';
import type { SlidingWindowRateLimiter } from '../security/rateLimiter';

const registerSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address').max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
  displayName: z.string().trim().min(1, 'Display name is required').max(120),
  accentColor: z.string().max(24).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});

const profilePatchSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  accentColor: z.string().max(24).optional(),
});

const passwordResetRequestSchema = z.object({
  email: z.string().trim().email().max(255),
});

const passwordResetConfirmSchema = z.object({
  token: z.string().min(10).max(256),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(128),
});

function setSessionCookie(reply: FastifyReply, rawToken: string): void {
  reply.setCookie(SESSION_COOKIE_NAME, rawToken, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE === 'true',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

function checkAuthRateLimit(
  limiter: SlidingWindowRateLimiter | undefined,
  request: FastifyRequest,
  reply: FastifyReply,
  scope: string
): boolean {
  if (!limiter) return true;
  const decision = limiter.consume(`${scope}:${request.ip}`);
  if (!decision.allowed) {
    reply.header('Retry-After', String(decision.retryAfterSeconds));
    void reply.status(429).send({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again shortly.',
      },
    });
    return false;
  }
  return true;
}

export function registerAuthRoutes(
  app: FastifyInstance,
  repo: BoardRepository,
  rateLimiter?: SlidingWindowRateLimiter
): void {
  app.post('/api/v1/auth/register', async (request, reply) => {
    if (!checkAuthRateLimit(rateLimiter, request, reply, 'register')) return;
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Invalid registration data',
          details: parsed.error.flatten(),
        },
      });
    }

    const existing = await repo.findUserByEmail(parsed.data.email);
    if (existing) {
      return reply.status(409).send({
        error: {
          code: 'EMAIL_EXISTS',
          message: 'An account with this email already exists.',
        },
      });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const created = await repo.createUser({
      email: parsed.data.email,
      passwordHash,
      displayName: parsed.data.displayName,
      accentColor: parsed.data.accentColor,
    });

    const rawToken = generateOpaqueToken(32);
    await repo.createSession(
      created.id,
      hashToken(rawToken),
      new Date(Date.now() + SESSION_TTL_MS)
    );
    setSessionCookie(reply, rawToken);

    const { passwordHash: _omit, ...user } = created;
    return reply.status(201).send({ user });
  });

  app.post('/api/v1/auth/login', async (request, reply) => {
    if (!checkAuthRateLimit(rateLimiter, request, reply, 'login')) return;
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please enter a valid email and password.',
        },
      });
    }

    const found = await repo.findUserByEmail(parsed.data.email);
    if (!found) {
      return reply.status(401).send({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        },
      });
    }

    const ok = await verifyPassword(parsed.data.password, found.passwordHash);
    if (!ok) {
      return reply.status(401).send({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        },
      });
    }

    const rawToken = generateOpaqueToken(32);
    await repo.createSession(
      found.id,
      hashToken(rawToken),
      new Date(Date.now() + SESSION_TTL_MS)
    );
    setSessionCookie(reply, rawToken);

    const { passwordHash: _omit, ...user } = found;
    return { user };
  });

  app.post('/api/v1/auth/logout', async (request, reply) => {
    const ctx = await resolveAuthFromCookies(request.cookies, repo);
    if (ctx.sessionTokenHash) {
      await repo.revokeSession(ctx.sessionTokenHash);
    }
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return { loggedOut: true };
  });

  app.get('/api/v1/auth/me', async (request) => {
    const ctx = await resolveAuthFromCookies(request.cookies, repo);
    return { user: ctx.user };
  });

  app.patch('/api/v1/auth/profile', async (request, reply) => {
    const user = await requireAuthenticatedUser(request, reply, repo);
    if (!user) return;

    const parsed = profilePatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid profile update payload.',
          details: parsed.error.flatten(),
        },
      });
    }

    const updated = await repo.updateUserProfile(user.id, parsed.data);
    if (!updated) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: 'User not found.' },
      });
    }
    return { user: updated };
  });

  app.post('/api/v1/auth/password-reset/request', async (request, reply) => {
    if (!checkAuthRateLimit(rateLimiter, request, reply, 'reset-req')) return;
    const parsed = passwordResetRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please provide a valid email address.',
        },
      });
    }

    const user = await repo.findUserByEmail(parsed.data.email);
    let devResetToken: string | undefined;

    if (user) {
      const rawToken = generateOpaqueToken(24);
      const expiresAt = new Date(Date.now() + 1000 * 60 * 30); // 30 minutes
      await repo.createPasswordResetToken(user.id, hashToken(rawToken), expiresAt);
      app.log.info(
        { email: user.email },
        'Generated password reset token (self-hosted mode)'
      );
      if (process.env.NODE_ENV !== 'production') {
        devResetToken = rawToken;
      }
    }

    return {
      requested: true,
      message:
        'If an account exists for that email, a password reset token has been generated.',
      ...(devResetToken ? { devResetToken } : {}),
    };
  });

  app.post('/api/v1/auth/password-reset/confirm', async (request, reply) => {
    if (!checkAuthRateLimit(rateLimiter, request, reply, 'reset-confirm')) return;
    const parsed = passwordResetConfirmSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message ?? 'Invalid password reset data.',
        },
      });
    }

    const userId = await repo.consumePasswordResetToken(
      hashToken(parsed.data.token)
    );
    if (!userId) {
      return reply.status(400).send({
        error: {
          code: 'INVALID_RESET_TOKEN',
          message: 'Reset token is invalid or expired.',
        },
      });
    }

    const newHash = await hashPassword(parsed.data.newPassword);
    await repo.updateUserPassword(userId, newHash);
    // Revoke existing sessions on password change
    await repo.revokeAllUserSessions(userId);
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });

    return { reset: true };
  });
}

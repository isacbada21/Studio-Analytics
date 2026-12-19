import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getAgentPermissions } from '../services/agentService.ts';
import type { AgentPermissionsRecord } from '../../shared/types.ts';

function timingSafeMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) {
    // Still run timingSafeEqual on equal-length dummy buffer to minimize timing leak
    crypto.timingSafeEqual(a, a);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function isLocalOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // Non-browser local callers (curl, Node, OpenCode)
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && origin.startsWith(appUrl.replace(/\/+$/, ''))) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

export function requireAdminGuard(options: { sensitive?: boolean } = {}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const adminToken = process.env.STUDIO_ADMIN_TOKEN?.trim();
    if (adminToken) {
      const provided = extractBearerToken(req);
      if (!provided || !timingSafeMatch(adminToken, provided)) {
        res.status(401).json({
          error: 'Autenticação administrativa necessária (STUDIO_ADMIN_TOKEN).',
          code: 'ADMIN_AUTH_REQUIRED',
        });
        return;
      }
    }

    if (options.sensitive) {
      const confirm = req.headers['x-studio-confirm'];
      if (confirm !== 'true') {
        res.status(400).json({
          error:
            'Operação sensível exige confirmação explícita (cabeçalho X-Studio-Confirm: true).',
          code: 'CONFIRMATION_REQUIRED',
        });
        return;
      }
    }

    next();
  };
}

export type AgentPermissionKey = keyof Omit<
  AgentPermissionsRecord,
  'updated_at' | 'require_approval_for_sensitive'
>;

export function requireAgentGuard(permissionKey?: AgentPermissionKey) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const agentToken = process.env.OPENCODE_AGENT_TOKEN?.trim();
    const adminToken = process.env.STUDIO_ADMIN_TOKEN?.trim();
    const provided = extractBearerToken(req);

    if (agentToken) {
      const validAgent = provided ? timingSafeMatch(agentToken, provided) : false;
      const validAdmin =
        adminToken && provided ? timingSafeMatch(adminToken, provided) : false;
      if (!validAgent && !validAdmin) {
        res.status(401).json({
          error: 'Token do agente OpenCode inválido ou ausente (OPENCODE_AGENT_TOKEN).',
          code: 'AGENT_AUTH_REQUIRED',
        });
        return;
      }
    }

    if (permissionKey) {
      const perms = getAgentPermissions();
      if (!perms[permissionKey]) {
        res.status(403).json({
          error: `Permissão "${permissionKey}" desativada nas configurações de segurança do STUDIO OS.`,
          code: 'AGENT_PERMISSION_DENIED',
        });
        return;
      }
    }

    next();
  };
}

import type { UserRole } from '@prisma/client';
import { ApiError } from './http';
export function assertRole(actual: UserRole, allowed: UserRole[]) { if (!allowed.includes(actual)) throw new ApiError(403, 'You do not have permission to perform this action.', 'FORBIDDEN'); }
export function assertStoreOwner(actualDeveloperId: string, expectedDeveloperId: string) { if (actualDeveloperId !== expectedDeveloperId) throw new ApiError(404, 'Store not found.', 'NOT_FOUND'); }

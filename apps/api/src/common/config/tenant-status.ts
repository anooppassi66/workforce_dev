import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const TENANT_DISABLED_MESSAGE =
  'This company account is disabled. Please contact your provider.';

/** False when the company was disabled or deleted by a super admin. */
export async function isTenantActive(tenantId: string): Promise<boolean> {
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, isActive: true, deletedAt: null },
    select: { id: true },
  });
  return !!tenant;
}

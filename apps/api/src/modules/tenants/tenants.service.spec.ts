import { BadRequestException, ConflictException } from '@nestjs/common';
import { createMockPrisma, MockPrismaService } from '../../../test/prisma-mock';
import { TENANT_A, TENANT_B } from '../../../test/fixtures';
import { TenantsService } from './tenants.service';

describe('TenantsService', () => {
  let service: TenantsService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new TenantsService(prisma as any);
  });

  const dto = { name: 'New Co', slug: 'new-co', adminName: 'Jane', adminEmail: 'Jane@New.co' };

  it('creates the company together with its first admin', async () => {
    await service.create(dto);
    expect(prisma.tenant.create).toHaveBeenCalledWith({
      data: {
        name: 'New Co',
        slug: 'new-co',
        users: { create: { email: 'jane@new.co', name: 'Jane', role: 'ADMIN', emailVerified: true } },
      },
    });
  });

  it('refuses an admin email that any company already uses', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'u1' });
    await expect(service.create(dto)).rejects.toThrow(ConflictException);
    expect(prisma.tenant.create).not.toHaveBeenCalled();
  });

  it('signs everyone out when a company is disabled', async () => {
    prisma.tenant.findFirst.mockResolvedValue(TENANT_B);
    await service.update(TENANT_B.id, { isActive: false }, TENANT_A.id);
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { user: { tenantId: TENANT_B.id } } });
  });

  it.each(['update', 'remove'])('refuses to disable your own company (%s)', async (via) => {
    prisma.tenant.findFirst.mockResolvedValue(TENANT_A);
    const attempt = via === 'update'
      ? service.update(TENANT_A.id, { isActive: false }, TENANT_A.id)
      : service.remove(TENANT_A.id, TENANT_A.id);
    await expect(attempt).rejects.toThrow(BadRequestException);
    expect(prisma.tenant.update).not.toHaveBeenCalled();
  });
});

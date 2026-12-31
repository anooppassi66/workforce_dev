import { ConflictException, ForbiddenException } from '@nestjs/common';
import { createMockPrisma, MockPrismaService } from '../../../test/prisma-mock';
import { SettingsService } from './settings.service';

describe('SettingsService', () => {
  let service: SettingsService;
  let prisma: MockPrismaService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new SettingsService(prisma as any, {} as any);
  });

  it('refuses to promote anyone to OWNER, including yourself', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'admin', role: 'ADMIN' });
    await expect(service.updateUser('t', 'admin', { role: 'OWNER' }, 'admin')).rejects.toThrow(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses to invite an email that already has a login in another company', async () => {
    prisma.user.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'other-company-user' });
    const invite = { email: 'a@b.co', name: 'A', role: 'MEMBER', password: 'Str0ng!pass' };
    await expect(service.inviteUser('t', invite)).rejects.toThrow(ConflictException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('ends the sessions of a deactivated user', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'u', role: 'MEMBER' });
    await service.deactivateUser('t', 'u', 'admin');
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u' } });
  });

  it('refuses to change or deactivate an OWNER account', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'owner', role: 'OWNER' });
    await expect(service.updateUser('t', 'owner', { role: 'MEMBER' }, 'admin')).rejects.toThrow(ForbiddenException);
    await expect(service.deactivateUser('t', 'owner', 'admin')).rejects.toThrow(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});

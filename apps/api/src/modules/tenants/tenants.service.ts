import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma';
import { assertLoginEmailFree } from '../../common/utils/login-email';
import { CreateTenantDto } from './dto/create-tenant.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';

@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateTenantDto) {
    // Check slug uniqueness
    const existing = await this.prisma.tenant.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) {
      throw new ConflictException(`Tenant with slug "${dto.slug}" already exists`);
    }

    const { adminName, adminEmail, ...tenant } = dto;
    const email = adminEmail.trim().toLowerCase();
    await assertLoginEmailFree(this.prisma, email);

    return this.prisma.tenant.create({
      data: {
        ...tenant,
        users: { create: { email, name: adminName, role: 'ADMIN', emailVerified: true } },
      },
    });
  }

  async findAll(params: {
    page?: number;
    limit?: number;
    search?: string;
  }) {
    const { page = 1, limit = 20, search } = params;
    const skip = (page - 1) * limit;

    const where = {
      deletedAt: null,
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' as const } },
          { slug: { contains: search, mode: 'insensitive' as const } },
        ],
      }),
    };

    const [data, total] = await Promise.all([
      this.prisma.tenant.findMany({
        where,
        skip,
        take: Math.min(limit, 100),
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: {
              users: { where: { deletedAt: null } },
              employees: { where: { deletedAt: null } },
            },
          },
        },
      }),
      this.prisma.tenant.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id, deletedAt: null },
      include: {
        _count: {
          select: { users: true, employees: true },
        },
      },
    });
    if (!tenant) {
      throw new NotFoundException(`Tenant #${id} not found`);
    }
    return tenant;
  }

  async update(id: string, dto: UpdateTenantDto, actingTenantId: string) {
    await this.findOne(id); // ensure exists
    if (dto.isActive === false) this.assertNotOwnTenant(id, actingTenantId);
    const tenant = await this.prisma.tenant.update({
      where: { id },
      data: dto,
    });
    if (dto.isActive === false) await this.signOutTenant(id);
    return tenant;
  }

  async remove(id: string, actingTenantId: string) {
    await this.findOne(id); // ensure exists
    this.assertNotOwnTenant(id, actingTenantId);
    // Soft delete
    const tenant = await this.prisma.tenant.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.signOutTenant(id);
    return tenant;
  }

  private assertNotOwnTenant(id: string, actingTenantId: string) {
    if (id === actingTenantId) {
      throw new BadRequestException('You cannot disable your own company');
    }
  }

  /** New sign-ins are refused by isTenantActive; this ends the current ones. */
  private async signOutTenant(tenantId: string) {
    await this.prisma.session.deleteMany({ where: { user: { tenantId } } });
  }

  async restore(id: string) {
    const tenant = await this.prisma.tenant.findFirst({
      where: { id, deletedAt: { not: null } },
    });
    if (!tenant) {
      throw new NotFoundException(`Deleted tenant #${id} not found`);
    }
    return this.prisma.tenant.update({
      where: { id },
      data: { deletedAt: null },
    });
  }
}

import { ConflictException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Sign-in looks users up by email alone, so an email may hold only one login
 * across all companies. Soft-deleted users still hold theirs, because sign-in
 * finds them too.
 */
export async function assertLoginEmailFree(
  prisma: Pick<PrismaClient, 'user'>,
  email: string,
): Promise<void> {
  const holder = await prisma.user.findFirst({
    where: { email: { equals: email.trim(), mode: 'insensitive' } },
    select: { id: true },
  });
  if (holder) {
    throw new ConflictException(`The email "${email}" is already used by another account`);
  }
}

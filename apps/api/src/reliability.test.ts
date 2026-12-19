import dotenv from 'dotenv';
import { randomInt } from 'node:crypto';
dotenv.config({ path: new URL('../../../.env', import.meta.url) });
import { describe, expect, it } from 'vitest';
import { prisma, ReservationStatus } from '@agentsphere/database';

describe('PostgreSQL budget reservation reliability', () => {
  it('prevents concurrent overspending and preserves reconciliation idempotency', async () => {
    const tenant = await prisma.tenant.findFirstOrThrow({ where: { slug: 'apex-fintech' } });
    const periodStart = new Date(Date.UTC(2200, 0, 1) + randomInt(1, 1_000_000_000));
    const periodEnd = new Date(periodStart.getTime() + 31 * 86_400_000);
    const limit = await prisma.budgetLimit.create({ data: { tenantId: tenant.id, period: 'MONTHLY', limitMicrocents: 100, periodStart, periodEnd } });
    const attempts = await Promise.all(Array.from({ length: 10 }, async () => prisma.budgetLimit.updateMany({ where: { id: limit.id, reservedMicrocents: { lte: 40 } }, data: { reservedMicrocents: { increment: 60 } } })));
    expect(attempts.filter(result => result.count === 1)).toHaveLength(1);
    const afterReserve = await prisma.budgetLimit.findUniqueOrThrow({ where: { id: limit.id } });
    expect(afterReserve.reservedMicrocents).toBe(60);
    const user = await prisma.user.findFirstOrThrow({ where: { email: 'demo@agentsphere.local' } });
    const execution = await prisma.execution.create({ data: { tenantId: tenant.id, startedById: user.id, status: 'COMPLETED', correlationId: `reliability-${Date.now()}`, inputPayload: {}, outputPayload: {} } });
    const reservation = await prisma.budgetReservation.create({ data: { tenantId: tenant.id, budgetLimitId: limit.id, executionId: execution.id, reservedMicrocents: 60, expiresAt: new Date('2099-01-02T00:00:00.000Z') } });
    const reconciled = await prisma.budgetReservation.updateMany({ where: { id: reservation.id, status: ReservationStatus.RESERVED }, data: { status: ReservationStatus.RECONCILED, actualMicrocents: 25, reconciledAt: new Date() } });
    const replay = await prisma.budgetReservation.updateMany({ where: { id: reservation.id, status: ReservationStatus.RESERVED }, data: { status: ReservationStatus.RECONCILED, actualMicrocents: 25 } });
    expect(reconciled.count).toBe(1);
    expect(replay.count).toBe(0);
    await prisma.budgetLimit.update({ where: { id: limit.id }, data: { reservedMicrocents: 0, spentMicrocents: 25 } });
    await prisma.budgetReservation.delete({ where: { id: reservation.id } });
    await prisma.execution.delete({ where: { id: execution.id } });
    await prisma.budgetLimit.delete({ where: { id: limit.id } });
  }, 30000);
});

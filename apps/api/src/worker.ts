import 'dotenv/config';
import { Queue, Worker } from 'bullmq';
import { prisma, JobStatus, OutboxStatus } from '@agentsphere/database';

const connection = { url: process.env.REDIS_URL ?? 'redis://127.0.0.1:6389' };
export const agentsphereQueue = new Queue('agentsphere', { connection });

export const worker = new Worker('agentsphere', async job => {
  if (job.name === 'outbox-dispatch') {
    const event = await prisma.outboxEvent.findUnique({ where: { id: job.data.eventId } });
    if (!event || event.status === OutboxStatus.DISPATCHED) return { skipped: true };
    await prisma.outboxEvent.update({ where: { id: event.id }, data: { status: OutboxStatus.DISPATCHED, dispatchedAt: new Date(), attempts: { increment: 1 } } });
    return { dispatched: event.id };
  }
  if (job.name === 'ingestion') {
    const task = await prisma.ingestionJob.findUnique({ where: { id: job.data.ingestionJobId } });
    if (!task || task.status === 'COMPLETED') return { skipped: true };
    await prisma.ingestionJob.update({ where: { id: task.id }, data: { status: 'COMPLETED', completedAt: new Date() } });
    return { completed: task.id };
  }
  throw new Error(`Unsupported job ${job.name}`);
}, { connection, concurrency: 4 });

worker.on('failed', async (job, error) => { if (job) console.error(`AgentSphere job ${job.id} failed`, error.message); });
console.log('AgentSphere BullMQ worker started');

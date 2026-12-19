import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { Queue, QueueEvents, Worker } from 'bullmq';
import dotenv from 'dotenv';
import { expect, it } from 'vitest';

dotenv.config({ path: new URL('../../../.env', import.meta.url) });

it('recovers a stalled job when a BullMQ worker disappears before acknowledgement', async () => {
  const connection = { url: process.env.REDIS_URL ?? 'redis://127.0.0.1:6389' };
  const queueName = 'agentsphere-recovery-test-' + randomUUID();
  const queue = new Queue(queueName, { connection });
  const events = new QueueEvents(queueName, { connection });
  const options = { connection, lockDuration: 1000, stalledInterval: 500 };
  const first = new Worker(queueName, () => new Promise(() => undefined), options);
  let replacement: Worker | undefined;
  try {
    await events.waitUntilReady();
    const active = once(first, 'active');
    const job = await queue.add('recovery-fixture', { expected: 'recovered' });
    await active;
    await first.close(true);
    replacement = new Worker(queueName, async candidate => candidate.data.expected, options);
    expect(await job.waitUntilFinished(events, 8000)).toBe('recovered');
    expect((await queue.getJob(job.id!))?.attemptsStarted).toBe(2);
  } finally {
    await first.close(true);
    await replacement?.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  }
}, 15000);

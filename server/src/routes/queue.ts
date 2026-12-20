import { Router } from 'express';
import { z } from 'zod';
import { QueueStatus } from '@prisma/client';
import { io, prisma } from '../index.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';

const router = Router();

const joinQueueSchema = z.object({
  shopId: z.string().min(1),
  customerName: z.string().min(1),
  phone: z.string().optional(),
  serviceId: z.string().min(1),
  barberId: z.string().optional(),
  type: z.enum(['WALK_IN', 'APPOINTMENT']).optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(['WAITING', 'SERVING', 'COMPLETED', 'SKIPPED', 'CANCELLED']),
  barberId: z.string().nullable().optional(),
  chairNo: z.number().int().min(1).max(50).nullable().optional(),
});

router.get('/:shopId', async (req, res) => {
  const shopId = String(req.params.shopId);
  try {
    const items = await prisma.queueItem.findMany({
      where: {
        shopId,
        status: { in: [QueueStatus.WAITING, QueueStatus.SERVING] },
      },
      include: {
        service: { select: { id: true, name: true, durationMin: true, price: true } },
        barber: { select: { id: true, name: true, chairNo: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return res.json({ items });
  } catch (err) {
    console.error('Fetch queue error:', err);
    return res.status(500).json({ message: 'Failed to fetch queue' });
  }
});

router.post('/join', async (req, res) => {
  const parsed = joinQueueSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Validation failed', errors: parsed.error.flatten() });
  }

  const { shopId, customerName, phone, serviceId, barberId, type } = parsed.data;

  try {
    const service = await prisma.service.findFirst({
      where: { id: serviceId, shopId, isActive: true },
    });
    if (!service) {
      return res.status(404).json({ message: 'Service not found for this shop' });
    }

    const [totalCount, waitingItems] = await Promise.all([
      prisma.queueItem.count({ where: { shopId } }),
      prisma.queueItem.findMany({
        where: { shopId, status: { in: [QueueStatus.WAITING, QueueStatus.SERVING] } },
        include: { service: { select: { durationMin: true } } },
      }),
    ]);

    const estWaitMin = waitingItems.reduce((sum, item) => sum + item.service.durationMin, 0);
    const ticketCode = `Q-${String(totalCount + 1).padStart(3, '0')}`;

    const item = await prisma.queueItem.create({
      data: {
        shopId,
        ticketCode,
        customerName,
        phone: phone ?? null,
        serviceId,
        barberId: barberId ?? null,
        type: type ?? 'WALK_IN',
        status: QueueStatus.WAITING,
        estWaitMin,
      },
      include: {
        service: { select: { id: true, name: true, durationMin: true, price: true } },
        barber: { select: { id: true, name: true, chairNo: true } },
      },
    });

    io.to(`shop:${shopId}`).emit('queue:updated', { shopId, item });
    return res.status(201).json({ item });
  } catch (err) {
    console.error('Join queue error:', err);
    return res.status(500).json({ message: 'Failed to join queue' });
  }
});

router.patch('/:id/status', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const parsed = updateStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Validation failed', errors: parsed.error.flatten() });
  }

  const now = new Date();
  const nextStatus = QueueStatus[parsed.data.status];
  const data: {
    status: QueueStatus;
    barberId?: string | null;
    chairNo?: number | null;
    startedAt?: Date;
    completedAt?: Date;
  } = {
    status: nextStatus,
  };

  if (parsed.data.barberId !== undefined) {
    data.barberId = parsed.data.barberId;
  }
  if (parsed.data.chairNo !== undefined) {
    data.chairNo = parsed.data.chairNo;
  }
  if (nextStatus === QueueStatus.SERVING) {
    data.startedAt = now;
    if (parsed.data.barberId === undefined && req.user?.role === 'BARBER') {
      data.barberId = req.user.userId;
    }
  }
  if (nextStatus === QueueStatus.COMPLETED) {
    data.completedAt = now;
  }

  try {
    const existing = await prisma.queueItem.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: 'Queue item not found' });
    }

    if (req.user && existing.shopId !== req.user.shopId && req.user.role !== 'OWNER') {
      return res.status(403).json({ message: 'Forbidden for this shop' });
    }

    const item = await prisma.queueItem.update({
      where: { id },
      data,
      include: {
        service: { select: { id: true, name: true, durationMin: true, price: true } },
        barber: { select: { id: true, name: true, chairNo: true } },
      },
    });

    io.to(`shop:${item.shopId}`).emit('queue:updated', { shopId: item.shopId, item });
    if (item.status === QueueStatus.SERVING) {
      io.to(`shop:${item.shopId}`).emit('ticket:called', { shopId: item.shopId, item });
    }

    return res.json({ item });
  } catch (err) {
    console.error('Update queue status error:', err);
    return res.status(500).json({ message: 'Failed to update queue item' });
  }
});

export default router;

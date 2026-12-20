import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../index.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';

const router = Router();

const createServiceSchema = z.object({
  shopId: z.string().min(1),
  name: z.string().min(2),
  durationMin: z.number().int().min(5).max(300).optional(),
  price: z.number().nonnegative(),
});

const updateServiceSchema = z.object({
  name: z.string().min(2).optional(),
  durationMin: z.number().int().min(5).max(300).optional(),
  price: z.number().nonnegative().optional(),
  isActive: z.boolean().optional(),
});

function canManageShop(req: AuthRequest, shopId: string) {
  const user = req.user as { role?: string; shopId?: string | null } | undefined;
  if (!user) return false;
  const role = String(user.role ?? '');
  if (role !== 'OWNER' && role !== 'ADMIN') return false;
  return role === 'OWNER' || user.shopId === shopId;
}

router.get('/:shopId', async (req, res) => {
  const shopId = String(req.params.shopId);
  try {
    const services = await prisma.service.findMany({
      where: { shopId, isActive: true },
      orderBy: { name: 'asc' },
    });
    return res.json({ services });
  } catch (err) {
    console.error('Fetch services error:', err);
    return res.status(500).json({ message: 'Failed to fetch services' });
  }
});

router.post('/', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createServiceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Validation failed', errors: parsed.error.flatten() });
  }

  const { shopId, name, durationMin, price } = parsed.data;

  if (!canManageShop(req, shopId)) {
    return res.status(403).json({ message: 'Forbidden for this shop' });
  }

  try {
    const service = await prisma.service.create({
      data: {
        shopId,
        name: name.trim(),
        durationMin: durationMin ?? 25,
        price,
        isActive: true,
      },
    });
    return res.status(201).json({ service });
  } catch (err) {
    console.error('Create service error:', err);
    return res.status(500).json({ message: 'Failed to create service' });
  }
});

router.patch('/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const parsed = updateServiceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Validation failed', errors: parsed.error.flatten() });
  }

  try {
    const existing = await prisma.service.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: 'Service not found' });
    }
    if (!canManageShop(req, existing.shopId)) {
      return res.status(403).json({ message: 'Forbidden for this shop' });
    }

    const service = await prisma.service.update({
      where: { id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name.trim() } : {}),
        ...(parsed.data.durationMin !== undefined ? { durationMin: parsed.data.durationMin } : {}),
        ...(parsed.data.price !== undefined ? { price: parsed.data.price } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
      },
    });
    return res.json({ service });
  } catch (err) {
    console.error('Update service error:', err);
    return res.status(500).json({ message: 'Failed to update service' });
  }
});

router.delete('/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);

  try {
    const existing = await prisma.service.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ message: 'Service not found' });
    }
    if (!canManageShop(req, existing.shopId)) {
      return res.status(403).json({ message: 'Forbidden for this shop' });
    }

    // Soft-delete so historical queue tickets keep their service reference
    await prisma.service.update({
      where: { id },
      data: { isActive: false },
    });
    return res.json({ message: 'Service deactivated' });
  } catch (err) {
    console.error('Delete service error:', err);
    return res.status(500).json({ message: 'Failed to delete service' });
  }
});

export default router;

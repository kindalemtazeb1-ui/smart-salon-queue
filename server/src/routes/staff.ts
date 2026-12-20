import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { prisma } from '../index.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';

const router = Router();

const ROLE_VALUES = ['OWNER', 'ADMIN', 'STAFF', 'RECEPTION', 'BARBER'] as const;

const createStaffSchema = z.object({
  shopId: z.string().min(1),
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(ROLE_VALUES).default('BARBER'),
  chairNo: z.number().int().min(1).max(50).optional(),
});

const updateStaffSchema = z.object({
  chairNo: z.number().int().min(1).max(50).nullable().optional(),
  isActive: z.boolean().optional(),
  role: z.enum(ROLE_VALUES).optional(),
});

function canManageShop(req: AuthRequest, shopId: string) {
  const user = req.user as { role?: string; shopId?: string | null } | undefined;
  if (!user) return false;
  const role = String(user.role ?? '');
  if (role !== 'OWNER' && role !== 'ADMIN') return false;
  return role === 'OWNER' || user.shopId === shopId;
}

router.get('/:shopId', requireAuth, async (req: AuthRequest, res) => {
  const shopId = String(req.params.shopId);
  if (!canManageShop(req, shopId)) {
    return res.status(403).json({ message: 'Forbidden' });
  }
  try {
    const staff = await prisma.user.findMany({
      where: { shopId },
      select: { id: true, name: true, email: true, role: true, chairNo: true, isActive: true },
      orderBy: { name: 'asc' },
    });
    return res.json({ staff });
  } catch (err) {
    console.error('Fetch staff error:', err);
    return res.status(500).json({ message: 'Failed to load staff' });
  }
});

router.post('/', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createStaffSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Validation failed', errors: parsed.error.flatten() });
  }
  const { shopId, name, email, password, role, chairNo } = parsed.data;
  if (!canManageShop(req, shopId)) {
    return res.status(403).json({ message: 'Forbidden' });
  }
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const member = await prisma.user.create({
      data: {
        shopId,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        passwordHash,
        role: role as Role,
        chairNo: chairNo ?? null,
        isActive: true,
      },
      select: { id: true, name: true, email: true, role: true, chairNo: true, isActive: true },
    });
    return res.status(201).json({ staff: member });
  } catch (err) {
    console.error('Create staff error:', err);
    return res.status(500).json({ message: 'Failed to create staff member' });
  }
});

router.patch('/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const parsed = updateStaffSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Validation failed', errors: parsed.error.flatten() });
  }
  try {
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ message: 'Staff not found' });
    if (!canManageShop(req, existing.shopId)) return res.status(403).json({ message: 'Forbidden' });

    const member = await prisma.user.update({
      where: { id },
      data: {
        ...(parsed.data.chairNo !== undefined ? { chairNo: parsed.data.chairNo } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        ...(parsed.data.role !== undefined ? { role: parsed.data.role as Role } : {}),
      },
      select: { id: true, name: true, email: true, role: true, chairNo: true, isActive: true },
    });
    return res.json({ staff: member });
  } catch (err) {
    console.error('Update staff error:', err);
    return res.status(500).json({ message: 'Failed to update staff member' });
  }
});

export default router;

import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../index.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(['OWNER', 'RECEPTION', 'BARBER']).optional(),
  shopId: z.string().min(1).optional(),
  shopName: z.string().min(2).optional(),
  shopSlug: z.string().min(2).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function signToken(payload: { userId: string; shopId: string; role: string }) {
  const secret = process.env.JWT_SECRET || 'dev-secret';
  return jwt.sign(payload, secret, { expiresIn: '7d' });
}

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Validation failed', errors: parsed.error.flatten() });
  }

  const { name, email, password, role, shopId, shopName, shopSlug } = parsed.data;

  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ message: 'Email already registered' });
    }

    let targetShopId = shopId;
    let resolvedRole = role ?? 'BARBER';

    if (!targetShopId) {
      if (!shopName || !shopSlug) {
        return res.status(400).json({
          message: 'Provide shopId, or provide shopName and shopSlug to create a new shop',
        });
      }

      const existingShop = await prisma.shop.findUnique({ where: { slug: shopSlug } });
      if (existingShop) {
        return res.status(409).json({ message: 'Shop slug already exists' });
      }

      const createdShop = await prisma.shop.create({
        data: { name: shopName, slug: shopSlug },
      });
      targetShopId = createdShop.id;
      resolvedRole = 'OWNER';
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        shopId: targetShopId,
        name,
        email,
        passwordHash,
        role: resolvedRole,
      },
      select: {
        id: true,
        shopId: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    const token = signToken({ userId: user.id, shopId: user.shopId, role: user.role });
    return res.status(201).json({ user, token });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ message: 'Failed to register user' });
  }
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: 'Validation failed', errors: parsed.error.flatten() });
  }

  const { email, password } = parsed.data;

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = signToken({ userId: user.id, shopId: user.shopId, role: user.role });
    return res.json({
      user: {
        id: user.id,
        shopId: user.shopId,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      token,
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Failed to log in' });
  }
});

export default router;

import express, { type Request, type Response } from 'express';
import http from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import { Server } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import authRoutes from './routes/auth.js';
import servicesRoutes from './routes/services.js';
import queueRoutes from './routes/queue.js';
import staffRoutes from './routes/staff.js';

dotenv.config();

const app = express();
const server = http.createServer(app);

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const prisma = globalForPrisma.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_ORIGIN || '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  },
});

app.use(cors());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/services', servicesRoutes);
app.use('/api/queue', queueRoutes);
app.use('/api/staff', staffRoutes);

app.get('/health', async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('Healthcheck DB error:', err);
    res.status(500).json({ status: 'error', message: 'Database connection failed' });
  }
});

io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  socket.on('join-shop', (shopId: string) => {
    if (typeof shopId === 'string' && shopId.trim()) {
      socket.join(`shop:${shopId.trim()}`);
    }
  });

  // Backward compatibility if a client still sends join-salon
  socket.on('join-salon', (salonId: string) => {
    if (typeof salonId === 'string' && salonId.trim()) {
      socket.join(`shop:${salonId.trim()}`);
    }
  });

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
  });
});

const PORT = Number(process.env.PORT) || 4000;

async function start() {
  try {
    await prisma.$connect();
    server.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    await prisma.$disconnect();
    process.exit(1);
  }
}

start();

export { app, server, io, prisma };

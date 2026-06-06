import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import cors from '@fastify/cors';
import { loadPlatformEnv } from '@floorsignal/config';
import { AppModule } from './app.module.js';

const env = loadPlatformEnv();
const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ logger: false }));

await app.register(cors, {
  origin: true,
  credentials: true
});

app.setGlobalPrefix('api');
await app.listen(env.FLOORSIGNAL_API_PORT, '0.0.0.0');
console.log(`FloorSignal API listening on http://localhost:${env.FLOORSIGNAL_API_PORT}/api`);

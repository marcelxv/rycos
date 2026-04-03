import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'

async function bootstrap(): Promise<void> {
  process.env.WORKER_MODE = 'true'
  await NestFactory.createApplicationContext(AppModule)
}

bootstrap()


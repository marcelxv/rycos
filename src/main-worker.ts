import 'reflect-metadata'
import { createServer } from 'node:http'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'

async function bootstrap(): Promise<void> {
  process.env.WORKER_MODE = 'true'
  await NestFactory.createApplicationContext(AppModule)

  const port = Number(process.env.PORT ?? 4010)
  const host = process.env.HOST ?? '0.0.0.0'
  createServer((req, res) => {
    if (req.url?.startsWith('/health')) {
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ status: 'ok' }))
      return
    }

    res.statusCode = 404
    res.end()
  }).listen(port, host)
}

bootstrap()


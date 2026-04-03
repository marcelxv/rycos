import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { ValidationPipe } from '@nestjs/common'
import { NestExpressApplication } from '@nestjs/platform-express'
import compression from 'compression'
import helmet from 'helmet'
import { join } from 'node:path'
import { AppModule } from './app.module'

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule)

  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }))

  app.enableCors()
  app.use(helmet({ contentSecurityPolicy: false }))
  app.use(compression())

  // Serve demo UI at /demo
  app.useStaticAssets(join(process.cwd(), 'demo'), { prefix: '/demo' })

  const port = Number(process.env.PORT ?? 4010)
  const host = process.env.HOST ?? '0.0.0.0'
  await app.listen(port, host)
}

bootstrap()

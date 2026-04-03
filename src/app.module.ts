import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { DatabaseModule } from './database/database.module'
import { HealthController } from './health/health.controller'
import { UsersController } from './users/users.controller'
import { UsersService } from './users/users.service'
import { ValidationsController } from './validations/validations.controller'
import { ValidationsService } from './validations/validations.service'
import PgBoss from 'pg-boss'
import { ValidationWorker } from './validations/validation.worker'
import { PG_BOSS } from './jobs/boss.token'
import { VALIDATION_PROCESS_QUEUE } from './validations/validation-job'
import { LlmModule } from './llm/llm.module'
import { RycosController } from './rycos/rycos.controller'
import { RycosService } from './rycos/rycos.service'

async function createBoss(): Promise<PgBoss> {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required')
  }

  const schema = process.env.JOBS_SCHEMA ?? 'rycos_jobs'
  const boss = new PgBoss({ 
    connectionString: databaseUrl, 
    schema,
    application_name: 'rycos',
    max: 10,
  })
  
  boss.on('error', (error) => console.error('PgBoss error:', error))
  
  await boss.start()
  console.log('PgBoss started successfully')

  // Proativamente criar a fila para garantir que ela exista antes do primeiro 'send'
  try {
    await boss.createQueue(VALIDATION_PROCESS_QUEUE)
    console.log(`Queue ${VALIDATION_PROCESS_QUEUE} ensured/created`)
  } catch (err) {
    console.log(`Note: Queue ${VALIDATION_PROCESS_QUEUE} already exists or error creating it`)
  }

  return boss
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    DatabaseModule,
    LlmModule,
  ],
  controllers: [HealthController, UsersController, ValidationsController, RycosController],
  providers: [
    UsersService,
    ValidationsService,
    RycosService,
    ValidationWorker,
    {
      provide: PG_BOSS,
      useFactory: async () => await createBoss(),
    },
  ],
})
export class AppModule {}

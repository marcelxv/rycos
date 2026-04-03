import { plainToInstance } from 'class-transformer'
import { IsInt, IsOptional, IsString, Min } from 'class-validator'

export class Env {
  @IsString()
  public DATABASE_URL!: string

  @IsInt()
  @Min(1)
  public PORT!: number

  @IsString()
  public UPLOAD_DIR!: string

  @IsInt()
  @Min(1)
  public JOBS_CONCURRENCY!: number

  @IsString()
  public DEEPSEEK_API_KEY!: string

  @IsString()
  public LLM_PROVIDER!: 'deepseek' | 'openai' | 'anthropic' | 'gemini'

  @IsString()
  @IsOptional()
  public WORKER_MODE?: string
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const env = plainToInstance(Env, raw, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  })

  return env
}


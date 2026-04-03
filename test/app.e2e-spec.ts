import { Test, TestingModule } from '@nestjs/testing'
import { INestApplication, ValidationPipe } from '@nestjs/common'
import request from 'supertest'
import { AppModule } from '../src/app.module'
import { PrismaService } from '../src/database/prisma.service'
import { PG_BOSS } from '../src/jobs/boss.token'
import { LlmService } from '../src/llm/llm.service'

describe('AppController (e2e)', () => {
  let app: INestApplication
  let prisma: PrismaService

  const mockBoss = {
    start: jest.fn().mockResolvedValue(undefined),
    send: jest.fn().mockResolvedValue('job-id'),
    work: jest.fn().mockResolvedValue(undefined),
  }

  const mockLlmService = {
    extractDocumentData: jest.fn().mockResolvedValue({
      documentType: 'NFE',
      state: 'SP',
      accessKey: '35231012345678901234550010000000011234567890',
      issuerCnpj: '12345678000199',
      recipientCnpjCpf: '12345678901',
      totalValue: 100.0,
      issueDate: '2023-10-01T10:00:00-03:00',
    }),
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PG_BOSS)
      .useValue(mockBoss)
      .overrideProvider(LlmService)
      .useValue(mockLlmService)
      .compile()

    app = moduleFixture.createNestApplication()
    app.useGlobalPipes(new ValidationPipe())
    await app.init()

    prisma = moduleFixture.get<PrismaService>(PrismaService)
  })

  afterAll(async () => {
    await app.close()
  })

  describe('Users Flow', () => {
    it('/api/users (POST) - should create a user', async () => {
      const email = `test-${Date.now()}@example.com`
      const response = await request(app.getHttpServer())
        .post('/api/users')
        .send({ email, cpfCnpj: '12345678901' })
        .expect(201)

      expect(response.body).toHaveProperty('id')
      expect(response.body.email).toBe(email)
    })
  })

  describe('Validations Flow', () => {
    let userId: string

    beforeAll(async () => {
      const user = await prisma.user.create({
        data: { email: `val-${Date.now()}@example.com`, cpfCnpj: '12345678901' },
      })
      userId = user.id
    })

    it('/api/validations (POST) - should upload and queue validation', async () => {
      const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
        <nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">
          <NFe><infNFe Id="NFe35231012345678901234550010000000011234567890">
            <emit><CNPJ>12345678000199</CNPJ></emit>
            <dest><CNPJ>12345678901</CNPJ></dest>
            <ide><dhEmi>2023-10-01T10:00:00-03:00</dhEmi></ide>
            <total><ICMSTot><vNF>100.00</vNF></ICMSTot></total>
          </infNFe></NFe>
        </nfeProc>`

      const response = await request(app.getHttpServer())
        .post('/api/validations')
        .field('userId', userId)
        .attach('file', Buffer.from(xmlContent), 'nfe.xml')
        .expect(201)

      expect(response.body).toHaveProperty('id')
      expect(response.body.status).toBe('QUEUED')
    })

    it('/api/validations/:id (GET) - should return validation status', async () => {
      const file = await prisma.file.create({
        data: {
          storageUri: '/tmp/test.xml',
          mimeType: 'application/xml',
          sha256: 'abc',
        },
      })

      const validation = await prisma.validation.create({
        data: {
          user: { connect: { id: userId } },
          file: { connect: { id: file.id } },
          inputType: 'NFE_XML',
          status: 'QUEUED',
        },
      })

      const response = await request(app.getHttpServer())
        .get(`/api/validations/${validation.id}`)
        .expect(200)

      expect(response.body.id).toBe(validation.id)
      expect(response.body.status).toBe('QUEUED')
    })

    it('/api/validations (POST) - should upload and queue SCAN validation', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/validations')
        .field('userId', userId)
        .field('inputType', 'SCAN')
        .attach('file', Buffer.from('fake-image-content'), 'invoice.jpg')
        .expect(201)

      expect(response.body).toHaveProperty('id')
      expect(response.body.status).toBe('QUEUED')
    })
  })

  describe('Health Check', () => {
    it('/health (GET)', () => {
      return request(app.getHttpServer())
        .get('/health')
        .expect(200)
        .expect({ status: 'ok' })
    })
  })
})

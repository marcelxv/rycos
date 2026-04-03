import { Test, TestingModule } from '@nestjs/testing'
import { ValidationWorker } from './validation.worker'
import { PrismaService } from '../database/prisma.service'
import { PG_BOSS } from '../jobs/boss.token'
import { LlmService } from '../llm/llm.service'
import * as fs from 'node:fs/promises'
import * as nfeXml from './nfe/nfeXml'
import * as accessKey from './nfe/accessKey'
import * as accessKeyDecoder from './nfe/accessKeyDecoder'
import { VALIDATION_PROCESS_QUEUE } from './validation-job'

jest.mock('node:fs/promises')
jest.mock('./nfe/nfeXml')
jest.mock('./nfe/accessKey')
jest.mock('./nfe/accessKeyDecoder')

describe('ValidationWorker', () => {
  let worker: ValidationWorker
  let prisma: PrismaService
  let boss: any
  let llmService: LlmService

  const mockPrisma = {
    validation: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  }

  const mockBoss = {
    work: jest.fn(),
  }

  const mockLlmService = {
    extractDocumentData: jest.fn(),
  }

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ValidationWorker,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
        {
          provide: PG_BOSS,
          useValue: mockBoss,
        },
        {
          provide: LlmService,
          useValue: mockLlmService,
        },
      ],
    }).compile()

    worker = module.get<ValidationWorker>(ValidationWorker)
    prisma = module.get<PrismaService>(PrismaService)
    boss = module.get(PG_BOSS)
    llmService = module.get<LlmService>(LlmService)
  })

  afterEach(() => {
    jest.clearAllMocks()
    delete process.env.WORKER_MODE
  })

  it('should be defined', () => {
    expect(worker).toBeDefined()
  })

  describe('onModuleInit', () => {
    it('should register boss.work when WORKER_MODE is true', async () => {
      process.env.WORKER_MODE = 'true'
      process.env.JOBS_CONCURRENCY = '10'

      await worker.onModuleInit()

      expect(mockBoss.work).toHaveBeenCalledWith(
        VALIDATION_PROCESS_QUEUE,
        expect.objectContaining({ batchSize: 10 }),
        expect.any(Function)
      )
    })

    it('should NOT register boss.work when WORKER_MODE is not true', async () => {
      process.env.WORKER_MODE = 'false'

      await worker.onModuleInit()

      expect(mockBoss.work).not.toHaveBeenCalled()
    })
  })

  describe('processValidation', () => {
    const payload = { validationId: 'validation-id' }
    const mockValidation = {
      id: 'validation-id',
      inputType: 'NFE_XML',
      file: { storageUri: '/tmp/test.xml' },
      user: { cpfCnpj: '12345678901' },
    }

    it('should do nothing if validation not found', async () => {
      mockPrisma.validation.findUnique.mockResolvedValue(null)

      await (worker as any).processValidation(payload)

      expect(mockPrisma.validation.update).not.toHaveBeenCalled()
    })

    it('should process NFe XML successfully', async () => {
      mockPrisma.validation.findUnique.mockResolvedValue(mockValidation)
      ;(fs.readFile as jest.Mock).mockResolvedValue('<xml></xml>')
      ;(nfeXml.parseNfeXml as jest.Mock).mockReturnValue({
        extracted: { recipientCnpjCpf: '12345678901', accessKey: 'key' },
        hasSignatureElement: true,
      })
      ;(accessKey.validateNfeAccessKey as jest.Mock).mockReturnValue({ ok: true })
      ;(accessKeyDecoder.decodeAccessKey as jest.Mock).mockReturnValue({
        ok: true,
        value: {
          accessKey: 'key', state: 'SP', stateCode: '35', year: 2026, month: 12,
          issuerCnpj: '01415416000133', documentModel: 'NFCE', documentModelCode: '65',
          invoiceSeries: '001', invoiceNumber: '000012345', emissionType: '1', randomCode: '23456789',
        },
      })

      await (worker as any).processValidation(payload)

      expect(mockPrisma.validation.update).toHaveBeenCalledWith({
        where: { id: 'validation-id' },
        data: { status: 'PROCESSING' },
      })

      expect(mockPrisma.validation.update).toHaveBeenCalledWith({
        where: { id: 'validation-id' },
        data: expect.objectContaining({
          status: 'DONE',
          verdict: 'VALID',
        }),
      })
    })

    it('should fail if recipient mismatch', async () => {
      mockPrisma.validation.findUnique.mockResolvedValue(mockValidation)
      ;(fs.readFile as jest.Mock).mockResolvedValue('<xml></xml>')
      ;(nfeXml.parseNfeXml as jest.Mock).mockReturnValue({
        extracted: { recipientCnpjCpf: 'different', accessKey: 'key' },
        hasSignatureElement: true,
      })
      ;(accessKey.validateNfeAccessKey as jest.Mock).mockReturnValue({ ok: true })
      ;(accessKeyDecoder.decodeAccessKey as jest.Mock).mockReturnValue({
        ok: true,
        value: {
          accessKey: 'key', state: 'SP', stateCode: '35', year: 2026, month: 12,
          issuerCnpj: '01415416000133', documentModel: 'NFCE', documentModelCode: '65',
          invoiceSeries: '001', invoiceNumber: '000012345', emissionType: '1', randomCode: '23456789',
        },
      })

      await (worker as any).processValidation(payload)

      expect(mockPrisma.validation.update).toHaveBeenCalledWith({
        where: { id: 'validation-id' },
        data: expect.objectContaining({
          status: 'DONE',
          verdict: 'NOT_VALID',
        }),
      })
    })
  })
})

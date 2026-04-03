import { Test, TestingModule } from '@nestjs/testing'
import { ValidationsService } from './validations.service'
import { PrismaService } from '../database/prisma.service'
import { UsersService } from '../users/users.service'
import { PG_BOSS } from '../jobs/boss.token'
import * as fs from 'node:fs/promises'
import { VALIDATION_PROCESS_QUEUE } from './validation-job'

jest.mock('node:fs/promises')

describe('ValidationsService', () => {
  let service: ValidationsService
  let prisma: PrismaService
  let usersService: UsersService
  let boss: any

  const mockPrisma = {
    validation: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
  }

  const mockUsersService = {
    getUserById: jest.fn(),
  }

  const mockBoss = {
    send: jest.fn(),
  }

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ValidationsService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
        {
          provide: PG_BOSS,
          useValue: mockBoss,
        },
      ],
    }).compile()

    service = module.get<ValidationsService>(ValidationsService)
    prisma = module.get<PrismaService>(PrismaService)
    usersService = module.get<UsersService>(UsersService)
    boss = module.get(PG_BOSS)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('createValidation', () => {
    const request = {
      userId: 'user-id',
      file: {
        originalName: 'test.xml',
        mimeType: 'application/xml',
        buffer: Buffer.from('<xml></xml>'),
      },
    }

    it('should return error if user not found', async () => {
      mockUsersService.getUserById.mockResolvedValue(null)

      const result = await service.createValidation(request)

      expect(result).toEqual({ error: 'USER_NOT_FOUND' })
    })

    it('should create validation and send job if user exists', async () => {
      mockUsersService.getUserById.mockResolvedValue({ id: 'user-id', email: 'test@example.com' })
      mockPrisma.validation.create.mockResolvedValue({ id: 'validation-id', status: 'QUEUED' })
      ;(fs.mkdir as jest.Mock).mockResolvedValue(undefined)
      ;(fs.writeFile as jest.Mock).mockResolvedValue(undefined)

      const result = await service.createValidation(request)

      expect(result).toEqual({ id: 'validation-id', status: 'QUEUED' })
      expect(prisma.validation.create).toHaveBeenCalled()
      expect(boss.send).toHaveBeenCalledWith(
        VALIDATION_PROCESS_QUEUE,
        { validationId: 'validation-id' },
        { singletonKey: 'validation-id' },
      )
      expect(fs.writeFile).toHaveBeenCalled()
    })
  })

  describe('getValidation', () => {
    it('should return error if validation not found', async () => {
      mockPrisma.validation.findUnique.mockResolvedValue(null)

      const result = await service.getValidation('non-existent')

      expect(result).toEqual({ error: 'NOT_FOUND' })
    })

    it('should return validation details if found', async () => {
      const mockValidation = {
        id: 'validation-id',
        userId: 'user-id',
        inputType: 'NFE_XML',
        status: 'DONE',
        verdict: 'VALID',
        extractedJson: { accessKey: '123' },
        reasonsJson: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        file: {
          id: 'file-id',
          sha256: 'sha',
          mimeType: 'application/xml',
          storageUri: '/tmp/test.xml',
        },
      }
      mockPrisma.validation.findUnique.mockResolvedValue(mockValidation)

      const result = await service.getValidation('validation-id')

      expect(result).toMatchObject({
        id: 'validation-id',
        status: 'DONE',
        verdict: 'VALID',
      })
    })
  })
})

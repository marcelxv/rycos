import { Test, TestingModule } from '@nestjs/testing'
import { UsersService } from './users.service'
import { PrismaService } from '../database/prisma.service'

describe('UsersService', () => {
  let service: UsersService
  let prisma: PrismaService

  const mockPrisma = {
    user: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
  }

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile()

    service = module.get<UsersService>(UsersService)
    prisma = module.get<PrismaService>(PrismaService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('createUser', () => {
    it('should create a user', async () => {
      const createUserDto = { email: 'test@example.com', cpfCnpj: '12345678901' }
      const mockUser = { id: 'uuid', ...createUserDto }

      mockPrisma.user.create.mockResolvedValue(mockUser)

      const result = await service.createUser(createUserDto)

      expect(result).toEqual(mockUser)
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: createUserDto,
        select: { id: true, email: true, cpfCnpj: true },
      })
    })
  })

  describe('getUserById', () => {
    it('should return a user if found', async () => {
      const mockUser = { id: 'uuid', email: 'test@example.com', cpfCnpj: '12345678901' }
      mockPrisma.user.findUnique.mockResolvedValue(mockUser)

      const result = await service.getUserById('uuid')

      expect(result).toEqual(mockUser)
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'uuid' },
        select: { id: true, email: true, cpfCnpj: true },
      })
    })

    it('should return undefined if user not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null)

      const result = await service.getUserById('non-existent')

      expect(result).toBeUndefined()
    })
  })
})

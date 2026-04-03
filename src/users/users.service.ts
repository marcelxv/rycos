import { Injectable } from '@nestjs/common'
import { PrismaService } from '../database/prisma.service'

export interface CreateUserRequest {
  email: string
  cpfCnpj?: string
  displayName?: string
  isDemo?: boolean
}

@Injectable()
export class UsersService {
  public constructor(private readonly prisma: PrismaService) {}

  public async createUser(request: CreateUserRequest): Promise<{ id: string; email: string; cpfCnpj: string | null; displayName: string | null; isDemo: boolean }>{
    const user = await this.prisma.user.create({
      data: {
        email: request.email,
        ...(request.cpfCnpj ? { cpfCnpj: request.cpfCnpj } : {}),
        ...(request.displayName ? { displayName: request.displayName } : {}),
        isDemo: request.isDemo ?? false,
      },
      select: { id: true, email: true, cpfCnpj: true, displayName: true, isDemo: true },
    })

    return user
  }

  public async getUserById(id: string): Promise<{ id: string; email: string; cpfCnpj: string | null; displayName: string | null; isDemo: boolean } | undefined> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, cpfCnpj: true, displayName: true, isDemo: true },
    })

    return user ?? undefined
  }

  public async getOrCreateDemoUser(email = 'demo@rycos.app', displayName = 'Demo Rycos'): Promise<{ id: string; email: string; cpfCnpj: string | null; displayName: string | null; isDemo: boolean }> {
    return await this.prisma.user.upsert({
      where: { email },
      update: {
        displayName,
        isDemo: true,
      },
      create: {
        email,
        displayName,
        isDemo: true,
      },
      select: { id: true, email: true, cpfCnpj: true, displayName: true, isDemo: true },
    })
  }

  public async resolveUser(userId?: string): Promise<{ id: string; email: string; cpfCnpj: string | null; displayName: string | null; isDemo: boolean }> {
    if (userId) {
      const user = await this.getUserById(userId)
      if (user) {
        return user
      }
    }

    return await this.getOrCreateDemoUser()
  }
}

import { Body, Controller, Get, Param, Post } from '@nestjs/common'
import { IsEmail, IsOptional, IsString, Length } from 'class-validator'
import { UsersService } from './users.service'

class CreateUserBody {
  @IsEmail()
  public email!: string

  @IsOptional()
  @IsString()
  @Length(11, 14)
  public cpfCnpj?: string

  @IsOptional()
  @IsString()
  public displayName?: string
}

@Controller('api/users')
export class UsersController {
  public constructor(private readonly usersService: UsersService) {}

  @Post()
  public async createUser(@Body() body: CreateUserBody): Promise<{ id: string; email: string; cpfCnpj: string | null; displayName: string | null; isDemo: boolean }>{
    return await this.usersService.createUser({
      email: body.email,
      ...(body.cpfCnpj ? { cpfCnpj: body.cpfCnpj } : {}),
      ...(body.displayName ? { displayName: body.displayName } : {}),
    })
  }

  @Get(':id')
  public async getUser(@Param('id') id: string): Promise<{ id: string; email: string; cpfCnpj: string | null; displayName: string | null; isDemo: boolean } | { error: 'NOT_FOUND' }>{
    const user = await this.usersService.getUserById(id)
    if (!user) {
      return { error: 'NOT_FOUND' }
    }

    return user
  }
}

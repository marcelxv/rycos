import { Body, Controller, Get, Param, Post, UploadedFile, UseInterceptors } from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator'
import { ValidationsService } from './validations.service'
import { ValidationInputType } from './validation-job'

class CreateValidationBody {
  @IsUUID()
  public userId!: string

  @IsOptional()
  @IsIn(['NFE_XML', 'SCAN'] as const)
  public inputType?: ValidationInputType

  @IsOptional()
  @IsString()
  public qrContent?: string
}

@Controller('api/validations')
export class ValidationsController {
  public constructor(private readonly validationsService: ValidationsService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  public async createValidation(
    @Body() body: CreateValidationBody,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<unknown> {
    if (!file && !body.qrContent) {
      return { error: 'FILE_REQUIRED' }
    }

    const filePayload = file
      ? {
          originalName: file.originalname,
          mimeType: file.mimetype,
          buffer: file.buffer,
        }
      : {
          originalName: 'qr-content.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from(body.qrContent ?? '', 'utf8'),
        }

    const request = {
      userId: body.userId,
      ...(body.inputType ? { inputType: body.inputType } : {}),
      ...(body.qrContent ? { qrContent: body.qrContent } : {}),
      file: filePayload,
    }

    return await this.validationsService.createValidation(request)
  }

  @Get(':id')
  public async getValidation(@Param('id') id: string): Promise<unknown> {
    return await this.validationsService.getValidation(id)
  }
}

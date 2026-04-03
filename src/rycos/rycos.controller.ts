import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { IsArray, IsEmail, IsIn, IsOptional, IsString, ValidateNested } from 'class-validator'
import { Type } from 'class-transformer'
import { RycosService } from './rycos.service'

class DemoLoginBody {
  @IsOptional()
  @IsEmail()
  public email?: string

  @IsOptional()
  @IsString()
  public displayName?: string
}

class CreatePurchaseIngestionBody {
  @IsOptional()
  @IsIn(['IMAGE_UPLOAD', 'CAMERA_CAPTURE', 'QR_URL'] as const)
  public sourceType?: 'IMAGE_UPLOAD' | 'CAMERA_CAPTURE' | 'QR_URL'

  @IsOptional()
  @IsString()
  public qrContent?: string
}

class UpdatePurchaseDraftItemBody {
  @IsString()
  public id!: string

  @IsOptional()
  @IsString()
  public description?: string

  @IsOptional()
  @IsString()
  public quantity?: string

  @IsOptional()
  @IsString()
  public unit?: string

  @IsOptional()
  @IsString()
  public unitPrice?: string

  @IsOptional()
  @IsString()
  public totalPrice?: string

  @IsOptional()
  @IsString()
  public categorySuggested?: string

  @IsOptional()
  @IsString()
  public canonicalCategoryId?: string | null
}

class UpdatePurchaseDraftBody {
  @IsOptional()
  @IsString()
  public merchantName?: string

  @IsOptional()
  @IsString()
  public totalAmount?: string

  @IsOptional()
  @IsString()
  public issuedAt?: string

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdatePurchaseDraftItemBody)
  public items?: UpdatePurchaseDraftItemBody[]
}

@Controller('api')
export class RycosController {
  public constructor(private readonly rycosService: RycosService) {}

  @Post('auth/demo-login')
  public async demoLogin(@Body() body: DemoLoginBody): Promise<unknown> {
    return await this.rycosService.demoLogin(body.email, body.displayName)
  }

  @Get('me')
  public async me(@Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.getCurrentUser(userId)
  }

  @Get('dashboard')
  public async dashboard(@Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.getDashboard(userId)
  }

  @Post('purchase-ingestions')
  @UseInterceptors(FileInterceptor('file'))
  public async createPurchaseIngestion(
    @Headers('x-demo-user-id') userId: string | undefined,
    @Body() body: CreatePurchaseIngestionBody,
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<unknown> {
    return await this.rycosService.createPurchaseIngestion({
      ...(userId ? { userId } : {}),
      sourceType: body.sourceType ?? 'IMAGE_UPLOAD',
      ...(body.qrContent ? { qrContent: body.qrContent } : {}),
      ...(file ? { file } : {}),
    })
  }

  @Get('purchase-ingestions')
  public async listPurchaseIngestions(@Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.listPurchaseIngestions(userId)
  }

  @Get('purchase-ingestions/:id')
  public async getPurchaseIngestion(
    @Param('id') id: string,
    @Headers('x-demo-user-id') userId?: string,
  ): Promise<unknown> {
    return await this.rycosService.getPurchaseIngestion(id, userId)
  }

  @Get('purchase-drafts')
  public async listPurchaseDrafts(
    @Headers('x-demo-user-id') userId?: string,
    @Query('status') status?: string,
  ): Promise<unknown> {
    if (!status || status === 'PENDING') {
      return await this.rycosService.listPendingDrafts(userId)
    }

    return await this.rycosService.listPendingDrafts(userId)
  }

  @Get('purchase-drafts/:id')
  public async getPurchaseDraft(@Param('id') id: string, @Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.getPurchaseDraft(id, userId)
  }

  @Post('purchase-drafts/:id/update')
  public async updatePurchaseDraft(
    @Param('id') id: string,
    @Headers('x-demo-user-id') userId: string | undefined,
    @Body() body: UpdatePurchaseDraftBody,
  ): Promise<unknown> {
    return await this.rycosService.updatePurchaseDraft(id, userId, body)
  }

  @Post('purchase-drafts/:id/accept')
  public async acceptPurchaseDraft(@Param('id') id: string, @Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.acceptPurchaseDraft(id, userId)
  }

  @Post('purchase-drafts/:id/reject')
  public async rejectPurchaseDraft(@Param('id') id: string, @Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.rejectPurchaseDraft(id, userId)
  }

  @Get('purchases')
  public async listPurchases(@Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.listPurchases(userId)
  }

  @Get('purchase-items')
  public async listPurchaseItems(@Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.listPurchaseItems(userId)
  }

  @Get('purchases/:id')
  public async getPurchase(@Param('id') id: string, @Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.getPurchase(id, userId)
  }

  @Get('notifications')
  public async listNotifications(@Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.listNotifications(userId)
  }

  @Get('canonical-categories')
  public async listCanonicalCategories(): Promise<unknown> {
    return await this.rycosService.listCanonicalCategories()
  }

  @Post('notifications/:id/read')
  public async markNotificationAsRead(@Param('id') id: string, @Headers('x-demo-user-id') userId?: string): Promise<unknown> {
    return await this.rycosService.markNotificationAsRead(id, userId)
  }
}

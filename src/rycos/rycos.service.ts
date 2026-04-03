import { Injectable } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { UsersService } from '../users/users.service'
import { ValidationsService } from '../validations/validations.service'
import { ValidationInputType } from '../validations/validation-job'
import { PrismaService } from '../database/prisma.service'
import { LlmService } from '../llm/llm.service'

const DEFAULT_CANONICAL_CATEGORIES = [
  { slug: 'frutas-verduras-legumes', name: 'Frutas, Verduras e Legumes', sortOrder: 10 },
  { slug: 'mercearia', name: 'Mercearia', sortOrder: 20 },
  { slug: 'bebidas', name: 'Bebidas', sortOrder: 30 },
  { slug: 'carnes-e-peixes', name: 'Carnes e Peixes', sortOrder: 40 },
  { slug: 'laticinios-e-frios', name: 'Laticínios e Frios', sortOrder: 50 },
  { slug: 'padaria', name: 'Padaria', sortOrder: 60 },
  { slug: 'limpeza', name: 'Limpeza', sortOrder: 70 },
  { slug: 'higiene', name: 'Higiene', sortOrder: 80 },
  { slug: 'pet', name: 'Pet', sortOrder: 90 },
  { slug: 'outros', name: 'Outros', sortOrder: 999 },
] as const

function toDecimal(value?: string | number | Prisma.Decimal | null): Prisma.Decimal | undefined {
  if (value === null || value === undefined || value === '') {
    return undefined
  }

  if (value instanceof Prisma.Decimal) {
    return value
  }

  const normalized = typeof value === 'string' ? value.replace(',', '.').trim() : value
  return new Prisma.Decimal(normalized)
}

function parseIssuedAt(value?: string | null, fallback?: Date): Date | undefined {
  if (!value) {
    return fallback
  }

  const direct = new Date(value)
  if (!Number.isNaN(direct.getTime())) {
    return direct
  }

  const normalized = value.trim()
  const brDateTime = normalized.match(
    /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/,
  )

  if (brDateTime) {
    const [, day, month, year, hour = '00', minute = '00', second = '00'] = brDateTime
    const parsed = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    )

    if (!Number.isNaN(parsed.getTime())) {
      return parsed
    }
  }

  return fallback
}

function normalizeMerchantName(value?: string | null, issuerDocument?: string | null): string {
  if (value && value.trim().length > 0) {
    return value.trim()
  }

  if (issuerDocument && issuerDocument.length > 0) {
    return `Emissor ${issuerDocument}`
  }

  return 'Compra importada'
}

function hasReviewableExtraction(result: {
  extracted: {
    merchantName?: string
    totalValue?: string
    items?: Array<{ description: string }>
  }
}): boolean {
  const merchantName = result.extracted.merchantName?.trim()
  const totalValue = result.extracted.totalValue?.trim()
  const items = result.extracted.items?.filter((item) => item.description.trim().length > 0) ?? []

  return Boolean(merchantName && totalValue && items.length > 0)
}

function buildDraftPayload(args: {
  reviewStatus: 'PENDING' | 'ACCEPTED' | 'REJECTED'
  accessKey?: string | undefined
  issuerDocument?: string | undefined
  merchantNameRaw?: string | undefined
  merchantNameNormalized: string
  issuedAt?: Date | undefined
  totalAmount?: Prisma.Decimal | undefined
  extractionConfidence?: number | undefined
  extractedJson?: Prisma.InputJsonValue | undefined
}) {
  return {
    reviewStatus: args.reviewStatus,
    ...(args.accessKey ? { accessKey: args.accessKey } : {}),
    ...(args.issuerDocument ? { issuerDocument: args.issuerDocument } : {}),
    ...(args.merchantNameRaw ? { merchantNameRaw: args.merchantNameRaw } : {}),
    merchantNameNormalized: args.merchantNameNormalized,
    ...(args.issuedAt ? { issuedAt: args.issuedAt } : {}),
    ...(args.totalAmount ? { totalAmount: args.totalAmount } : {}),
    ...(args.extractionConfidence !== undefined ? { extractionConfidence: args.extractionConfidence } : {}),
    ...(args.extractedJson !== undefined ? { extractedJson: args.extractedJson } : {}),
  }
}

function buildDraftItemPayload(args: {
  draftId: string
  position: number
  descriptionRaw: string
  descriptionNormalized: string
  quantity?: Prisma.Decimal | undefined
  unit?: string | undefined
  unitPrice?: Prisma.Decimal | undefined
  totalPrice?: Prisma.Decimal | undefined
  categorySuggested?: string | undefined
  canonicalCategoryId?: string | undefined
  canonicalProductId?: string | undefined
  aiNotes?: string | undefined
}) {
  return {
    draftId: args.draftId,
    position: args.position,
    descriptionRaw: args.descriptionRaw,
    descriptionNormalized: args.descriptionNormalized,
    ...(args.quantity ? { quantity: args.quantity } : {}),
    ...(args.unit ? { unit: args.unit } : {}),
    ...(args.unitPrice ? { unitPrice: args.unitPrice } : {}),
    ...(args.totalPrice ? { totalPrice: args.totalPrice } : {}),
    ...(args.categorySuggested ? { categorySuggested: args.categorySuggested } : {}),
    ...(args.canonicalCategoryId ? { canonicalCategoryId: args.canonicalCategoryId } : {}),
    ...(args.canonicalProductId ? { canonicalProductId: args.canonicalProductId } : {}),
    ...(args.aiNotes ? { aiNotes: args.aiNotes } : {}),
  }
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

@Injectable()
export class RycosService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly validationsService: ValidationsService,
    private readonly llmService: LlmService,
  ) {}

  public async demoLogin(email?: string, displayName?: string): Promise<{ id: string; email: string; cpfCnpj: string | null; displayName: string | null; isDemo: boolean }> {
    return await this.usersService.getOrCreateDemoUser(email, displayName)
  }

  public async getCurrentUser(userId?: string): Promise<{ id: string; email: string; cpfCnpj: string | null; displayName: string | null; isDemo: boolean }> {
    return await this.usersService.resolveUser(userId)
  }

  public async createPurchaseIngestion(args: {
    userId?: string | undefined
    sourceType: 'IMAGE_UPLOAD' | 'CAMERA_CAPTURE' | 'QR_URL'
    qrContent?: string | undefined
    file?: Express.Multer.File | undefined
  }): Promise<unknown> {
    const user = await this.usersService.resolveUser(args.userId)

    if (!args.file && !args.qrContent) {
      return { error: 'FILE_REQUIRED' as const }
    }

    const inferredInputType: ValidationInputType = 'SCAN'
    const filePayload = args.file
      ? {
          originalName: args.file.originalname,
          mimeType: args.file.mimetype,
          buffer: args.file.buffer,
        }
      : {
          originalName: 'qr-content.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from(args.qrContent ?? '', 'utf8'),
        }

    const validation = await this.validationsService.createValidation({
      userId: user.id,
      inputType: inferredInputType,
      ...(args.qrContent ? { qrContent: args.qrContent } : {}),
      file: filePayload,
    })

    if ('error' in validation) {
      return validation
    }

    const ingestion = await this.prisma.purchaseIngestion.create({
      data: {
        userId: user.id,
        fileId: validation.fileId,
        validationId: validation.id,
        sourceType: args.sourceType,
      status: 'QUEUED',
      },
      select: {
        id: true,
        sourceType: true,
        status: true,
        createdAt: true,
      },
    })

    return {
      ...ingestion,
      user,
      validationId: validation.id,
    }
  }

  public async listPurchaseIngestions(userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    const ingestions = await this.prisma.purchaseIngestion.findMany({
      where: { userId: user.id },
      include: {
        draft: {
          select: {
            id: true,
            reviewStatus: true,
            merchantNameNormalized: true,
            totalAmount: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })

    return ingestions
  }

  public async getPurchaseIngestion(id: string, userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    const ingestion = await this.prisma.purchaseIngestion.findFirst({
      where: { id, userId: user.id },
      include: {
        file: true,
        draft: {
          include: {
            items: true,
            purchase: true,
          },
        },
      },
    })

    return ingestion ?? { error: 'NOT_FOUND' as const }
  }

  public async listPendingDrafts(userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    return await this.prisma.purchaseDraft.findMany({
      where: {
        userId: user.id,
        reviewStatus: 'PENDING',
      },
      include: {
        ingestion: true,
        items: true,
      },
      orderBy: { createdAt: 'desc' },
    })
  }

  public async getPurchaseDraft(id: string, userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    const draft = await this.prisma.purchaseDraft.findFirst({
      where: {
        id,
        userId: user.id,
      },
      include: {
        ingestion: true,
        items: {
          include: {
            canonicalCategory: true,
            canonicalProduct: true,
          },
        },
        purchase: {
          include: {
            items: true,
          },
        },
      },
    })

    return draft ?? { error: 'NOT_FOUND' as const }
  }

  public async listCanonicalCategories(): Promise<unknown> {
    await this.ensureCanonicalCatalog()

    return await this.prisma.canonicalCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    })
  }

  public async updatePurchaseDraft(
    id: string,
    userId: string | undefined,
    payload: {
      merchantName?: string
      totalAmount?: string
      issuedAt?: string
      items?: Array<{
        id: string
        description?: string
        quantity?: string
        unit?: string
        unitPrice?: string
        totalPrice?: string
        categorySuggested?: string
        canonicalCategoryId?: string | null
      }>
    },
  ): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    const draft = await this.prisma.purchaseDraft.findFirst({
      where: { id, userId: user.id },
      include: { items: true },
    })

    if (!draft) {
      return { error: 'NOT_FOUND' as const }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.purchaseDraft.update({
        where: { id: draft.id },
        data: {
          reviewStatus: 'PENDING',
          reviewedAt: null,
          ...(payload.merchantName ? {
            merchantNameRaw: payload.merchantName,
            merchantNameNormalized: payload.merchantName,
          } : {}),
          ...(payload.totalAmount ? { totalAmount: toDecimal(payload.totalAmount) ?? null } : {}),
          ...(payload.issuedAt ? { issuedAt: parseIssuedAt(payload.issuedAt, draft.issuedAt ?? draft.createdAt) ?? null } : {}),
        },
      })

      for (const item of payload.items ?? []) {
        const existing = draft.items.find((draftItem) => draftItem.id === item.id)
        if (!existing) {
          continue
        }

        await tx.purchaseDraftItem.update({
          where: { id: existing.id },
          data: {
            ...(item.description ? {
              descriptionRaw: item.description,
              descriptionNormalized: item.description,
            } : {}),
            ...(item.quantity !== undefined ? { quantity: toDecimal(item.quantity) ?? null } : {}),
            ...(item.unit !== undefined ? { unit: item.unit || null } : {}),
            ...(item.unitPrice !== undefined ? { unitPrice: toDecimal(item.unitPrice) ?? null } : {}),
            ...(item.totalPrice !== undefined ? { totalPrice: toDecimal(item.totalPrice) ?? null } : {}),
            ...(item.categorySuggested !== undefined ? { categorySuggested: item.categorySuggested || null } : {}),
            ...(item.canonicalCategoryId !== undefined ? { canonicalCategoryId: item.canonicalCategoryId } : {}),
          },
        })
      }

      await tx.purchaseIngestion.update({
        where: { id: draft.ingestionId },
        data: {
          status: 'REVIEW_READY',
          errorCode: null,
          errorMessage: null,
          processedAt: new Date(),
        },
      })
    })

    return await this.getPurchaseDraft(id, user.id)
  }

  public async acceptPurchaseDraft(id: string, userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    const draft = await this.prisma.purchaseDraft.findFirst({
      where: { id, userId: user.id },
      include: {
        items: true,
        ingestion: true,
        purchase: true,
      },
    })

    if (!draft) {
      return { error: 'NOT_FOUND' as const }
    }

    const issuedAt = draft.issuedAt ?? draft.ingestion.createdAt
    const merchantName = normalizeMerchantName(draft.merchantNameNormalized ?? draft.merchantNameRaw, draft.issuerDocument)
    const totalAmount = draft.totalAmount ?? new Prisma.Decimal(0)
    const purchaseCreatedAt = new Date()
    const extractedIssueDateRaw =
      draft.extractedJson && typeof draft.extractedJson === 'object' && !Array.isArray(draft.extractedJson)
        ? (draft.extractedJson as Record<string, unknown>).issueDate
        : undefined

    const purchase = await this.prisma.$transaction(async (tx) => {
      const resolvedPurchase = draft.purchase ?? await tx.purchase.create({
        data: {
          userId: user.id,
          draftId: draft.id,
          accessKey: draft.accessKey,
          issuerDocument: draft.issuerDocument,
          merchantName,
          issuedAt,
          totalAmount,
          currency: draft.currency,
          metadata: {
            purchaseCreatedAt: purchaseCreatedAt.toISOString(),
            extractedIssueDateRaw: typeof extractedIssueDateRaw === 'string' ? extractedIssueDateRaw : null,
          },
          items: {
            create: draft.items.map((item) => ({
              position: item.position,
              description: item.descriptionNormalized ?? item.descriptionRaw,
              quantity: item.quantity,
              unit: item.unit,
              unitPrice: item.unitPrice,
              totalPrice: item.totalPrice,
              category: item.categorySuggested,
              canonicalCategoryId: item.canonicalCategoryId,
              canonicalProductId: item.canonicalProductId,
            })),
          },
        },
        include: { items: true },
      })

      await tx.purchaseDraft.update({
        where: { id: draft.id },
        data: {
          reviewStatus: 'ACCEPTED',
          reviewedAt: new Date(),
        },
      })

      await tx.purchaseIngestion.update({
        where: { id: draft.ingestionId },
        data: {
          status: 'ACCEPTED',
          processedAt: new Date(),
        },
      })

      await tx.notification.create({
        data: {
          userId: user.id,
          type: 'PURCHASE_ACCEPTED',
          title: 'Compra confirmada',
          body: `${merchantName} foi adicionada ao seu histórico.`,
          resourceType: 'purchase',
          resourceId: resolvedPurchase.id,
        },
      })

      return resolvedPurchase
    })

    return purchase
  }

  public async rejectPurchaseDraft(id: string, userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    const draft = await this.prisma.purchaseDraft.findFirst({
      where: { id, userId: user.id },
      include: { ingestion: true },
    })

    if (!draft) {
      return { error: 'NOT_FOUND' as const }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.purchaseDraft.update({
        where: { id: draft.id },
        data: {
          reviewStatus: 'REJECTED',
          reviewedAt: new Date(),
        },
      })

      await tx.purchaseIngestion.update({
        where: { id: draft.ingestionId },
        data: {
          status: 'REJECTED',
          processedAt: new Date(),
        },
      })

      await tx.notification.create({
        data: {
          userId: user.id,
          type: 'PURCHASE_REJECTED',
          title: 'Extração rejeitada',
          body: 'A compra foi marcada como rejeitada.',
          resourceType: 'purchaseDraft',
          resourceId: draft.id,
        },
      })
    })

    return { ok: true }
  }

  public async listPurchases(userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    return await this.prisma.purchase.findMany({
      where: { userId: user.id },
      include: { items: true },
      orderBy: { issuedAt: 'desc' },
      take: 50,
    })
  }

  public async listPurchaseItems(userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    const items = await this.prisma.purchaseItem.findMany({
      where: {
        purchase: {
          userId: user.id,
        },
      },
      include: {
        purchase: true,
        canonicalCategory: true,
        canonicalProduct: true,
      },
      orderBy: [
        { purchase: { issuedAt: 'desc' } },
        { purchase: { createdAt: 'desc' } },
        { position: 'asc' },
      ],
    })

    return items.map((item) => ({
      id: item.id,
      purchaseId: item.purchaseId,
      position: item.position,
      description: item.description,
      quantity: item.quantity?.toString() ?? null,
      unit: item.unit,
      unitPrice: item.unitPrice?.toString() ?? null,
      totalPrice: item.totalPrice?.toString() ?? null,
      categorySlug: item.category ?? item.canonicalCategory?.slug ?? null,
      categoryName: item.canonicalCategory?.name ?? item.category ?? 'Sem categoria',
      canonicalProductName: item.canonicalProduct?.name ?? null,
      purchase: {
        id: item.purchase.id,
        merchantName: item.purchase.merchantName,
        issuedAt: item.purchase.issuedAt,
        totalAmount: item.purchase.totalAmount.toString(),
        accessKey: item.purchase.accessKey,
      },
    }))
  }

  public async getPurchase(id: string, userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    const purchase = await this.prisma.purchase.findFirst({
      where: { id, userId: user.id },
      include: { items: true, draft: true },
    })

    return purchase ?? { error: 'NOT_FOUND' as const }
  }

  public async listNotifications(userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    return await this.prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
    })
  }

  public async markNotificationAsRead(id: string, userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)
    const notification = await this.prisma.notification.findFirst({
      where: { id, userId: user.id },
    })

    if (!notification) {
      return { error: 'NOT_FOUND' as const }
    }

    return await this.prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    })
  }

  public async getDashboard(userId?: string): Promise<unknown> {
    const user = await this.usersService.resolveUser(userId)

    const [pendingReviews, unreadNotifications, purchases, drafts, latestIngestions] = await Promise.all([
      this.prisma.purchaseDraft.count({
        where: {
          userId: user.id,
          reviewStatus: 'PENDING',
        },
      }),
      this.prisma.notification.count({
        where: {
          userId: user.id,
          readAt: null,
        },
      }),
      this.prisma.purchase.findMany({
        where: { userId: user.id },
        include: { items: true },
        orderBy: { issuedAt: 'desc' },
        take: 6,
      }),
      this.prisma.purchaseDraft.findMany({
        where: {
          userId: user.id,
          reviewStatus: 'PENDING',
        },
        include: { items: true, ingestion: true },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      this.prisma.purchaseIngestion.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
    ])

    const acceptedCount = purchases.length
    const totalSpent = purchases.reduce((sum, purchase) => sum.plus(purchase.totalAmount), new Prisma.Decimal(0))

    return {
      user,
      summary: {
        acceptedCount,
        pendingReviews,
        unreadNotifications,
        totalSpent: totalSpent.toFixed(2),
      },
      recentPurchases: purchases,
      pendingDrafts: drafts,
      recentIngestions: latestIngestions,
    }
  }

  public async syncDraftFromValidation(
    validationId: string,
    result: {
      status: 'QUEUED' | 'PROCESSING' | 'REVIEW_READY' | 'ACCEPTED' | 'REJECTED' | 'FAILED'
      errorCode?: string | undefined
      errorMessage?: string | undefined
      extracted: {
        accessKey?: string
        issuerCnpjCpf?: string
        merchantName?: string
        totalValue?: string
        issueDate?: string
        items?: Array<{
          description: string
          quantity?: string
          unit?: string
          unitPrice?: string
          totalPrice?: string
          categorySuggested?: string
        }>
      }
      confidenceScore?: number | undefined
      extractedJson?: Prisma.InputJsonValue
    },
  ): Promise<void> {
    const ingestion = await this.prisma.purchaseIngestion.findUnique({
      where: { validationId },
      include: { user: true },
    })

    if (!ingestion) {
      return
    }

    if (result.status === 'FAILED') {
      await this.prisma.$transaction(async (tx) => {
        await tx.purchaseIngestion.update({
          where: { id: ingestion.id },
          data: {
            status: 'FAILED',
            ...(result.errorCode !== undefined ? { errorCode: result.errorCode } : {}),
            ...(result.errorMessage !== undefined ? { errorMessage: result.errorMessage } : {}),
            processedAt: new Date(),
          },
        })

        await tx.notification.create({
          data: {
            userId: ingestion.userId,
            type: 'PURCHASE_FAILED',
            title: 'Falha ao processar compra',
            body: result.errorMessage ?? 'Nao foi possivel extrair a compra.',
            resourceType: 'purchaseIngestion',
            resourceId: ingestion.id,
          },
        })
      })
      return
    }

    if (!hasReviewableExtraction(result)) {
      await this.prisma.$transaction(async (tx) => {
        await tx.purchaseIngestion.update({
          where: { id: ingestion.id },
          data: {
            status: 'FAILED',
            errorCode: 'SEFAZ_INCOMPLETE_EXTRACTION',
            errorMessage: 'Nao foi possivel obter estabelecimento, total e itens validos da consulta NFC-e.',
            processedAt: new Date(),
          },
        })

        await tx.notification.create({
          data: {
            userId: ingestion.userId,
            type: 'PURCHASE_FAILED',
            title: 'Falha ao processar compra',
            body: 'A consulta NFC-e nao retornou dados suficientes para revisao.',
            resourceType: 'purchaseIngestion',
            resourceId: ingestion.id,
          },
        })
      })
      return
    }

    const issuedAt = parseIssuedAt(result.extracted.issueDate, ingestion.createdAt)
    const merchantName = normalizeMerchantName(result.extracted.merchantName, result.extracted.issuerCnpjCpf)

    await this.prisma.$transaction(async (tx) => {
      const draft = await tx.purchaseDraft.upsert({
        where: { ingestionId: ingestion.id },
        update: buildDraftPayload({
          reviewStatus: 'PENDING',
          accessKey: result.extracted.accessKey,
          issuerDocument: result.extracted.issuerCnpjCpf,
          merchantNameRaw: result.extracted.merchantName,
          merchantNameNormalized: merchantName,
          issuedAt,
          totalAmount: toDecimal(result.extracted.totalValue),
          extractionConfidence: result.confidenceScore,
          extractedJson: result.extractedJson,
        }),
        create: {
          ingestionId: ingestion.id,
          userId: ingestion.userId,
          ...buildDraftPayload({
            reviewStatus: 'PENDING',
            accessKey: result.extracted.accessKey,
            issuerDocument: result.extracted.issuerCnpjCpf,
            merchantNameRaw: result.extracted.merchantName,
            merchantNameNormalized: merchantName,
            issuedAt,
            totalAmount: toDecimal(result.extracted.totalValue),
            extractionConfidence: result.confidenceScore,
            extractedJson: result.extractedJson,
          }),
        },
      })

      await tx.purchaseDraftItem.deleteMany({
        where: { draftId: draft.id },
      })

      if (result.extracted.items && result.extracted.items.length > 0) {
        await tx.purchaseDraftItem.createMany({
          data: result.extracted.items.map((item, index) => buildDraftItemPayload({
            draftId: draft.id,
            position: index,
            descriptionRaw: item.description,
            descriptionNormalized: item.description,
            quantity: toDecimal(item.quantity),
            unit: item.unit,
            unitPrice: toDecimal(item.unitPrice),
            totalPrice: toDecimal(item.totalPrice),
            categorySuggested: item.categorySuggested,
          })),
        })
      }

      await tx.purchaseIngestion.update({
        where: { id: ingestion.id },
        data: {
          status: 'REVIEW_READY',
          processedAt: new Date(),
          errorCode: null,
          errorMessage: null,
        },
      })

      await tx.notification.create({
        data: {
          userId: ingestion.userId,
          type: 'PURCHASE_READY',
          title: 'Compra pronta para revisar',
          body: `${merchantName} esta pronta para confirmacao.`,
          resourceType: 'purchaseDraft',
          resourceId: draft.id,
        },
      })
    })

    await this.classifyDraft(ingestion.id)
  }

  private async ensureCanonicalCatalog(): Promise<void> {
    await Promise.all(DEFAULT_CANONICAL_CATEGORIES.map((category) =>
      this.prisma.canonicalCategory.upsert({
        where: { slug: category.slug },
        update: {
          name: category.name,
          sortOrder: category.sortOrder,
        },
        create: category,
      }),
    ))
  }

  private async classifyDraft(ingestionId: string): Promise<void> {
    await this.ensureCanonicalCatalog()

    const draft = await this.prisma.purchaseDraft.findUnique({
      where: { ingestionId },
      include: { items: true },
    })

    if (!draft || draft.items.length === 0) {
      return
    }

    const categories = await this.prisma.canonicalCategory.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    })

    const classification = await this.llmService.classifyPurchase({
      merchantName: draft.merchantNameNormalized ?? draft.merchantNameRaw ?? 'Compra importada',
      issuerDocument: draft.issuerDocument,
      totalAmount: draft.totalAmount?.toString() ?? null,
      items: draft.items.map((item) => ({
        description: item.descriptionNormalized ?? item.descriptionRaw,
        quantity: item.quantity?.toString() ?? null,
        unit: item.unit,
        unitPrice: item.unitPrice?.toString() ?? null,
        totalPrice: item.totalPrice?.toString() ?? null,
      })),
      availableCategories: categories.map((category) => ({
        slug: category.slug,
        name: category.name,
      })),
    })

    const categoriesBySlug = new Map(categories.map((category) => [category.slug, category]))

    await this.prisma.$transaction(async (tx) => {
      for (const item of draft.items) {
        const suggested = classification.items.find((entry) => entry.description === (item.descriptionNormalized ?? item.descriptionRaw))
        if (!suggested) {
          continue
        }

        const canonicalCategory = suggested.categorySlug ? categoriesBySlug.get(suggested.categorySlug) : undefined
        let canonicalProductId: string | undefined

        if (suggested.canonicalName && canonicalCategory) {
          const product = await tx.canonicalProduct.upsert({
            where: { normalizedName: normalizeText(suggested.canonicalName) },
            update: {
              name: suggested.canonicalName,
              categoryId: canonicalCategory.id,
            },
            create: {
              name: suggested.canonicalName,
              normalizedName: normalizeText(suggested.canonicalName),
              categoryId: canonicalCategory.id,
            },
          })
          canonicalProductId = product.id
        }

        await tx.purchaseDraftItem.update({
          where: { id: item.id },
          data: {
            ...(suggested.categorySlug ? { categorySuggested: suggested.categorySlug } : {}),
            ...(canonicalCategory ? { canonicalCategoryId: canonicalCategory.id } : {}),
            ...(canonicalProductId ? { canonicalProductId } : {}),
            ...(suggested.notes ? { aiNotes: suggested.notes } : {}),
          },
        })
      }
    })
  }
}

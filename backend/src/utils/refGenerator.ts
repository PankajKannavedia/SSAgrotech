import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

type DbClient = Prisma.TransactionClient | typeof prisma;

export async function nextFarmerCode(orgId: string, tx: DbClient = prisma): Promise<string> {
  const count = await tx.farmer.count({ where: { organizationId: orgId } });
  for (let offset = 1; offset <= 100; offset++) {
    const candidate = `FRM-${String(count + offset).padStart(4, '0')}`;
    const exists = await tx.farmer.findUnique({ where: { farmerCode: candidate }, select: { id: true } });
    if (!exists) return candidate;
  }
  return `FRM-${Date.now().toString().slice(-6)}`;
}

export async function nextVendorCode(orgId: string, tx: DbClient = prisma): Promise<string> {
  const count = await tx.vendor.count({ where: { organizationId: orgId } });
  for (let offset = 1; offset <= 100; offset++) {
    const candidate = `VND-${String(count + offset).padStart(4, '0')}`;
    const exists = await tx.vendor.findUnique({ where: { vendorCode: candidate }, select: { id: true } });
    if (!exists) return candidate;
  }
  return `VND-${Date.now().toString().slice(-6)}`;
}

export async function nextPurchaseRef(orgId: string, year: number, tx: DbClient = prisma): Promise<string> {
  const prefix = `PUR-${year}-`;
  const latest = await tx.purchase.findFirst({
    where: { organizationId: orgId, purchaseRef: { startsWith: prefix } },
    orderBy: { purchaseRef: 'desc' },
    select: { purchaseRef: true },
  });
  const prevSeq = latest ? Number(latest.purchaseRef.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(prevSeq + 1).padStart(5, '0')}`;
}

export async function nextSaleRef(orgId: string, year: number, tx: DbClient = prisma): Promise<string> {
  const prefix = `SAL-${year}-`;
  const latest = await tx.sale.findFirst({
    where: { organizationId: orgId, saleRef: { startsWith: prefix } },
    orderBy: { saleRef: 'desc' },
    select: { saleRef: true },
  });
  const prevSeq = latest ? Number(latest.saleRef.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(prevSeq + 1).padStart(5, '0')}`;
}

export async function nextPaymentRef(orgId: string, year: number, tx: DbClient = prisma): Promise<string> {
  const prefix = `PAY-${year}-`;
  const latest = await tx.payment.findFirst({
    where: { organizationId: orgId, paymentRef: { startsWith: prefix } },
    orderBy: { paymentRef: 'desc' },
    select: { paymentRef: true },
  });
  const prevSeq = latest ? Number(latest.paymentRef.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(prevSeq + 1).padStart(5, '0')}`;
}

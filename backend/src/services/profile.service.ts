import Decimal from 'decimal.js';
import { TransactionStatus } from '@prisma/client';
import { prisma } from '../config/prisma';
import { decryptSensitiveValue, maskAccountNumber } from '../utils/encryption';
import type { AuthContext } from '../types/express';

export async function getSelfProfile(auth: AuthContext) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: auth.userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      lastLoginAt: true,
      createdAt: true,
    },
  });

  let farmerProfile = null;
  if (auth.farmerId) {
    const f = await prisma.farmer.findUnique({
      where: { id: auth.farmerId },
      include: { bankDetail: true },
    });
    if (f) {
      const agg = await prisma.purchase.aggregate({
        where: { farmerId: f.id, status: TransactionStatus.CONFIRMED },
        _sum: { netAmount: true, paidAmount: true, balanceAmount: true },
        _count: { id: true },
      });
      let bankSummary = null;
      if (f.bankDetail) {
        const acct = decryptSensitiveValue(f.bankDetail.accountNumberEnc);
        bankSummary = {
          accountHolderName: f.bankDetail.accountHolderName,
          bankName: f.bankDetail.bankName,
          accountNumberMasked: maskAccountNumber(acct),
          ifscCode: f.bankDetail.ifscCode,
          upiId: f.bankDetail.upiId,
        };
      }
      farmerProfile = {
        id: f.id,
        farmerCode: f.farmerCode,
        fullName: f.fullName,
        phone: f.phone,
        village: f.village,
        district: f.district,
        state: f.state,
        pincode: f.pincode,
        address: f.address,
        bankSummary,
        purchaseCount: agg._count.id,
        totalPurchased: new Decimal(agg._sum.netAmount?.toString() ?? '0').toFixed(2),
        totalPaid: new Decimal(agg._sum.paidAmount?.toString() ?? '0').toFixed(2),
        outstandingBalance: new Decimal(agg._sum.balanceAmount?.toString() ?? '0').toFixed(2),
      };
    }
  }

  let vendorProfile = null;
  if (auth.vendorId) {
    const v = await prisma.vendor.findUnique({ where: { id: auth.vendorId } });
    if (v) {
      const agg = await prisma.sale.aggregate({
        where: { vendorId: v.id, status: TransactionStatus.CONFIRMED },
        _sum: { netAmount: true, paidAmount: true, balanceAmount: true },
        _count: { id: true },
      });
      vendorProfile = {
        id: v.id,
        vendorCode: v.vendorCode,
        businessName: v.businessName,
        contactPerson: v.contactPerson,
        phone: v.phone,
        gstNumber: v.gstNumber,
        city: v.city,
        state: v.state,
        address: v.address,
        saleCount: agg._count.id,
        totalSold: new Decimal(agg._sum.netAmount?.toString() ?? '0').toFixed(2),
        totalPaid: new Decimal(agg._sum.paidAmount?.toString() ?? '0').toFixed(2),
        outstandingBalance: new Decimal(agg._sum.balanceAmount?.toString() ?? '0').toFixed(2),
      };
    }
  }

  return {
    user,
    roles: auth.roles,
    farmerProfile,
    vendorProfile,
  };
}

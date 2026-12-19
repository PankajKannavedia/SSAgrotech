import 'dotenv/config';
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserStatus } from '@prisma/client';
import { createApp } from '../src/app';
import { prisma } from '../src/config/prisma';
import { hashPassword } from '../src/utils/password';
import { sanitizeCsvCell } from '../src/services/reports.service';
import { resetEnvCacheForTests } from '../src/config/env';

const runDbTests = process.env.RUN_DB_TESTS === '1';

describe.skipIf(!runDbTests)('Phase 3 live DB & IDOR integration suite', () => {
  const app = (() => {
    resetEnvCacheForTests();
    return createApp();
  })();

  const suffix = crypto.randomBytes(4).toString('hex');
  const testPass = 'TestPass!2026Strong';
  const createdIds: {
    userIds: string[];
    farmerIds: string[];
    vendorIds: string[];
    purchaseIds: string[];
    saleIds: string[];
    paymentIds: string[];
  } = { userIds: [], farmerIds: [], vendorIds: [], purchaseIds: [], saleIds: [], paymentIds: [] };

  let orgId = '';
  let adminToken = '';
  let staffToken = '';
  let farmerAToken = '';
  let farmerBToken = '';
  let vendorAToken = '';
  let farmerAId = '';
  let farmerBId = '';
  let vendorAId = '';
  let vendorBId = '';
  let tomatoId = '';
  let cucumberId = '';
  let bambooId = '';
  let tomatoOrigPurchaseRate = '';
  let tomatoOrigSellingRate = '';

  async function loginAs(email: string) {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('X-Requested-With', 'SSAgrotech-Web')
      .send({ email, password: testPass });
    expect(res.status).toBe(200);
    return res.body.data.accessToken as string;
  }

  beforeAll(async () => {
    const org = await prisma.organization.findUniqueOrThrow({ where: { code: 'SSAGROTECH' } });
    orgId = org.id;

    const roles = await prisma.role.findMany({ where: { organizationId: orgId } });
    const roleMap = new Map(roles.map((r) => [r.code, r.id]));
    const pwHash = await hashPassword(testPass);

    const makeUser = async (label: string, roleCode: string) => {
      const u = await prisma.user.create({
        data: {
          organizationId: orgId,
          email: `test-${label}-${suffix}@ssagrotech.local`.toLowerCase(),
          fullName: `Test ${label}`,
          passwordHash: pwHash,
          status: UserStatus.ACTIVE,
          userRoles: { create: { roleId: roleMap.get(roleCode)! } },
        },
      });
      createdIds.userIds.push(u.id);
      return u;
    };

    const adminUser = await makeUser('admin', 'SUPER_ADMIN');
    const staffUser = await makeUser('staff', 'ORG_STAFF');
    const farmerAUser = await makeUser('farmerA', 'FARMER');
    const farmerBUser = await makeUser('farmerB', 'FARMER');
    const vendorAUser = await makeUser('vendorA', 'VENDOR');

    const [tomato, cucumber, bamboo] = await Promise.all([
      prisma.product.findFirstOrThrow({ where: { organizationId: orgId, code: 'TOMATO' } }),
      prisma.product.findFirstOrThrow({ where: { organizationId: orgId, code: 'CUCUMBER' } }),
      prisma.product.findFirstOrThrow({ where: { organizationId: orgId, code: 'BAMBOO' } }),
    ]);
    tomatoId = tomato.id;
    cucumberId = cucumber.id;
    bambooId = bamboo.id;
    tomatoOrigPurchaseRate = tomato.defaultPurchaseRate.toFixed(2);
    tomatoOrigSellingRate = tomato.defaultSellingRate.toFixed(2);

    adminToken = await loginAs(adminUser.email);
    staffToken = await loginAs(staffUser.email);

    // Create Farmers & link portal accounts
    const fA = await request(app)
      .post('/api/v1/farmers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: `Farmer A ${suffix}`, village: 'Rampur' });
    expect(fA.status).toBe(201);
    farmerAId = fA.body.data.farmer.id;
    createdIds.farmerIds.push(farmerAId);
    await prisma.farmer.update({ where: { id: farmerAId }, data: { userId: farmerAUser.id } });

    const fB = await request(app)
      .post('/api/v1/farmers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: `Farmer B ${suffix}`, village: 'Sonpur' });
    expect(fB.status).toBe(201);
    farmerBId = fB.body.data.farmer.id;
    createdIds.farmerIds.push(farmerBId);
    await prisma.farmer.update({ where: { id: farmerBId }, data: { userId: farmerBUser.id } });

    // Create Vendors & link portal account
    const vA = await request(app)
      .post('/api/v1/vendors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ businessName: `Vendor A ${suffix}`, city: 'Indore' });
    expect(vA.status).toBe(201);
    vendorAId = vA.body.data.vendor.id;
    createdIds.vendorIds.push(vendorAId);
    await prisma.vendor.update({ where: { id: vendorAId }, data: { userId: vendorAUser.id } });

    const vB = await request(app)
      .post('/api/v1/vendors')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ businessName: `Vendor B ${suffix}`, city: 'Bhopal' });
    expect(vB.status).toBe(201);
    vendorBId = vB.body.data.vendor.id;
    createdIds.vendorIds.push(vendorBId);

    farmerAToken = await loginAs(farmerAUser.email);
    farmerBToken = await loginAs(farmerBUser.email);
    vendorAToken = await loginAs(vendorAUser.email);
  });

  afterAll(async () => {
    // Restore original Tomato rates and clean up synthetic test records cleanly.
    if (tomatoId) {
      await prisma.product.update({
        where: { id: tomatoId },
        data: { defaultPurchaseRate: tomatoOrigPurchaseRate, defaultSellingRate: tomatoOrigSellingRate },
      });
    }
    if (createdIds.paymentIds.length) {
      await prisma.paymentAllocation.deleteMany({ where: { paymentId: { in: createdIds.paymentIds } } });
      await prisma.payment.deleteMany({ where: { id: { in: createdIds.paymentIds } } });
    }
    if (createdIds.purchaseIds.length) {
      await prisma.purchase.deleteMany({ where: { id: { in: createdIds.purchaseIds } } });
    }
    if (createdIds.saleIds.length) {
      await prisma.sale.deleteMany({ where: { id: { in: createdIds.saleIds } } });
    }
    if (createdIds.farmerIds.length) {
      await prisma.farmer.deleteMany({ where: { id: { in: createdIds.farmerIds } } });
    }
    if (createdIds.vendorIds.length) {
      await prisma.vendor.deleteMany({ where: { id: { in: createdIds.vendorIds } } });
    }
    if (createdIds.userIds.length) {
      await prisma.inventoryMovement.deleteMany({ where: { createdById: { in: createdIds.userIds } } });
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdIds.userIds } } });
      await prisma.productPriceHistory.deleteMany({ where: { changedById: { in: createdIds.userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdIds.userIds } } });
    }
    await prisma.$disconnect();
  });

  it('creates Tomato + Cucumber purchase accurately, rejects Bamboo pending rules, and enforces idempotency', async () => {
    const idemKey = `idem-pur-${suffix}`;
    const res = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        farmerId: farmerAId,
        transactionDate: '2026-12-19',
        idempotencyKey: idemKey,
        items: [
          { productId: tomatoId, crateCount: 100, ratePerUnit: '250.00' },
          { productId: cucumberId, crateCount: 20, weightPerCrateKg: '25', ratePerUnit: '30.00' },
        ],
      });
    expect(res.status).toBe(201);
    const pur = res.body.data.purchase;
    createdIds.purchaseIds.push(pur.id);
    expect(pur.subtotal).toBe('40000.00'); // 25,000 + 15,000
    expect(pur.netAmount).toBe('40000.00');
    expect(pur.paymentStatus).toBe('UNPAID');

    // Retry with same idempotencyKey returns identical purchase
    const retry = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        farmerId: farmerAId,
        transactionDate: '2026-12-19',
        idempotencyKey: idemKey,
        items: [{ productId: tomatoId, crateCount: 1, ratePerUnit: '1.00' }],
      });
    expect(retry.status).toBe(201);
    expect(retry.body.data.purchase.purchaseRef).toBe(pur.purchaseRef);

    // Changing default rate must NOT alter historical purchase snapshot
    await request(app)
      .patch(`/api/v1/admin/products/${tomatoId}/rates`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ defaultPurchaseRate: '999.00', defaultSellingRate: '1200.00', reason: 'rate drift test' });

    const reloaded = await request(app)
      .get(`/api/v1/purchases/${pur.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reloaded.body.data.purchase.netAmount).toBe('40000.00');

    // Bamboo remains blocked until rules are defined
    const bambooRes = await request(app)
      .post('/api/v1/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        farmerId: farmerAId,
        transactionDate: '2026-12-19',
        items: [{ productId: bambooId, crateCount: 10, ratePerUnit: '100.00' }],
      });
    expect(bambooRes.status).toBe(400);
    expect(bambooRes.body.error.code).toBe('CALCULATION_RULE_PENDING');
  });

  it('allocates payments (UNPAID -> PARTIAL -> PAID), blocks overpayment, and reverses atomically', async () => {
    const purchaseId = createdIds.purchaseIds[0]!;

    const partial = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        partyType: 'FARMER',
        partyId: farmerAId,
        purchaseId,
        amount: '15000.00',
        paymentDate: '2026-12-19',
        transactionReference: `UTR-PART-${suffix}`,
      });
    expect(partial.status).toBe(201);
    createdIds.paymentIds.push(partial.body.data.payment.id);

    const afterPartial = await request(app)
      .get(`/api/v1/purchases/${purchaseId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(afterPartial.body.data.purchase.paymentStatus).toBe('PARTIAL');
    expect(afterPartial.body.data.purchase.balanceAmount).toBe('25000.00');

    // Overpayment blocked
    const over = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        partyType: 'FARMER',
        partyId: farmerAId,
        purchaseId,
        amount: '30000.00',
        paymentDate: '2026-12-19',
      });
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe('OVERPAYMENT_BLOCKED');

    // Full remaining payment -> PAID
    const full = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        partyType: 'FARMER',
        partyId: farmerAId,
        purchaseId,
        amount: '25000.00',
        paymentDate: '2026-12-19',
      });
    expect(full.status).toBe(201);
    createdIds.paymentIds.push(full.body.data.payment.id);

    const afterPaid = await request(app)
      .get(`/api/v1/purchases/${purchaseId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(afterPaid.body.data.purchase.paymentStatus).toBe('PAID');

    // Reverse full payment -> back to PARTIAL
    const rev = await request(app)
      .post(`/api/v1/payments/${full.body.data.payment.id}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Cheque bounced' });
    expect(rev.status).toBe(200);

    const afterRev = await request(app)
      .get(`/api/v1/purchases/${purchaseId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(afterRev.body.data.purchase.paymentStatus).toBe('PARTIAL');
    expect(afterRev.body.data.purchase.balanceAmount).toBe('25000.00');
  });

  it('encrypts farmer bank details and blocks staff access', async () => {
    const putRes = await request(app)
      .put(`/api/v1/farmers/${farmerAId}/bank`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        accountHolderName: 'Farmer A',
        bankName: 'State Bank of India',
        accountNumber: '123456789012',
        ifscCode: 'SBIN0001234',
      });
    expect(putRes.status).toBe(200);
    expect(putRes.body.data.bankDetail.accountNumberMasked).toMatch(/^\*+9012$/);

    // Ensure raw account number is NOT stored in plaintext in DB
    const rawRow = await prisma.farmerBankDetail.findUniqueOrThrow({ where: { farmerId: farmerAId } });
    expect(rawRow.accountNumberEnc).not.toContain('123456789012');

    // Staff must be rejected
    const staffBank = await request(app)
      .get(`/api/v1/farmers/${farmerAId}/bank`)
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffBank.status).toBe(403);

    // Owning farmer can read their own bank details
    const ownerBank = await request(app)
      .get(`/api/v1/farmers/${farmerAId}/bank`)
      .set('Authorization', `Bearer ${farmerAToken}`);
    expect(ownerBank.status).toBe(200);
    expect(ownerBank.body.data.bankDetail.accountNumber).toBe('123456789012');
  });

  it('enforces cross-farmer & cross-vendor IDOR boundaries and blocks staff privilege escalation', async () => {
    const purchaseAId = createdIds.purchaseIds[0]!;

    // Farmer B CANNOT read Farmer A's purchase
    const idorFarmer = await request(app)
      .get(`/api/v1/purchases/${purchaseAId}`)
      .set('Authorization', `Bearer ${farmerBToken}`);
    expect(idorFarmer.status).toBe(404);

    // Farmer B list must NOT contain Farmer A's purchase
    const listB = await request(app)
      .get('/api/v1/purchases')
      .set('Authorization', `Bearer ${farmerBToken}`);
    expect(listB.status).toBe(200);
    expect(listB.body.data.items.some((p: { id: string }) => p.id === purchaseAId)).toBe(false);

    // Create a sale for Vendor B and verify Vendor A cannot read it
    const saleB = await request(app)
      .post('/api/v1/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        vendorId: vendorBId,
        transactionDate: '2026-12-19',
        items: [{ productId: tomatoId, crateCount: 10, ratePerUnit: '300.00' }],
      });
    expect(saleB.status).toBe(201);
    createdIds.saleIds.push(saleB.body.data.sale.id);

    const idorVendor = await request(app)
      .get(`/api/v1/sales/${saleB.body.data.sale.id}`)
      .set('Authorization', `Bearer ${vendorAToken}`);
    expect(idorVendor.status).toBe(404);

    // Staff cannot cancel purchases or manage roles
    const staffCancel = await request(app)
      .post(`/api/v1/purchases/${purchaseAId}/cancel`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ reason: 'Unauthorized attempt' });
    expect(staffCancel.status).toBe(403);

    const staffRoles = await request(app)
      .get('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffRoles.status).toBe(403);
  });

  it('tracks inventory movements, computes live report/ledger balances, blocks ledger IDOR, and neutralizes CSV formulas', async () => {
    // 1. Inventory summary reflects Tomato 100 bought - 10 sold = 90 crates, Cucumber 20 crates / 500 kg
    const invSummary = await request(app)
      .get('/api/v1/inventory/summary')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invSummary.status).toBe(200);
    const tomatoInv = invSummary.body.data.items.find((i: { code: string }) => i.code === 'TOMATO');
    expect(tomatoInv.currentCrates).toBe(90);

    // 2. Manual adjustment
    const adj = await request(app)
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        productId: tomatoId,
        direction: 'OUT',
        crateDelta: 2,
        weightDeltaKg: '0.000',
        movementDate: '2026-12-19',
        notes: 'Transit spoilage check',
      });
    expect(adj.status).toBe(201);

    // 3. Reports overview (Admin OK, Farmer blocked)
    const overview = await request(app)
      .get('/api/v1/reports/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overview.status).toBe(200);
    expect(Number(overview.body.data.totals.totalPurchases)).toBeGreaterThanOrEqual(40000);

    const farmerOverview = await request(app)
      .get('/api/v1/reports/overview')
      .set('Authorization', `Bearer ${farmerAToken}`);
    expect(farmerOverview.status).toBe(403);

    // 4. Party ledger for Farmer A (40,000 bought - 15,000 active payment = 25,000 closing)
    const ledgerA = await request(app)
      .get(`/api/v1/reports/party-ledger?partyType=FARMER&partyId=${farmerAId}`)
      .set('Authorization', `Bearer ${farmerAToken}`);
    expect(ledgerA.status).toBe(200);
    expect(ledgerA.body.data.closingBalance).toBe('25000.00');

    // Farmer B CANNOT pull Farmer A's statement (IDOR)
    const ledgerIdor = await request(app)
      .get(`/api/v1/reports/party-ledger?partyType=FARMER&partyId=${farmerAId}`)
      .set('Authorization', `Bearer ${farmerBToken}`);
    expect(ledgerIdor.status).toBe(403);

    // 5. CSV formula neutralization
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');

    // 6. Self-service profile for Farmer A includes masked bank summary
    const profileA = await request(app)
      .get('/api/v1/me/profile')
      .set('Authorization', `Bearer ${farmerAToken}`);
    expect(profileA.status).toBe(200);
    expect(profileA.body.data.farmerProfile.outstandingBalance).toBe('25000.00');
    expect(profileA.body.data.farmerProfile.bankSummary.accountNumberMasked).toMatch(/^\*+9012$/);
  });
});

import 'dotenv/config';
import { PrismaClient, CalculationStrategy, MeasurementUnit, UserStatus } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

const PERMISSIONS: Array<{ code: string; module: string; description: string }> = [
  { code: 'users.view', module: 'users', description: 'View user accounts' },
  { code: 'users.create', module: 'users', description: 'Create user accounts' },
  { code: 'users.update', module: 'users', description: 'Update user accounts and activation status' },
  { code: 'users.delete', module: 'users', description: 'Deactivate user accounts' },
  { code: 'roles.manage', module: 'roles', description: 'Manage roles and granular permissions' },
  { code: 'settings.manage', module: 'settings', description: 'Manage organization and system settings' },
  { code: 'audit.view', module: 'audit', description: 'View immutable audit logs' },
  { code: 'farmers.view', module: 'farmers', description: 'View farmer profiles' },
  { code: 'farmers.create', module: 'farmers', description: 'Register farmers' },
  { code: 'farmers.update', module: 'farmers', description: 'Update farmer profiles' },
  { code: 'farmers.bank.view', module: 'farmers', description: 'View restricted farmer bank details' },
  { code: 'farmers.bank.update', module: 'farmers', description: 'Update restricted farmer bank details' },
  { code: 'vendors.view', module: 'vendors', description: 'View vendor profiles' },
  { code: 'vendors.create', module: 'vendors', description: 'Register vendors' },
  { code: 'vendors.update', module: 'vendors', description: 'Update vendor profiles' },
  { code: 'products.view', module: 'products', description: 'View products and measurement rules' },
  { code: 'products.manage', module: 'products', description: 'Create/update products and rates' },
  { code: 'purchases.view', module: 'purchases', description: 'View purchase transactions' },
  { code: 'purchases.create', module: 'purchases', description: 'Record purchase transactions' },
  { code: 'purchases.update', module: 'purchases', description: 'Edit purchase transactions' },
  { code: 'purchases.approve', module: 'purchases', description: 'Approve or reverse purchases' },
  { code: 'sales.view', module: 'sales', description: 'View sales transactions' },
  { code: 'sales.create', module: 'sales', description: 'Record sales transactions' },
  { code: 'sales.update', module: 'sales', description: 'Edit sales transactions' },
  { code: 'sales.approve', module: 'sales', description: 'Approve or reverse sales' },
  { code: 'payments.view', module: 'payments', description: 'View payment records' },
  { code: 'payments.manage', module: 'payments', description: 'Record and reverse payments' },
  { code: 'inventory.view', module: 'inventory', description: 'View inventory summary' },
  { code: 'inventory.manage', module: 'inventory', description: 'Adjust inventory records' },
  { code: 'reports.view', module: 'reports', description: 'View operational and financial reports' },
];

const ROLE_DEFINITIONS: Array<{
  code: string;
  name: string;
  description: string;
  permissions: string[];
}> = [
  {
    code: 'SUPER_ADMIN',
    name: 'Super Admin',
    description: 'Complete platform access including roles, permissions, settings, and audit logs.',
    permissions: PERMISSIONS.map((p) => p.code),
  },
  {
    code: 'ADMIN',
    name: 'Admin',
    description: 'Operational administrator for farmers, vendors, products, purchases, sales, payments, and reports.',
    permissions: [
      'users.view',
      'users.create',
      'users.update',
      'audit.view',
      'farmers.view',
      'farmers.create',
      'farmers.update',
      'vendors.view',
      'vendors.create',
      'vendors.update',
      'products.view',
      'products.manage',
      'purchases.view',
      'purchases.create',
      'purchases.update',
      'purchases.approve',
      'sales.view',
      'sales.create',
      'sales.update',
      'sales.approve',
      'payments.view',
      'payments.manage',
      'inventory.view',
      'inventory.manage',
      'reports.view',
    ],
  },
  {
    code: 'ORG_STAFF',
    name: 'Organization Staff',
    description: 'Staff member recording authorized purchases, sales, and viewing assigned modules.',
    permissions: [
      'farmers.view',
      'vendors.view',
      'products.view',
      'purchases.view',
      'purchases.create',
      'sales.view',
      'sales.create',
      'payments.view',
      'inventory.view',
      'reports.view',
    ],
  },
  {
    code: 'FARMER',
    name: 'Farmer',
    description: 'Self-service portal access strictly scoped to the farmer’s own records.',
    permissions: ['products.view', 'purchases.view', 'payments.view', 'reports.view'],
  },
  {
    code: 'VENDOR',
    name: 'Vendor',
    description: 'Self-service portal access strictly scoped to the vendor’s own records.',
    permissions: ['products.view', 'sales.view', 'payments.view', 'reports.view'],
  },
];

async function main() {
  const org = await prisma.organization.upsert({
    where: { code: 'SSAGROTECH' },
    update: { name: 'Sawariya Seth Agrotech' },
    create: {
      code: 'SSAGROTECH',
      name: 'Sawariya Seth Agrotech',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
    },
  });

  const permMap = new Map<string, string>();
  for (const perm of PERMISSIONS) {
    const row = await prisma.permission.upsert({
      where: { code: perm.code },
      update: { module: perm.module, description: perm.description },
      create: perm,
    });
    permMap.set(row.code, row.id);
  }

  for (const def of ROLE_DEFINITIONS) {
    const role = await prisma.role.upsert({
      where: { organizationId_code: { organizationId: org.id, code: def.code } },
      update: { name: def.name, description: def.description, isSystem: true },
      create: {
        organizationId: org.id,
        code: def.code,
        name: def.name,
        description: def.description,
        isSystem: true,
      },
    });

    for (const permCode of def.permissions) {
      const permId = permMap.get(permCode);
      if (!permId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
        update: {},
        create: { roleId: role.id, permissionId: permId },
      });
    }
  }

  // Initial configurable products (rates are 0 until configured by Admin; Bamboo rules intentionally deferred).
  const products = [
    {
      code: 'TOMATO',
      name: 'Tomato',
      category: 'Fresh Produce',
      measurementUnit: MeasurementUnit.CRATE,
      calculationStrategy: CalculationStrategy.PER_CRATE,
      defaultPurchaseRate: '0.00',
      defaultSellingRate: '0.00',
      metadata: { note: 'Total Amount = Number of Crates * Rate Per Crate' },
    },
    {
      code: 'CUCUMBER',
      name: 'Cucumber (Kheera)',
      category: 'Fresh Produce',
      measurementUnit: MeasurementUnit.KG,
      calculationStrategy: CalculationStrategy.CRATE_WEIGHT_KG,
      defaultPurchaseRate: '0.00',
      defaultSellingRate: '0.00',
      metadata: { note: 'Total Weight = Crates * Weight Per Crate (or Net Weight); Total = Weight * Rate Per Kg' },
    },
    {
      code: 'BAMBOO',
      name: 'Bamboo',
      category: 'Agro Forestry',
      measurementUnit: MeasurementUnit.CUSTOM,
      calculationStrategy: CalculationStrategy.CUSTOM_PENDING,
      defaultPurchaseRate: '0.00',
      defaultSellingRate: '0.00',
      metadata: { note: 'Measurement types and pricing formula pending business specification.' },
    },
  ];

  for (const product of products) {
    await prisma.product.upsert({
      where: { organizationId_code: { organizationId: org.id, code: product.code } },
      update: {},
      create: {
        organizationId: org.id,
        ...product,
      },
    });
  }

  // Payment modes
  for (const modeName of ['Cash', 'Bank Transfer', 'UPI', 'Cheque']) {
    await prisma.paymentMode.upsert({
      where: { organizationId_name: { organizationId: org.id, name: modeName } },
      update: {},
      create: { organizationId: org.id, name: modeName },
    });
  }

  // Optional initial Super Admin creation strictly from environment variables (never hardcoded).
  const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const adminName = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
  const adminPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (adminEmail && adminName && adminPassword) {
    if (adminPassword.length < 12) {
      throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters long.');
    }
    const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!existing) {
      const superAdminRole = await prisma.role.findUniqueOrThrow({
        where: { organizationId_code: { organizationId: org.id, code: 'SUPER_ADMIN' } },
      });
      const passwordHash = await argon2.hash(adminPassword, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1,
      });
      const user = await prisma.user.create({
        data: {
          organizationId: org.id,
          email: adminEmail,
          fullName: adminName,
          passwordHash,
          status: UserStatus.ACTIVE,
          userRoles: { create: { roleId: superAdminRole.id } },
        },
      });
      await prisma.auditLog.create({
        data: {
          organizationId: org.id,
          actorUserId: user.id,
          action: 'BOOTSTRAP_SUPER_ADMIN',
          resourceType: 'user',
          resourceId: user.id,
          afterState: { email: user.email, role: 'SUPER_ADMIN' },
        },
      });
      console.log(`Created bootstrap SUPER_ADMIN account for ${user.email}`);
    } else {
      console.log(`Bootstrap admin ${adminEmail} already exists; skipping.`);
    }
  } else {
    console.log('Seeded roles, permissions, products, and payment modes (no BOOTSTRAP_ADMIN_* provided).');
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

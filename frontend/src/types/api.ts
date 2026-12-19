export type RoleCode = 'SUPER_ADMIN' | 'ADMIN' | 'ORG_STAFF' | 'FARMER' | 'VENDOR' | string;

export interface AuthUser {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  phone: string | null;
  roles: RoleCode[];
  permissions: string[];
  farmerId: string | null;
  vendorId: string | null;
  mfaEnabled: boolean;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'LOCKED';
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: Array<{ code: string; name: string }>;
}

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
  permissions: string[];
}

export interface PermissionSummary {
  id: string;
  code: string;
  module: string;
  description: string;
}

export interface ProductItem {
  id: string;
  code: string;
  name: string;
  category: string;
  measurementUnit: 'CRATE' | 'KG' | 'CUSTOM';
  calculationStrategy: 'PER_CRATE' | 'CRATE_WEIGHT_KG' | 'CUSTOM_PENDING';
  defaultPurchaseRate: string;
  defaultSellingRate: string;
  metadata: { note?: string } | null;
  isActive: boolean;
}

export interface AuditLogRow {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  ipAddress: string | null;
  requestId: string | null;
  createdAt: string;
  actor: { id: string; email: string; fullName: string } | null;
}

export interface FarmerRow {
  id: string;
  farmerCode: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  village: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  address: string | null;
  isActive: boolean;
  hasBankDetail: boolean;
  purchaseCount: number;
  totalPurchased: string;
  totalPaid: string;
  outstandingBalance: string;
  createdAt: string;
}

export interface FarmerBankDetail {
  accountHolderName: string;
  bankName: string;
  accountNumberMasked: string;
  accountNumber?: string;
  ifscCode: string;
  upiId: string | null;
  updatedAt: string;
}

export interface VendorRow {
  id: string;
  vendorCode: string;
  businessName: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  gstNumber: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  isActive: boolean;
  saleCount: number;
  totalSold: string;
  totalPaid: string;
  outstandingBalance: string;
  createdAt: string;
}

export interface TradeLineItem {
  id: string;
  productId: string;
  productNameSnapshot: string;
  calculationStrategy: 'PER_CRATE' | 'CRATE_WEIGHT_KG' | 'CUSTOM_PENDING';
  crateCount: number | null;
  weightPerCrateKg: string | null;
  grossWeightKg: string | null;
  tareWeightKg: string | null;
  netWeightKg: string | null;
  ratePerUnit: string;
  lineTotal: string;
  calculationBreakdown: Record<string, string | number | null>;
}

export interface PurchaseRow {
  id: string;
  purchaseRef: string;
  farmerId: string;
  farmer?: { id: string; farmerCode: string; fullName: string; village: string | null };
  transactionDate: string;
  subtotal: string;
  discountAmount: string;
  additionalCharges: string;
  deductions: string;
  netAmount: string;
  paidAmount: string;
  balanceAmount: string;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
  status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED' | 'REVERSED';
  remarks: string | null;
  createdBy?: { id: string; fullName: string };
  createdAt: string;
  items?: TradeLineItem[];
}

export interface SaleRow {
  id: string;
  saleRef: string;
  vendorId: string;
  vendor?: { id: string; vendorCode: string; businessName: string; city: string | null };
  transactionDate: string;
  subtotal: string;
  discountAmount: string;
  additionalCharges: string;
  deductions: string;
  netAmount: string;
  paidAmount: string;
  balanceAmount: string;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
  status: 'DRAFT' | 'CONFIRMED' | 'CANCELLED' | 'REVERSED';
  remarks: string | null;
  createdBy?: { id: string; fullName: string };
  createdAt: string;
  items?: TradeLineItem[];
}

export interface PaymentModeItem {
  id: string;
  name: string;
}

export interface PaymentRow {
  id: string;
  paymentRef: string;
  direction: 'OUTBOUND_TO_FARMER' | 'INBOUND_FROM_VENDOR';
  partyType: 'FARMER' | 'VENDOR';
  partyId: string;
  partyLabel: string;
  paymentMode: PaymentModeItem | null;
  amount: string;
  paymentDate: string;
  transactionReference: string | null;
  remarks: string | null;
  status: 'POSTED' | 'REVERSED';
  createdBy?: { id: string; fullName: string };
  allocations: Array<{
    id: string;
    allocatedAmount: string;
    purchaseRef: string | null;
    saleRef: string | null;
  }>;
  createdAt: string;
}

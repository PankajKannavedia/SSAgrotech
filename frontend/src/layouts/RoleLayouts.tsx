import {
  Activity,
  BarChart3,
  Boxes,
  Building2,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  Package,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tractor,
  UserCircle,
  Users,
} from 'lucide-react';
import { PortalShell, type NavItem } from './PortalShell';

const adminNav: NavItem[] = [
  { label: 'Overview', to: '/admin', icon: <LayoutDashboard className="h-4 w-4" /> },
  { label: 'Users', to: '/admin/users', icon: <Users className="h-4 w-4" />, permission: 'users.view' },
  { label: 'Roles & Permissions', to: '/admin/roles', icon: <ShieldCheck className="h-4 w-4" />, permission: 'roles.manage' },
  { label: 'Products & Rates', to: '/admin/products', icon: <Package className="h-4 w-4" />, permission: 'products.view' },
  { label: 'Farmers', to: '/admin/farmers', icon: <Tractor className="h-4 w-4" />, permission: 'farmers.view' },
  { label: 'Vendors', to: '/admin/vendors', icon: <Store className="h-4 w-4" />, permission: 'vendors.view' },
  { label: 'Purchases', to: '/admin/purchases', icon: <ShoppingCart className="h-4 w-4" />, permission: 'purchases.view' },
  { label: 'Sales', to: '/admin/sales', icon: <Building2 className="h-4 w-4" />, permission: 'sales.view' },
  { label: 'Payments', to: '/admin/payments', icon: <CreditCard className="h-4 w-4" />, permission: 'payments.view' },
  { label: 'Inventory', to: '/admin/inventory', icon: <Boxes className="h-4 w-4" />, permission: 'inventory.view' },
  { label: 'Reports', to: '/admin/reports', icon: <BarChart3 className="h-4 w-4" />, permission: 'reports.view' },
  { label: 'Audit Logs', to: '/admin/audit-logs', icon: <Activity className="h-4 w-4" />, permission: 'audit.view' },
];

const staffNav: NavItem[] = [
  { label: 'Dashboard', to: '/staff', icon: <LayoutDashboard className="h-4 w-4" /> },
  { label: 'Purchases', to: '/staff/purchases', icon: <ShoppingCart className="h-4 w-4" />, permission: 'purchases.view' },
  { label: 'Sales', to: '/staff/sales', icon: <Building2 className="h-4 w-4" />, permission: 'sales.view' },
  { label: 'Farmers', to: '/staff/farmers', icon: <Tractor className="h-4 w-4" />, permission: 'farmers.view' },
  { label: 'Vendors', to: '/staff/vendors', icon: <Store className="h-4 w-4" />, permission: 'vendors.view' },
  { label: 'Products', to: '/staff/products', icon: <Package className="h-4 w-4" />, permission: 'products.view' },
];

const farmerNav: NavItem[] = [
  { label: 'My Summary', to: '/farmer', icon: <LayoutDashboard className="h-4 w-4" /> },
  { label: 'My Purchases', to: '/farmer/purchases', icon: <ClipboardList className="h-4 w-4" /> },
  { label: 'Payments & Balance', to: '/farmer/payments', icon: <CreditCard className="h-4 w-4" /> },
  { label: 'My Profile', to: '/farmer/profile', icon: <UserCircle className="h-4 w-4" /> },
];

const vendorNav: NavItem[] = [
  { label: 'My Summary', to: '/vendor', icon: <LayoutDashboard className="h-4 w-4" /> },
  { label: 'Orders & Invoices', to: '/vendor/orders', icon: <ClipboardList className="h-4 w-4" /> },
  { label: 'Payments & Balance', to: '/vendor/payments', icon: <CreditCard className="h-4 w-4" /> },
  { label: 'My Profile', to: '/vendor/profile', icon: <UserCircle className="h-4 w-4" /> },
];

export function AdminLayout() {
  return <PortalShell portalLabel="Admin Panel" accentLabel="Administrative Operations" navItems={adminNav} />;
}

export function StaffLayout() {
  return <PortalShell portalLabel="Staff Workspace" accentLabel="Daily Trading Operations" navItems={staffNav} />;
}

export function FarmerLayout() {
  return <PortalShell portalLabel="Farmer Portal" accentLabel="Personal Produce & Payments" navItems={farmerNav} />;
}

export function VendorLayout() {
  return <PortalShell portalLabel="Vendor Portal" accentLabel="Orders, Invoices & Balances" navItems={vendorNav} />;
}

import { getPermissions } from "@/lib/auth";

/**
 * Who may do what comes from the user's role, edited in Settings → Roles. The backend puts the
 * role's permissions ("grn.create", "report.view", ...) in the access token; everything here reads
 * them from there, never the role's name.
 */

/** Each screen and the permission that opens it, in the order a user's home page is picked. */
const ROUTES: { pattern: RegExp; permission: string | string[]; home: string }[] = [
  { pattern: /^\/dashboard\/?$/, permission: "dashboard.view", home: "/dashboard" },
  { pattern: /^\/quotation-management(\/.*)?$/, permission: "quotation.view", home: "/quotation-management" },
  { pattern: /^\/job-ticket(\/.*)?$/, permission: "jobTicket.view", home: "/job-ticket" },
  { pattern: /^\/purchase-order(\/.*)?$/, permission: "purchaseOrder.view", home: "/purchase-order" },
  { pattern: /^\/inventory(\/.*)?$/, permission: "item.view", home: "/inventory" },
  { pattern: /^\/dispatch-invoice(\/.*)?$/, permission: "dispatch.view", home: "/dispatch-invoice" },
  { pattern: /^\/customers(\/.*)?$/, permission: "customer.view", home: "/customers" },
  { pattern: /^\/suppliers(\/.*)?$/, permission: "supplier.view", home: "/suppliers" },
  { pattern: /^\/grn(\/.*)?$/, permission: "grn.view", home: "/grn" },
  { pattern: /^\/material-requisition(\/.*)?$/, permission: "mrn.view", home: "/material-requisition" },
  { pattern: /^\/issue-notes(\/.*)?$/, permission: "issueNote.view", home: "/issue-notes" },
  { pattern: /^\/reports(\/.*)?$/, permission: "report.view", home: "/reports" },
  { pattern: /^\/users(\/.*)?$/, permission: "user.manage", home: "/users" },
  { pattern: /^\/settings(\/.*)?$/, permission: ["settings.manage", "role.manage"], home: "/settings" },
];

const holds = (perms: readonly string[], needed: string | string[]) =>
  (Array.isArray(needed) ? needed : [needed]).some((p) => perms.includes(p));

export function isRouteAllowed(pathname: string, perms: readonly string[]): boolean {
  return ROUTES.some((r) => r.pattern.test(pathname) && holds(perms, r.permission));
}

/** The first screen the user can open; someone who can open nothing is signed out. */
export function getDefaultRoute(perms: readonly string[]): string {
  return ROUTES.find((r) => holds(perms, r.permission))?.home ?? "/logout";
}

export interface ClientPermissions {
  canExportList: boolean;
  canApprove: boolean;

  canCreateDispatch: boolean;
  canModifyDispatch: boolean;
  canCreateQuotation: boolean;
  canModifyQuotation: boolean;
  canCreateCustomer: boolean;
  canModifyCustomer: boolean;
  canCreatePO: boolean;
  canModifyPO: boolean;
  canCreateJobTicket: boolean;
  canModifyJobTicket: boolean;
  canUpdateJobTicketStatus: boolean;
  canCreateSupplier: boolean;
  canModifySupplier: boolean;
  canCreateInventoryItem: boolean;
  canModifyInventoryItem: boolean;
  canCreateGRN: boolean;
  canModifyGRN: boolean;
  canCreateIssueNote: boolean;
  canModifyIssueNote: boolean;
  canCreateMRN: boolean;
  /** Edit and delete Material Requisition Notes */
  canManageMRN: boolean;
  canManageSettings: boolean;
  canManageRoles: boolean;
}

export function getClientPermissions(): ClientPermissions {
  const perms = new Set(getPermissions());
  const has = (p: string) => perms.has(p);

  return {
    canExportList: has("data.export"),
    canApprove: has("quotation.approve"),

    canCreateDispatch: has("dispatch.create"),
    canModifyDispatch: has("dispatch.edit"),
    canCreateQuotation: has("quotation.create"),
    canModifyQuotation: has("quotation.edit"),
    canCreateCustomer: has("customer.create"),
    canModifyCustomer: has("customer.edit"),
    canCreatePO: has("purchaseOrder.create"),
    canModifyPO: has("purchaseOrder.edit"),
    canCreateJobTicket: has("jobTicket.create"),
    canModifyJobTicket: has("jobTicket.edit"),
    canUpdateJobTicketStatus: has("jobTicket.status"),
    canCreateSupplier: has("supplier.create"),
    canModifySupplier: has("supplier.edit"),
    canCreateInventoryItem: has("item.create"),
    canModifyInventoryItem: has("item.edit"),
    canCreateGRN: has("grn.create"),
    canModifyGRN: has("grn.edit"),
    canCreateIssueNote: has("issueNote.create"),
    canModifyIssueNote: has("issueNote.edit"),
    canCreateMRN: has("mrn.create"),
    canManageMRN: has("mrn.edit"),
    canManageSettings: has("settings.manage"),
    canManageRoles: has("role.manage"),
  };
}

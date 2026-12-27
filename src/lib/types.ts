// Shapes returned by the backend API (see backend/src/modules/*).

export type Permission =
  | "dashboard.view"
  | "dashboard.sales"
  | "dashboard.customers"
  | "dashboard.points"
  | "dashboard.influencers"
  | "billing.create"
  | "bills.view"
  | "bills.cancel"
  | "customers.view"
  | "customers.edit"
  | "customers.export"
  | "customers.import"
  | "campaigns.view"
  | "campaigns.manage"
  | "influencers.view"
  | "influencers.manage"
  | "points.adjust"
  | "payouts.view"
  | "payouts.manage"
  | "videocalls.view"
  | "videocalls.manage"
  | "website.manage"
  | "adboards.view"
  | "adboards.record"
  | "adboards.manage"
  | "orders.view"
  | "orders.edit"
  | "orders.manage"
  | "vendors.view"
  | "vendors.manage"
  | "staff.self"
  | "staff.view"
  | "staff.manage"
  | "staff.approve"
  | "store.devices"
  | "reports.view"
  | "audit.view"
  | "settings.manage"
  | "users.manage";

export type AccountType = "INTERNAL" | "PARTNER";

export interface Role {
  id: string;
  name: string;
  description: string | null;
  permissions: Permission[];
  isSystem: boolean;
  isSuperadmin: boolean;
  userCount?: number;
}

export interface PermissionGroup {
  group: string;
  permissions: { key: Permission; label: string }[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface User {
  id: string;
  /** Null for shop staff who only sign in to the store apps with a PIN. */
  email: string | null;
  name: string;
  accountType: AccountType;
  roleId: string | null;
  role: Role | null;
  isActive: boolean;
  lastLoginAt: string | null;
  influencerId: string | null;
  totpEnabled: boolean;
  /** When their store-app PIN was last set; null when they have none. */
  pinSetAt: string | null;
  pinLength: 4 | 6 | null;
  /** Shop staff on the store apps (PIN, the fixed Store staff role); never a portal user. */
  storeStaff: boolean;
  createdAt: string;
}

/** The signed-in user, with effective permissions (superadmins get all). */
export interface Me extends User {
  isSuperadmin: boolean;
  permissions: Permission[];
}

export type CustomerSource = "WALK_IN" | "INFLUENCER" | "REFERRAL" | "ONLINE" | "OTHER" | "IMPORT";
export type Gender = "FEMALE" | "MALE" | "OTHER";

export interface Customer {
  id: string;
  mobile: string;
  name: string;
  email: string | null;
  gender: Gender | null;
  dateOfBirth: string | null;
  anniversaryDate: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  /** As on the store's records, e.g. "W/O S N SHIVARAM". */
  relation: string | null;
  pincode: string | null;
  tags: string[];
  notes: string | null;
  panNumber: string | null;
  marketingConsent: boolean;
  consentUpdatedAt: string | null;
  source: CustomerSource;
  acquiredViaInfluencerId: string | null;
  acquiredViaInfluencer: Pick<Influencer, "id" | "name"> | null;
  totalSpend: number;
  purchaseCount: number;
  firstPurchaseAt: string | null;
  lastPurchaseAt: string | null;
  createdAt: string;
}

export interface Customer360 {
  customer: Customer;
  stats: {
    totalSpend: number;
    purchaseCount: number;
    averageBill: number;
    firstPurchaseAt: string | null;
    lastPurchaseAt: string | null;
    discountReceived: number;
    cancelledBills: number;
    piecesBought: number;
    usualPaymentMode: PaymentMode | null;
    metalMix: { metalType: MetalType; pieces: number; netWeight: number; value: number }[];
  };
  redemptions: (Redemption & { campaign: Campaign; influencer: Influencer })[];
  consentHistory: ConsentEvent[];
  contacts: CustomerContact[];
  relatives: CustomerRelative[];
}

export type Relationship = "FAMILY" | "PARENT" | "SPOUSE" | "CHILD" | "SIBLING" | "OTHER";

/** Someone tracked under a customer's number (a customer's mobile is unique, so family sharing a phone live here). */
export interface CustomerRelative {
  id: string;
  name: string;
  relationship: Relationship;
  relation: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  notes: string | null;
  importId: string | null;
  createdAt: string;
}

// ---- Customer import (see backend modules/customer-imports) ----

export type ImportStatus = "PREVIEW" | "RUNNING" | "COMPLETED" | "FAILED" | "DISCARDED";
export type ConflictAction = "SAME_PERSON" | "RELATIVE" | "SKIP";
export type ImportField = "name" | "mobile" | "relation" | "address" | "city" | "state";

export interface ImportResult {
  created: number;
  familyMembers: number;
  updated: number;
  skipped: number;
  duplicates: number;
  errors: number;
}

export interface ImportSampleRow {
  row: number;
  name: string;
  mobile: string | null;
  relation: string;
  address: string;
  city: string;
  state: string;
}

export interface ImportConflict {
  row: number;
  name: string;
  mobile: string;
  relation: string;
  address: string;
  city: string;
  state: string;
  existing: { id: string; name: string; mobile: string; address: string | null; city: string | null; matchedBy: "mobile" | "other number" };
  suggestion: ConflictAction;
}

export interface CustomerImport {
  id: string;
  fileName: string;
  status: ImportStatus;
  columns: Partial<Record<ImportField, string>>;
  createdAt: string;
  completedAt: string | null;
  progress: number;
  total: number;
  result: ImportResult | null;
  error: string | null;
  /** Only while status is PREVIEW. */
  summary?: {
    rows: number;
    newCustomers: number;
    familyMembers: number;
    sharedNumbers: number;
    duplicates: number;
    conflicts: number;
    errors: number;
  };
  sample?: ImportSampleRow[];
  errors?: { row: number; name: string; mobile: string; errors: string[] }[];
  conflicts?: ImportConflict[];
}

export type ImportListItem = Pick<CustomerImport, "id" | "createdAt" | "fileName" | "status" | "result" | "error" | "completedAt">;

export type ContactType = "PHONE" | "EMAIL";

export interface CustomerContact {
  id: string;
  type: ContactType;
  /** Phones are digits only; emails lower-case. */
  value: string;
  label: string | null;
  remark: string | null;
  isPrimary: boolean;
  isOutdated: boolean;
  createdAt: string;
}

export interface ConsentEvent {
  id: string;
  createdAt: string;
  granted: boolean;
  source: "BILLING" | "CRM" | "CUSTOMER_REQUEST";
  note: string | null;
}

export type InfluencerStatus = "ACTIVE" | "INACTIVE";

/** What kind of partner: everyone gets codes, points and payouts the same way. */
export type PartnerType = "INFLUENCER" | "BUSINESS" | "OTHER";

/** A partner (influencer, business or other) who brings customers in with their own code. Named "influencer" in the API. */
export interface Influencer {
  id: string;
  name: string;
  type: PartnerType;
  contactPerson: string | null;
  mobile: string;
  email: string | null;
  instagramHandle: string | null;
  youtubeChannel: string | null;
  followerCount: number | null;
  status: InfluencerStatus;
  upiId: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  panNumber: string | null;
  notes?: string | null;
  pointsBalance: number;
  lifetimePointsEarned: number;
  /** Earned but still inside the hold (return) period. */
  pendingPoints: number;
  createdAt: string;
  campaignCount?: number;
  redemptionCount?: number;
}

export type CampaignStatus = "DRAFT" | "ACTIVE" | "PAUSED" | "ENDED";
export type EffectiveStatus = CampaignStatus | "SCHEDULED" | "EXPIRED";
export type ValueType = "PERCENTAGE" | "FLAT";
export type CalculationBase = "BILL_AMOUNT" | "MAKING_CHARGES";

export interface Campaign {
  id: string;
  name: string;
  description: string | null;
  status: CampaignStatus;
  effectiveStatus?: EffectiveStatus;
  startsAt: string | null;
  endsAt: string | null;
  discountType: ValueType;
  discountValue: number;
  discountBase: CalculationBase;
  maxDiscountAmount: number | null;
  minBillAmount: number | null;
  rewardType: ValueType;
  rewardValue: number;
  rewardBase: CalculationBase;
  maxRewardPoints: number | null;
  maxRedemptionsPerInfluencer: number | null;
  terms: string | null;
  createdAt: string;
  influencerCount?: number;
  redemptionCount?: number;
}

export interface EnrollmentStats {
  redemptions: number;
  discountGiven: number;
  pointsAwarded: number;
  revenue: number;
}

export interface Enrollment {
  id: string;
  campaignId: string;
  influencerId: string;
  code: string;
  isActive: boolean;
  discountTypeOverride: ValueType | null;
  discountValueOverride: number | null;
  rewardTypeOverride: ValueType | null;
  rewardValueOverride: number | null;
  redemptionCount: number;
  shareUrl: string;
  stats: EnrollmentStats;
}

export interface CampaignDetail {
  campaign: Campaign;
  influencers: (Enrollment & { influencer: Influencer })[];
  totals: EnrollmentStats;
}

export interface QrResponse {
  code: string;
  url: string;
  pngDataUrl: string;
  svg: string;
}

export type MetalType = "GOLD" | "SILVER" | "PLATINUM" | "DIAMOND" | "OTHER";
/** How one part of a bill was paid. */
export type PaymentMethod = "CASH" | "CARD" | "UPI" | "BANK_TRANSFER" | "CHEQUE" | "OTHER";
/** A bill's payment in one word: its single method, or MIXED when split. */
export type PaymentMode = PaymentMethod | "MIXED";

export interface TransactionPayment {
  id: string;
  method: PaymentMethod;
  amount: number;
  reference: string | null;
}
export type TransactionStatus = "COMPLETED" | "CANCELLED";

export interface TransactionItem {
  id?: string;
  description: string;
  category?: string | null;
  metalType: MetalType;
  purity?: string | null;
  hsnCode?: string | null;
  huid?: string | null;
  grossWeight: number;
  netWeight: number;
  ratePerGram: number;
  metalValue: number;
  makingCharges: number;
  stoneCharges: number;
  otherCharges: number;
  lineTotal: number;
}

export interface Transaction {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customer?: Customer;
  billedBy?: { id: string; name: string };
  campaignInfluencerId: string | null;
  campaignInfluencer?: (Enrollment & { campaign: Campaign; influencer: Influencer }) | null;
  campaignId: string | null;
  influencerId: string | null;
  appliedCode: string | null;
  subtotal: number;
  makingChargesTotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  roundOff: number;
  grandTotal: number;
  pointsAwarded: number;
  paymentMode: PaymentMode;
  cashAmount: number;
  /** How the bill was paid, one line per method; adds up to grandTotal. */
  payments?: TransactionPayment[];
  customerPan: string | null;
  status: TransactionStatus;
  notes: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  items?: TransactionItem[];
  createdAt: string;
}

export interface BillTotals {
  lines: TransactionItem[];
  subtotal: number;
  makingChargesTotal: number;
  discountAmount: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  roundOff: number;
  grandTotal: number;
  pointsAwarded: number;
}

export interface BillPreview {
  customer: Customer | null;
  isNewCustomer: boolean;
  totals: BillTotals;
  offer: {
    code: string;
    campaign: { id: string; name: string };
    influencer: { id: string; name: string };
    description: string;
  } | null;
  codeError: { code: string; message: string } | null;
  compliance: ComplianceIssue[];
  /** Once payments are entered: how much they cover and what is left (negative when over). */
  payment: { paid: number; remaining: number; cashAmount: number };
  panOnFile: boolean;
}

export interface ComplianceIssue {
  code:
    | "PAN_REQUIRED"
    | "PAN_INVALID"
    | "CASH_LIMIT"
    | "CASH_AMOUNT_INVALID"
    | "HUID_REQUIRED"
    | "HUID_INVALID"
    | "HUID_DUPLICATE"
    | "HUID_ALREADY_SOLD";
  message: string;
  itemIndex?: number;
}

export interface Redemption {
  id: string;
  campaignId: string;
  influencerId: string;
  customerId: string | null;
  /** A redemption is on either a full bill or a partner sale. */
  transactionId: string | null;
  partnerSaleId: string | null;
  discountAmount: number;
  pointsAwarded: number;
  status: "ACTIVE" | "REVERSED";
  createdAt: string;
}

/** A sale billed in the store's own system where the customer used a partner code. */
export interface PartnerSale {
  id: string;
  number: number;
  billReference: string | null;
  customerId: string | null;
  customer?: Pick<Customer, "id" | "name" | "mobile"> | null;
  campaignId: string;
  campaign?: Pick<Campaign, "id" | "name">;
  influencerId: string;
  influencer?: Pick<Influencer, "id" | "name" | "type">;
  code: string;
  billAmount: number;
  makingCharges: number | null;
  discountAmount: number;
  finalAmount: number;
  pointsAwarded: number;
  status: TransactionStatus;
  recordedBy?: { id: string; name: string };
  notes: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

export interface SaleTotals {
  sales: number;
  billAmount: number;
  discountAmount: number;
  finalAmount: number;
  pointsAwarded: number;
}

export interface SaleAmounts {
  billAmount: number;
  discountAmount: number;
  finalAmount: number;
  pointsAwarded: number;
}

/** What the counter sees after scanning a partner code. */
export interface SalePreview {
  offer: {
    code: string;
    description: string;
    campaign: { id: string; name: string; endsAt: string | null; terms: string | null };
    partner: { id: string; name: string; type: PartnerType; contactPerson: string | null; instagramHandle: string | null };
  } | null;
  /** Why the code cannot be used for this sale; the partner is still shown when the code itself is valid. */
  codeError: { code: string; message: string } | null;
  /** Null until the amounts needed are in (making charges, for offers calculated on them). */
  amounts: SaleAmounts | null;
  makingChargesRequired?: boolean;
  pointValue?: number;
  customer?: { id: string; name: string; mobile: string } | null;
}

export type LedgerType = "EARN" | "EARN_REVERSAL" | "PAYOUT" | "PAYOUT_REVERSAL" | "ADJUSTMENT";

export interface LedgerEntry {
  id: string;
  createdAt: string;
  type: LedgerType;
  points: number;
  balanceAfter: number;
  transactionId: string | null;
  payoutId: string | null;
  note: string | null;
}

export type PayoutStatus = "REQUESTED" | "APPROVED" | "PAID" | "REJECTED";

export interface Payout {
  id: string;
  influencerId: string;
  influencer?: Influencer;
  points: number;
  pointValue: number;
  grossAmount: number;
  tdsRate: number;
  tdsAmount: number;
  /** Net payable after TDS. */
  amount: number;
  panNumber: string | null;
  status: PayoutStatus;
  reviewedAt: string | null;
  paidAt: string | null;
  paymentMode: string | null;
  paymentReference: string | null;
  rejectionReason: string | null;
  notes: string | null;
  createdAt: string;
}

export interface InfluencerDetail {
  influencer: Influencer;
  pointsValue: number;
  campaigns: (Enrollment & { campaign: Campaign; offer: string })[];
  payouts: Payout[];
  login: { id: string; email: string; isActive: boolean; lastLoginAt: string | null } | null;
}

export interface InfluencerSelf {
  influencer: Influencer;
  pointValue: number;
  minPayoutPoints: number;
  campaigns: (Enrollment & { campaign: Campaign; offer: string })[];
}

export interface Settings {
  storeName: string;
  storeAddress: string | null;
  storePhone: string | null;
  gstin: string | null;
  invoicePrefix: string;
  taxRate: number;
  roundToNearestRupee: boolean;
  pointValue: number;
  minPayoutPoints: number;
  cashLimit: number;
  panRequiredAbove: number;
  requireHuid: boolean;
  huidMinNetWeight: number;
  pointsHoldDays: number;
  tdsRate: number;
  /** Video calls that can be booked for the same time slot. */
  videoCallsPerSlot: number;
}

export interface AuditEntry {
  id: string;
  createdAt: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  ip: string | null;
  actor: { name: string; email: string } | null;
}

export type ReportType = "partnerSales" | "sales" | "collections" | "hsn" | "metals" | "campaigns";

export interface Report {
  title: string;
  columns: { key: string; header: string }[];
  rows: Record<string, string | number | null>[];
}

/** Each widget is null when the viewer's role does not share it. */
export interface DashboardSummary {
  sales: {
    today: { revenue: number; bills: number; discounts: number };
    month: { revenue: number; bills: number; discounts: number };
    monthly: { month: string; revenue: number; bills: number; influencerBills: number }[];
  } | null;
  customers: { total: number; newThisMonth: number; acquiredViaInfluencers: number } | null;
  points: {
    pointsOutstanding: number;
    pointsOnHold: number;
    liability: number;
    pendingPayouts: { count: number; amount: number };
  } | null;
  influencers: {
    liveCampaigns: number;
    activeInfluencers: number;
    topThisMonth: { id: string; name: string; redemptions: number; revenue: number; points: number }[];
  } | null;
}

export interface PublicOffer {
  code: string;
  valid: boolean;
  campaignName: string;
  description: string | null;
  terms: string | null;
  startsAt: string | null;
  endsAt: string | null;
  influencerName: string;
  instagramHandle: string | null;
  offer: string;
  store: { name: string; address: string | null; phone: string | null };
}

export type VideoCallStatus = "REQUESTED" | "CONFIRMED" | "COMPLETED" | "CANCELLED";

/** A "Schedule a video call" booking from the website. */
export interface VideoCallBooking {
  id: string;
  /** e.g. "VC-42". */
  reference: string;
  name: string;
  /** 10 digits. */
  mobile: string;
  interest: string;
  language: string;
  /** Store-local date (YYYY-MM-DD) and slot ("2:00 PM") as the customer chose them. */
  scheduledDate: string;
  slot: string;
  scheduledAt: string;
  status: VideoCallStatus;
  source: string;
  staffNotes: string | null;
  cancelReason: string | null;
  handledAt: string | null;
  createdAt: string;
}

export type AdBoardStatus = "ACTIVE" | "REMOVED";

/** An advertising board recorded in the field from the mobile app (GPS fix + photo). */
export interface AdBoard {
  id: string;
  /** e.g. "AB-12". */
  reference: string;
  name: string;
  notes: string | null;
  /** WGS84 decimal degrees. */
  latitude: number;
  longitude: number;
  /** Horizontal accuracy in metres. */
  accuracy: number | null;
  /** Metres above the WGS84 ellipsoid. */
  altitude: number | null;
  altitudeAccuracy: number | null;
  /** When the GPS fix was taken on the phone. */
  capturedAt: string;
  /** Android said the location came from a mock-location app. */
  isMocked: boolean;
  /** How the position was captured in the field: the phone's GPS, or a Plus Code typed in. */
  locationSource: "GPS" | "PLUS_CODE";
  /** The position's Plus Code as Google Maps shows it, e.g. "7J4VGPX2+X2" (null from older app versions). */
  plusCode: string | null;
  status: AdBoardStatus;
  hasPhoto: boolean;
  photoUploadedAt: string | null;
  googleMapsUrl: string;
  device: string | null;
  recordedBy?: { id: string; name: string };
  createdAt: string;
  updatedAt: string;
}

/** A board as the map needs it. */
export type AdBoardPin = Pick<
  AdBoard,
  "id" | "reference" | "name" | "latitude" | "longitude" | "accuracy" | "status" | "capturedAt" | "hasPhoto" | "googleMapsUrl"
>;

/** Metal rates shown on the public website, ₹ per gram. */
export interface MetalRates {
  id: string;
  createdAt: string;
  gold22: number;
  gold24: number;
  silver: number;
  updatedBy: { id: string; name: string } | null;
}

// ---- Store apps: orders, vendors and the phones they run on ----

export type OrderType = "CUSTOM" | "RESERVED" | "ADVANCE";
export type OrderStage =
  | "BOOKED"
  | "SOME_SENT"
  | "SENT_TO_VENDOR"
  | "SOME_MAKING"
  | "IN_MAKING"
  | "SOME_RECEIVED"
  | "RECEIVED_QC"
  | "CUSTOMER_INFORMED"
  | "DELIVERED"
  | "RESERVED"
  | "PICKED_UP"
  | "RELEASED"
  | "ADVANCE_RECEIVED"
  | "CONVERTED"
  | "CANCELLED";
export type ItemStage = "BOOKED" | "SENT_TO_VENDOR" | "IN_MAKING" | "RECEIVED_QC" | "CANCELLED";
export type OrderCategory = "GOLD" | "SILVER" | "OTHERS";
export type OrderPhotoKind = "REFERENCE" | "PROGRESS" | "FINAL" | "RECEIPT";

export interface OrderCustomer {
  id: string | null;
  name: string | null;
  phone: string | null;
}

export interface VendorSummary {
  id: string;
  name: string;
  phone?: string | null;
  speciality?: string | null;
  isActive?: boolean;
}

/** An order as the list shows it. */
export interface OrderRow {
  id: string;
  magnaOrderNo: string;
  type: OrderType;
  stage: OrderStage;
  category: OrderCategory;
  customer: OrderCustomer;
  event: string | null;
  bookedOn: string;
  promisedDate: string | null;
  holdUntil: string | null;
  advanceAmount: number;
  rateFixed: boolean;
  rate: number | null;
  priority: boolean;
  vendorDueDate: string | null;
  unassignedItems: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: {
    id: string;
    itemNo: number;
    itemType: string | null;
    description: string | null;
    approxWeightG: number | null;
    tagNo: string | null;
    stage: ItemStage;
    vendorDueDate: string | null;
    vendor: { id: string; name: string } | null;
  }[];
}

export interface OrderItemDetail {
  id: string;
  itemNo: number;
  itemType: string | null;
  description: string | null;
  category: string | null;
  approxWeightG: number | null;
  size: string | null;
  quantity: number;
  stones: string | null;
  changesFromImage: string | null;
  vendorNotes: string | null;
  tagNo: string | null;
  vendorId: string | null;
  vendorDueDate: string | null;
  vendorToken: string;
  /** The short form of the vendor link: /v/<vendorCode>. */
  vendorCode: string;
  stage: ItemStage;
  receivedOn: string | null;
  vendor: VendorSummary | null;
}

export interface OrderPhoto {
  id: string;
  itemId: string | null;
  kind: OrderPhotoKind;
  byteSize: number;
  createdAt: string;
}

export interface OrderEvent {
  id: string;
  itemId: string | null;
  fromStage: string | null;
  toStage: string | null;
  note: string | null;
  by: string | null;
  at: string;
}

export interface OrderDetail extends Omit<OrderRow, "items"> {
  internalNotes: string | null;
  billNo: string | null;
  convertedFromAdvance: boolean;
  items: OrderItemDetail[];
  photos: OrderPhoto[];
  /** Change request (Dec 2026): shop only. */
  voiceNotes: OrderVoiceNote[];
  events: OrderEvent[];
}

/** The order form, as POST /orders and PUT /orders/:id take it. */
export interface SaveOrder {
  magnaOrderNo: string;
  type: OrderType;
  customerPhone?: string | null;
  customerName?: string | null;
  event?: string | null;
  bookedOn: string;
  promisedDate?: string | null;
  holdUntil?: string | null;
  advanceAmount?: number;
  rateFixed: boolean;
  rate?: number | null;
  priority?: boolean;
  internalNotes?: string | null;
  items: {
    id?: string;
    itemType?: string | null;
    description?: string | null;
    category?: string;
    approxWeightG?: number | null;
    size?: string | null;
    quantity?: number;
    stones?: string | null;
    changesFromImage?: string | null;
    vendorNotes?: string | null;
    tagNo?: string | null;
  }[];
  /** Change request (Dec 2026): voice notes follow this new order, so its details can come later. */
  withVoiceNotes?: boolean;
}

/** An existing customer offered on the order form as the phone or name is typed. */
export interface CustomerSuggestion {
  id: string;
  name: string;
  mobile: string;
  city: string | null;
}

// ---- Vendors and the vendor book (backend: modules/vendors) ----

export type Metal = "gold" | "silver" | "diamond";
export type BookKind = "IN" | "OUT" | "CONVERT" | "ADJUST";
export type Direction = "TO_MONEY" | "TO_METAL";

/** Gold and silver in fine grams (999), diamond in carats, money in rupees. + = we owe the vendor, − = they owe us. */
export interface Balances {
  gold: number;
  silver: number;
  diamond: number;
  money: number;
}

export interface VendorStats {
  atVendor: number;
  overdue: number;
  receivedTotal: number;
  receivedOnTime: number;
  avgDaysLate: number | null;
}

export interface Vendor {
  id: string;
  name: string;
  phone: string | null;
  speciality: string | null;
  isActive: boolean;
  accountName: string | null;
  bankName: string | null;
  bankBranch: string | null;
  accountNo: string | null;
  ifsc: string | null;
  upiId: string | null;
  notes: string | null;
  /** What the vendor book shows for this vendor. */
  bookMetals: Metal[];
  /** The gold / silver balance is also shown at this touch (null: 999 only). */
  goldTouch: number | null;
  silverTouch: number | null;
  createdAt: string;
  updatedAt: string;
  stats: VendorStats;
}

/** A row of GET /vendors. */
export interface VendorRow extends Vendor {
  balance: Balances & { lastEntry: string | null; entries: number };
}

export interface BookPhoto {
  id: string;
  bookEntryId: string | null;
  fileName: string | null;
  contentType: string;
  byteSize: number;
  createdAt: string;
}

export interface BookEntry {
  id: string;
  createdAt: string;
  updatedAt: string;
  vendorId: string;
  entryDate: string;
  kind: BookKind;
  goldWeightG: number | null;
  goldTouch: number | null;
  goldFineG: number | null;
  silverWeightG: number | null;
  silverTouch: number | null;
  silverFineG: number | null;
  diamondCt: number | null;
  amount: number | null;
  goldIn: boolean;
  silverIn: boolean;
  diamondIn: boolean;
  moneyIn: boolean;
  metal: Metal | null;
  rate: number | null;
  direction: Direction | null;
  side: 1 | -1 | null;
  isBill: boolean;
  billNo: string | null;
  note: string | null;
  goldEffect: number;
  silverEffect: number;
  diamondEffect: number;
  moneyEffect: number;
  voidedAt: string | null;
  voidReason: string | null;
  voidedBy: { id: string; name: string } | null;
  createdBy: { id: string; name: string } | null;
  /** "Gold 19.620 g @92 = 18.050 g fine · ₹4,500". */
  summary: string;
  photos: BookPhoto[];
}

/** A row of GET /vendors/:id/book: with the balances after it. */
export interface BookRow extends BookEntry {
  after: Balances;
}

export interface VendorBook {
  vendor: Vendor;
  balance: Balances;
  entries: BookRow[];
}

export interface StoreDevice {
  id: string;
  name: string;
  isActive: boolean;
  lastSeenAt: string | null;
  createdAt: string;
  /** How many apps on the device are set up with it. */
  setUp: number;
  /** Apps open on it right now, and who opened them. */
  inUse: { app: string; name: string }[];
}

// ---- Staff (attendance, rota, leave, tasks) ----

export type StaffKind = "REP" | "FIELD" | "MANAGER" | "OTHER";
export type DayStatus = "PRESENT" | "LATE" | "ABSENT" | "DAY_OFF" | "LEAVE" | "LEAVE_PENDING" | "NOT_IN" | "FUTURE";
export type PunchSource = "TABLET" | "MANUAL" | "AUTO";
export type OffKind = "DAY_OFF" | "LEAVE";
export type OffStatus = "APPROVED" | "PENDING" | "REJECTED";
export type SlotRole = "FIXED" | "COVER" | "SUPPORT" | "EXTRA";
export type OutAsks = "NONE" | "DETAILS" | "ITEM" | "ROUTE";
export type TaskStatus = "TODO" | "DOING" | "DONE";
export interface ShopHours {
  openTime: string;
  closeTime: string;
}
export interface StaffSlot {
  userId: string;
  role: SlotRole;
}
export interface StaffOuting {
  id: string;
  userId: string;
  day: string;
  outAt: string;
  backAt: string | null;
  reason: string;
  icon: string;
  work: boolean;
  note: string | null;
  photoOutId: string | null;
  photoBackId: string | null;
  photoItemId: string | null;
  itemTrip: boolean;
  tookItem: boolean;
  itemBackAt: string | null;
  source: PunchSource;
}
export interface OutsideItem {
  id: string;
  day: string;
  outAt: string;
  reason: string;
  icon: string;
  note: string | null;
  photoItemId: string | null;
  by: { id: string; name: string };
}
export interface StaffToday {
  day: string;
  now: { day: string; time: string };
  hours: ShopHours;
  people: {
    userId: string;
    name: string;
    kind: StaffKind;
    level: number | null;
    status: DayStatus;
    in: { time: string; lateBy: number; source: PunchSource } | null;
    out: { time: string; source: PunchSource } | null;
    outNow: { reason: string; icon: string; since: string; note: string | null } | null;
    outings: StaffOuting[];
    off: { id: string; kind: OffKind; status: OffStatus; leaveType: string | null } | null;
    counter: { id: string; name: string; role: SlotRole } | null;
    route: string | null;
  }[];
  counts: { staff: number; in: number; late: number; notIn: number; absent: number; off: number; outNow: number };
  planned: boolean;
  published: boolean;
  outside: OutsideItem[];
}
export interface PunchRef {
  id: string;
  time: string;
  source: PunchSource;
  photoId: string | null;
}
export interface AttendanceDay {
  day: string;
  status: DayStatus;
  in: (PunchRef & { lateBy: number }) | null;
  out: PunchRef | null;
  outMinutes: number;
  outings: StaffOuting[];
}
export interface Attendance {
  hours: ShopHours;
  days: string[];
  people: { userId: string; name: string; kind: StaffKind; active: boolean; days: AttendanceDay[] }[];
}
export interface StaffCounter {
  id: string;
  name: string;
  short: string;
  need: number;
  l1Only: boolean;
  sort: number;
  isActive: boolean;
}
export interface StaffMember {
  id: string;
  name: string;
  kind: StaffKind;
  level: number | null;
  active: boolean;
  hasPin: boolean;
}
export interface RotaDay {
  day: string;
  planned: boolean;
  published: boolean;
  slots: Record<string, StaffSlot[]>;
  warnings: string[];
  off: { userId: string; kind: OffKind; status: OffStatus }[];
}
export interface Rota {
  weekStart: string;
  counters: StaffCounter[];
  reps: StaffMember[];
  fixed: Record<string, string>;
  days: RotaDay[];
}
export interface StaffOff {
  id: string;
  userId: string;
  user: { id: string; name: string };
  kind: OffKind;
  leaveType: string | null;
  note: string | null;
  fromDay: string;
  toDay: string;
  status: OffStatus;
  recordedBy: { id: string; name: string } | null;
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  createdAt: string;
}
export interface StaffTask {
  id: string;
  title: string;
  details: string | null;
  userId: string;
  user: { id: string; name: string };
  createdById: string | null;
  createdBy: { id: string; name: string } | null;
  due: string | null;
  status: TaskStatus;
  doneAt: string | null;
  createdAt: string;
  overdue: boolean;
}
export interface MonthRow {
  userId: string;
  name: string;
  kind: StaffKind;
  level: number | null;
  present: number;
  late: number;
  lateMinutes: number;
  absent: number;
  dayOffs: number;
  leave: number;
  leftEarly: number;
  forgotLeaving: number;
  hoursWorked: number;
  timesOut: number;
  outWorkHours: number;
  outPersonalHours: number;
  notMarkedBack: number;
  savedDayOffs: number;
}
export interface StaffProfile {
  userId: string;
  kind: StaffKind;
  level: number | null;
  carryStart: number;
  joinWeek: string;
  isActive: boolean;
  savedDayOffs: number;
}
export interface StaffPerson {
  id: string;
  name: string;
  email: string | null;
  isActive: boolean;
  role: { id: string; name: string } | null;
  hasPin: boolean;
  profile: StaffProfile | null;
}
export interface OutReason {
  id: string;
  name: string;
  icon: string;
  work: boolean;
  asks: OutAsks;
  question: string;
  isActive: boolean;
  sort: number;
}
export interface StaffSettings extends ShopHours {
  counters: StaffCounter[];
  reasons: OutReason[];
}

/** A voice note on an order (Change request, Dec 2026). */
export interface OrderVoiceNote {
  id: string;
  createdAt: string;
  durationMs: number;
  by: string;
}

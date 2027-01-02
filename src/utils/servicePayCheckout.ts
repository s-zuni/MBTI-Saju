import {
  ServiceType,
  SERVICE_NAMES,
  getServicePrice,
  isBundleServiceType,
  getBundlesCoveringService,
} from '../config/creditConfig';
import { requestPayment, PaymentResponse } from '../payment';
import { supabase } from '../supabaseClient';
import { getServiceItemCategory, track, trackBeginCheckout } from './analytics';

const PENDING_ORDER_KEY = 'mbtiju_pending_service_order';
const PAID_TICKETS_KEY = 'mbtiju_paid_service_tickets';
export const BUNDLE_CHANGE_EVENT = 'mbtiju_bundle_ticket_change';

const dispatchBundleChange = () => {
  try {
    window.dispatchEvent(new CustomEvent(BUNDLE_CHANGE_EVENT));
  } catch {
    // ignore
  }
};

const DEFAULT_RETURN_PATHS: Partial<Record<ServiceType, string>> = {
  FORTUNE_TODAY: '/myluck?type=today',
  FORTUNE_TOMORROW: '/myluck?type=today',
  MBTI_SAJU: '/?openService=freePreview',
  REGENERATE_MBTI_SAJU: '/?openService=freePreview',
  COMPATIBILITY: '/?openService=compatibility',
  COMPATIBILITY_TRIP: '/myluck?type=trip',
  TRIP: '/myluck?type=trip',
  JAMIDUSU: '/myluck?type=jamidusu',
  KBO: '/myluck?type=kbo',
  TAROT: '/myluck?type=tarot',
  AI_CHAT_5: '/saju',
  RELATIONSHIP_ADD: '/relationship',
  GOLD_WEALTH: '/gold?type=wealth',
  GOLD_BUSINESS: '/gold?type=business',
  GOLD_JOB: '/gold?type=job',
  GOLD_JOBCHANGE: '/gold?type=jobchange',
  LOVE_COUPLE: '/relationship?type=couple',
  LOVE_MARRIED: '/relationship?type=married',
  LOVE_MARRIAGE: '/relationship?type=marriage',
  LOVE_REUNION: '/relationship?type=reunion',
  LOVE_CRUSH: '/relationship?type=crush',
  SAJU_MATE: '/mate',
  BUNDLE_NEWYEAR_2027: '/pricing?bundle=newyear',
  BUNDLE_LOVE_3: '/pricing?bundle=love',
};

export interface PendingServiceOrder<T = any> {
  orderId: string;
  serviceType: ServiceType;
  serviceName: string;
  price: number;
  returnPath: string;
  payload: T;
  receiptToken?: string;
  remainingUses?: number;
  createdAt: number;
}

export async function buildServiceRequestHeaders(receiptToken?: string | null): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (receiptToken) {
    headers['X-Service-Receipt'] = receiptToken;
  }
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
      headers['Authorization'] = `Bearer ${session.access_token}`;
    }
  } catch {
    // ignore auth lookup errors for guests
  }
  return headers;
}

export function savePendingServiceOrder(order: PendingServiceOrder): void {
  try {
    localStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(order));
  } catch {
    // ignore storage errors
  }
}

export function sanitizeReturnPath(path: unknown, fallback = '/myluck?type=today'): string {
  if (typeof path !== 'string') return fallback;
  const trimmed = path.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  return trimmed;
}

export function getPendingServiceOrder(): PendingServiceOrder | null {
  try {
    const raw = localStorage.getItem(PENDING_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.orderId || !parsed?.serviceType) return null;
    return {
      ...parsed,
      returnPath: sanitizeReturnPath(parsed.returnPath, DEFAULT_RETURN_PATHS[parsed.serviceType as ServiceType] || '/pricing'),
    };
  } catch {
    return null;
  }
}

export function promotePendingOrderToTicket(
  approvedOrderId: string,
  receiptToken?: string,
  remainingUses?: number,
  fallbackServiceType?: string
): PendingServiceOrder | null {
  try {
    const rawTickets = localStorage.getItem(PAID_TICKETS_KEY);
    const tickets: Record<string, PendingServiceOrder> = rawTickets ? JSON.parse(rawTickets) : {};

    // StrictMode 이중 실행 또는 새로고침 시 멱등성 보장
    const existing = Object.values(tickets).find((t) => t?.orderId === approvedOrderId);
    if (existing) {
      const updatedExisting: PendingServiceOrder = {
        ...existing,
        ...(receiptToken ? { receiptToken } : {}),
        ...(typeof remainingUses === 'number' ? { remainingUses } : {}),
      };
      tickets[updatedExisting.serviceType] = updatedExisting;
      localStorage.setItem(PAID_TICKETS_KEY, JSON.stringify(tickets));
      return updatedExisting;
    }

    const pending = getPendingServiceOrder();
    if (pending && pending.orderId === approvedOrderId) {
      const enriched: PendingServiceOrder = {
        ...pending,
        ...(receiptToken ? { receiptToken } : {}),
        ...(typeof remainingUses === 'number' ? { remainingUses } : {}),
      };
      tickets[enriched.serviceType] = enriched;
      localStorage.setItem(PAID_TICKETS_KEY, JSON.stringify(tickets));
      localStorage.removeItem(PENDING_ORDER_KEY);
      if (isBundleServiceType(enriched.serviceType)) dispatchBundleChange();
      return enriched;
    }

    if (fallbackServiceType && fallbackServiceType in SERVICE_NAMES) {
      const svcType = fallbackServiceType as ServiceType;
      const recovered: PendingServiceOrder = {
        orderId: approvedOrderId,
        serviceType: svcType,
        serviceName: SERVICE_NAMES[svcType] || '운세 분석 서비스',
        price: getServicePrice(svcType),
        returnPath: DEFAULT_RETURN_PATHS[svcType] || '/myluck?type=today',
        payload: null,
        ...(receiptToken ? { receiptToken } : {}),
        ...(typeof remainingUses === 'number' ? { remainingUses } : {}),
        createdAt: Date.now(),
      };
      tickets[svcType] = recovered;
      localStorage.setItem(PAID_TICKETS_KEY, JSON.stringify(tickets));
      if (isBundleServiceType(svcType)) dispatchBundleChange();
      return recovered;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function savePaidServiceTicket(ticket: PendingServiceOrder): void {
  try {
    const rawTickets = localStorage.getItem(PAID_TICKETS_KEY);
    const tickets: Record<string, PendingServiceOrder> = rawTickets ? JSON.parse(rawTickets) : {};
    tickets[ticket.serviceType] = ticket;
    localStorage.setItem(PAID_TICKETS_KEY, JSON.stringify(tickets));
  } catch {
    // ignore
  }
}

/**
 * 티켓을 삭제하지 않고 조회만 한다. 결과 생성이 성공한 뒤 `removePaidServiceTicket`으로 지운다.
 * (분석 실패·새로고침·창 닫힘 시에도 영수증 토큰이 남아 재시도할 수 있게 하기 위함)
 */
export function peekPaidServiceTicket(
  acceptedTypes: ServiceType | ServiceType[]
): PendingServiceOrder | null {
  const list = Array.isArray(acceptedTypes) ? acceptedTypes : [acceptedTypes];
  try {
    const rawTickets = localStorage.getItem(PAID_TICKETS_KEY);
    if (!rawTickets) return null;
    const tickets: Record<string, PendingServiceOrder> = JSON.parse(rawTickets);
    for (const type of list) {
      if (tickets[type]) return tickets[type];
    }
  } catch {
    // ignore
  }
  return null;
}

export function removePaidServiceTicket(serviceType: ServiceType, orderId?: string): void {
  try {
    const rawTickets = localStorage.getItem(PAID_TICKETS_KEY);
    if (!rawTickets) return;
    const tickets: Record<string, PendingServiceOrder> = JSON.parse(rawTickets);
    const current = tickets[serviceType];
    if (!current) return;
    // 그 사이 새로 결제된 다른 주문의 티켓을 지우지 않도록 orderId가 주어지면 일치할 때만 삭제
    if (orderId && current.orderId !== orderId) return;
    delete tickets[serviceType];
    localStorage.setItem(PAID_TICKETS_KEY, JSON.stringify(tickets));
  } catch {
    // ignore
  }
}

export function getActiveBundleTickets(): PendingServiceOrder[] {
  try {
    const rawTickets = localStorage.getItem(PAID_TICKETS_KEY);
    if (!rawTickets) return [];
    const tickets: Record<string, PendingServiceOrder> = JSON.parse(rawTickets);
    return Object.values(tickets)
      .filter(
        (t) =>
          Boolean(t) &&
          isBundleServiceType(t.serviceType) &&
          Boolean(t.receiptToken) &&
          (t.remainingUses ?? 0) > 0
      )
      .sort((a, b) => (b.remainingUses ?? 0) - (a.remainingUses ?? 0));
  } catch {
    return [];
  }
}

export function findCoveringBundleTicket(serviceType: ServiceType): PendingServiceOrder | null {
  if (isBundleServiceType(serviceType)) return null;
  const coveringBundleTypes = getBundlesCoveringService(serviceType);
  if (coveringBundleTypes.length === 0) return null;
  const active = getActiveBundleTickets();
  // 좁은 범위 패스(연애·궁합 3회)를 먼저 소진해 올인원 5회 패스를 아껴 준다.
  const priority = coveringBundleTypes.includes('BUNDLE_LOVE_3')
    ? ['BUNDLE_LOVE_3', 'BUNDLE_NEWYEAR_2027']
    : coveringBundleTypes;
  for (const bundleType of priority) {
    const found = active.find((t) => t.serviceType === bundleType);
    if (found) return found;
  }
  return null;
}

/**
 * 영수증 토큰이 일치하는 티켓을 삭제(또는 다회권 번들인 경우 잔여 횟수를 1회 차감)한다.
 * - 서버에서 402 INVALID_OR_USED_RECEIPT 거절 시에는 options.purgeAll=true로 부모 번들까지 정리한다.
 * - 일반 1회 AI 생성 성공 시에는 자식 티켓 키를 삭제하고, 부모 번들은 remainingUses - 1만 반영한다.
 */
export function removePaidServiceTicketByReceipt(
  receiptToken?: string | null,
  options?: { purgeAll?: boolean }
): void {
  if (!receiptToken) return;
  try {
    const rawTickets = localStorage.getItem(PAID_TICKETS_KEY);
    if (!rawTickets) return;
    const tickets: Record<string, PendingServiceOrder> = JSON.parse(rawTickets);
    let changed = false;
    let bundleChanged = false;
    const purgeAll = Boolean(options?.purgeAll);

    for (const key of Object.keys(tickets)) {
      const ticket = tickets[key];
      if (!ticket || ticket.receiptToken !== receiptToken) continue;

      if (isBundleServiceType(ticket.serviceType)) {
        if (purgeAll) {
          delete tickets[key];
          changed = true;
          bundleChanged = true;
        } else {
          const nextUses = (ticket.remainingUses ?? 1) - 1;
          if (nextUses > 0) {
            tickets[key] = { ...ticket, remainingUses: nextUses };
          } else {
            delete tickets[key];
          }
          changed = true;
          bundleChanged = true;
        }
      } else {
        delete tickets[key];
        changed = true;
      }
    }

    if (changed) localStorage.setItem(PAID_TICKETS_KEY, JSON.stringify(tickets));
    if (bundleChanged) dispatchBundleChange();
  } catch {
    // ignore
  }
}

/** 서버가 "유효하지 않거나 이미 사용된 영수증"(402)으로 거절한 오류인지 판별 */
export function isUsedReceiptError(err: unknown): boolean {
  const msg = String((err as any)?.message || '');
  return msg.includes('INVALID_OR_USED_RECEIPT') || msg.includes('유효하지 않거나 이미 사용된');
}

export function consumePaidServiceTicket(
  acceptedTypes: ServiceType | ServiceType[]
): PendingServiceOrder | null {
  const list = Array.isArray(acceptedTypes) ? acceptedTypes : [acceptedTypes];
  try {
    const rawTickets = localStorage.getItem(PAID_TICKETS_KEY);
    if (!rawTickets) return null;
    const tickets: Record<string, PendingServiceOrder> = JSON.parse(rawTickets);
    for (const type of list) {
      if (tickets[type]) {
        const ticket = tickets[type];
        delete tickets[type];
        localStorage.setItem(PAID_TICKETS_KEY, JSON.stringify(tickets));
        return ticket;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export async function startServicePayment<T = any>(params: {
  serviceType: ServiceType;
  serviceName?: string;
  price?: number;
  returnPath: string;
  payload: T;
  customerName?: string;
  /** 결제창 상품명 (기본: `${serviceName} (1회 이용권)`) — 중국어 화면 등에서 사용 */
  orderName?: string;
  /** 결제 완료/실패 복귀 경로 (기본: /payment/success, /payment/fail) */
  successPath?: string;
  failPath?: string;
}): Promise<PaymentResponse> {
  const {
    serviceType,
    serviceName = SERVICE_NAMES[serviceType] || '운세 분석 서비스',
    price = getServicePrice(serviceType),
    returnPath,
    payload,
    customerName = '비회원',
    orderName,
    successPath = '/payment/success',
    failPath = '/payment/fail',
  } = params;
  const safeCustomerName = (customerName || '').trim() || '비회원';

  // 다회권 번들 패스가 커버하는 990원 서비스라면 추가 결제 없이 패스 1회 사용 여부 확인
  if (!isBundleServiceType(serviceType)) {
    const bundle = findCoveringBundleTicket(serviceType);
    if (bundle && bundle.receiptToken) {
      const usePass = window.confirm(
        `보유 중인 [${bundle.serviceName}] (잔여 ${bundle.remainingUses}회) 중 1회를 사용하여 추가 결제 없이 바로 분석을 시작할까요?`
      );
      if (usePass) {
        const childTicket: PendingServiceOrder<T> = {
          orderId: bundle.orderId,
          serviceType,
          serviceName,
          price: 0,
          returnPath,
          payload,
          receiptToken: bundle.receiptToken,
          remainingUses: 1,
          createdAt: Date.now(),
        };
        savePaidServiceTicket(childTicket);
        track('bundle_pass_use', { bundleType: bundle.serviceType, targetService: serviceType });
        window.location.assign(sanitizeReturnPath(returnPath));
        return { success: true };
      }
    }
  }

  const orderId = `SVC_${serviceType}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const customerKey = `GUEST_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  savePendingServiceOrder({
    orderId,
    serviceType,
    serviceName,
    price,
    returnPath,
    payload,
    createdAt: Date.now(),
  });

  trackBeginCheckout({
    orderId,
    item: {
      item_id: serviceType,
      item_name: serviceName,
      item_category: getServiceItemCategory(serviceType),
      price,
    },
    extra: {
      return_path: returnPath,
    },
  });

  return requestPayment({
    name: orderName || `${serviceName} (1회 이용권)`,
    amount: price,
    orderId,
    customerKey,
    customerName: safeCustomerName,
    successUrl: `${window.location.origin}${successPath}?serviceOrder=1`,
    failUrl: `${window.location.origin}${failPath}`,
    metadata: {
      productId: 'single_service',
      serviceType,
      returnPath,
    },
  });
}

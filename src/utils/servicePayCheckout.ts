import { ServiceType, SERVICE_NAMES, getServicePrice } from '../config/creditConfig';
import { requestPayment, PaymentResponse } from '../payment';
import { supabase } from '../supabaseClient';
import { getServiceItemCategory, trackBeginCheckout } from './analytics';

const PENDING_ORDER_KEY = 'mbtiju_pending_service_order';
const PAID_TICKETS_KEY = 'mbtiju_paid_service_tickets';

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

export function getPendingServiceOrder(): PendingServiceOrder | null {
  try {
    const raw = localStorage.getItem(PENDING_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.orderId || !parsed?.serviceType) return null;
    return parsed;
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

/**
 * 영수증 토큰이 일치하는 티켓을 삭제한다. 결과 생성 성공 시 호출한다.
 * (페이지마다 서비스 타입/주문번호를 따로 들고 있을 필요가 없도록 토큰으로 식별)
 */
export function removePaidServiceTicketByReceipt(receiptToken?: string | null): void {
  if (!receiptToken) return;
  try {
    const rawTickets = localStorage.getItem(PAID_TICKETS_KEY);
    if (!rawTickets) return;
    const tickets: Record<string, PendingServiceOrder> = JSON.parse(rawTickets);
    let changed = false;
    for (const key of Object.keys(tickets)) {
      if (tickets[key]?.receiptToken === receiptToken) {
        delete tickets[key];
        changed = true;
      }
    }
    if (changed) localStorage.setItem(PAID_TICKETS_KEY, JSON.stringify(tickets));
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

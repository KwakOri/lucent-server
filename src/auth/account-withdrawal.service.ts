import { Injectable } from '@nestjs/common';
import { ApiException } from '../common/errors/api.exception';
import { getSupabaseClient } from '../supabase/supabase.client';
import { AuthSessionService } from './auth-session.service';

/**
 * 회원 탈퇴는 2026-12-30 개인정보처리방침 시행일(KST 0시)부터 연다.
 * 처리방침 변경은 시행 7일 전 공지가 필요해서 공지일(12/23) + 7일로 정함.
 */
export const WITHDRAWAL_AVAILABLE_FROM = new Date('2026-12-30T00:00:00+09:00');

export function isWithdrawalAvailable(now: Date = new Date()): boolean {
  return now.getTime() >= WITHDRAWAL_AVAILABLE_FROM.getTime();
}

const LEGACY_ACTIVE_ORDER_STATUSES = [
  'PENDING',
  'PAID',
  'MAKING',
  'READY_TO_SHIP',
  'SHIPPING',
] as const;

const V2_CLOSED_FULFILLMENT_STATUSES = ['FULFILLED', 'CANCELED'];
const V2_CLOSED_PAYMENT_STATUSES = ['REFUNDED', 'CANCELED', 'FAILED'];
const V2_ACTIVE_ORDER_STATUSES = ['PENDING', 'CONFIRMED'] as const;

export type V2OrderStatusRow = {
  order_status: string;
  payment_status: string;
  fulfillment_status: string;
};

/**
 * 아직 끝나지 않은 v2 주문인지.
 * 입금 대기(PENDING) 주문과, 결제는 됐는데 배송·처리가 끝나지 않은 주문은 탈퇴를 막는다.
 * 입금 대기 주문은 손님이 마이페이지에서 직접 취소할 수 있다.
 * 취소·환불·결제 실패·완료된 주문은 막지 않는다.
 */
export function isV2OrderInProgress(order: V2OrderStatusRow): boolean {
  if (
    !(V2_ACTIVE_ORDER_STATUSES as readonly string[]).includes(
      order.order_status,
    )
  ) {
    return false;
  }
  if (V2_CLOSED_FULFILLMENT_STATUSES.includes(order.fulfillment_status)) {
    return false;
  }
  if (V2_CLOSED_PAYMENT_STATUSES.includes(order.payment_status)) {
    return false;
  }
  return true;
}

@Injectable()
export class AccountWithdrawalService {
  constructor(private readonly authSessionService: AuthSessionService) {}

  /**
   * 회원 탈퇴.
   * - 계정(auth.users)과 프로필·장바구니·인증 기록을 지운다.
   * - 주문·쿠폰 사용 기록은 법정 보관기간(5년) 동안 회원 연결만 끊어 남긴다.
   *   (DB 외래키 ON DELETE SET NULL, 5년 뒤 purge_expired_personal_data가 개인정보 파기)
   */
  async withdraw(authorizationHeader?: string): Promise<{ withdrawn: true }> {
    const user = await this.authSessionService.requireUser(authorizationHeader);

    if (!isWithdrawalAvailable()) {
      throw new ApiException(
        '회원 탈퇴는 2026년 12월 30일부터 이용할 수 있습니다.',
        403,
        'WITHDRAWAL_NOT_YET_AVAILABLE',
      );
    }

    const isAdmin = await this.authSessionService.isAdmin({
      userId: user.id,
      email: user.email,
    });
    if (isAdmin) {
      throw new ApiException(
        '관리자 계정은 탈퇴할 수 없습니다. 관리자 권한을 먼저 해제해주세요.',
        409,
        'WITHDRAWAL_ADMIN_ACCOUNT',
      );
    }

    await this.ensureNoOrdersInProgress(user.id);

    const supabase = getSupabaseClient();

    const { error: cartError } = await supabase
      .from('v2_carts')
      .delete()
      .eq('profile_id', user.id);
    if (cartError) {
      throw this.failed();
    }

    if (user.email) {
      const { error: verificationError } = await supabase
        .from('email_verifications')
        .delete()
        .eq('email', user.email);
      if (verificationError) {
        throw this.failed();
      }
    }

    // profiles·cart_items·세션 등은 auth.users 삭제에 따라 함께 지워진다.
    const { error: deleteError } = await supabase.auth.admin.deleteUser(
      user.id,
    );
    if (deleteError) {
      throw this.failed();
    }

    return { withdrawn: true };
  }

  private async ensureNoOrdersInProgress(userId: string): Promise<void> {
    const supabase = getSupabaseClient();

    const { data: legacyOrders, error: legacyError } = await supabase
      .from('orders')
      .select('id')
      .eq('user_id', userId)
      .in('status', [...LEGACY_ACTIVE_ORDER_STATUSES])
      .limit(1);
    if (legacyError) {
      throw this.failed();
    }

    const { data: v2Orders, error: v2Error } = await supabase
      .from('v2_orders')
      .select('order_status, payment_status, fulfillment_status')
      .eq('profile_id', userId)
      .in('order_status', [...V2_ACTIVE_ORDER_STATUSES]);
    if (v2Error) {
      throw this.failed();
    }

    const hasInProgress =
      (legacyOrders?.length ?? 0) > 0 ||
      (v2Orders ?? []).some((order) => isV2OrderInProgress(order));

    if (hasInProgress) {
      throw new ApiException(
        '진행 중인 주문(입금 대기 포함)이 있어 탈퇴할 수 없습니다. 배송 완료 또는 주문 취소 후 다시 시도해주세요.',
        409,
        'WITHDRAWAL_ORDER_IN_PROGRESS',
      );
    }
  }

  private failed(): ApiException {
    return new ApiException(
      '회원 탈퇴 처리에 실패했습니다. 잠시 후 다시 시도해주세요.',
      500,
      'WITHDRAWAL_FAILED',
    );
  }
}

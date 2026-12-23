import { V2CheckoutService } from './v2-checkout.service';

// 보안 점검(2026-12-23) H1·C2: 배송비와 묶음 구성 번호를 손님 요청 값으로 정하지 않는지 확인한다.

const PROFILE_ID = '00000001-0000-4000-8000-000000000001';
const CHEAP_BUNDLE_PRODUCT = '00000002-0000-4000-8000-000000000001';
const EXPENSIVE_BUNDLE_PRODUCT = '00000002-0000-4000-8000-000000000002';
const CHEAP_DEFINITION = '00000003-0000-4000-8000-000000000001';
const EXPENSIVE_DEFINITION = '00000003-0000-4000-8000-000000000002';
const DELETED_DEFINITION = '00000003-0000-4000-8000-000000000003';
const VARIANT_ID = '00000004-0000-4000-8000-000000000001';

const definitions = [
  {
    id: CHEAP_DEFINITION,
    bundle_product_id: CHEAP_BUNDLE_PRODUCT,
    deleted_at: null,
  },
  {
    id: EXPENSIVE_DEFINITION,
    bundle_product_id: EXPENSIVE_BUNDLE_PRODUCT,
    deleted_at: null,
  },
  {
    id: DELETED_DEFINITION,
    bundle_product_id: CHEAP_BUNDLE_PRODUCT,
    deleted_at: '2026-12-01T00:00:00.000Z',
  },
];

function fakeSupabase() {
  return {
    from: (table: string) => {
      const filters: Array<(row: any) => boolean> = [];
      const builder: any = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push((row) => row[column] === value);
          return builder;
        },
        is: (column: string, value: unknown) => {
          filters.push((row) => (row[column] ?? null) === value);
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        maybeSingle: () => {
          const rows = (
            table === 'v2_bundle_definitions' ? definitions : []
          ).filter((row) => filters.every((filter) => filter(row)));
          return Promise.resolve({ data: rows[0] ?? null, error: null });
        },
      };
      return builder;
    },
  };
}

function createService() {
  const catalog = {
    buildPriceQuote: jest.fn(async (input: any) => ({
      summary: {
        subtotal: 10000,
        shipping_amount: input.shipping_amount,
        total_payable_amount: 10000 + input.shipping_amount,
      },
      lines: [],
    })),
  };
  const service = new V2CheckoutService(catalog as any, {} as any, {} as any);
  jest.spyOn(service as any, 'supabase', 'get').mockReturnValue(fakeSupabase());
  return { service, catalog };
}

function physicalCartItem() {
  return {
    id: '00000005-0000-4000-8000-000000000001',
    variant_id: VARIANT_ID,
    product_id: '00000006-0000-4000-8000-000000000001',
    quantity: 1,
    product_kind_snapshot: 'STANDARD',
    variant: { requires_shipping: true, product: { product_kind: 'STANDARD' } },
  };
}

function bundleLineContext(productId: string) {
  return {
    cartItemId: null,
    variantId: VARIANT_ID,
    quantity: 1,
    productId,
    productKind: 'BUNDLE',
    campaignId: null,
    bundleConfigurationSnapshot: null,
  };
}

async function expectMismatch(promise: Promise<unknown>) {
  const error: any = await promise.then(
    () => null,
    (reason) => reason,
  );
  expect(error?.getStatus?.()).toBe(400);
  expect(error?.getResponse?.()?.errorCode).toBe(
    'V2_BUNDLE_DEFINITION_PRODUCT_MISMATCH',
  );
}

describe('V2CheckoutService 위변조 방어', () => {
  describe('배송비 (H1)', () => {
    it.each([0, 1, null])(
      '요청 shipping_amount=%p 를 무시하고 정책 배송비를 쓴다',
      async (requested) => {
        const { service, catalog } = createService();
        const payload = await (service as any).resolveCheckoutPayload(
          { shipping_amount: requested, shipping_postcode: '06236' },
          [physicalCartItem()],
        );
        const { shippingAmount } = await (service as any).buildCheckoutQuote(
          PROFILE_ID,
          payload,
        );

        expect(shippingAmount).toBeGreaterThan(0);
        const lastQuoteInput = catalog.buildPriceQuote.mock.calls.at(-1)![0];
        expect(lastQuoteInput.shipping_amount).toBe(shippingAmount);
      },
    );

    it('제주 우편번호는 요청 값과 상관없이 추가 배송비가 붙는다', async () => {
      const { service } = createService();
      const mainland = await (service as any).buildCheckoutQuote(
        PROFILE_ID,
        await (service as any).resolveCheckoutPayload(
          { shipping_amount: 0, shipping_postcode: '06236' },
          [physicalCartItem()],
        ),
      );
      const jeju = await (service as any).buildCheckoutQuote(
        PROFILE_ID,
        await (service as any).resolveCheckoutPayload(
          { shipping_amount: 0, shipping_postcode: '63000' },
          [physicalCartItem()],
        ),
      );
      expect(jeju.shippingAmount).toBeGreaterThan(mainland.shippingAmount);
    });
  });

  describe('묶음 구성 번호 (C2)', () => {
    it('다른 묶음 상품의 구성 번호를 보내면 400으로 거절한다', async () => {
      const { service } = createService();
      await expectMismatch(
        (service as any).resolveBundleDefinitionId(
          bundleLineContext(CHEAP_BUNDLE_PRODUCT),
          {},
          {
            bundle_definition_id: EXPENSIVE_DEFINITION,
            selected_components: [],
          },
        ),
      );
    });

    it('견적 줄에 다른 묶음 구성 번호가 있어도 거절한다', async () => {
      const { service } = createService();
      await expectMismatch(
        (service as any).resolveBundleDefinitionId(
          bundleLineContext(CHEAP_BUNDLE_PRODUCT),
          { bundle_definition_id: EXPENSIVE_DEFINITION },
          null,
        ),
      );
    });

    it('지운 구성 번호는 거절한다', async () => {
      const { service } = createService();
      await expectMismatch(
        (service as any).resolveBundleDefinitionId(
          bundleLineContext(CHEAP_BUNDLE_PRODUCT),
          {},
          { bundle_definition_id: DELETED_DEFINITION, selected_components: [] },
        ),
      );
    });

    it('자기 묶음 상품의 구성 번호는 그대로 쓴다', async () => {
      const { service } = createService();
      await expect(
        (service as any).resolveBundleDefinitionId(
          bundleLineContext(CHEAP_BUNDLE_PRODUCT),
          {},
          { bundle_definition_id: CHEAP_DEFINITION, selected_components: [] },
        ),
      ).resolves.toBe(CHEAP_DEFINITION);
    });
  });
});

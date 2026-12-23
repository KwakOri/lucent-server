import { ApiException } from '../common/errors/api.exception';
import { NotificationsController } from './notifications.controller';

describe('NotificationsController', () => {
  const body = { templateId: 'T', to: ['01000000000'] } as never;

  function setup(requireAdminUser: jest.Mock) {
    const notificationsService = {
      sendKakaoAlimtalk: jest.fn().mockResolvedValue({ ok: true }),
    };
    const authSessionService = { requireAdminUser };
    const controller = new NotificationsController(
      notificationsService as never,
      authSessionService as never,
    );
    return { controller, notificationsService };
  }

  it('로그인 없이 호출하면 발송하지 않고 401', async () => {
    const { controller, notificationsService } = setup(
      jest
        .fn()
        .mockRejectedValue(
          new ApiException('인증이 필요합니다', 401, 'UNAUTHENTICATED'),
        ),
    );
    await expect(
      controller.sendKakaoAlimtalk(undefined, body),
    ).rejects.toHaveProperty('status', 401);
    expect(notificationsService.sendKakaoAlimtalk).not.toHaveBeenCalled();
  });

  it('일반 회원이면 발송하지 않고 403', async () => {
    const { controller, notificationsService } = setup(
      jest
        .fn()
        .mockRejectedValue(
          new ApiException('관리자 권한이 필요합니다', 403, 'ADMIN_REQUIRED'),
        ),
    );
    await expect(
      controller.sendKakaoAlimtalk('Bearer user', body),
    ).rejects.toHaveProperty('status', 403);
    expect(notificationsService.sendKakaoAlimtalk).not.toHaveBeenCalled();
  });

  it('관리자면 발송', async () => {
    const requireAdminUser = jest.fn().mockResolvedValue({ id: 'admin' });
    const { controller, notificationsService } = setup(requireAdminUser);
    await controller.sendKakaoAlimtalk('Bearer admin', body);
    expect(requireAdminUser).toHaveBeenCalledWith('Bearer admin');
    expect(notificationsService.sendKakaoAlimtalk).toHaveBeenCalledWith(body);
  });
});

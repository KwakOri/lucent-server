import { ApiException } from '../common/errors/api.exception';
import { ProfilesController } from './profiles.controller';

describe('ProfilesController.getProfileById', () => {
  function setup(opts: {
    user?: { id: string; email?: string };
    admin?: boolean;
  }) {
    const profilesService = {
      getProfile: jest.fn().mockResolvedValue({ id: 'p' }),
    };
    const authSessionService = {
      requireUser: opts.user
        ? jest.fn().mockResolvedValue(opts.user)
        : jest
            .fn()
            .mockRejectedValue(
              new ApiException('인증이 필요합니다', 401, 'UNAUTHENTICATED'),
            ),
      isAdmin: jest.fn().mockResolvedValue(Boolean(opts.admin)),
    };
    const controller = new ProfilesController(
      profilesService as never,
      authSessionService as never,
    );
    return { controller, profilesService };
  }

  it('로그인 없이 조회하면 401', async () => {
    const { controller, profilesService } = setup({});
    await expect(
      controller.getProfileById(undefined, 'victim'),
    ).rejects.toHaveProperty('status', 401);
    expect(profilesService.getProfile).not.toHaveBeenCalled();
  });

  it('다른 회원 프로필은 403', async () => {
    const { controller, profilesService } = setup({ user: { id: 'me' } });
    await expect(
      controller.getProfileById('Bearer x', 'victim'),
    ).rejects.toHaveProperty('status', 403);
    expect(profilesService.getProfile).not.toHaveBeenCalled();
  });

  it('본인 프로필은 조회됨', async () => {
    const { controller, profilesService } = setup({ user: { id: 'me' } });
    await controller.getProfileById('Bearer x', 'me');
    expect(profilesService.getProfile).toHaveBeenCalledWith('me');
  });

  it('관리자는 다른 회원 프로필 조회됨', async () => {
    const { controller, profilesService } = setup({
      user: { id: 'admin' },
      admin: true,
    });
    await controller.getProfileById('Bearer x', 'victim');
    expect(profilesService.getProfile).toHaveBeenCalledWith('victim');
  });
});

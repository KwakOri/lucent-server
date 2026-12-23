import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { successResponse } from '../common/api-response';
import { ApiException } from '../common/errors/api.exception';
import { AuthSessionService } from '../auth/auth-session.service';
import { ProfilesService } from './profiles.service';

interface UpdateProfileBody {
  name?: string | null;
  phone?: string | null;
  main_address?: string | null;
  detail_address?: string | null;
}

interface RequestPhoneVerificationBody {
  phone?: string | null;
}

interface VerifyPhoneVerificationBody {
  code?: string;
  phone?: string | null;
}

@Controller('profiles')
export class ProfilesController {
  constructor(
    private readonly profilesService: ProfilesService,
    private readonly authSessionService: AuthSessionService,
  ) {}

  @Get()
  async getMyProfileFromRoot(@Headers('authorization') authorization?: string) {
    const user = await this.authSessionService.requireUser(authorization);
    const profile = await this.profilesService.getProfile(user.id);
    return successResponse(profile);
  }

  @Get('me')
  async getMyProfile(@Headers('authorization') authorization?: string) {
    const user = await this.authSessionService.requireUser(authorization);
    const profile = await this.profilesService.getProfile(user.id);
    return successResponse(profile);
  }

  @Patch('me')
  async updateMyProfile(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: UpdateProfileBody,
  ) {
    const user = await this.authSessionService.requireUser(authorization);
    const updatedProfile = await this.profilesService.updateProfile(
      user.id,
      user.id,
      body,
    );
    return successResponse(updatedProfile, '프로필이 업데이트되었습니다');
  }

  @Post('me/phone-verification/request')
  async requestMyPhoneVerification(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: RequestPhoneVerificationBody,
  ) {
    const user = await this.authSessionService.requireUser(authorization);
    const result = await this.profilesService.requestPhoneVerification(
      user.id,
      body.phone,
    );
    return successResponse(result, '휴대폰 인증 코드가 발송되었습니다');
  }

  @Post('me/phone-verification/verify')
  async verifyMyPhoneVerification(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: VerifyPhoneVerificationBody,
  ) {
    const user = await this.authSessionService.requireUser(authorization);
    const profile = await this.profilesService.verifyPhoneVerification(
      user.id,
      body.code || '',
      body.phone,
    );
    return successResponse(profile, '휴대폰 인증이 완료되었습니다');
  }

  @Get(':id')
  async getProfileById(
    @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string,
  ) {
    // 본인 또는 관리자만 조회 가능 (다른 회원 개인정보 무단 열람 방지)
    const user = await this.authSessionService.requireUser(authorization);
    if (user.id !== id) {
      const hasAdminAccess = await this.authSessionService.isAdmin({
        userId: user.id,
        email: user.email,
      });
      if (!hasAdminAccess) {
        throw new ApiException(
          '본인 프로필만 조회할 수 있습니다',
          403,
          'FORBIDDEN',
        );
      }
    }
    const profile = await this.profilesService.getProfile(id);
    return successResponse(profile);
  }

  @Patch(':id')
  async updateProfileById(
    @Headers('authorization') authorization: string | undefined,
    @Param('id') id: string,
    @Body() body: UpdateProfileBody,
  ) {
    const user = await this.authSessionService.requireUser(authorization);
    const updatedProfile = await this.profilesService.updateProfile(
      id,
      user.id,
      body,
    );
    return successResponse(updatedProfile);
  }
}

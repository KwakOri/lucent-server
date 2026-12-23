import { Body, Controller, Headers, Post } from '@nestjs/common';
import { AuthSessionService } from '../auth/auth-session.service';
import { SendAlimtalkDto } from './dto/send-alimtalk.dto';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly authSessionService: AuthSessionService,
  ) {}

  @Post('kakao/alimtalk')
  async sendKakaoAlimtalk(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: SendAlimtalkDto,
  ) {
    // 임의 번호로 회사 발신 프로필 알림톡·대체 문자가 나가지 않도록 관리자만 허용
    await this.authSessionService.requireAdminUser(authorization);
    return this.notificationsService.sendKakaoAlimtalk(body);
  }
}

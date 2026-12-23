import { Module } from '@nestjs/common';
import { AccountWithdrawalService } from './account-withdrawal.service';
import { AuthController } from './auth.controller';
import { AuthMailService } from './auth-mail.service';
import { AuthService } from './auth.service';
import { AuthSessionService } from './auth-session.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    AccountWithdrawalService,
    AuthMailService,
    AuthSessionService,
  ],
  exports: [AuthSessionService],
})
export class AuthModule {}

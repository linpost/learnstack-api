import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { OrganizationsModule } from '~/features/organizations/organizations.module.js';
import { UsersModule } from '~/features/users/users.module.js';
import { AppConfig } from '~/platform/config/app-config.js';
import { AuthService } from './auth.service.js';
import { AuthResolver } from './auth.resolver.js';
import { PasswordHasher } from './password-hasher.js';

@Module({
  imports: [
    OrganizationsModule,
    UsersModule,
    JwtModule.registerAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        secret: config.get('JWT_SECRET'),
        signOptions: {
          algorithm: 'HS256',
          expiresIn: config.get('JWT_TTL_SECONDS'),
        },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  providers: [AuthService, AuthResolver, PasswordHasher],
})
export class AuthModule {}

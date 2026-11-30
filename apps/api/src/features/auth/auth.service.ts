import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectConnection } from '@nestjs/mongoose';
import { mongo, type Connection } from 'mongoose';
import type { Organization } from '~/features/organizations/organization.schema.js';
import { OrganizationsRepository } from '~/features/organizations/organizations.repository.js';
import { Role } from '~/features/users/role.js';
import type { UserRecord } from '~/features/users/user.schema.js';
import { UsersRepository } from '~/features/users/users.repository.js';
import {
  BadUserInputError,
  UnauthenticatedError,
} from '~/platform/errors/domain-errors.js';
import { TenantContext } from '~/platform/tenancy/tenant-context.js';
import type { AuthPayload } from './auth-payload.model.js';
import type { LoginInput } from './login.input.js';
import { PasswordHasher } from './password-hasher.js';
import type { SignUpInput } from './sign-up.input.js';
import { JwtClaims } from './jwt-claims.js';

@Injectable()
export class AuthService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly organizations: OrganizationsRepository,
    private readonly users: UsersRepository,
    private readonly passwords: PasswordHasher,
    private readonly jwt: JwtService,
  ) {}

  async signUp(input: SignUpInput): Promise<AuthPayload> {
    const passwordHash = await this.passwords.hash(input.password);
    const { organization, user } = await this.connection.transaction(
      async () => {
        const organization = await this.createOrganization(input);
        const user = await TenantContext.run(
          { kind: 'tenant', orgId: organization._id },
          () =>
            this.users.create({
              email: input.email,
              name: input.name,
              role: Role.ADMIN,
              passwordHash,
            }),
        );
        return { organization, user };
      },
    );
    return this.issueToken(organization, user);
  }

  async login(input: LoginInput): Promise<AuthPayload> {
    const organization = await this.organizations.findBySlug(input.orgSlug);
    const credentials = organization
      ? await TenantContext.run(
          { kind: 'tenant', orgId: organization._id },
          () => this.users.findCredentialsByEmail(input.email),
        )
      : null;
    const valid = await this.passwords.verify(
      credentials?.passwordHash,
      input.password,
    );
    if (!organization || !credentials || !valid) {
      throw new UnauthenticatedError('Invalid credentials');
    }
    const { passwordHash: _hidden, ...user } = credentials;
    return this.issueToken(organization, user);
  }

  private async createOrganization(input: SignUpInput): Promise<Organization> {
    try {
      return await this.organizations.create({
        name: input.orgName,
        slug: input.orgSlug,
      });
    } catch (error) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        throw new BadUserInputError('Organization slug already taken');
      }
      throw error;
    }
  }

  private async issueToken(
    organization: Organization,
    user: UserRecord,
  ): Promise<AuthPayload> {
    const accessToken = await this.jwt.signAsync({
      sub: user._id.toHexString(),
      orgId: organization._id.toHexString(),
      role: user.role,
    } satisfies JwtClaims);
    return { accessToken, organization, user };
  }
}

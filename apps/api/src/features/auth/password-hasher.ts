import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';

@Injectable()
export class PasswordHasher {
  private readonly decoyHash = hash(randomUUID());

  hash(password: string): Promise<string> {
    return hash(password);
  }

  async verify(
    storedHash: string | undefined,
    password: string,
  ): Promise<boolean> {
    const matches = await verify(
      storedHash ?? (await this.decoyHash),
      password,
    );
    return storedHash !== undefined && matches;
  }
}

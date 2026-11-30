import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { Organization } from '~/features/organizations/organization.schema.js';
import { Role } from './role.js';
import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType('User')
@Schema({ collection: 'users', timestamps: true })
export class User {
  @Field(() => ID, { name: 'id' })
  _id!: Types.ObjectId;

  @Prop({
    type: Types.ObjectId,
    ref: Organization.name,
    required: true,
    immutable: true,
  })
  orgId!: Types.ObjectId;

  @Field()
  @Prop({ required: true, lowercase: true, trim: true })
  email!: string;

  @Field()
  @Prop({ required: true, trim: true })
  name!: string;

  @Field(() => Role)
  @Prop({ type: String, required: true, enum: Object.values(Role) })
  role!: Role;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  @Field()
  createdAt!: Date;
  updatedAt!: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ orgId: 1, email: 1 }, { unique: true });

export type UserRecord = Omit<User, 'passwordHash'>;
export type UserCredentials = User;
export type NewUser = Pick<User, 'email' | 'name' | 'role' | 'passwordHash'>;

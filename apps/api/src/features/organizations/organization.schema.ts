import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Plan } from './plan.js';
import { Field, ID, ObjectType } from '@nestjs/graphql';
import { Types } from 'mongoose';

export const ORG_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

@ObjectType('Organization')
@Schema({ collection: 'organizations', timestamps: true })
export class Organization {
  @Field(() => ID, { name: 'id' })
  _id!: Types.ObjectId;

  @Field()
  @Prop({ required: true, trim: true })
  name!: string;

  @Field()
  @Prop({
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    minlength: 2,
    maxlength: 40,
    match: ORG_SLUG_PATTERN,
  })
  slug!: string;

  @Field(() => Plan)
  @Prop({
    type: String,
    required: true,
    enum: Object.values(Plan),
    default: Plan.FREE,
  })
  plan!: Plan;

  @Field()
  createdAt!: Date;
  updatedAt!: Date;
}

export const OrganizationSchema = SchemaFactory.createForClass(Organization);
export type OrganizationRecord = Organization;
export type NewOrganization = Pick<Organization, 'name' | 'slug'>;

import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  NewOrganization,
  Organization,
  OrganizationRecord,
} from './organization.schema.js';
import { Model } from 'mongoose';

@Injectable()
export class OrganizationsRepository {
  constructor(
    @InjectModel(Organization.name)
    private readonly organizations: Model<Organization>,
  ) {}

  async create(input: NewOrganization): Promise<OrganizationRecord> {
    const created = await this.organizations.create(input);
    return created.toObject();
  }

  findBySlug(slug: string): Promise<OrganizationRecord | null> {
    return this.organizations
      .findOne({
        slug: slug.trim().toLowerCase(),
      })
      .lean()
      .exec();
  }
}

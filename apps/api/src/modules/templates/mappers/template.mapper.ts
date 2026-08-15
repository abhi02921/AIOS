import type { ISODateTime, UUID } from '@aios/shared';
import { Template } from '../entities/template.entity';

export interface TemplateSummaryResponse {
  id: UUID;
  name: string;
  description: string | null;
  category: string | null;
  isSeed: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface TemplateDetailResponse extends TemplateSummaryResponse {
  bundle: Template['bundle'];
}

export function toTemplateSummary(template: Template): TemplateSummaryResponse {
  return {
    id: template.id,
    name: template.name,
    description: template.description,
    category: template.category,
    isSeed: template.isSeed,
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString(),
  };
}

export function toTemplateDetail(template: Template): TemplateDetailResponse {
  return {
    ...toTemplateSummary(template),
    bundle: template.bundle,
  };
}

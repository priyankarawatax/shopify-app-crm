import { z } from 'zod';

export const passwordSchema = z.string().min(5, 'Password must be at least 5 characters.').max(128, 'Password must be 128 characters or fewer.');
export const loginSchema = z.object({ identity: z.string().trim().min(1).max(191), password: z.string().min(1).max(128) });
export const developerSchema = z.object({ fullName: z.string().trim().min(2).max(120), username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,60}$/), email: z.string().trim().toLowerCase().email().max(191), companyName: z.string().trim().max(160).optional().nullable(), phone: z.string().trim().max(30).optional().nullable(), linkedinProfileUrl: z.string().trim().url().max(500).optional().nullable().or(z.literal('')), temporaryPassword: passwordSchema, status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE') });
export const developerUpdateSchema = developerSchema.omit({ temporaryPassword: true }).partial();
export const storeSchema = z.object({ shopDomain: z.string().trim().min(1).max(300), displayName: z.string().trim().max(160).optional().nullable(), notes: z.string().trim().max(2000).optional().nullable() });
export const referralReviewSchema = z.object({ status: z.enum(['APPROVED', 'REJECTED']), rejectionReason: z.string().trim().max(500).optional().nullable() }).refine(v => v.status !== 'REJECTED' || !!v.rejectionReason, { message: 'A rejection reason is required.', path: ['rejectionReason'] });
export const appSchema = z.object({ name: z.string().trim().min(2, 'App name must be at least 2 characters.').max(140), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens in the app slug.'), clientId: z.string().trim().max(191).optional().nullable(), appStoreUrl: z.union([z.string().trim().url('Enter a valid URL beginning with https:// or http://').max(500),z.literal(''),z.null(),z.undefined()]), connectorBaseUrl: z.union([z.string().trim().url('Enter a valid connector URL beginning with https:// or http://').max(500),z.literal(''),z.null(),z.undefined()]), defaultCommissionPercentage: z.coerce.number().min(0).max(100).default(20), isActive: z.boolean().default(true) });
export const profileSchema = z.object({ fullName: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email().max(191), companyName: z.string().trim().max(160).optional().nullable(), phone: z.string().trim().max(30).optional().nullable(), linkedinProfileUrl: z.string().trim().url().max(500).optional().nullable().or(z.literal('')) });

export function normalizeShopDomain(input: string) {
  let value = input.trim().toLowerCase();
  value = value.replace(/^https?:\/\//, '').split('/')[0].replace(/\.$/, '');
  if (!value.includes('.')) value += '.myshopify.com';
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(value)) throw new Error('Enter a valid .myshopify.com store domain.');
  return value;
}

export const storeDomainUpdateSchema = z.object({
  currentDomain: z.string().min(1).max(191),
  shopDomain: storeSchema.shape.shopDomain.transform((input, ctx) => {
    try {
      const domain = normalizeShopDomain(input);
      const label = domain.split('.')[0];
      if (label.length <= 63 && !label.endsWith('-')) return domain;
    } catch {
      // Report invalid input through the same field as an invalid hostname.
    }
    ctx.addIssue({ code: 'custom', message: 'Enter a valid .myshopify.com store domain.' });
    return z.NEVER;
  }),
}).strict();

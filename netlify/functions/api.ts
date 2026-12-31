import { Prisma, type AccountStatus, type UserRole } from '@prisma/client';
import { createHash } from 'node:crypto';
import { prisma } from './_shared/db';
import { ApiError, body, handleError, json, requireSameOrigin } from './_shared/http';
import { appSchema, developerSchema, developerUpdateSchema, loginSchema, normalizeShopDomain, passwordSchema, referralReviewSchema, storeDomainUpdateSchema, storeSchema } from './_shared/validation';
import { audit, clearSessionCookie, createSession, getAuth, hashPassword, requireCsrf, rotateCsrf, sessionCookie, verifyPassword } from './_shared/auth';
import { decryptSecret, verifyIntegrationSignature } from './_shared/integration-security';
import { integrationEventSchema, isAcceptedStoredEventType } from './_shared/integration-types';
import { processIntegrationEvent } from './_shared/integration-processor';
import { handlePhase2 } from './_shared/phase2-routes';

const safeUser = (u: { id: bigint; fullName: string; username: string; email: string; role: UserRole; status: AccountStatus; mustChangePassword: boolean; developerProfile?: unknown }) => ({ id: u.id, fullName: u.fullName, username: u.username, email: u.email, role: u.role, status: u.status, mustChangePassword: u.mustChangePassword, developerProfile: u.developerProfile });
const numericId=(value:string)=>{try{return BigInt(value)}catch{throw new ApiError(422,'A valid numeric ID is required.','INVALID_ID')}};
const routePath = (request: Request) => {
  const path = new URL(request.url).pathname;
  return path.replace(/^\/(?:\.netlify\/functions\/api|api)/, '') || '/';
};
const digest = (v: string) => createHash('sha256').update(v).digest('hex');
const currencyTotals = (rows: Array<{ currency: string; _sum: { amount: Prisma.Decimal | null } }>) => Object.fromEntries(rows.map(row => [row.currency, Number(row._sum.amount || 0)]));
const formatCurrencyTotals = (totals: Record<string, number>) => Object.entries(totals).filter(([, amount]) => Math.abs(amount) > 0.00001).map(([currency, amount]) => `${amount.toFixed(2)} ${currency}`).join(' · ') || '0.00 USD';

async function login(request: Request) {
  const input = loginSchema.parse(await body(request));
  const ip = request.headers.get('x-nf-client-connection-ip') || 'unknown';
  const identityHash = digest(input.identity.toLowerCase()); const ipHash = digest(ip);
  const since = new Date(Date.now() - 15 * 60_000);
  const [failures, ipFailures] = await Promise.all([
    prisma.loginAttempt.count({ where: { identityHash, ipHash, successful: false, createdAt: { gte: since } } }),
    prisma.loginAttempt.count({ where: { ipHash, successful: false, createdAt: { gte: since } } }),
  ]);
  if (failures >= 5) throw new ApiError(429, 'Too many sign-in attempts. Try again in 15 minutes.', 'RATE_LIMITED');
  if (ipFailures >= 20) throw new ApiError(429, 'Too many sign-in attempts from this network. Try again in 15 minutes.', 'RATE_LIMITED');
  const user = await prisma.user.findFirst({ where: { OR: [{ username: input.identity.toLowerCase() }, { email: input.identity.toLowerCase() }] }, include: { developerProfile: true } });
  const valid = user ? await verifyPassword(user.passwordHash, input.password) : false;
  await prisma.loginAttempt.create({ data: { identityHash, ipHash, successful: valid } });
  if (!user || !valid) throw new ApiError(401, 'Incorrect username/email or password.', 'INVALID_CREDENTIALS');
  if (user.status !== 'ACTIVE') throw new ApiError(403, 'This account is inactive. Contact an administrator.', 'ACCOUNT_INACTIVE');
  const session = await createSession(user.id, request);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit(user.id, 'AUTH_LOGIN', 'User', user.id, request, { fullName: user.fullName, username: user.username, email: user.email, role: user.role });
  return json({ user: safeUser(user), csrfToken: session.csrfToken }, 200, { 'Set-Cookie': sessionCookie(session.token, session.expires) });
}

async function dashboard(role: UserRole, developerId?: bigint) {
  if (role === 'ADMIN') {
    const activeWithdrawalStatuses = ['REQUESTED','PENDING','APPROVED','PROCESSING'] as const;
    const [totalDevelopers, activeDevelopers, totalStores, pendingReferrals, verifiedInstallations, onHoldRows, withdrawalRequests,totalAppsConnected,appsNotConnected,activePaidSubscriptions,failedSyncJobs,walletRows,withdrawalRows,paidWithdrawalRows] = await Promise.all([
      prisma.developerProfile.count(), prisma.developerProfile.count({ where: { user: { status: 'ACTIVE' } } }), prisma.shopifyStore.count(), prisma.referral.count({ where: { status: 'PENDING' } }), prisma.appInstallation.count({ where: { status: 'ACTIVE' } }), prisma.commission.groupBy({by:['currency'],where:{status:'VERIFIED'},_sum:{amount:true}}), prisma.withdrawal.count({ where: { status: {in:[...activeWithdrawalStatuses]} } }),prisma.shopifyApp.count({where:{integrationStatus:'CONNECTED'}}),prisma.shopifyApp.count({where:{integrationStatus:'NOT_CONNECTED'}}),prisma.appSubscription.count({where:{status:'ACTIVE_PAID'}}),prisma.syncJob.count({where:{status:'FAILED'}}),prisma.walletLedger.groupBy({by:['currency'],_sum:{amount:true}}),prisma.withdrawal.groupBy({by:['currency'],where:{status:{in:[...activeWithdrawalStatuses]}},_sum:{amount:true}}),prisma.withdrawal.groupBy({by:['currency'],where:{status:'PAID'},_sum:{amount:true}})
    ]);
    const totalPayableByCurrency=currencyTotals(walletRows);const withdrawalInProcessByCurrency=currencyTotals(withdrawalRows);const readyToWithdrawByCurrency=Object.fromEntries(Object.entries(totalPayableByCurrency).map(([currency,amount])=>[currency,Math.max(0,amount-(withdrawalInProcessByCurrency[currency]||0))]));
    return { totalDevelopers, activeDevelopers, totalStores, pendingReferrals, verifiedInstallations, onHoldCommissions:formatCurrencyTotals(currencyTotals(onHoldRows)),readyToWithdraw:formatCurrencyTotals(readyToWithdrawByCurrency),withdrawalInProcess:formatCurrencyTotals(withdrawalInProcessByCurrency),totalAmountPayable:formatCurrencyTotals(totalPayableByCurrency),paidToDevelopers:formatCurrencyTotals(currencyTotals(paidWithdrawalRows)),withdrawalRequests,totalAppsConnected,appsNotConnected,activePaidSubscriptions,failedSyncJobs };
  }
  const id = developerId!;
  const [totalStores, verifiedStores, activeInstallations, pending, available, total,activePaidSubscriptions,freeSubscriptions,trialSubscriptions,totalWithdrawn] = await Promise.all([
    prisma.shopifyStore.count({ where: { developerId: id } }), prisma.referral.count({ where: { developerId: id, status: 'APPROVED' } }), prisma.appInstallation.count({ where: { store: { developerId: id }, status: 'ACTIVE' } }), prisma.commission.aggregate({ where: { developerId: id, status:{in:['PENDING','PENDING_VERIFICATION','VERIFIED']} }, _sum: { amount: true } }), prisma.commission.aggregate({ where: { developerId: id, status: 'AVAILABLE' }, _sum: { amount: true } }), prisma.commission.aggregate({ where: { developerId: id, status: { in: ['AVAILABLE', 'PAID','ADJUSTED'] } }, _sum: { amount: true } }),prisma.appSubscription.count({where:{installation:{store:{developerId:id}},status:'ACTIVE_PAID'}}),prisma.appSubscription.count({where:{installation:{store:{developerId:id}},status:'FREE'}}),prisma.appSubscription.count({where:{installation:{store:{developerId:id}},status:'TRIAL'}}),prisma.withdrawal.aggregate({where:{developerId:id,status:'PAID'},_sum:{amount:true}})
  ]);
  return { totalStores, verifiedStores, activeInstallations, pendingCommission: pending._sum.amount ?? 0, availableCommission: available._sum.amount ?? 0, totalEarnings: total._sum.amount ?? 0,activePaidSubscriptions,freeSubscriptions,trialSubscriptions,totalWithdrawn:totalWithdrawn._sum.amount??0 };
}

async function handler(request: Request) {
  const path = routePath(request); const method = request.method;
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && path !== '/integrations/shopify/events') requireSameOrigin(request);
  if (path === '/auth/login' && method === 'POST') return login(request);
  if (path === '/health' && method === 'GET') return json({ ok: true });
  if (path === '/integrations/shopify/events' && method === 'POST') {
    if (process.env.NODE_ENV === 'production' && new URL(request.url).protocol !== 'https:') throw new ApiError(400, 'HTTPS is required.', 'HTTPS_REQUIRED');
    const appId=request.headers.get('x-crm-app-id');const keyId=request.headers.get('x-crm-key-id');const timestamp=request.headers.get('x-crm-timestamp');const signature=request.headers.get('x-crm-signature');
    if(!appId||!keyId||!timestamp||!signature)throw new ApiError(401,'Integration authentication headers are required.','UNAUTHENTICATED');
    const credential=await prisma.integrationCredential.findUnique({where:{appId_keyId:{appId:numericId(appId),keyId}}});if(!credential||!credential.isActive||credential.validFrom>new Date()||(credential.expiresAt&&credential.expiresAt<=new Date()))throw new ApiError(401,'Integration credential is invalid or expired.','UNAUTHENTICATED');
    const declaredLength=Number(request.headers.get('content-length')||0);if(declaredLength>262144)throw new ApiError(413,'Request body is too large.','PAYLOAD_TOO_LARGE');const rawBody=await request.text();if(Buffer.byteLength(rawBody,'utf8')>262144)throw new ApiError(413,'Request body is too large.','PAYLOAD_TOO_LARGE');verifyIntegrationSignature(decryptSecret(credential.encryptedSecret),timestamp,rawBody,signature);let parsed:unknown;try{parsed=JSON.parse(rawBody)}catch{throw new ApiError(400,'A valid JSON body is required.','INVALID_JSON')}const input=integrationEventSchema.parse(parsed);if(input.appId!==appId)throw new ApiError(401,'Signed app ID does not match payload.','APP_ID_MISMATCH');if(!isAcceptedStoredEventType(input.eventType))throw new ApiError(422,'Only uninstall, verified payment, and refund events are accepted.','EVENT_TYPE_NOT_ACCEPTED');
    return json(await processIntegrationEvent(input,parsed as object),202);
  }
  const auth = await getAuth(request);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) await requireCsrf(request, auth.session.csrfTokenHash);
  if (path === '/auth/me' && method === 'GET') return json({ user: safeUser(auth.user), csrfToken: await rotateCsrf(auth.session.id) });
  if (path === '/auth/logout' && method === 'POST') { await prisma.session.delete({ where: { id: auth.session.id } }); await audit(auth.user.id, 'AUTH_LOGOUT', 'User', auth.user.id, request, { fullName: auth.user.fullName, username: auth.user.username, email: auth.user.email, role: auth.user.role }); return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() }); }
  if (path === '/auth/change-password' && method === 'POST') {
    const input = await body<{ currentPassword: string; newPassword: string }>(request); passwordSchema.parse(input.newPassword);
    if (!await verifyPassword(auth.user.passwordHash, input.currentPassword)) throw new ApiError(422, 'Current password is incorrect.', 'INVALID_PASSWORD');
    const passwordHash = await hashPassword(input.newPassword);
    await prisma.$transaction([prisma.user.update({ where: { id: auth.user.id }, data: { passwordHash, mustChangePassword: false } }), prisma.session.deleteMany({ where: { userId: auth.user.id, id: { not: auth.session.id } } })]);
    await audit(auth.user.id, 'PASSWORD_CHANGED', 'User', auth.user.id, request, { fullName: auth.user.fullName, username: auth.user.username, email: auth.user.email, role: auth.user.role }); return json({ ok: true });
  }
  if (auth.user.mustChangePassword) throw new ApiError(403, 'Change your temporary password before continuing.', 'PASSWORD_CHANGE_REQUIRED');
  const phase2=await handlePhase2(request,path,method,auth);if(phase2)return phase2;
  if (path === '/dashboard' && method === 'GET') return json(await dashboard(auth.user.role, auth.user.developerProfile?.id));

  if (path === '/admin/activity' && method === 'GET') {
    await getAuth(request, ['ADMIN']);
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get('pageSize') || 10)));
    const search = url.searchParams.get('search')?.trim();
    const action = url.searchParams.get('action')?.trim();
    const where: Prisma.AuditLogWhereInput = {
      actor: { is: { role: 'DEVELOPER' } },
      ...(action && action !== 'ALL' ? { action } : {}),
      ...(search ? {
        OR: [
          { action: { contains: search } },
          { entityType: { contains: search } },
          { entityId: { contains: search } },
          { ipAddress: { contains: search } },
          { actor: { is: { OR: [{ fullName: { contains: search } }, { username: { contains: search } }, { email: { contains: search } }] } } },
        ],
      } : {}),
    };
    const [items, total, availableActions] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, fullName: true, username: true, email: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({ where: { actor: { is: { role: 'DEVELOPER' } } }, distinct: ['action'], select: { action: true }, orderBy: { action: 'asc' } }),
    ]);
    return json({ items, availableActions: availableActions.map(item => item.action), pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
  }

  if (path === '/admin/developers' && method === 'GET') {
    await getAuth(request, ['ADMIN']); const u = new URL(request.url); const page = Math.max(1, Number(u.searchParams.get('page') || 1)); const pageSize = Math.min(50, Math.max(1, Number(u.searchParams.get('pageSize') || 10))); const search = u.searchParams.get('search')?.trim(); const status = u.searchParams.get('status') as AccountStatus | null;
    const where: Prisma.DeveloperProfileWhereInput = { ...(status ? { user: { status } } : {}), ...(search ? { OR: [{ user: { fullName: { contains: search } } }, { user: { username: { contains: search } } }, { user: { email: { contains: search } } }, { companyName: { contains: search } }] } : {}) };
    const [items, total] = await Promise.all([prisma.developerProfile.findMany({ where, include: { user: { select: { id: true, fullName: true, username: true, email: true, status: true, lastLoginAt: true, createdAt: true } }, _count: { select: { stores: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }), prisma.developerProfile.count({ where })]);
    return json({ items, pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) } });
  }
  if (path === '/admin/developers' && method === 'POST') {
    await getAuth(request, ['ADMIN']); const input = developerSchema.parse(await body(request)); const passwordHash = await hashPassword(input.temporaryPassword);
    const created = await prisma.user.create({ data: { fullName: input.fullName, username: input.username, email: input.email, passwordHash, role: 'DEVELOPER', status: input.status, mustChangePassword: true, developerProfile: { create: { companyName: input.companyName || null, phone: input.phone || null, linkedinProfileUrl: input.linkedinProfileUrl || null } } }, include: { developerProfile: true } });
    await audit(auth.user.id, 'DEVELOPER_CREATED', 'User', created.id, request); return json({ user: safeUser(created) }, 201);
  }
  const developerMatch = path.match(/^\/admin\/developers\/([^/]+)$/);
  if (developerMatch && method === 'PATCH') {
    await getAuth(request, ['ADMIN']); const input = developerUpdateSchema.parse(await body(request));
    const userData: Prisma.UserUpdateInput = {};
    if (input.fullName !== undefined) userData.fullName = input.fullName;
    if (input.username !== undefined) userData.username = input.username;
    if (input.email !== undefined) userData.email = input.email;
    if (input.status !== undefined) userData.status = input.status;
    const profileData: Prisma.DeveloperProfileUpdateWithoutUserInput = {};
    if (input.companyName !== undefined) profileData.companyName = input.companyName;
    if (input.phone !== undefined) profileData.phone = input.phone;
    if (input.linkedinProfileUrl !== undefined) profileData.linkedinProfileUrl = input.linkedinProfileUrl || null;
    if (Object.keys(profileData).length) userData.developerProfile = { update: profileData };
    const updated = await prisma.user.update({ where: { id: numericId(developerMatch[1]), role: 'DEVELOPER' }, data: userData, include: { developerProfile: true } });
    if (input.status === 'INACTIVE') await prisma.session.deleteMany({ where: { userId: updated.id } });
    await audit(auth.user.id, 'DEVELOPER_UPDATED', 'User', updated.id, request, { status: input.status }); return json({ user: safeUser(updated) });
  }
  if (developerMatch && method === 'DELETE') {
    await getAuth(request, ['ADMIN']);
    const userId = numericId(developerMatch[1]);
    const developer = await prisma.developerProfile.findFirst({
      where: { userId, user: { role: 'DEVELOPER' } },
      select: { id: true, user: { select: { fullName: true, username: true } } },
    });
    if (!developer) throw new ApiError(404, 'Developer account not found.', 'NOT_FOUND');

    await prisma.$transaction([
      prisma.walletLedger.deleteMany({ where: { developerId: developer.id } }),
      prisma.withdrawal.deleteMany({ where: { developerId: developer.id } }),
      prisma.commission.deleteMany({ where: { developerId: developer.id } }),
      prisma.billingTransaction.deleteMany({ where: { store: { developerId: developer.id } } }),
      prisma.referral.deleteMany({ where: { developerId: developer.id } }),
      prisma.shopifyStore.deleteMany({ where: { developerId: developer.id } }),
      prisma.developerProfile.delete({ where: { id: developer.id } }),
      prisma.user.delete({ where: { id: userId } }),
    ]);
    await audit(auth.user.id, 'DEVELOPER_DELETED', 'User', userId, request, {
      fullName: developer.user.fullName,
      username: developer.user.username,
    });
    return json({ ok: true });
  }
  const resetMatch = path.match(/^\/admin\/developers\/([^/]+)\/reset-password$/);
  if (resetMatch && method === 'POST') {
    await getAuth(request, ['ADMIN']); const input = await body<{ temporaryPassword: string }>(request); passwordSchema.parse(input.temporaryPassword); const passwordHash = await hashPassword(input.temporaryPassword);
    const userId=numericId(resetMatch[1]);await prisma.$transaction([prisma.user.update({ where: { id:userId, role: 'DEVELOPER' }, data: { passwordHash, mustChangePassword: true } }), prisma.session.deleteMany({ where: { userId } })]);
    await audit(auth.user.id, 'PASSWORD_RESET', 'User', resetMatch[1], request); return json({ ok: true });
  }
  if (path === '/admin/stores' && method === 'GET') { await getAuth(request, ['ADMIN']); const u=new URL(request.url);const page=Math.max(1,Number(u.searchParams.get('page')||1));const pageSize=Math.min(50,Math.max(1,Number(u.searchParams.get('pageSize')||10)));const search=u.searchParams.get('search')?.trim();const where:Prisma.ShopifyStoreWhereInput=search?{OR:[{shopDomain:{contains:search}},{displayName:{contains:search}},{developer:{user:{OR:[{fullName:{contains:search}},{username:{contains:search}}]}}}]}:{};const [items,total]=await Promise.all([prisma.shopifyStore.findMany({where, include: { referral: true, developer: { include: { user: { select: { fullName: true, username: true } } } }, installations: { include: { app: { select: { name: true } }, subscriptions: { orderBy: { updatedAt: 'desc' }, take: 1 } } }, _count: { select: { installations: true } } }, orderBy: { createdAt: 'desc' },skip:(page-1)*pageSize,take:pageSize }),prisma.shopifyStore.count({where})]);return json({items,pagination:{page,pageSize,total,pages:Math.ceil(total/pageSize)}}); }
  const storeDomainMatch = path.match(/^\/admin\/stores\/(\d+)\/domain$/);
  if (storeDomainMatch && method === 'PATCH') {
    await getAuth(request, ['ADMIN']);
    const id = numericId(storeDomainMatch[1]);
    const { currentDomain, shopDomain } = storeDomainUpdateSchema.parse(await body(request));
    if (currentDomain === shopDomain) {
      throw new ApiError(422, 'Enter a different Shopify domain.', 'UNCHANGED_DOMAIN');
    }
    try {
      await prisma.$transaction(async tx => {
        // ON UPDATE CASCADE keeps the referral, installations and billing transactions linked.
        const { count } = await tx.shopifyStore.updateMany({
          where: { id, shopDomain: currentDomain },
          data: { shopDomain },
        });
        if (!count) {
          throw new ApiError(409, 'This store has changed. Refresh the list and try again.', 'STALE_STORE');
        }
        await tx.auditLog.create({
          data: {
            actorUserId: auth.user.id,
            action: 'STORE_DOMAIN_UPDATED',
            entityType: 'ShopifyStore',
            entityId: id.toString(),
            ipAddress: request.headers.get('x-nf-client-connection-ip')?.slice(0, 64),
            metadata: { previousDomain: currentDomain, shopDomain },
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiError(409, 'This domain is already registered to a store.', 'STORE_ALREADY_CLAIMED');
      }
      throw error;
    }
    return json({ shopDomain });
  }
  if (path === '/admin/referrals' && method === 'GET') { await getAuth(request, ['ADMIN']); return json({ items: await prisma.referral.findMany({ include: { store: true, developer: { include: { user: { select: { fullName: true, username: true } } } }, reviewedBy: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' } }) }); }
  const referralMatch = path.match(/^\/admin\/referrals\/([^/]+)$/);
  if (referralMatch && method === 'PATCH') { await getAuth(request, ['ADMIN']); const input = referralReviewSchema.parse(await body(request)); const item = await prisma.referral.update({ where: { id: numericId(referralMatch[1]) }, data: { status: input.status, rejectionReason: input.status === 'REJECTED' ? input.rejectionReason : null, reviewedById: auth.user.id, reviewedAt: new Date(), attributionEffectiveAt: input.status === 'APPROVED' ? new Date() : null } }); await audit(auth.user.id, `REFERRAL_${input.status}`, 'Referral', item.id, request); return json({ item }); }
  if (path === '/admin/apps' && method === 'GET') { await getAuth(request, ['ADMIN']); return json({ items: await prisma.shopifyApp.findMany({ include: { _count: { select: { installations: true, integrationEvents: true } }, installations: { where: { status: 'ACTIVE' }, select: { id: true } }, integrationCredentials: { where: { isActive: true }, select: { keyId: true, validFrom: true, expiresAt: true }, orderBy: { createdAt: 'desc' }, take: 1 }, syncJobs: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, lastError: true } } }, orderBy: { name: 'asc' } }) }); }
  if (path === '/admin/apps' && method === 'POST') { await getAuth(request, ['ADMIN']); const input = appSchema.parse(await body(request)); const item = await prisma.shopifyApp.create({ data: { ...input, appStoreUrl: input.appStoreUrl || null, clientId: input.clientId || null, connectorBaseUrl: input.connectorBaseUrl || null } }); await audit(auth.user.id, 'APP_CREATED', 'ShopifyApp', item.id, request); return json({ item }, 201); }
  const appMatch = path.match(/^\/admin\/apps\/([^/]+)$/);
  if (appMatch && method === 'PATCH') { await getAuth(request, ['ADMIN']); const input = appSchema.partial().parse(await body(request)); const item = await prisma.shopifyApp.update({ where: { id: numericId(appMatch[1]) }, data: { ...input, appStoreUrl: input.appStoreUrl || null, clientId: input.clientId || null, connectorBaseUrl: input.connectorBaseUrl || null } }); await audit(auth.user.id, 'APP_UPDATED', 'ShopifyApp', item.id, request); return json({ item }); }

  if (path === '/developer/stores' && method === 'GET') { await getAuth(request, ['DEVELOPER']);const u=new URL(request.url);const page=Math.max(1,Number(u.searchParams.get('page')||1));const pageSize=Math.min(50,Math.max(1,Number(u.searchParams.get('pageSize')||10)));const search=u.searchParams.get('search')?.trim();const where:Prisma.ShopifyStoreWhereInput={developerId:auth.user.developerProfile!.id,...(search?{OR:[{shopDomain:{contains:search}},{displayName:{contains:search}}]}:{})};const [items,total]=await Promise.all([prisma.shopifyStore.findMany({ where, include: { referral: true, installations: { include: { app: { select: { name: true, integrationStatus:true } }, subscriptions:{orderBy:{updatedAt:'desc'},take:1} } } }, orderBy: { createdAt: 'desc' },skip:(page-1)*pageSize,take:pageSize }),prisma.shopifyStore.count({where})]);return json({items,pagination:{page,pageSize,total,pages:Math.ceil(total/pageSize)}}); }
  if (path === '/developer/stores' && method === 'POST') {
    await getAuth(request, ['DEVELOPER']); const input = storeSchema.parse(await body(request)); let shopDomain: string; try { shopDomain = normalizeShopDomain(input.shopDomain); } catch (e) { throw new ApiError(422, (e as Error).message, 'INVALID_STORE_DOMAIN'); }
    const developerId = auth.user.developerProfile!.id;
    const checkAvailability = async () => {
      const claimed = await prisma.shopifyStore.findUnique({
        where: { shopDomain }, select: { id: true, developerId: true },
      });
      if (!claimed) return;
      if (claimed.developerId === developerId) {
        throw new ApiError(409, 'This store is already in your My Stores list.', 'STORE_ALREADY_ADDED');
      }
      await audit(auth.user.id, 'DUPLICATE_REFERRAL_CLAIM', 'ShopifyStore', claimed.id, request, {
        shopDomain, existingDeveloperId: claimed.developerId, claimingDeveloperId: developerId,
      });
      throw new ApiError(409, 'Another developer has already registered this store. Check the Shopify domain or contact your admin if you believe this is a mistake.', 'STORE_ALREADY_CLAIMED');
    };
    await checkAvailability();
    const attributionEffectiveAt = new Date();
    const item = await prisma.shopifyStore.create({
      data: {
        shopDomain, displayName: input.displayName || null, notes: input.notes || null, developerId,
        referral: { create: { developerId, status: 'APPROVED', reviewedAt: attributionEffectiveAt, attributionEffectiveAt } },
      },
      include: { referral: true },
    }).catch(async error => {
      // A concurrent submission may have claimed the unique domain after the first check.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        await checkAvailability();
      }
      throw error;
    });
    const pendingEvents=await prisma.integrationEvent.findMany({where:{shopDomain,status:'RECEIVED'},orderBy:{eventTimestamp:'asc'},take:100});for(const event of pendingEvents){const parsed=integrationEventSchema.safeParse(event.payload);if(parsed.success)await processIntegrationEvent(parsed.data,event.payload as object).catch(()=>undefined);}
    await audit(auth.user.id, 'STORE_REGISTERED', 'ShopifyStore', item.id, request, { shopDomain, autoApproved: true });
    if (item.referral) await audit(auth.user.id, 'REFERRAL_AUTO_APPROVED', 'Referral', item.referral.id, request, { shopDomain, developerId: auth.user.developerProfile!.id });
    return json({ item }, 201);
  }
  if (path === '/developer/wallet' && method === 'GET') { await getAuth(request, ['DEVELOPER']); const id = auth.user.developerProfile!.id; const [entries, withdrawals,pending,verified,total] = await Promise.all([prisma.walletLedger.findMany({ where: { developerId: id }, orderBy: { createdAt: 'desc' }, take: 100 }), prisma.withdrawal.findMany({ where: { developerId: id }, orderBy: { requestedAt: 'desc' }, take: 100 }),prisma.commission.groupBy({by:['currency'],where:{developerId:id,status:{in:['PENDING','PENDING_VERIFICATION']}},_sum:{amount:true}}),prisma.commission.groupBy({by:['currency'],where:{developerId:id,status:'VERIFIED'},_sum:{amount:true}}),prisma.commission.groupBy({by:['currency'],where:{developerId:id,status:{in:['AVAILABLE','PAID','ADJUSTED']}},_sum:{amount:true}})]);const balances=entries.reduce<Record<string,number>>((a,e)=>(a[e.currency]=(a[e.currency]||0)+Number(e.amount),a),{});return json({ entries, withdrawals,balances,pending,verified,total }); }
  throw new ApiError(404, 'API endpoint not found.', 'NOT_FOUND');
}

export default async (request: Request) => { try { return await handler(request); } catch (error) { return handleError(error); } };

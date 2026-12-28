import { randomBytes } from 'node:crypto'; import { Prisma, type WithdrawalStatus } from '@prisma/client'; import { prisma } from './db'; import { ApiError, body, json } from './http'; import { audit, getAuth } from './auth'; import { calculateCommission } from './commission'; import { encryptSecret } from './integration-security'; import { releaseHeldCommissions, runReconciliation } from './reconciliation';
type Auth = Awaited<ReturnType<typeof getAuth>>;
const numericId=(value:string)=>{try{return BigInt(value)}catch{throw new ApiError(422,'A valid numeric ID is required.','INVALID_ID')}};
export async function handlePhase2(request:Request,path:string,method:string,auth:Auth):Promise<Response|null>{
  const developerId=auth.user.developerProfile?.id;
  if(path==='/admin/integrations'&&method==='GET'){await getAuth(request,['ADMIN']);const items=await prisma.shopifyApp.findMany({include:{_count:{select:{installations:true,integrationEvents:true}},installations:{where:{status:'ACTIVE'},select:{id:true}},integrationCredentials:{where:{isActive:true},select:{id:true,keyId:true,validFrom:true,expiresAt:true}},syncJobs:{orderBy:{createdAt:'desc'},take:1}},orderBy:{name:'asc'}});return json({items});}
  const credentialMatch=path.match(/^\/admin\/integrations\/([^/]+)\/credentials$/);
  if(credentialMatch&&method==='POST'){await getAuth(request,['ADMIN']);const appId=numericId(credentialMatch[1]);const app=await prisma.shopifyApp.findUnique({where:{id:appId},select:{id:true,isActive:true}});if(!app)throw new ApiError(404,'Shopify app was not found.','APP_NOT_FOUND');if(!app.isActive)throw new ApiError(409,'Activate the Shopify app before generating credentials.','APP_INACTIVE');const input=await body<{keyId?:string;secret?:string;expiresAt?:string}>(request);const secret=input.secret||randomBytes(32).toString('base64url');const keyId=input.keyId||`key-${Date.now()}-${randomBytes(4).toString('hex')}`;await prisma.integrationCredential.create({data:{appId,keyId,encryptedSecret:encryptSecret(secret),expiresAt:input.expiresAt?new Date(input.expiresAt):null}});await audit(auth.user.id,'INTEGRATION_CREDENTIAL_CREATED','ShopifyApp',appId,request,{keyId});return json({appId,keyId,secret,warning:'Copy this secret now. It will not be shown again.'},201);}
  if(path==='/admin/integrations/sync'&&method==='POST'){await getAuth(request,['ADMIN']);const input=await body<{appId?:string}>(request);const job=await runReconciliation('MANUAL',input.appId);await audit(auth.user.id,'MANUAL_SYNC_STARTED','SyncJob',job.id,request,{appId:input.appId});return json({job},202);}
  const adminLists:Record<string,()=>Promise<unknown>>={
    '/admin/installations':()=>prisma.appInstallation.findMany({include:{app:true,store:{include:{developer:{include:{user:{select:{fullName:true,username:true,email:true}}}}}}},orderBy:{updatedAt:'desc'},take:500}),
    '/admin/subscriptions':()=>prisma.appSubscription.findMany({include:{installation:{include:{app:true,store:true}}},orderBy:{updatedAt:'desc'},take:500}),
    '/admin/billing-transactions':()=>prisma.billingTransaction.findMany({include:{app:true,store:true,subscription:true},orderBy:{paidAt:'desc'},take:500}),
    '/admin/commissions':()=>prisma.commission.findMany({include:{developer:{include:{user:{select:{fullName:true}}}},billingTransaction:{include:{app:true,store:true,subscription:true}}},orderBy:{createdAt:'desc'},take:500}),
    '/admin/withdrawals':()=>prisma.withdrawal.findMany({
      include:{
        developer:{include:{user:{select:{fullName:true,email:true}}}},
        paymentProof:{select:{uploadedAt:true}},
      },
      orderBy:{requestedAt:'desc'},take:500,
    })
  };
  if(adminLists[path]&&method==='GET'){await getAuth(request,['ADMIN']);return json({items:await adminLists[path]()});}
  const installationReview=path.match(/^\/admin\/installations\/([^/]+)$/);
  if(installationReview&&method==='PATCH'){
    await getAuth(request,['ADMIN']);
    const input=await body<{status?:'APPROVED'|'REJECTED';rejectionReason?:string}>(request);
    if(!input.status||!['APPROVED','REJECTED'].includes(input.status))throw new ApiError(422,'Choose APPROVED or REJECTED.','VALIDATION_ERROR');
    const rejectionReason=input.rejectionReason?.trim();
    if(input.status==='REJECTED'&&!rejectionReason)throw new ApiError(422,'A rejection reason is required.','VALIDATION_ERROR');
    const existing=await prisma.appInstallation.findUnique({where:{id:numericId(installationReview[1])},include:{store:true,app:true}});
    if(!existing)throw new ApiError(404,'Installation claim was not found.','NOT_FOUND');
    if(existing.status!=='PENDING')throw new ApiError(409,'Only pending installation claims can be reviewed.','INVALID_INSTALLATION_STATUS');
    const now=new Date();
    const result=await prisma.$transaction(async tx=>{
      const item=await tx.appInstallation.update({where:{id:existing.id},data:{status:input.status==='APPROVED'?'ACTIVE':'REJECTED',reviewedAt:now,reviewedByUserId:auth.user.id,rejectionReason:input.status==='REJECTED'?rejectionReason:null,installedAt:input.status==='APPROVED'?(existing.installedAt??now):existing.installedAt,lastVerifiedAt:input.status==='APPROVED'?now:existing.lastVerifiedAt,syncError:null},include:{app:true,store:true}});
      let backfilledCommissions=0;
      if(input.status==='APPROVED'){
        const transactions=await tx.billingTransaction.findMany({where:{storeDomain:item.storeDomain,appId:item.appId,verificationStatus:'VERIFIED'},include:{commission:true}});
        for(const transaction of transactions){
          if(transaction.commission||!transaction.paidAt)continue;
          const amount=calculateCommission(transaction.eligibleAmount,item.app.defaultCommissionPercentage);
          const holdUntil=new Date(transaction.paidAt.getTime()+item.app.payoutHoldDays*86400000);
          await tx.commission.create({data:{developerId:item.store.developerId,billingTransactionId:transaction.id,eligibleAmount:transaction.eligibleAmount,percentage:item.app.defaultCommissionPercentage,amount,currency:transaction.currency,status:'VERIFIED',commissionMonth:new Date(Date.UTC(transaction.paidAt.getUTCFullYear(),transaction.paidAt.getUTCMonth(),1)),holdUntil}});
          backfilledCommissions++;
        }
      }
      return {item,backfilledCommissions};
    });
    if(input.status==='APPROVED'&&result.backfilledCommissions)await releaseHeldCommissions(now);
    await audit(auth.user.id,`INSTALLATION_${input.status}`,'AppInstallation',result.item.id,request,{storeDomain:result.item.storeDomain,appId:result.item.appId,rejectionReason:input.status==='REJECTED'?rejectionReason:undefined,backfilledCommissions:result.backfilledCommissions});
    return json(result);
  }
  const proofRoute = path.match(/^\/admin\/withdrawals\/(\d+)\/proof$/);
  if (proofRoute && (method === 'GET' || method === 'POST')) {
    await getAuth(request, ['ADMIN']);
    const withdrawalId = numericId(proofRoute[1]);
    if (method === 'GET') {
      const proof = await prisma.withdrawalProof.findUnique({ where: { withdrawalId } });
      if (!proof) throw new ApiError(404, 'Payment proof not found.', 'NOT_FOUND');
      return json({ image: `data:${proof.mimeType};base64,${Buffer.from(proof.image).toString('base64')}` });
    }

    const withdrawal = await prisma.withdrawal.findUnique({ where: { id: withdrawalId }, select: { status: true } });
    if (!withdrawal) throw new ApiError(404, 'Withdrawal not found.', 'NOT_FOUND');
    if (withdrawal.status !== 'PAID') {
      throw new ApiError(409, 'Mark the withdrawal paid before uploading proof.', 'INVALID_WITHDRAWAL_STATUS');
    }
    const maxBytes = 2 * 1024 * 1024;
    const tooLarge = new ApiError(413, 'Payment proof must be 2 MB or smaller.', 'PAYLOAD_TOO_LARGE');
    if (Number(request.headers.get('content-length')) > maxBytes) throw tooLarge;
    const image = Buffer.from(await request.arrayBuffer());
    if (image.length > maxBytes) throw tooLarge;
    const mimeType = request.headers.get('content-type');
    const png = mimeType === 'image/png' && image.length >= 67 &&
      image.subarray(0, 16).toString('hex') === '89504e470d0a1a0a0000000d49484452' &&
      image.subarray(-12).toString('hex') === '0000000049454e44ae426082';
    const jpeg = mimeType === 'image/jpeg' && image.length > 4 &&
      image.subarray(0, 3).toString('hex') === 'ffd8ff' && image.subarray(-2).toString('hex') === 'ffd9';
    if (!png && !jpeg) throw new ApiError(422, 'Choose a valid PNG or JPEG image.', 'INVALID_IMAGE');

    const proof = await prisma.withdrawalProof.create({
      data: { withdrawalId, mimeType: png ? 'image/png' : 'image/jpeg', image },
      select: { uploadedAt: true },
    });
    await audit(auth.user.id, 'WITHDRAWAL_PROOF_UPLOADED', 'Withdrawal', withdrawalId, request);
    return json(proof, 201);
  }
  const withdrawalAction=path.match(/^\/admin\/withdrawals\/([^/]+)\/(approve|reject|processing|mark-paid)$/);
  if(withdrawalAction&&method==='POST'){
    await getAuth(request,['ADMIN']);
    const input=await body<{reason?:string;payoutReference?:string}>(request);
    const map:Record<string,WithdrawalStatus>={approve:'APPROVED',reject:'REJECTED',processing:'PROCESSING','mark-paid':'PAID'};
    const target=map[withdrawalAction[2]];
    const result=await prisma.$transaction(async tx=>{
      const w=await tx.withdrawal.findUnique({where:{id:numericId(withdrawalAction[1])}});
      if(!w)throw new ApiError(404,'Withdrawal not found.','NOT_FOUND');
      const allowedTransitions:Record<WithdrawalStatus,WithdrawalStatus[]>={REQUESTED:['APPROVED','REJECTED'],PENDING:['APPROVED','REJECTED'],APPROVED:['PROCESSING','REJECTED'],PROCESSING:['PAID','REJECTED'],PAID:[],REJECTED:[],FAILED:[],CANCELLED:[]};
      if(!allowedTransitions[w.status].includes(target))throw new ApiError(409,`Withdrawal cannot move from ${w.status} to ${target}.`,'INVALID_WITHDRAWAL_TRANSITION');
      if(target!=='REJECTED'&&!w.upiId)throw new ApiError(422,'This request has no UPI ID. Reject it and ask the developer to submit a new request.','MISSING_UPI_ID');
      if(target==='PAID'&&!input.payoutReference)throw new ApiError(422,'A payment reference is required.','VALIDATION_ERROR');
      const updated=await tx.withdrawal.update({where:{id:w.id},data:{status:target,rejectionReason:target==='REJECTED'?input.reason:null,payoutReference:target==='PAID'?input.payoutReference:undefined,processedAt:target==='PAID'?new Date():undefined}});
      // Withdrawal requests are reserved through status checks, not by debiting the ledger.
      // Rejection therefore requires no positive ledger entry; adding one would inflate the wallet.
      if(target==='PAID')await tx.walletLedger.create({data:{developerId:w.developerId,withdrawalId:w.id,type:'WITHDRAWAL_DEBIT',amount:w.amount.neg(),currency:w.currency,description:`UPI withdrawal ${w.id} paid`,idempotencyKey:`withdrawal:${w.id}:paid`}});
      return updated;
    });
    await audit(auth.user.id,`WITHDRAWAL_${target}`,'Withdrawal',result.id,request);
    return json({item:result});
  }
  if(path==='/developer/apps'&&method==='GET'){
    await getAuth(request,['DEVELOPER']);
    const items=await prisma.shopifyApp.findMany({where:{isActive:true},select:{id:true,name:true,slug:true},orderBy:{name:'asc'}});
    return json({items});
  }
  if(path==='/developer/installations'&&method==='GET'){await getAuth(request,['DEVELOPER']);return json({items:await prisma.appInstallation.findMany({where:{store:{developerId},status:{not:'UNKNOWN'}},include:{app:true,store:true,subscriptions:{orderBy:{updatedAt:'desc'},take:1}},orderBy:{updatedAt:'desc'}})});}
  if(path==='/developer/installations'&&method==='POST'){
    await getAuth(request,['DEVELOPER']);
    const input=await body<{storeDomain?:string;appId?:string}>(request);
    if(!input.storeDomain||!input.appId)throw new ApiError(422,'Store and app are required.','VALIDATION_ERROR');
    const [store,app]=await Promise.all([prisma.shopifyStore.findFirst({where:{shopDomain:input.storeDomain,developerId}}),prisma.shopifyApp.findFirst({where:{id:numericId(input.appId),isActive:true}})]);
    if(!store)throw new ApiError(404,'Store was not found in your account.','STORE_NOT_FOUND');
    if(!app)throw new ApiError(404,'Active Shopify app was not found.','APP_NOT_FOUND');
    const existing=await prisma.appInstallation.findUnique({where:{storeDomain_appId:{storeDomain:store.shopDomain,appId:app.id}}});
    if(existing&&['PENDING','ACTIVE'].includes(existing.status))throw new ApiError(409,existing.status==='PENDING'?'This installation is already awaiting admin review.':'This app installation is already approved.','INSTALLATION_ALREADY_CLAIMED');
    const item=existing
      ? await prisma.appInstallation.update({where:{id:existing.id},data:{status:'PENDING',reviewedAt:null,reviewedByUserId:null,rejectionReason:null,syncError:null},include:{app:true,store:true,subscriptions:{orderBy:{updatedAt:'desc'},take:1}}})
      : await prisma.appInstallation.create({data:{storeDomain:store.shopDomain,appId:app.id,status:'PENDING'},include:{app:true,store:true,subscriptions:{orderBy:{updatedAt:'desc'},take:1}}});
    await audit(auth.user.id,'INSTALLATION_CLAIM_SUBMITTED','AppInstallation',item.id,request,{storeDomain:store.shopDomain,appId:app.id});
    return json({item},201);
  }
  if(path==='/developer/installations/sync'&&method==='POST'){
    await getAuth(request,['DEVELOPER']);
    const storeCount=await prisma.shopifyStore.count({where:{developerId}});
    if(!storeCount)throw new ApiError(422,'Add at least one Shopify store before checking app installations.','NO_REGISTERED_STORES');
    const job=await runReconciliation('MANUAL');
    await audit(auth.user.id,'DEVELOPER_INSTALLATIONS_REFRESHED','SyncJob',job.id,request,{storeCount,status:job.status,processedCount:job.processedCount,failureCount:job.failureCount});
    return json({job});
  }
  if(path==='/developer/subscriptions'&&method==='GET'){await getAuth(request,['DEVELOPER']);return json({items:await prisma.appSubscription.findMany({where:{installation:{store:{developerId}}},include:{installation:{include:{app:true,store:true}}},orderBy:{updatedAt:'desc'}})});}
  if(path==='/developer/commissions'&&method==='GET'){await getAuth(request,['DEVELOPER']);const u=new URL(request.url);const month=u.searchParams.get('month');const where={developerId,...(month?{commissionMonth:new Date(`${month}-01T00:00:00Z`)}:{})};const items=await prisma.commission.findMany({where,include:{billingTransaction:{include:{app:true,store:true,subscription:true}}},orderBy:{createdAt:'desc'}});return json({items});}
  if(path==='/developer/withdrawals'&&method==='GET'){await getAuth(request,['DEVELOPER']);return json({items:await prisma.withdrawal.findMany({where:{developerId},orderBy:{requestedAt:'desc'}})});}
  if(path==='/developer/withdrawals'&&method==='POST'){
    await getAuth(request,['DEVELOPER']);
    const input=await body<{amount:string|number;currency:string;upiId?:string}>(request);
    const amount=Number(input.amount);
    const minimum=Number(process.env.MIN_WITHDRAWAL_AMOUNT||1);
    if(!Number.isFinite(amount)||amount<minimum)throw new ApiError(422,`Minimum withdrawal is ${minimum}.`,'INVALID_AMOUNT');
    const currency=input.currency?.trim().toUpperCase();
    if(!/^[A-Z]{3}$/.test(currency||''))throw new ApiError(422,'Choose a valid wallet currency.','INVALID_CURRENCY');
    const upiId=input.upiId?.trim().toLowerCase();
    if(!upiId)throw new ApiError(422,'UPI ID is required for withdrawal.','UPI_ID_REQUIRED');
    if(!/^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,64}$/.test(upiId))throw new ApiError(422,'Enter a valid UPI ID, for example name@bank.','INVALID_UPI_ID');
    const item=await prisma.$transaction(async tx=>{
      const entries=await tx.walletLedger.findMany({where:{developerId,currency}});
      const balance=entries.reduce((sum,e)=>sum+Number(e.amount),0);
      const reserved=await tx.withdrawal.aggregate({where:{developerId,currency,status:{in:['REQUESTED','APPROVED','PROCESSING']}},_sum:{amount:true}});
      const available=balance-Number(reserved._sum.amount||0);
      if(available<=0)throw new ApiError(422,`No ${currency} balance is available for withdrawal.`,'NO_AVAILABLE_BALANCE');
      if(amount>available)throw new ApiError(422,`You can withdraw a maximum of ${available.toFixed(2)} ${currency}.`,'INSUFFICIENT_BALANCE');
      const w=await tx.withdrawal.create({data:{developerId:developerId!,amount,currency,method:'UPI',upiId,reservedAt:new Date()}});
      await tx.walletLedger.create({data:{developerId:developerId!,withdrawalId:w.id,type:'WITHDRAWAL_RESERVE',amount:0,currency,description:`Reserved ${amount} ${currency} for withdrawal`,idempotencyKey:`withdrawal:${w.id}:reserve`}});
      return w;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    await audit(auth.user.id,'WITHDRAWAL_REQUESTED','Withdrawal',item.id,request);
    return json({item},201);
  }
  return null;
}

import {getInstallerSession} from '@/lib/installer/auth';
import {installerInboxQuerySchema} from '@/lib/installer/inbox-query';
import {getPortalData} from '@/lib/installer/portal-data';
import {platformBody,platformJson} from '@/lib/installer/platform';
import {requireDatabase} from '@/lib/server/runtime';

export const dynamic='force-dynamic';

/** Read-only POST keeps names and areas out of URLs, browser history and access logs. */
export async function POST(request:Request){
  let query;
  try{query=installerInboxQuerySchema.parse(await platformBody(request,2048));}
  catch{return platformJson({error:'invalid_inbox_query'},400);}
  try{
    const session=await getInstallerSession(request);
    if(!session)return platformJson({error:'unauthorized'},401);
    return platformJson(await getPortalData(requireDatabase(),session,undefined,query));
  }catch{return platformJson({error:'portal_unavailable'},503);}
}

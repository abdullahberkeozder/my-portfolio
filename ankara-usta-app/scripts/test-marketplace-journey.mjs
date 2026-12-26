// Real, non-mocked Musluk Değişimi RPC integration test.
// Run only through run-p1-musluk-remote.mjs against the isolated staging project.
import {createClient} from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {assertStagingTarget} from './staging-target.mjs';

const required=['E2E_SUPABASE_URL','E2E_SUPABASE_KEY','E2E_CUSTOMER_EMAIL','E2E_CUSTOMER_PASSWORD','E2E_GOLDEN_TRADESPERSON_EMAIL','E2E_GOLDEN_TRADESPERSON_PASSWORD','E2E_SECOND_CUSTOMER_EMAIL','E2E_SECOND_CUSTOMER_PASSWORD'];
const missing=required.filter(key=>!process.env[key]);
if(missing.length) throw new Error(`Missing integration configuration: ${missing.join(', ')}`);
assertStagingTarget(process.env);
const makeClient=()=>createClient(process.env.E2E_SUPABASE_URL,process.env.E2E_SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const customer=makeClient(), provider=makeClient(), outsider=makeClient();
const runId='9f6d21c4-3a67-4d2e-8b51-210920260001';
let mediaPath;
async function rpc(client,name,args){
  const {data,error}=await client.rpc(name,args);
  if(error) {
    const context=[error.message,error.details,error.hint].filter(Boolean).join(' | ');
    throw new Error(`${name} failed (${error.code ?? 'unknown'}): ${context}`);
  }
  return Array.isArray(data)?data[0]:data;
}
try {
  for(const [client,emailName,passwordName] of [[customer,'E2E_CUSTOMER_EMAIL','E2E_CUSTOMER_PASSWORD'],[provider,'E2E_GOLDEN_TRADESPERSON_EMAIL','E2E_GOLDEN_TRADESPERSON_PASSWORD'],[outsider,'E2E_SECOND_CUSTOMER_EMAIL','E2E_SECOND_CUSTOMER_PASSWORD']]) {
    const {error}=await client.auth.signInWithPassword({email:process.env[emailName],password:process.env[passwordName]});
    assert.equal(error,null,`Authentication failed for ${emailName}`);
  }
  const customerId=(await customer.auth.getUser()).data.user.id;
  const providerId=(await provider.auth.getUser()).data.user.id;
  assert.notEqual(customerId,providerId,'Use two distinct test accounts');
  const outsiderId=(await outsider.auth.getUser()).data.user.id;
  assert.notEqual(customerId,outsiderId);
  assert.notEqual(providerId,outsiderId);
  const draft=await rpc(customer,'upsert_request_draft',{
    p_idempotency_key:runId,p_service_id:'musluk-degisimi',p_delivery_model:'package',
    p_answers:{'faucet-type':'Mutfak bataryası','part-available':'Evet, yeni bataryayı aldım','shutoff-valve':'Evet, su kesilebiliyor'},
    p_district:'Sincan',p_neighborhood:'Törekent',p_preferred_timing:'this_week',
  });
  console.log(`Run ${runId}: draft ${draft.id}`);
  const persisted=await customer.from('service_requests').select('id,preferred_timing').eq('id',draft.id).single();
  assert.equal(persisted.error,null);assert.equal(persisted.data.preferred_timing,'this_week');
  const privateDraft=await outsider.from('service_requests').select('id').eq('id',draft.id);
  assert.equal(privateDraft.error,null);assert.deepEqual(privateDraft.data,[]);
  const submitByOutsider=await outsider.rpc('submit_request',{p_request_id:draft.id,p_idempotency_key:runId});
  assert.ok(submitByOutsider.error,'Unrelated customer must not submit another customer draft');
  console.log('PASS: S2.3 unrelated customer cannot read or submit the draft.');
  const objectPath=`${customerId}/${draft.id}/s23-${randomUUID()}.png`;
  const media=customer.storage.from('request-media');
  const fixtureImage=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jgJ0AAAAASUVORK5CYII=','base64');
  const uploaded=await media.upload(objectPath,fixtureImage,{contentType:'image/png'});
  assert.equal(uploaded.error,null);
  mediaPath=objectPath;
  const metadata=await customer.from('request_media').insert({request_id:draft.id,customer_id:customerId,storage_path:mediaPath,content_type:'image/png',byte_size:fixtureImage.length});
  assert.equal(metadata.error,null);
  assert.equal((await media.download(mediaPath)).error,null);
  for(const actor of [outsider,provider]){
    const hidden=await actor.from('request_media').select('id').eq('request_id',draft.id);
    assert.equal(hidden.error,null);assert.deepEqual(hidden.data,[]);
    assert.ok((await actor.storage.from('request-media').download(mediaPath)).error);
  }
  console.log('PASS: private media owner can download; other customer and professional cannot read metadata or download.');
  await rpc(customer,'submit_request',{p_request_id:draft.id,p_idempotency_key:runId});
  await rpc(customer,'match_request',{p_request_id:draft.id});
  const matched=await provider.from('request_matches').select('request_id,tradesperson_id').eq('request_id',draft.id).eq('tradesperson_id',providerId).single();
  assert.equal(matched.error,null,'Golden professional must be matched for the faucet request');
  const providerScope=await provider.from('service_requests').select('service_id,answers,district,neighborhood,preferred_timing').eq('id',draft.id).single();
  assert.equal(providerScope.error,null);assert.equal(providerScope.data.service_id,'musluk-degisimi');
  assert.deepEqual(providerScope.data.answers,{'faucet-type':'Mutfak bataryası','part-available':'Evet, yeni bataryayı aldım','shutoff-valve':'Evet, su kesilebiliyor'});
  assert.equal(providerScope.data.district,'Sincan');assert.equal(providerScope.data.neighborhood,'Törekent');
  const discussion={p_request_id:draft.id,p_professional_id:providerId,p_action:'send',p_body:'S2.3 synthetic pre-job message',p_key:randomUUID(),p_after:0};
  const sent=await rpc(customer,'request_conversation',discussion);
  const retried=await rpc(customer,'request_conversation',discussion);
  assert.ok(sent.acknowledgedId);assert.equal(retried.acknowledgedId,sent.acknowledgedId);
  const discussionRead={...discussion,p_action:'fetch',p_body:null,p_key:null};
  assert.equal((await provider.rpc('request_conversation',discussionRead)).error,null);
  assert.ok((await outsider.rpc('request_conversation',discussionRead)).error);
  console.log('PASS: pre-job conversation participant boundary and idempotent retry.');
  const quote=await rpc(provider,'create_quote_version',{
    p_request_id:draft.id,p_labor_amount_kurus:145000,p_material_amount_kurus:0,
    p_estimated_duration_minutes:60,p_warranty_days:30,
    p_included_scope:['Eski bataryanın sökülmesi','Yeni mutfak bataryasının montajı','Bağlantı ve sızdırmazlık kontrolü'],p_excluded_scope:['Yeni batarya bedeli','Tesisat hattı onarımı'],p_note:`P1 MUSLUK GOLDEN ${runId}`,
  });
  const outsiderOffer=await outsider.from('quotes').select('id').eq('id',quote.id);
  assert.equal(outsiderOffer.error,null);assert.deepEqual(outsiderOffer.data,[]);
  const outsiderAccept=await outsider.rpc('accept_quote',{p_quote_id:quote.id});
  assert.ok(outsiderAccept.error,'Unrelated customer must not accept the quote');
  const newest=await rpc(provider,'create_quote_version',{
    p_request_id:draft.id,p_labor_amount_kurus:146000,p_material_amount_kurus:0,
    p_estimated_duration_minutes:60,p_warranty_days:30,
    p_included_scope:['Sentetik montaj kapsamı'],p_excluded_scope:['Batarya bedeli'],p_note:`P1 MUSLUK GOLDEN ${runId} v2`,
  });
  for(const actor of [customer,provider,outsider]){
    const beforeAcceptance=await actor.from('jobs').select('id,job_addresses(address_line)').eq('request_id',draft.id);
    assert.equal(beforeAcceptance.error,null);assert.deepEqual(beforeAcceptance.data,[]);
  }
  console.log('PASS: no job or job address available to any fixture account before offer acceptance.');
  const acceptance=await Promise.all([customer.rpc('accept_quote',{p_quote_id:quote.id}),customer.rpc('accept_quote',{p_quote_id:newest.id})]);
  assert.ok(acceptance[0].error,'Stale offer must lose even when accepted concurrently with the latest offer');
  assert.equal(acceptance[1].error,null);
  console.log('PASS: competing stale and latest quote acceptance keeps the latest quote.');
  assert.ok(acceptance.some(result=>!result.error),'At least one owner acceptance must succeed');
  const jobResult=await customer.from('jobs').select('id,status').eq('request_id',draft.id).single();
  assert.equal(jobResult.error,null);const job=jobResult.data;
  assert.equal(job.status,'scheduled');
  const address='S2.3 synthetic address, no real location';
  await rpc(customer,'save_job_address',{p_job_id:job.id,p_address_line:address});
  for(const actor of [customer,provider]){
    const allowed=await actor.from('job_addresses').select('address_line').eq('job_id',job.id).single();
    assert.equal(allowed.error,null);assert.equal(allowed.data.address_line,address);
  }
  const blockedAddress=await outsider.from('job_addresses').select('address_line').eq('job_id',job.id);
  assert.equal(blockedAddress.error,null);assert.deepEqual(blockedAddress.data,[]);
  assert.ok((await provider.rpc('save_job_address',{p_job_id:job.id,p_address_line:address})).error);
  console.log('PASS: exact address visible to selected job participants only; provider cannot save it.');
  const hiddenJob=await outsider.from('jobs').select('id').eq('id',job.id);
  assert.equal(hiddenJob.error,null);assert.deepEqual(hiddenJob.data,[]);
  console.log('PASS: S2.3 unrelated customer cannot read or accept the quote or read the job; concurrent owner calls leave exactly one job.');
  const message=`P1 Musluk kapsam teyidi ${runId}`;
  await rpc(customer,'send_job_message',{p_job_id:job.id,p_body:message,p_idempotency_key:randomUUID()});
  const received=await provider.from('job_messages').select('body').eq('job_id',job.id).eq('body',message).single();
  assert.equal(received.error,null);assert.equal(received.data.body,message);
  const hiddenMessages=await outsider.from('job_messages').select('id').eq('job_id',job.id);
  assert.equal(hiddenMessages.error,null);assert.deepEqual(hiddenMessages.data,[]);
  const forbiddenMessage=await outsider.rpc('send_job_message',{p_job_id:job.id,p_body:'S2.3 unauthorized synthetic message',p_idempotency_key:randomUUID()});
  assert.ok(forbiddenMessage.error,'Unrelated customer must not send a job message');
  console.log('PASS: S2.3 unrelated customer cannot read or send job messages.');
  const premature=await customer.rpc('create_job_review',{p_job_id:job.id,p_rating:5,p_comment:'Premature test review'});
  assert.ok(premature.error,'Review before completion must be denied');
  await rpc(provider,'transition_job',{p_job_id:job.id,p_status:'in_progress'});
  await rpc(provider,'transition_job',{p_job_id:job.id,p_status:'awaiting_customer_approval'});
  await rpc(customer,'transition_job',{p_job_id:job.id,p_status:'completed'});
  const review=await rpc(customer,'create_job_review',{p_job_id:job.id,p_rating:5,p_comment:`Controlled staging review ${runId}`});
  assert.ok(review.id);
  const [completed,certificate,events]=await Promise.all([
    provider.from('jobs').select('status,accepted_quote_id').eq('id',job.id).single(),
    customer.from('workmanship_certificates').select('scope_snapshot').eq('job_id',job.id).single(),
    customer.from('job_events').select('sequence,event_type').eq('job_id',job.id).order('sequence'),
  ]);
  assert.equal(completed.error,null);assert.equal(completed.data.status,'completed');assert.equal(completed.data.accepted_quote_id,newest.id);
  assert.equal(certificate.error,null);assert.equal(certificate.data.scope_snapshot.quote_id,newest.id);
  assert.equal(events.error,null);assert.ok(events.data.some(event=>event.event_type==='review_created'));
  assert.deepEqual(events.data.map(event=>event.sequence),events.data.map((_,index)=>index+1),'Job event sequence must be contiguous');
  console.log(`PASS: Musluk Değişimi draft -> submit -> match -> quote -> accept -> message -> complete -> review. Job ${job.id}`);
} finally {
  try{
    if(mediaPath){
      // Draft-only upload policies can disallow removal after submission.
      const secret=process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
      assert.ok(secret,'Missing staging Storage cleanup credential');
      const response=await fetch(`${process.env.E2E_SUPABASE_URL}/storage/v1/object/request-media`,{
        method:'DELETE',headers:{apikey:secret,...(!secret.startsWith('sb_secret_')?{Authorization:`Bearer ${secret}`}:{}),'Content-Type':'application/json'},
        body:JSON.stringify({prefixes:[mediaPath]}),
      });
      assert.ok(response.ok,`Scoped Storage fixture cleanup failed (${response.status})`);
      const removed=await response.json();
      assert.ok(Array.isArray(removed)&&removed.length===1,'Expected exactly one Storage object to be removed');
      console.log('PASS: exactly one private Storage fixture removed.');
    }
  }finally{await Promise.all([customer,provider,outsider].map(client=>client.auth.signOut({scope:'local'})));}
}

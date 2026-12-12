import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
const html=readFileSync(new URL('../campaign-manager.html',import.meta.url),'utf8');
const js=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const slice=(a,b)=>js.slice(js.indexOf(a),js.indexOf(b,js.indexOf(a)));
function harness(leadSpecific=true){
 const btn={disabled:false};const form={fields:{channel:'Email',outcome:'Synthetic note'},querySelector:()=>btn,resetCount:0,reset(){this.resetCount++}};
 const jobs=[],workLeadStatus={textContent:''},workStatus={textContent:''};
 const ctx=vm.createContext({accessToken:'account-a',adminSession:true,activeLeadId:'lead-a',detailRequest:1,leadSnapshot:{id:'lead-a'},workLeadStatus,workStatus,
  crypto:webcrypto,FormData:class{constructor(form){this.f=form}*[Symbol.iterator](){yield*Object.entries(this.f.fields)}},
  enrolForm:{},refreshWork:async()=>{},refreshReport:()=>{},openLead:async()=>{}});
 vm.runInContext(slice('function workSubmit(form,leadSpecific,action){','async function insertWork('),ctx);
 ctx.workSubmit(form,leadSpecific,(values,lead,id,token)=>{let resolve,reject;const p=new Promise((a,b)=>{resolve=a;reject=b});jobs.push({values,lead,id,token,resolve,reject});return p});
 return {ctx,form,btn,jobs,workLeadStatus,workStatus,run:()=>form.onsubmit({preventDefault(){}}),reopen(lead,token=ctx.accessToken){ctx.activeLeadId=lead;ctx.leadSnapshot={id:lead};ctx.detailRequest++;ctx.accessToken=token;btn.disabled=false}};
}
test('current failure preserves retry ID and successful retry resets the form',async()=>{
 const h=harness();const first=h.run();h.jobs[0].reject(Error('Request failed'));await first;
 assert.equal(h.btn.disabled,false);assert.match(h.workLeadStatus.textContent,/retry/);
 const retry=h.run();assert.equal(h.jobs[0].id,h.jobs[1].id);h.jobs[1].resolve('Contact note saved.');await retry;
 assert.equal(h.form.resetCount,1);assert.equal(h.workLeadStatus.textContent,'Contact note saved.');assert.equal(h.btn.disabled,false);
 const next=h.run();assert.notEqual(h.jobs[2].id,h.jobs[1].id);h.jobs[2].resolve('Saved again');await next;
});
test('an older lead save cannot reset form or unlock a newer lead save',async()=>{
 const h=harness(),old=h.run();h.reopen('lead-b');const fresh=h.run();
 h.jobs[0].resolve('Private earlier note');await old;
 assert.equal(h.btn.disabled,true);assert.equal(h.form.resetCount,0);assert.equal(h.workLeadStatus.textContent,'');
 h.jobs[1].resolve('New note saved.');await fresh;
 assert.equal(h.btn.disabled,false);assert.equal(h.form.resetCount,1);assert.equal(h.workLeadStatus.textContent,'New note saved.');
});
test('same payload after switching authenticated accounts gets a new retry ID and ignores old failure',async()=>{
 const h=harness(),old=h.run();h.reopen('lead-a','account-b');const fresh=h.run();
 assert.notEqual(h.jobs[0].id,h.jobs[1].id);h.jobs[0].reject(Error('Old account error'));await old;
 assert.equal(h.btn.disabled,true);assert.equal(h.workLeadStatus.textContent,'');
 h.jobs[1].resolve('Saved in current account');await fresh;assert.equal(h.workLeadStatus.textContent,'Saved in current account');
});
test('admin guard prevents partner and logged-out work writes',async()=>{
 const h=harness();h.ctx.adminSession=false;await h.run();assert.equal(h.jobs.length,0);
 h.ctx.adminSession=true;h.ctx.accessToken=undefined;await h.run();assert.equal(h.jobs.length,0);
});
test('lead and session reset release their own form controls',()=>{
 assert.match(slice('function resetWorkLead(){','async function refreshWork()'),/\[contactForm,appointmentForm,enrolForm\]/);
 assert.match(slice('function clearSession() {',"form.addEventListener('submit', async event => {"),/startForm\.querySelector\('button'\)\.disabled=false/);
});

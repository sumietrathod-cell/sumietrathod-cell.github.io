import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../campaign-manager.html',import.meta.url),'utf8');
const script=page.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const take=(a,b)=>script.slice(script.indexOf(a),script.indexOf(b,script.indexOf(a)));
const dates=take('function followUpIndiaDate(', 'function shouldRefreshFollowups(');
const queue=take('// Read-only, administrator-scoped sales work queue.', 'function resetSaleForm()');
function harness(){
 const nodes=new Map(), requests=[],opened=[];
 function node(id){if(!nodes.has(id))nodes.set(id,{value:'due',hidden:false,disabled:false,textContent:'',children:[],replaceChildren(...children){this.children=children},addEventListener(name,fn){this[name]=fn}});return nodes.get(id)}
 const ctx=vm.createContext({document:{getElementById:node},accessToken:'old-account',adminSession:true,message:{textContent:''}, Date,
  request(path,options,token){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});requests.push({path,token,resolve,reject});return promise},
  renderRows(list,rows,empty,append){list.children=append?[...list.children,...rows]:rows.length?rows:[{title:empty}]},
  openLead(id){opened.push(id)},clearSession(){ctx.accessToken=undefined;ctx.adminSession=false;ctx.resetFollowUpQueue()}
 });
 vm.runInContext(dates+'\n'+queue,ctx);
 ctx.resetFollowUpQueue();
 return {ctx,node,requests,opened};
}
const sample=(n)=>Array.from({length:n},(_,i)=>({id:'test-'+i,name:'Lead '+i,company:'Synthetic Business',country:'India',status:'New',follow_up_on:'2026-12-12'}));
test('work queue uses India date at midnight rollover and selects only existing lead fields',()=>{
 const {ctx}=harness(),now=new Date('2026-12-11T19:00:00Z');
 const due=ctx.buildFollowUpQueuePath('due',now,0);
 assert.match(due,/follow_up_on=lte\.2026-12-12/);
 assert.match(due,/status=not\.in\.\(Won,Closed\)/);
 assert.match(due,/select=id,name,company,country,status,follow_up_on/);
 assert.match(due,/limit=26&offset=0/);
 assert.match(ctx.buildFollowUpQueuePath('upcoming',now,25),/and=\(follow_up_on\.gt\.2026-12-12,follow_up_on\.lte\.2026-12-19\).*offset=25/);
 assert.match(ctx.buildFollowUpQueuePath('unscheduled',now,0),/follow_up_on=is\.null/);
 assert.match(ctx.buildFollowUpQueuePath('proposal',now,0),/status=eq\.Proposal%20sent/);
 assert.match(ctx.buildFollowUpQueuePath('new',now,0),/status=eq\.New/);
 assert.throws(()=>ctx.buildFollowUpQueuePath('anything&admin=true',now,0));
 assert.throws(()=>ctx.buildFollowUpQueuePath('due',now,-1));
});
test('queue labels distinguish overdue, due, future and missing dates',()=>{
 const {ctx}=harness(),row={company:'Synthetic',status:'New'};
 assert.match(ctx.describeFollowUpQueueRow({...row,follow_up_on:'2026-12-11'},'2026-12-12'),/Overdue/);
 assert.match(ctx.describeFollowUpQueueRow({...row,follow_up_on:'2026-12-12'},'2026-12-12'),/Due today/);
 assert.match(ctx.describeFollowUpQueueRow({...row,follow_up_on:'2026-12-13'},'2026-12-12'),/Follow-up/);
 assert.match(ctx.describeFollowUpQueueRow(row,'2026-12-12'),/No follow-up date/);
});
test('partner or signed-out account never requests administrator work queue',async()=>{
 const h=harness();h.ctx.adminSession=false;await h.ctx.refreshFollowUpQueue();assert.equal(h.requests.length,0);
 h.ctx.adminSession=true;h.ctx.accessToken=undefined;await h.ctx.refreshFollowUpQueue();assert.equal(h.requests.length,0);
});
test('queue paginates 25 rows and earlier page remains openable',async()=>{
 const h=harness();let p=h.ctx.refreshFollowUpQueue();h.requests[0].resolve(sample(26));await p;
 assert.equal(h.node('follow-queue-list').children.length,25);assert.equal(h.node('follow-queue-more').hidden,false);
 p=h.ctx.refreshFollowUpQueue(true);assert.match(h.requests[1].path,/offset=25$/);
 h.requests[1].resolve([{id:'later',name:'Later'}]);await p;
 assert.equal(h.node('follow-queue-list').children.length,26);assert.equal(h.node('follow-queue-more').hidden,true);
 h.node('follow-queue-list').children[0].onOpen();assert.deepEqual(h.opened,['test-0']);
});
test('changing queue during a request ignores old result and preserves new loading controls',async()=>{
 const h=harness();const old=h.ctx.refreshFollowUpQueue();h.node('follow-queue-mode').value='proposal';const latest=h.ctx.refreshFollowUpQueue();
 h.requests[0].resolve(sample(1));await old;
 assert.equal(h.node('follow-queue-list').children.length,0);assert.equal(h.node('follow-queue-refresh').disabled,true);
 h.requests[1].resolve([{id:'new',name:'New queue lead'}]);await latest;
 assert.equal(h.node('follow-queue-list').children[0].title,'New queue lead');assert.equal(h.node('follow-queue-refresh').disabled,false);
});
test('logout clears private results and an old response cannot expose them to a new session',async()=>{
 const h=harness();const old=h.ctx.refreshFollowUpQueue();h.ctx.clearSession();
 h.ctx.accessToken='new-account';h.ctx.adminSession=true;const latest=h.ctx.refreshFollowUpQueue();
 h.requests[0].resolve([{id:'private-old',name:'Old private lead'}]);await old;
 assert.equal(h.node('follow-queue-list').children.length,0);assert.equal(h.node('follow-queue-refresh').disabled,true);
 h.requests[1].resolve([{id:'fresh',name:'New lead'}]);await latest;
 assert.equal(h.node('follow-queue-list').children[0].title,'New lead');
});
test('current error permits retry and old 401 cannot log out newer account',async()=>{
 const h=harness();const old=h.ctx.refreshFollowUpQueue();h.ctx.clearSession();
 h.ctx.accessToken='new-account';h.ctx.adminSession=true;const latest=h.ctx.refreshFollowUpQueue();
 h.requests[0].reject(Object.assign(Error('expired'),{status:401}));await old;
 assert.equal(h.ctx.accessToken,'new-account');
 h.requests[1].reject(Object.assign(Error('temporary failure'),{status:503}));await latest;
 assert.equal(h.node('follow-queue-refresh').disabled,false);assert.match(h.node('follow-queue-status').textContent,/retry/);
 const retry=h.ctx.refreshFollowUpQueue();h.requests[2].resolve([]);await retry;assert.match(h.node('follow-queue-status').textContent,/0 matching/);
});
test('session reset invokes work queue reset and admin-only report contains queue',()=>{
 assert.match(take('function clearSession() {',"form.addEventListener('submit', async event => {"),/resetFollowUpQueue\(\)/);
 const report=page.slice(page.indexOf('<article id="sales-report" hidden>'),page.indexOf('<article id="channel-hub" hidden>'));
 assert.match(report,/id="follow-queue-mode"/);
});

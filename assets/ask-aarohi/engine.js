const runtimeUrl='https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
const modelId='onnx-community/Qwen2.5-0.5B-Instruct-ONNX-MHA';
const revision='b1e71b59c0c33ee49eb562303578961795624293';
const languages={'en-IN':'English','hi-IN':'Hindi (Devanagari)','gu-IN':'Gujarati'};
let model=null,boot=null,working=false;
const post=(type,fields={})=>self.postMessage({type,...fields});
function bootModel(){
  if(!boot)boot=(async()=>{
    const {pipeline,env}=await import(runtimeUrl);
    env.allowLocalModels=false;env.useBrowserCache=true;
    if(env.backends.onnx.wasm){env.backends.onnx.wasm.wasmPaths=new URL('./',new URL(runtimeUrl,self.location.href)).href;env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false;}
    model=await pipeline('text-generation',modelId,{revision,dtype:'q8',device:'wasm',progress_callback(e){
      if(e.status==='progress'&&/model.*\.onnx/.test(e.file||'')){
        const percent=Number.isFinite(e.progress)?Math.min(99,Math.max(0,e.progress)):undefined;
        post('progress',{percent});
      }
    }});
    // One short real decode confirms that loading a cache isn't mistaken for working inference.
    const ping=await model('1+1=',{max_new_tokens:2,do_sample:false,return_full_text:false});
    if(!Array.isArray(ping)||!ping[0]?.generated_text)throw Error('Model did not return output');
    post('ready');
  })();
  return boot;
}
function answerOf(out){
  let result=out?.[0]?.generated_text;
  if(Array.isArray(result)) result=[...result].reverse().find(m=>m.role==='assistant')?.content;
  if(typeof result!=='string')return '';
  return result.replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/<\|[^>]{1,32}\|>/g,'').trim();
}
self.onmessage=async({data:m})=>{
  if(!m||typeof m!=='object')return;
  if(m.type==='load'){
    try{await bootModel();}catch(e){console.warn('Ask Aarohi model setup failed:',e?.message||e);post('failure');}
  }else if(m.type==='ask'&&model&&!working){
    working=true;
    try{
      const q=typeof m.q==='string'?m.q.trim().slice(0,600):'',lang=languages[m.lang]||'English';
      if(!q)throw Error('Empty question');
      const context=Array.isArray(m.history)?m.history.slice(-6).filter(x=>x&&['user','assistant'].includes(x.role)&&typeof x.content==='string').map(x=>({role:x.role,content:x.content.slice(0,600)})):[];
      const system='You are Aarohi, a small AI assistant from Aarohan AI World. Answer the question directly in '+lang+'. Use at most three short sentences unless the user specifically asks for an example. You are a limited preview, not a source for current facts. If unsure say you are not sure. Do not claim to browse, execute commands or send messages. Do not give instructions for harmful misuse. If asked about contacting Aarohan, tell them to use the business-demo link on this page.';
      const r=await model([{role:'system',content:system},...context,{role:'user',content:q}],{max_new_tokens:120,do_sample:false,return_full_text:false,repetition_penalty:1.12});
      const text=answerOf(r);
      if(!text)throw Error('Empty generation');
      post('answer',{id:m.id,text});
    }catch{post('failure',{id:m.id});}finally{working=false;}
  }
};

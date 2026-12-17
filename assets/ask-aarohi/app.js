const $=(id)=>document.getElementById(id);
const ui=Object.fromEntries(['load-model','status','message-list','ask','question','send','talk','speech-optin','read-replies','auto-voice','language','reset','stop-response','avatar','progress'].map(k=>[k,$(k)]));
let worker=null, state='idle', turn=0, current=null, history=[], mic=null, speechTurn=0, speaking=false;
const R=window.SpeechRecognition||window.webkitSpeechRecognition;
const label={idle:'Standby',ready:'Ready',working:'Thinking',listening:'Listening',speaking:'Speaking',loading:'Loading',error:'Unavailable'};
function stateUI(s,message){
  ui.avatar.dataset.state=s;
  if(message) ui.status.textContent=message;
  else ui.status.textContent=label[s]||'';
}
function sync(){
  const busy=state==='working'||state==='loading';
  ui['load-model'].disabled=busy||state==='ready';
  ui['load-model'].textContent=state==='ready'?'AI ready':state==='loading'?'Loading AI…':'Load AI model';
  ui.send.disabled=state!=='ready'||Boolean(mic);
  ui.talk.disabled=!R||state!=='ready'||!ui['speech-optin'].checked;
  ui['stop-response'].disabled=!busy&&!speaking;
  ui['stop-response'].textContent=speaking&&!busy?'Stop voice':'Stop';
  if(ui['auto-voice'])ui['auto-voice'].disabled=!R||!ui['speech-optin'].checked;
  ui.talk.textContent=mic?'Cancel microphone':'Talk to Aarohi';
}
function message(who,text){
  const item=document.createElement('article'),speaker=document.createElement('strong'), body=document.createElement('p');
  item.dataset.role=who==='You'?'user':'assistant';item.className='chat-message '+(who==='You'?'is-user':'is-aarohi');
  speaker.textContent=who;body.textContent=text;item.append(speaker,body);ui['message-list'].append(item);
  while(ui['message-list'].children.length>25)ui['message-list'].firstElementChild.remove();
  ui['message-list'].scrollTop=ui['message-list'].scrollHeight;
  return body;
}
function progress(n){
  if(!ui.progress || ui.progress.tagName!=='PROGRESS')return;
  ui.progress.hidden=n===null;
  if(n===undefined)ui.progress.removeAttribute('value');
  else if(n!==null)ui.progress.value=Math.max(0,Math.min(100,n));
}
function silence(){
  speechTurn++;
  speaking=false;
  if('speechSynthesis' in window)window.speechSynthesis.cancel();
  sync();
}
function say(text, lang, forced=false){
  const maySpeak=()=>ui['read-replies'].checked||(forced&&ui['auto-voice']?.checked&&ui['speech-optin'].checked);
  if(!maySpeak()||!text)return;
  if(!('speechSynthesis'in window)||!('SpeechSynthesisUtterance'in window)){stateUI('ready','Answer shown. This browser cannot read it aloud.');return;}
  const a=window.speechSynthesis,tid=++speechTurn;
  const choose=()=>{
    if(tid!==speechTurn||!maySpeak())return;
    const code=lang===undefined?'en':lang.split('-')[0].toLowerCase();
    const v=a.getVoices().filter(x=>x.localService&&x.lang?.toLowerCase().split('-')[0]===code);
    if(!v.length){stateUI('ready','Answer shown. No installed offline voice for this language.');return;}
    const u=new SpeechSynthesisUtterance(text);
    u.voice=v.find(x=>x.lang.toLowerCase()===(lang||'en-IN').toLowerCase())||v[0];u.lang=u.voice.lang;u.rate=.95;
    u.onstart=()=>{if(tid===speechTurn){speaking=true;stateUI('speaking','Aarohi is speaking.');sync();}};
    u.onend=()=>{if(tid===speechTurn){speaking=false;stateUI('ready','Ready for the next question. Tap Speak for another turn.');sync();}};
    u.onerror=()=>{if(tid===speechTurn){speaking=false;stateUI('ready','Answer shown. The device voice could not play.');sync();}};
    a.speak(u);
  };
  if(a.getVoices().length)choose();else setTimeout(choose,450);
}
function abort(reason){
  silence();worker?.terminate();worker=null;turn++;progress(null);
  if(current?.body)current.body.textContent=reason;
  current=null;state='idle';stateUI('idle',reason+' Press Load AI model to start again.');sync();
}
function init(){
  if(worker)return;
  silence();state='loading';stateUI('loading','Preparing the model download. Keep this tab open.');progress(undefined);sync();
  try{
    worker=new Worker(new URL('./engine.js',import.meta.url),{type:'module',name:'AarohiLocalModel'});
  }catch{
    state='idle';stateUI('error','Could not start a model worker. Try recent desktop Chrome or Edge.');progress(null);sync();return;
  }
  const own=worker;
  own.onmessage=({data:m})=>{
    if(own!==worker || !m || typeof m!=='object')return;
    if(m.type==='progress'&&state==='loading'){
      progress(typeof m.percent==='number'?m.percent:undefined);
      stateUI('loading',m.percent==null?'Preparing model files…':'Downloading AI model · '+Math.floor(m.percent)+'%');
    }else if(m.type==='ready'&&state==='loading'){
      progress(null);state='ready';stateUI('ready','AI ready. Ask a question.');sync();
    }else if(m.type==='failure'){
      progress(null);
      if(state==='working'&&m.id===current?.id){
        current.body.textContent='I could not generate that answer. Try a shorter question.';
        current=null;state='ready';stateUI('ready','Answer unavailable. Try again.');sync();
      }else if(state==='loading')abort('Model not available on this browser or connection.');
    }else if(m.type==='answer'&&state==='working'&&m.id===current?.id){
      const {q,lang,body,voiceReply}=current,currentText=String(m.text||'').slice(0,850).trim();
      current=null;state='ready';
      if(!currentText){body.textContent='I could not find a useful answer. Try rephrasing your question.';stateUI('ready','Ready to try again.');sync();return;}
      body.textContent=currentText;ui['message-list'].scrollTop=ui['message-list'].scrollHeight;
      history.push({role:'user',content:q},{role:'assistant',content:currentText});history=history.slice(-6);
      const actualLang=/[\u0a80-\u0aff]/u.test(currentText)?'gu-IN':/[\u0900-\u097f]/u.test(currentText)?'hi-IN':'en-IN';
      stateUI('ready','Answer ready.');sync();say(currentText,actualLang||lang,voiceReply);
    }
  };
  own.onerror=()=>{if(own===worker)abort('Could not load the AI runtime. Check that this browser and connection allow the model files.');};
  worker.postMessage({type:'load'});
}
function ask(voiceReply=false){
  if(state!=='ready'){stateUI(state,'Load the AI model before asking a question.');return;}
  if(mic)return;
  const q=ui.question.value.trim().slice(0,600);if(!q)return;
  silence();ui.question.value='';message('You',q);
  const id=++turn,lang=ui.language?.value||'en-IN';
  current={id,q,lang,voiceReply,body:message('Aarohi','Thinking…')};
  state='working';stateUI('working','Aarohi is generating a reply on this device.');sync();
  worker.postMessage({type:'ask',id,q,lang,history});
}
function talk(){
  if(mic){mic.abort();return;}
  if(!R||state!=='ready'||!ui['speech-optin'].checked)return;
  silence();
  const autoAtStart=Boolean(ui['auto-voice']?.checked);
  const instance=new R();mic=instance;sync();
  instance.lang=ui.language?.value||'en-IN';instance.continuous=false;instance.interimResults=false;instance.maxAlternatives=1;
  let text='',error=false;
  instance.onstart=()=>{if(mic===instance)stateUI('listening','Listening for one question…');};
  instance.onresult=(e)=>{if(mic===instance)text=String(e.results[0][0].transcript||'').slice(0,600);};
  instance.onerror=(event)=>{if(mic!==instance)return;error=true;stateUI('ready',event.error==='aborted'?'Microphone off.':'Microphone unavailable or denied. Type your question instead.');};
  instance.onend=()=>{
    if(mic!==instance)return;mic=null;sync();
    if(!error&&text.trim()){
      ui.question.value=text;
      if(autoAtStart&&ui['auto-voice']?.checked&&ui['speech-optin'].checked)ask(true);
      else{stateUI('ready','Review what the microphone heard, then press Send.');ui.question.focus();}
    }
    else if(!error)stateUI('ready','I didn’t hear a question. Try again, or type it.');
  };
  try{instance.start();}catch{mic=null;sync();stateUI('ready','Microphone unavailable. Type your question instead.');}
}
ui['load-model'].addEventListener('click',init);
ui.ask.addEventListener('submit',(e)=>{e.preventDefault();ask();});
ui.talk.addEventListener('click',talk);
ui['speech-optin'].addEventListener('change',()=>{if(!ui['speech-optin'].checked){if(ui['auto-voice'])ui['auto-voice'].checked=false;if(mic){const currentMic=mic;mic=null;currentMic.abort();stateUI('ready','Microphone off.');}}sync();if(!R&&ui['speech-optin'].checked)stateUI(state,'This browser has no speech recognition. You can type instead.');});
ui['read-replies'].addEventListener('change',()=>{if(!ui['read-replies'].checked){silence();if(state==='ready')stateUI('ready','Automatic speech is off.');}});
ui['auto-voice']?.addEventListener('change',()=>{
  if(!ui['auto-voice'].checked&&speaking&&!ui['read-replies'].checked){silence();stateUI('ready','Spoken reply stopped.');}
  if(state==='ready'&&!mic&&!speaking)stateUI('ready',ui['auto-voice'].checked?'Voice conversation is on. Tap Speak for one question.':'Voice conversation is off. You can review dictated text before sending.');
});
ui['stop-response'].addEventListener('click',()=>{if(speaking&&state==='ready'){silence();stateUI('ready','Spoken reply stopped.');}else abort('Stopped.');});
ui.reset.addEventListener('click',()=>{if(state==='working')abort('Reply stopped.');if(mic){const currentMic=mic;mic=null;currentMic.abort();}silence();history=[];ui.question.value='';ui['message-list'].replaceChildren();message('Aarohi','New chat. What would you like to ask?');if(state==='ready')stateUI('ready','New chat. The earlier conversation was cleared.');sync();});
document.querySelectorAll('[data-example]').forEach((b)=>b.addEventListener('click',()=>{ui.question.value=b.dataset.example;ui.question.focus();}));
window.addEventListener('pagehide',()=>{if(mic)mic.abort();silence();});
progress(null);sync();

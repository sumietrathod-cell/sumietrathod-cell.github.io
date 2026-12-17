(()=>{
 'use strict';
 if(document.getElementById('aarohi-float-host'))return;
 const host=document.createElement('div');host.id='aarohi-float-host';document.body.append(host);
 const ui=host.attachShadow({mode:'open'});
 ui.innerHTML=`<style>
 :host{all:initial;position:fixed;inset:auto max(16px,env(safe-area-inset-right)) max(82px,calc(env(safe-area-inset-bottom) + 76px)) auto;z-index:1200;display:flex;align-items:flex-end;flex-direction:column;font:14px/1.45 system-ui,sans-serif;color:#edfafa;max-width:calc(100vw - 28px)}
 *{box-sizing:border-box}[hidden]{display:none!important}button,input,select{font:inherit}button{cursor:pointer}a{color:#a0f2df;font-weight:650}
 button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #ffe0a2;outline-offset:2px}
 .launch{display:flex;align-items:center;gap:9px;border:1px solid #a6f5e4;background:#10363c;color:#edfffc;padding:6px 12px 6px 6px;border-radius:99px;box-shadow:0 5px 22px #001a2080;font-weight:750}
 .orb{width:34px;height:34px;display:grid;place-items:center;border-radius:50%;border:1px solid #63e5ce;overflow:hidden;position:relative;background:radial-gradient(ellipse,#179a91,#0b2c39 69%)}
 .orb:after{position:absolute;inset:1px;content:"";border:1px dashed #a2fbea;border-radius:50%;animation:spin 13s linear infinite}
 .orb svg{width:19px;color:#d1fff4;z-index:1}.launch[data-active] .orb:after{animation-duration:2s}
 @keyframes spin{to{transform:rotate(360deg)}} @media(prefers-reduced-motion:reduce){.orb:after{animation:none}}
 .panel{width:min(344px,calc(100vw - 32px));max-height:calc(100dvh - 150px);overflow:auto;background:#071d27;border:1px solid #467a82;padding:14px;border-radius:14px;box-shadow:0 18px 55px #00171e90;margin-bottom:8px;color:#edfafa}
 .top{display:flex;align-items:center;justify-content:space-between;gap:10px}.top strong{font-size:17px}.top button{border:0;background:none;color:#d6fcf5;font-size:20px;min-width:40px;min-height:38px}
 p{margin:6px 0 11px;color:#c7e2df}form,.voice,.links{display:flex;gap:7px;flex-wrap:wrap;align-items:center}.voice{margin-top:8px}
 input,select{min-height:39px;min-width:0;max-width:100%;background:#0a2936;color:#fff;border:1px solid #659397;border-radius:6px;padding:6px 8px;color-scheme:dark}
 input{flex:1 1 135px}input::placeholder{color:#accbc9}.go,.speak{background:#a0e5d7;border:1px solid #87e4cf;color:#082c29;border-radius:7px;min-height:39px;padding:6px 10px;font-weight:750}
 .links{border-top:1px solid #41636b;padding-top:8px;font-size:13px}.info{color:#aacbc9;font-size:12px;margin:7px 0 8px}.status{min-height:20px;margin:7px 0 10px}
 .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
 @media(max-height:430px){:host{bottom:16px}.panel{max-height:calc(100dvh - 82px)}}
 </style>
 <section class="panel" id="af-panel" aria-label="Ask Aarohi website guide" hidden>
  <div class="top"><strong>Ask Aarohi</strong><button type="button" id="af-close" aria-label="Close Aarohi">×</button></div>
  <p>Ask for a chatbot, voice agent, or business quote.</p>
  <form id="af-form" autocomplete="off"><label class="sr" for="af-query">What would you like to build?</label><input id="af-query" required maxlength="150" placeholder="I want a voice agent"><button class="go" type="submit">Find page</button></form>
  <div class="voice" id="af-voice" hidden><button type="button" id="af-speak" class="speak" aria-describedby="af-privacy">Speak</button><label class="sr" for="af-lang">Speech language</label><select id="af-lang"><option value="en-IN">English</option><option value="gu-IN" lang="gu">ગુજરાતી</option><option value="hi-IN" lang="hi">हिन्दी</option></select></div>
  <p id="af-privacy" class="info" hidden>Optional microphone. Your browser may process audio. The mic turns off after one request.</p>
  <p class="status" id="af-status" role="status" aria-live="polite">Type your request or choose a service.</p>
  <div class="links"><a href="/ai-chatbot-development.html">Chatbot</a><a href="/aiworld/services/voice-ai.html">Voice agent</a><a href="/ask-aarohi.html">AI Q&amp;A</a></div>
 </section>
 <button class="launch" type="button" id="af-launch" aria-controls="af-panel" aria-expanded="false"><span class="orb" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M4 12h2m2-4v8m4-11v14m4-11v8m2-4h2" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg></span>Ask Aarohi</button>`;
 const el=id=>ui.getElementById(id);
 const launch=el('af-launch'),panel=el('af-panel'),close=el('af-close'),input=el('af-query'),status=el('af-status'),lang=el('af-lang'),speak=el('af-speak');
 const baseLang={gu:'gu-IN',hi:'hi-IN'}[(navigator.language||'').slice(0,2)]||'en-IN';
 const stored=(key)=>{try{return sessionStorage.getItem(key);}catch{return null;}};
 const remember=(key,value)=>{try{sessionStorage.setItem(key,value);}catch{}};
 lang.value=['en-IN','gu-IN','hi-IN'].includes(stored('aarohiFloatLanguage'))?stored('aarohiFloatLanguage'):baseLang;
 lang.addEventListener('change',()=>remember('aarohiFloatLanguage',lang.value));
 let mic=null,micTimer=0,navigationTimer=0,utterance=null;
 function setStatus(s){status.textContent=s;}
 if(lang.value==='gu-IN')setStatus('તમારી જરૂરિયાત લખો અથવા નીચે સેવા પસંદ કરો.');
 if(lang.value==='hi-IN')setStatus('अपनी ज़रूरत लिखें या नीचे सेवा चुनें।');
 function stopMic(abort=true){
   clearTimeout(micTimer);const current=mic;mic=null;delete launch.dataset.active;speak.textContent='Speak';
   if(abort&&current)try{current.abort();}catch{}
 }
 function stopNavigation(){
   clearTimeout(navigationTimer);navigationTimer=0;
   if(utterance&&'speechSynthesis'in window){utterance=null;window.speechSynthesis.cancel();}
 }
 function toggle(open,focus){
   panel.hidden=!open;launch.setAttribute('aria-expanded',String(open));remember('aarohiFloatOpen',open?'1':'0');
   if(!open){stopMic();stopNavigation();if(focus)launch.focus();}else if(focus)input.focus();
 }
 launch.addEventListener('click',()=>toggle(panel.hidden,true));close.addEventListener('click',()=>toggle(false,true));
 ui.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();toggle(false,true);}});
 if(stored('aarohiFloatOpen')==='1')toggle(true,false);
 const routes={
  chat:{path:'/ai-chatbot-development.html',en:'I’m opening the chatbot development page.',gu:'ચેટબોટનું પેજ ખોલું છું.',hi:'चैटबॉट का पेज खोल रही हूँ।'},
  voice:{path:'/aiworld/services/voice-ai.html',en:'I’m opening the voice agent development page.',gu:'વોઇસ એજન્ટનું પેજ ખોલું છું.',hi:'वॉइस एजेंट का पेज खोल रही हूँ।'},
  quote:{path:'/#quick-enquiry',en:'I’m opening the enquiry form. Nothing has been sent.',gu:'પૂછપરછનું ફોર્મ ખોલું છું. કંઈ મોકલ્યું નથી.',hi:'पूछताछ फ़ॉर्म खोल रही हूँ। कुछ भेजा नहीं गया है।'}
 };
 function match(value){
  const q=String(value||'').normalize('NFKC').toLowerCase().replace(/[\u200c\u200d]/gu,'');
  const c=/\b(?:chat[\s-]*bots?|chat\s+assistant|website\s+bot|faq\s+bot)\b|ચ[ેૅ]ટ\s*બ[ોૉ]ટ|ચ[ેૅ]ટ\s*અસિસ્ટન્ટ|च[ैे]ट\s*ब[ॉोा]ट|चैट\s*असिस्टेंट/u.test(q);
  const v=/\b(?:voice\s*(?:ai|bot|agent|assistant|receptionist)|ai\s+receptionist|phone\s+(?:agent|assistant)|calling\s+agent)\b|વ[ોૉ][ઇઈય]સ|વ[ોૉ]ઇઝ|અવાજ\s*(?:નો\s*)?(?:એજન્ટ|સહાયક)|व[ॉो][इईय]स|आवाज\s*(?:का\s*)?(?:एजेंट|एजेन्ट)/u.test(q);
  if(c&&v)return 'both';
  if(c||v)return c?'chat':'voice';
  if(/\b(?:quote|quotation|business demo|get a demo)\b|ક્વોટ(?:ેશન)?|કોટેશન|कोटेशन|क्वोट/u.test(q))return 'quote';
  return '';
 }
 function go(route,shouldSpeak){
  stopNavigation();
  const language=lang.value.slice(0,2);
  const translation=route[language]||route.en;setStatus(translation);
  let done=false;
  const navigate=()=>{if(done)return;done=true;clearTimeout(navigationTimer);navigationTimer=0;utterance=null;window.location.assign(route.path);};
  if(shouldSpeak&&'speechSynthesis'in window&&'SpeechSynthesisUtterance'in window){
   const synth=window.speechSynthesis;
   const voice=synth.getVoices().find(v=>v.localService&&v.lang.toLowerCase().split('-')[0]===language);
   if(voice){
    try{
     const u=new SpeechSynthesisUtterance(translation);utterance=u;u.voice=voice;u.lang=voice.lang;
     u.onend=u.onerror=()=>{if(utterance===u)navigate();};navigationTimer=setTimeout(navigate,3400);synth.speak(u);return;
    }catch{clearTimeout(navigationTimer);utterance=null;}
   }
  }
  navigate();
 }
 function handle(value,voice){
  const key=match(value);
  if(key==='both'){setStatus('Both the chatbot and voice-agent services match. Choose a link below.');return;}
  if(!key){setStatus('I can find chatbot, voice agent, and quote pages. For other questions, open AI Q&A.');return;}
  go(routes[key],voice);
 }
 el('af-form').addEventListener('submit',e=>{e.preventDefault();stopMic();handle(input.value,false);});
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Recognition)return;
 el('af-voice').hidden=false;el('af-privacy').hidden=false;
 speak.addEventListener('click',()=>{
  stopNavigation();
  if(mic){stopMic();setStatus('Microphone off. You can type instead.');return;}
  try{
   const instance=new Recognition();mic=instance;instance.lang=lang.value;instance.continuous=false;instance.interimResults=false;
   let text='',failed=false;
   instance.onstart=()=>{if(mic===instance){launch.dataset.active='1';speak.textContent='Stop mic';setStatus('Listening for one request…');}};
   instance.onresult=e=>{if(mic===instance)text=String(e.results[0][0].transcript||'').slice(0,150);};
   instance.onerror=()=>{if(mic===instance){failed=true;setStatus('Microphone unavailable. Type or choose a link instead.');}};
   instance.onend=()=>{if(mic!==instance)return;stopMic(false);if(failed)return;if(text.trim()){input.value=text;handle(text,true);}else setStatus('No request heard. Try again or type.');};
   instance.start();
   micTimer=setTimeout(()=>{if(mic===instance){stopMic();setStatus('Microphone stopped. Tap Speak to try again.');}},12000);
  }catch{stopMic();setStatus('Microphone unavailable. Type or choose a link instead.');}
 });
 window.addEventListener('pagehide',()=>{stopMic();stopNavigation();});
})();

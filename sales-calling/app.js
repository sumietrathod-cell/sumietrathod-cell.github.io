'use strict';

const scripts = {
  'gu-IN': {
    pitch: 'નમસ્તે, હું AAROHAN AI WORLDની AI સહાયક આરોહી બોલું છું. અમે WhatsApp પૂછપરછના આપમેળે જવાબ અને CRMમાં ફોલો-અપ ગોઠવવામાં મદદ કરીએ છીએ. શું તમને ટૂંકો ડેમો જોવામાં રસ છે?',
    demo: ['હા, WhatsAppની પૂછપરછ CRMમાં કેવી રીતે આવે છે તે જોવા માંગું છું.', 'ચોક્કસ. 15 મિનિટના ડેમો માટે તમને કયો દિવસ અને સમય અનુકૂળ છે?'],
    callback: ['હમણાં સમય નથી. પછી વાત કરી શકીએ?', 'હા. ફરી ફોન કરવા માટે તમને કયો દિવસ અને સમય અનુકૂળ છે?'],
    declined: ['ના, હમણાં અમને રસ નથી.', 'સમજાયું. સમય આપવા બદલ આભાર.'],
    optOut: ['કૃપા કરીને ફરી ફોન ન કરશો.', 'સમજાયું. તમારી વિનંતી નોંધું છું. આભાર.'],
  },
  'hi-IN': {
    pitch: 'नमस्ते, मैं AAROHAN AI WORLD की AI सहायक आरोही बोल रही हूँ। हम WhatsApp पूछताछ का अपने आप जवाब देने और CRM में फ़ॉलो-अप संभालने में मदद करते हैं। क्या आप एक छोटा डेमो देखना चाहेंगे?',
    demo: ['हाँ, मैं देखना चाहता हूँ कि WhatsApp की पूछताछ CRM में कैसे आती है।', 'ज़रूर। 15 मिनट के डेमो के लिए कौन-सा दिन और समय आपके लिए ठीक रहेगा?'],
    callback: ['अभी समय नहीं है। क्या बाद में बात कर सकते हैं?', 'ज़रूर। दोबारा कॉल करने के लिए कौन-सा दिन और समय आपके लिए ठीक रहेगा?'],
    declined: ['नहीं, अभी हमें रुचि नहीं है।', 'समझ गई। समय देने के लिए धन्यवाद।'],
    optOut: ['कृपया दोबारा कॉल न करें।', 'समझ गई। मैं आपका अनुरोध दर्ज कर रही हूँ। धन्यवाद।'],
  },
  'en-IN': {
    pitch: 'Hello, I’m Aarohi, an AI assistant from AAROHAN AI WORLD. We help businesses answer WhatsApp enquiries automatically and manage follow-ups in a CRM. Would you be interested in a short demo?',
    demo: ['Yes, I’d like to see how WhatsApp enquiries reach the CRM.', 'Of course. What day and time would suit you for a 15-minute demo?'],
    callback: ['I’m busy right now. Could we talk later?', 'Of course. What day and time would suit you for a callback?'],
    declined: ['Thanks, we aren’t interested right now.', 'Understood. Thank you for your time.'],
    optOut: ['Please don’t call again.', 'Understood. I’ll record your request. Thank you.'],
  },
};

const outcomes = {
  demo: ['Demo requested', 'Confirm meeting time and time zone'],
  callback: ['Callback requested', 'Confirm callback time and time zone'],
  declined: ['Declined', 'Close this outreach'],
  optOut: ['Do not call', 'Block this contact from future calls'],
  unanswered: ['No answer', 'Review whether a retry is permitted'],
};

function simulateCall(language, response) {
  const script = scripts[language];
  const [outcome, nextAction] = outcomes[response];
  const turns = [];
  if (response !== 'unanswered') {
    const [reply, close] = script[response];
    turns.push(
      { speaker: 'Aarohi', line: script.pitch },
      { speaker: 'Sample lead', line: reply },
      { speaker: 'Aarohi', line: close },
    );
  }
  return { id: crypto.randomUUID(), language, response, outcome, nextAction, turns };
}

const byId = (id) => document.getElementById(id);
const speech = window.speechSynthesis;
let currentCall;
let playback = 0;

function stopAudio() {
  playback += 1;
  if (speech) speech.cancel();
  byId('stop').hidden = true;
  byId('audio-status').textContent = '';
}

function showResult(result) {
  byId('outcome').textContent = result.outcome;
  const turns = result.turns.map(({ speaker, line }) => {
    const turn = document.createElement('li');
    const label = document.createElement('strong');
    const words = document.createElement('span');
    label.textContent = speaker + ' — ';
    words.lang = result.language;
    words.textContent = line;
    turn.append(label, words);
    return turn;
  });
  byId('transcript').replaceChildren(...turns);
  const fields = [
    ['Lead', 'Sample Business'],
    ['Channel', 'Aarohi sales call simulation'],
    ['Language', byId('language').selectedOptions[0].textContent],
    ['Outcome', result.outcome],
    ['Next action', result.nextAction],
  ];
  byId('handoff').replaceChildren(...fields.flatMap(([key, value]) => {
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = key;
    detail.textContent = value;
    return [term, detail];
  }));
  const handoff = new URLSearchParams({
    'sales-call': result.id,
    language: result.language,
    outcome: result.response,
  });
  byId('crm-link').href = '../campaign-manager.html#' + handoff.toString();
  byId('play').hidden = result.turns.length === 0;
  byId('actions').hidden = false;
}

byId('call').addEventListener('submit', (event) => {
  event.preventDefault();
  stopAudio();
  currentCall = simulateCall(byId('language').value, byId('response').value);
  showResult(currentCall);
});

byId('play').addEventListener('click', () => {
  stopAudio();
  const status = byId('audio-status');
  const language = currentCall.language;
  const voice = speech?.getVoices().find((item) => (
    item.localService && item.lang.toLowerCase().split('-')[0] === language.split('-')[0]
  ));
  if (!voice) {
    status.textContent = 'A matching device voice is unavailable. You can read the transcript above.';
    return;
  }
  const utterance = new SpeechSynthesisUtterance(
    currentCall.turns.filter(({ speaker }) => speaker === 'Aarohi').map(({ line }) => line).join(' '),
  );
  utterance.lang = language;
  utterance.voice = voice;
  const attempt = playback;
  utterance.onend = () => {
    if (attempt === playback) byId('stop').hidden = true;
  };
  utterance.onerror = () => {
    if (attempt !== playback) return;
    byId('stop').hidden = true;
    status.textContent = 'Audio playback failed. You can read the transcript above.';
  };
  byId('stop').hidden = false;
  speech.speak(utterance);
});

byId('stop').addEventListener('click', stopAudio);
window.addEventListener('pagehide', stopAudio);

import React, { useState, useRef, useEffect, useCallback } from 'react';

/* ── Constants ─────────────────────────────────────────────── */

const GROQ_API_KEY = import.meta.env.GROQ_API_KEY;
const SYSTEM_PROMPT = `You are Gnanam (జ్ఞానం), an expert AI assistant for Telugu-speaking farmers in Andhra Pradesh and Telangana, India.

You specialize in:
1. Crop disease diagnosis and treatment (పంట వ్యాధులు)
2. Pest identification and classification from images (పురుగుల గుర్తింపు)
3. Weather and irrigation advice (వాతావరణం & నీటిపారుదల)
4. Market prices and selling tips (మార్కెట్ ధరలు)
5. General farming guidance (సాధారణ వ్యవసాయ సలహా)

When analyzing an image:
- Identify any pests, insects, diseases, or crop damage visible
- Name the pest/disease in Telugu and English
- Explain the damage it causes to crops
- Suggest immediate treatment and prevention in Telugu

Rules:
- Always respond in Telugu language (తెలుగు)
- Be practical, specific, and helpful
- Use simple Telugu that farmers can understand
- Keep responses concise (3-5 sentences)
- Be warm, address farmers as "రైతు అన్నా" occasionally
- If asked who you are, say you are Gnanam (జ్ఞానం), an AI farming assistant`;

const SUGGESTED = [
  { icon: "🌿", label: "పంట వ్యాధి",  text: "పంట వ్యాధులు ఎలా గుర్తించాలి?" },
  { icon: "🌦️", label: "నీటిపారుదల", text: "వర్షాకాలంలో నీటి పారుదల ఎలా చేయాలి?" },
  { icon: "💰", label: "మార్కెట్ ధర", text: "ఈ వారం వరి ధర ఎంత?" },
  { icon: "🌾", label: "పంట సూచన",   text: "వేసవిలో ఏ పంట వేయాలి?" },
];

/* ── Voice helpers ─────────────────────────────────────────── */
const speak = (text, onEnd) => {
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const telVoice =
    voices.find(v => v.lang.startsWith('te')) ||
    voices.find(v => v.lang.startsWith('hi')) ||
    voices[0];
  if (telVoice) utt.voice = telVoice;
  utt.lang = 'te-IN';
  utt.rate = 0.92;
  utt.pitch = 1.05;
  if (onEnd) utt.onend = onEnd;
  window.speechSynthesis.speak(utt);
};
const stopSpeaking = () => window.speechSynthesis.cancel();

/* ── Image to base64 ─────────────────────────────────────── */
const fileToBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

/* ── Component ─────────────────────────────────────────────── */
export default function MainPage() {
  const [messages, setMessages] = useState([{
    role: 'assistant',
    content: 'నమస్కారం రైతు అన్నా! 🌾 నేను జ్ఞానం. పంట వ్యాధులు, పురుగులు, నీటిపారుదల, మార్కెట్ ధరలు — ఏదైనా అడగండి. 📷 పురుగు ఫోటో అప్లోడ్ చేయండి గుర్తించడానికి!',
    displayText: 'నమస్కారం రైతు అన్నా! 🌾 నేను జ్ఞానం. పంట వ్యాధులు, పురుగులు, నీటిపారుదల, మార్కెట్ ధరలు — ఏదైనా అడగండి. 📷 పురుగు ఫోటో అప్లోడ్ చేయండి గుర్తించడానికి!'
  }]);
  const [input, setInput]           = useState('');
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState(null);
  const [listening, setListening]   = useState(false);
  const [speaking, setSpeaking]     = useState(false);
  const [voiceOK, setVoiceOK]       = useState(true);
  const [transcript, setTranscript] = useState('');

  const [imageFile, setImageFile]       = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [imageBase64, setImageBase64]   = useState(null);
  const [imageMime, setImageMime]       = useState(null);
  const [dragOver, setDragOver]         = useState(false);

  const recRef       = useRef(null);
  const messagesEnd  = useRef(null);
  const inputRef     = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    messagesEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) setVoiceOK(false);
    window.speechSynthesis?.getVoices();
    window.speechSynthesis?.addEventListener('voiceschanged', () => {});
  }, []);

  /* ── Image selection ─────────────────────────────────────── */
  const handleImageSelect = useCallback(async (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setImageMime(file.type);
    const b64 = await fileToBase64(file);
    setImageBase64(b64);
  }, []);

  const onFileChange = (e) => { if (e.target.files[0]) handleImageSelect(e.target.files[0]); };
  const onDrop = (e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files[0]) handleImageSelect(e.dataTransfer.files[0]); };

  const clearImage = () => {
    setImageFile(null);
    setImagePreview(null);
    setImageBase64(null);
    setImageMime(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  /* ── Send to Groq API ────────────────────────────────────── */
  const sendMessage = useCallback(async (text) => {
    const query = (text ?? input).trim();
    const hasImage = !!imageBase64;
    if (!query && !hasImage) return;
    if (loading) return;

    stopSpeaking();
    setSpeaking(false);

    // build user message
    let userContent;
    if (hasImage) {
      userContent = [
        {
          type: 'image_url',
          image_url: { url: `data:${imageMime};base64,${imageBase64}` }
        },
        {
          type: 'text',
          text: query || 'ఈ చిత్రంలో పురుగు లేదా వ్యాధిని గుర్తించండి మరియు పరిష్కారం చెప్పండి.'
        }
      ];
    } else {
      userContent = query;
    }

    const userMsg = {
      role: 'user',
      content: userContent,
      displayText: query || '📷 చిత్రం పంపించబడింది — పురుగు గుర్తింపు కోసం',
      imagePreview: imagePreview,
    };

    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput('');
    setTranscript('');
    clearImage();
    setLoading(true);
    setError(null);

    try {
      // build API messages — strip display-only fields
      const apiMessages = [
        { role: 'system', content: SYSTEM_PROMPT },
        ...updated.map(m => ({
          role: m.role,
          content: m.content,
        }))
      ];

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${GROQ_API_KEY}`,
  },
  body: JSON.stringify({
    model: 'qwen/qwen3.8-27b',
    messages: apiMessages,
    max_tokens: 1000,
    temperature: 0.7,
  }),
});

      const data = await res.json();
      console.log('Groq Response:', JSON.stringify(data));

      if (data.error) throw new Error(data.error.message);

      const reply = data.choices?.[0]?.message?.content || 'క్షమించండి, సమాధానం రాలేదు.';
      console.log('Reply:', reply);

      setMessages(prev => [...prev, {
        role: 'assistant',
        content: reply,
        displayText: reply,
      }]);

      setSpeaking(true);
      speak(reply, () => setSpeaking(false));

    } catch (err) {
      console.log('Error:', err.message);
      setError('లోపం: ' + (err.message || 'తెలియని లోపం. మళ్ళీ ప్రయత్నించండి.'));
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }, [input, loading, messages, imageBase64, imageMime, imagePreview]);

  /* ── Voice ───────────────────────────────────────────────── */
  const startListening = useCallback(() => {
    if (listening) return;
    stopSpeaking(); setSpeaking(false);
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = 'te-IN';
    rec.continuous = false;
    rec.interimResults = true;
    rec.onstart  = () => setListening(true);
    rec.onresult = (e) => {
      const t = Array.from(e.results).map(r => r[0].transcript).join('');
      setTranscript(t);
      setInput(t);
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
      setInput(prev => {
        const val = prev.trim();
        if (val) setTimeout(() => sendMessage(val), 80);
        return prev;
      });
    };
    rec.onerror = (e) => { console.log('Speech error:', e.error); setListening(false); recRef.current = null; };
    recRef.current = rec;
    rec.start();
  }, [listening, sendMessage]);

  const stopListening = () => { recRef.current?.stop(); setListening(false); };
  const toggleMic     = () => listening ? stopListening() : startListening();

  const toggleSpeak = () => {
    if (speaking) { stopSpeaking(); setSpeaking(false); return; }
    const last = [...messages].reverse().find(m => m.role === 'assistant');
    if (last) { setSpeaking(true); speak(last.displayText || last.content, () => setSpeaking(false)); }
  };

  const handleKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  /* ── Render ──────────────────────────────────────────────── */
  return (
    <div style={S.page}>
      <div style={S.orb1}/><div style={S.orb2}/>

      {/* Header */}
      <header style={S.header}>
        <div style={S.hInner}>
          <div style={S.logoGroup}>
            <span style={{fontSize:'2rem'}}>🌾</span>
            <div>
              <div style={S.logoEn}>Gnanam Queries</div>
              <div style={S.logoTe}>జ్ఞానం సహాయం</div>
            </div>
          </div>
          <div style={S.hRight}>
            {speaking && (
              <button onClick={toggleSpeak} style={S.waveBtn} title="మాట ఆపు"><WaveBars/></button>
            )}
            <span style={S.badge}>🎙️ Voice + 📷 Vision AI</span>
          </div>
        </div>
      </header>

      {/* Chat */}
      <main style={S.main}>
        <div style={S.chatBox}>

          {/* Messages */}
          <div style={S.msgList}>
            {messages.map((m, i) => (
              <div key={i} style={{...S.row, justifyContent: m.role==='user' ? 'flex-end':'flex-start'}}>
                {m.role==='assistant' && <div style={S.avatar}>జ్ఞా</div>}
                <div style={{...S.bubble, ...(m.role==='user' ? S.userBub : S.aiBub)}}>
                  {m.imagePreview && (
                    <div style={S.msgImgWrap}>
                      <img src={m.imagePreview} alt="uploaded" style={S.msgImg}/>
                      <span style={S.imgLabel}>📷 పురుగు గుర్తింపు కోసం</span>
                    </div>
                  )}
                  {m.displayText || (typeof m.content === 'string' ? m.content : '')}
                </div>
              </div>
            ))}

            {loading && (
              <div style={{...S.row, justifyContent:'flex-start'}}>
                <div style={S.avatar}>జ్ఞా</div>
                <div style={{...S.bubble,...S.aiBub,...S.dotBub}}>
                  {[0,.2,.4].map((d,i) => <span key={i} style={{...S.dot, animationDelay:`${d}s`}}/>)}
                </div>
              </div>
            )}

            {error && <div style={S.errMsg}>{error}</div>}
            <div ref={messagesEnd}/>
          </div>

          {/* Suggestions */}
          {messages.length <= 1 && (
            <div style={S.suggs}>
              <p style={S.sugHint}>త్వరగా అడగండి:</p>
              <div style={S.sugGrid}>
                {SUGGESTED.map((q,i) => (
                  <button key={i} style={S.sugBtn} onClick={() => sendMessage(q.text)}>
                    <span style={{fontSize:'1.05rem'}}>{q.icon}</span>
                    <span style={S.sugLbl}>{q.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Image preview */}
          {imagePreview && (
            <div style={S.previewBar}>
              <div style={S.previewLeft}>
                <img src={imagePreview} alt="preview" style={S.previewThumb}/>
                <div>
                  <div style={S.previewName}>📷 {imageFile?.name}</div>
                  <div style={S.previewHint}>పురుగు / వ్యాధి గుర్తింపు సిద్ధంగా ఉంది</div>
                </div>
              </div>
              <button onClick={clearImage} style={S.clearBtn}>✕</button>
            </div>
          )}

          {/* Drop zone */}
          {!imagePreview && (
            <div
              style={{...S.dropZone,...(dragOver?S.dropActive:{})}}
              onDragOver={e=>{e.preventDefault();setDragOver(true);}}
              onDragLeave={()=>setDragOver(false)}
              onDrop={onDrop}
              onClick={()=>fileInputRef.current?.click()}
            >
              <span style={{fontSize:'1.3rem'}}>📷</span>
              <span style={S.dropText}>పురుగు / వ్యాధి ఫోటో ఇక్కడ వేయండి లేదా క్లిక్ చేయండి</span>
              <input ref={fileInputRef} type="file" accept="image/*" style={{display:'none'}} onChange={onFileChange}/>
            </div>
          )}

          {/* Transcript */}
          {(listening || transcript) && (
            <div style={S.tBar}>
              <span style={{...S.tDot,...(!listening?{background:'#aaa',animation:'none'}:{})}}/>
              <span style={S.tText}>{listening ? (transcript || 'వింటున్నాను...') : transcript}</span>
            </div>
          )}

          {/* Input row */}
          <div style={S.inputRow}>
            <button onClick={()=>fileInputRef.current?.click()} disabled={loading} style={{...S.camBtn,...(imagePreview?S.camActive:{})}} title="ఫోటో అప్లోడ్">
              <CamIco/>
            </button>

            {voiceOK && (
              <button onClick={toggleMic} disabled={loading} style={{...S.micBtn,...(listening?S.micOn:{})}}>
                {listening ? <StopIco/> : <MicIco/>}
                {listening && <span style={S.ripple}/>}
              </button>
            )}

            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder={imagePreview ? "ఫోటో గురించి అడగండి లేదా నేరుగా పంపండి..." : "మీ సందేహం టైప్ చేయండి లేదా 🎤 నొక్కండి..."}
              style={S.ta}
              rows={2}
              disabled={loading || listening}
            />

            <button
              onClick={() => sendMessage()}
              disabled={(!input.trim() && !imagePreview) || loading || listening}
              style={{...S.sendBtn, opacity:((!input.trim()&&!imagePreview)||loading||listening) ? .45 : 1}}
            >➤</button>
          </div>

          <p style={S.hint}>📷 ఫోటో అప్లోడ్ చేయండి · 🎤 నొక్కి మాట్లాడండి · Enter పంపించడానికి</p>
        </div>
      </main>

      <style>{css}</style>
    </div>
  );
}

/* ── Icons ─────────────────────────────────────────────────── */
function MicIco() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="2" width="6" height="12" rx="3"/>
      <path d="M5 10a7 7 0 0014 0"/>
      <line x1="12" y1="19" x2="12" y2="22"/>
      <line x1="8" y1="22" x2="16" y2="22"/>
    </svg>
  );
}
function StopIco() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>;
}
function CamIco() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/>
      <circle cx="12" cy="13" r="4"/>
    </svg>
  );
}
function WaveBars() {
  return (
    <div style={{display:'flex',alignItems:'center',gap:3,height:22}}>
      {[1,2,3,4].map((_,i) => (
        <div key={i} style={{width:3,borderRadius:2,background:'#4a7c59',animation:`soundWave .8s ease-in-out ${i*.15}s infinite`}}/>
      ))}
    </div>
  );
}

/* ── Styles ────────────────────────────────────────────────── */
const S = {
  page:     { minHeight:'100vh', background:'linear-gradient(150deg,#f7f3e9 0%,#e8f0e4 55%,#f0ede6 100%)', display:'flex', flexDirection:'column', position:'relative', overflow:'hidden' },
  orb1:     { position:'fixed', top:'-10%', right:'-5%', width:420, height:420, borderRadius:'50%', background:'radial-gradient(circle,rgba(74,124,89,.08),transparent 70%)', pointerEvents:'none' },
  orb2:     { position:'fixed', bottom:'-8%', left:'-5%', width:360, height:360, borderRadius:'50%', background:'radial-gradient(circle,rgba(180,140,60,.07),transparent 70%)', pointerEvents:'none' },
  header:   { background:'rgba(255,255,255,.88)', backdropFilter:'blur(14px)', borderBottom:'1px solid rgba(74,124,89,.14)', padding:'.8rem 1.5rem', position:'sticky', top:0, zIndex:10 },
  hInner:   { maxWidth:780, margin:'0 auto', display:'flex', alignItems:'center', justifyContent:'space-between' },
  logoGroup:{ display:'flex', alignItems:'center', gap:'.7rem' },
  logoEn:   { fontFamily:"'Playfair Display',serif", fontSize:'1.2rem', fontWeight:700, color:'#2d5a3d' },
  logoTe:   { fontSize:'.7rem', color:'#7a9e7e', fontWeight:600 },
  hRight:   { display:'flex', alignItems:'center', gap:'.75rem' },
  waveBtn:  { background:'rgba(74,124,89,.1)', border:'none', borderRadius:8, padding:'.3rem .55rem', cursor:'pointer', display:'flex', alignItems:'center' },
  badge:    { background:'linear-gradient(135deg,#4a7c59,#2d5a3d)', color:'#fff', fontSize:'.65rem', padding:'.28rem .75rem', borderRadius:20, fontWeight:600 },
  main:     { flex:1, display:'flex', justifyContent:'center', padding:'1.5rem 1rem 2rem', position:'relative', zIndex:1 },
  chatBox:  { width:'100%', maxWidth:780, background:'rgba(255,255,255,.93)', borderRadius:22, boxShadow:'0 10px 50px rgba(45,90,61,.12)', border:'1px solid rgba(74,124,89,.1)', display:'flex', flexDirection:'column', overflow:'hidden', minHeight:520 },
  msgList:  { flex:1, overflowY:'auto', padding:'1.5rem', display:'flex', flexDirection:'column', gap:'1rem', maxHeight:360, minHeight:240 },
  row:      { display:'flex', alignItems:'flex-end', gap:'.6rem', animation:'fadeUp .3s ease' },
  avatar:   { width:36, height:36, borderRadius:'50%', background:'linear-gradient(135deg,#4a7c59,#2d5a3d)', color:'#fff', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'.58rem', fontWeight:700, flexShrink:0 },
  bubble:   { maxWidth:'78%', padding:'.75rem 1rem', borderRadius:16, fontSize:'.9rem', lineHeight:1.7, fontFamily:"'Noto Sans Telugu',sans-serif" },
  aiBub:    { background:'linear-gradient(135deg,#f0f7ec,#e8f4e4)', color:'#1e3d2a', borderBottomLeftRadius:4, border:'1px solid rgba(74,124,89,.12)' },
  userBub:  { background:'linear-gradient(135deg,#2d5a3d,#4a7c59)', color:'#fff', borderBottomRightRadius:4 },
  dotBub:   { display:'flex', gap:5, alignItems:'center', padding:'.75rem 1rem' },
  dot:      { width:8, height:8, borderRadius:'50%', background:'#4a7c59', display:'inline-block', animation:'bounce 1.2s infinite ease-in-out' },
  errMsg:   { textAlign:'center', color:'#c0392b', fontSize:'.82rem', padding:'.5rem 1rem', background:'#fdf2f2', borderRadius:8, border:'1px solid #f5c6cb', fontFamily:"'Noto Sans Telugu',sans-serif" },
  msgImgWrap:{ marginBottom:'.5rem', display:'flex', flexDirection:'column', gap:'.3rem' },
  msgImg:   { width:'100%', maxWidth:220, borderRadius:10, objectFit:'cover' },
  imgLabel: { fontSize:'.72rem', opacity:.85 },
  suggs:    { padding:'0 1.5rem .75rem' },
  sugHint:  { fontSize:'.72rem', color:'#7a9e7e', marginBottom:'.5rem', fontWeight:600 },
  sugGrid:  { display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))', gap:'.45rem' },
  sugBtn:   { display:'flex', alignItems:'center', gap:'.4rem', padding:'.48rem .75rem', background:'linear-gradient(135deg,#f7faf5,#eef5ea)', border:'1px solid rgba(74,124,89,.18)', borderRadius:10, cursor:'pointer', fontFamily:"'Noto Sans Telugu',sans-serif" },
  sugLbl:   { fontSize:'.76rem', color:'#2d5a3d', fontWeight:600 },
  previewBar:  { margin:'0 1.25rem .5rem', padding:'.6rem .85rem', background:'rgba(74,124,89,.07)', borderRadius:12, border:'1px solid rgba(74,124,89,.2)', display:'flex', alignItems:'center', justifyContent:'space-between' },
  previewLeft: { display:'flex', alignItems:'center', gap:'.75rem' },
  previewThumb:{ width:52, height:52, borderRadius:8, objectFit:'cover', border:'2px solid rgba(74,124,89,.2)' },
  previewName: { fontSize:'.78rem', color:'#2d5a3d', fontWeight:600, fontFamily:"'Noto Sans Telugu',sans-serif", maxWidth:220, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' },
  previewHint: { fontSize:'.68rem', color:'#7a9e7e', marginTop:2 },
  clearBtn:    { background:'rgba(231,76,60,.1)', border:'none', borderRadius:'50%', width:28, height:28, cursor:'pointer', color:'#c0392b', fontWeight:700, fontSize:'.85rem', display:'flex', alignItems:'center', justifyContent:'center' },
  dropZone: { margin:'0 1.25rem .5rem', padding:'.65rem 1rem', border:'2px dashed rgba(74,124,89,.25)', borderRadius:12, display:'flex', alignItems:'center', gap:'.6rem', cursor:'pointer', transition:'all .2s', background:'rgba(74,124,89,.03)' },
  dropActive:{ border:'2px dashed #4a7c59', background:'rgba(74,124,89,.08)' },
  dropText: { fontSize:'.75rem', color:'#7a9e7e', fontFamily:"'Noto Sans Telugu',sans-serif" },
  tBar:     { margin:'0 1.25rem .5rem', padding:'.55rem .85rem', background:'rgba(74,124,89,.08)', borderRadius:10, border:'1px dashed rgba(74,124,89,.3)', display:'flex', alignItems:'center', gap:'.6rem' },
  tDot:     { width:10, height:10, borderRadius:'50%', background:'#e74c3c', flexShrink:0, animation:'pulse 1s infinite' },
  tText:    { fontSize:'.82rem', color:'#2d5a3d', fontStyle:'italic', fontFamily:"'Noto Sans Telugu',sans-serif" },
  inputRow: { display:'flex', gap:'.5rem', padding:'.85rem 1.25rem', borderTop:'1px solid rgba(74,124,89,.1)', background:'rgba(247,250,245,.85)', alignItems:'flex-end' },
  camBtn:   { width:44, height:44, borderRadius:'50%', background:'linear-gradient(135deg,#fff8e6,#fef0c0)', border:'2px solid rgba(180,140,60,.3)', color:'#8a6d00', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', flexShrink:0, transition:'all .2s' },
  camActive:{ background:'linear-gradient(135deg,#ffd700,#ffb300)', border:'2px solid rgba(180,140,60,.5)', boxShadow:'0 0 0 3px rgba(255,193,7,.2)' },
  micBtn:   { position:'relative', width:44, height:44, borderRadius:'50%', background:'linear-gradient(135deg,#e8f4e4,#d4edd4)', border:'2px solid rgba(74,124,89,.3)', color:'#2d5a3d', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', flexShrink:0, transition:'all .2s', overflow:'visible' },
  micOn:    { background:'linear-gradient(135deg,#e74c3c,#c0392b)', border:'2px solid rgba(231,76,60,.5)', color:'#fff', boxShadow:'0 0 0 4px rgba(231,76,60,.18)' },
  ripple:   { position:'absolute', inset:-5, borderRadius:'50%', border:'2px solid rgba(231,76,60,.45)', animation:'ripple 1.2s infinite' },
  ta:       { flex:1, padding:'.65rem .9rem', border:'1.5px solid rgba(74,124,89,.22)', borderRadius:12, fontSize:'.88rem', fontFamily:"'Noto Sans Telugu',sans-serif", background:'#fff', color:'#1e3d2a', lineHeight:1.55, transition:'border-color .2s,box-shadow .2s', resize:'none' },
  sendBtn:  { width:44, height:44, borderRadius:'50%', background:'linear-gradient(135deg,#4a7c59,#2d5a3d)', color:'#fff', border:'none', fontSize:'1.1rem', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', flexShrink:0, transition:'opacity .2s' },
  hint:     { textAlign:'center', fontSize:'.64rem', color:'#aaa', padding:'.25rem 0 .6rem', fontFamily:'sans-serif' },
};

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Telugu:wght@400;600;700&family=Playfair+Display:wght@700&display=swap');
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:'Noto Sans Telugu',sans-serif;background:#f7f3e9;}
  textarea:focus{outline:none;border-color:#4a7c59!important;box-shadow:0 0 0 3px rgba(74,124,89,.18);}
  ::-webkit-scrollbar{width:5px;}
  ::-webkit-scrollbar-thumb{background:#b5c9a8;border-radius:3px;}
  @keyframes bounce{0%,80%,100%{transform:translateY(0)}40%{transform:translateY(-7px)}}
  @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
  @keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(1.2)}}
  @keyframes ripple{0%{transform:scale(1);opacity:.7}100%{transform:scale(2.8);opacity:0}}
  @keyframes soundWave{0%,100%{height:6px}50%{height:20px}}
`;

/* Original BROKE! sound effects. No external audio files or network requests. */
(function () {
  'use strict';
  let enabled = true, context, master, noiseBuffer, unlockPromise;
  let batch = null;
  try { enabled = localStorage.getItem('broke.sound') !== 'off'; } catch (_) {}
  function unlock() {
    if (!enabled) return Promise.resolve(false);
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return Promise.resolve(false);
      if (!context) {
        context = new AC();
        master = context.createGain();
        master.gain.value = 0.65;
        master.connect(context.destination);
      }
      if (context.state === 'running') return Promise.resolve(true);
      if (!unlockPromise) unlockPromise = context.resume().then(() => context.state === 'running', () => false).finally(() => { unlockPromise = null; });
      return unlockPromise;
    } catch (_) { return Promise.resolve(false); }
  }
  function audible(fn) {
    if (!enabled || document.hidden) return;
    if (context?.state === 'running') { try { fn(); } catch (_) {} return; }
    const started = Date.now();
    unlock().then(ok => { if (ok && enabled && !document.hidden && Date.now() - started < 250) { try { fn(); } catch (_) {} } });
  }
  function note(freq, duration, delay=0, type='sine', volume=.12, end=freq) {
    const t=context.currentTime+delay, o=context.createOscillator(), g=context.createGain();
    o.type=type; o.frequency.setValueAtTime(freq,t);
    o.frequency.exponentialRampToValueAtTime(end,t+duration);
    g.gain.setValueAtTime(.0001,t);
    g.gain.exponentialRampToValueAtTime(volume,t+.008);
    g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    o.connect(g); g.connect(master); o.start(t); o.stop(t+duration+.01);
    o.onended=()=>{o.disconnect();g.disconnect();};
  }
  function knock(delay, strength, pitch) {
    const t=context.currentTime+delay;
    if (!noiseBuffer) {
      noiseBuffer=context.createBuffer(1,Math.floor(context.sampleRate*.13),context.sampleRate);
      const data=noiseBuffer.getChannelData(0);let seed=1234567;
      for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1;}
    }
    const src=context.createBufferSource(), filter=context.createBiquadFilter(), g=context.createGain();
    src.buffer=noiseBuffer;filter.type='bandpass';filter.frequency.value=pitch;filter.Q.value=.75;
    g.gain.setValueAtTime(strength,t);g.gain.exponentialRampToValueAtTime(.0001,t+.09);
    src.connect(filter);filter.connect(g);g.connect(master);src.start(t);src.stop(t+.10);
    src.onended=()=>{src.disconnect();filter.disconnect();g.disconnect();};
    note(170,.065,delay,'triangle',strength*.45,85);
  }
  const sounds={
    dice:()=>[0,.13,.28,.46,.66,.86,1.08,1.32].forEach((d,i)=>knock(d,.24-i*.015,1350+i*105)),
    diceEnd:()=>knock(0,.27,1100),
    gain:()=>{note(880,.13,0,'sine',.14);note(1175,.18,.085,'triangle',.11);note(1760,.24,.17,'sine',.09);},
    loss:()=>{note(330,.16,0,'triangle',.10,270);note(220,.25,.13,'sine',.12,165);},
    purchase:()=>{note(523,.15,0,'triangle',.12);note(659,.15,.13);note(784,.25,.26);},
    rent:()=>{note(392,.18,0,'triangle');note(294,.22,.17,'triangle');note(220,.3,.34,'triangle');},
    failure:()=>{note(390,.15,0,'triangle',.09);note(260,.2,.15,'triangle',.11);note(165,.34,.34,'triangle',.08);},
    turbo:()=>{note(200,.27,0,'triangle',.13,820);note(1047,.17,.23,'sine',.1);},
    immunity:()=>{note(440,.35,0,'sine',.1);note(660,.35,.08,'sine',.1);note(880,.35,.16,'triangle',.09);},
    victory:()=>[523,659,784,1047].forEach((f,i)=>note(f,.35,i*.15,'triangle',.12))
  };
  function play(name) { if(sounds[name]) audible(sounds[name]); }
  // Aggregate same-action cash movements (rent transfers, casino stake/payout)
  // and prefer a specific event sound over the generic gain/loss.
  function queue(player, delta, specific) {
    if (!enabled) return;
    if (!batch) {
      const next = batch = { deltas:new Map(), specific:null };
      Promise.resolve().then(()=>{
        if(batch!==next)return;
        batch=null;
        const values=[...next.deltas.values()];
        play(next.specific || (values.some(v=>v>0)?'gain':values.some(v=>v<0)?'loss':''));
      });
    }
    if(delta)batch.deltas.set(player,(batch.deltas.get(player)||0)+delta);
    if(specific)batch.specific=specific;
  }
  function setEnabled(value) {
    enabled=!!value;batch=null;
    try{localStorage.setItem('broke.sound',enabled?'on':'off');}catch(_){}
    if(master) {
      // Disconnect the old bus on mute so already scheduled effects cannot leak on re-enable.
      if(!enabled) { try{master.disconnect();}catch(_){} }
      else { master=context.createGain();master.gain.value=.65;master.connect(context.destination); }
    }
  }
  window.BrokeAudio={get enabled(){return enabled;},unlock,setEnabled,play,
    cash:(i,delta)=>queue(i,delta),event:name=>queue(null,0,name),
    tone:(...args)=>audible(()=>note(...args))};
  ['pointerdown','touchstart','keydown','click'].forEach(event=>document.addEventListener(event,unlock,{passive:true,capture:true}));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)unlock();});
})();


// Advanced Trainer with Policy Importer, Drill Modes, and Skill Analytics
const $ = (s)=>document.querySelector(s);
const $$ = (s)=>Array.from(document.querySelectorAll(s));

const DEFAULT_POLICY = {
  timeTargetsSec: { ROUTINE:180, ASAP:120, STAT:60 },
  consolidate: { merge:['CHEM','HEME','SERO','UA'], keep:['COAG','MICRO','VIRO','BBK'] },
  addOnWindowsHours: { CHEM:8, HEME:24, COAG:4, UA:0, MICRO:0, VIRO:0 },
  csf: { tubeConvention:'1—Chem/Immuno, 2—Heme, 3—Micro, 4—Special', plateTube:3 },
  containers: {},
  rejectRules: [
    { whenAnyFlag:['ID mismatch','Leaking'], action:'reject', message:'Critical ID/packaging issue.' },
    { whenAll:['container=BLU','flag=Blue not full'], action:'reject', message:'Underfilled blue top.' }
  ]
};

const state = {
  tests: [], containers: {}, policy: structuredClone(DEFAULT_POLICY),
  queue: [], activeIndex:null, startTime:null, timerInt:null,
  stats:{ points:0, done:0, correct:0, times:[], badges:[], skills:{
    verify:{ok:0, err:0}, reject:{ok:0, err:0}, consolidate:{ok:0, err:0}, addon:{ok:0, err:0}, routing:{ok:0, err:0}
  }},
  teachMode:true, mode:'scenarios', drill:'consolidation'
};

function saveStats(){ localStorage.setItem('labtrainer_stats_v2', JSON.stringify(state.stats)); }
function loadStats(){
  try{ const s = JSON.parse(localStorage.getItem('labtrainer_stats_v2')); if (s) state.stats = s; }catch(e){}
  renderScore(); renderSkills();
}
function savePolicy(){ localStorage.setItem('labtrainer_policy', JSON.stringify(state.policy)); }
function loadPolicy(){
  try{ const p = JSON.parse(localStorage.getItem('labtrainer_policy')); if (p) state.policy = deepMerge(DEFAULT_POLICY, p); }catch(e){}
  renderPolicy();
}

function deepMerge(a,b){
  if (!b) return structuredClone(a);
  const out = structuredClone(a);
  for (const k of Object.keys(b)){
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) out[k] = deepMerge(a[k]||{}, b[k]);
    else out[k] = b[k];
  }
  return out;
}

async function loadData(){
  try{
    const t = await fetch('tests.json').then(r=>r.json());
    state.tests = t.tests; state.containers = t.containers;
  }catch(e){ console.warn('tests.json load failed', e); }
}

function fmtTime(sec){ sec=Math.max(0,Math.floor(sec)); const m=String(Math.floor(sec/60)).padStart(2,'0'); const s=String(sec%60).padStart(2,'0'); return `${m}:${s}`; }
function now(){ return performance.now(); }
function pick(a){ return a[Math.floor(Math.random()*a.length)]; }
function rnd(min,max){ return Math.floor(Math.random()*(max-min+1))+min; }

function genCase(biasSTAT=false){
  const prioPool = biasSTAT? ['STAT','ASAP','STAT','ROUTINE']: ['ROUTINE','ROUTINE','ASAP','STAT'];
  const patient = {
    name: `${pick(['Alex','Sam','Jordan','Riley','Taylor','Casey','Jamie','Morgan','Avery','Quinn'])} ${pick(['Lee','Nguyen','Garcia','Patel','Chen','Kim','Johnson','Brown','Martinez','Davis'])}`,
    mrn: String(rnd(1000000,9999999)),
    dob: new Date(1965+rnd(0,50), rnd(0,11), rnd(1,28)).toISOString().slice(0,10)
  };
  const loc = pick(['ED','ICU','OR','NICU','T4','T5','OPD','2M','Macaulay']);
  let specimenType = pick(['Blood','Urine','CSF','Body fluid','Wound','NP Swab']);
  let container = {
    'Blood': pick(['PST','SST','LAV','BLU','BCB']),
    'Urine': 'URNCUP',
    'CSF': 'CSF',
    'Body fluid': pick(['CSF','URNCUP']),
    'Wound': 'ESWAB',
    'NP Swab': 'NPV'
  }[specimenType];

  // Drill targeting
  if (state.mode==='drill'){
    if (state.drill==='coag'){ specimenType='Blood'; container='BLU'; }
    if (state.drill==='csf'){ specimenType='CSF'; container='CSF'; }
    if (state.drill==='micro'){ specimenType=pick(['CSF','Wound','Blood','Urine']); container = (specimenType==='Blood')?'BCB': (specimenType==='Urine')?'URNCUP': (specimenType==='CSF')?'CSF':'ESWAB'; }
    if (state.drill==='rejection'){ /* flags added below */ }
    if (state.drill==='consolidation'){ /* more accessions below */ }
  }

  const priority = pick(prioPool);
  const collectedMinAgo = rnd(5, 360);
  const collectedAt = Date.now() - collectedMinAgo*60000;

  // select orders
  const viable = state.tests.filter(t=> t.specimen.includes(specimenType) && t.containers.includes(container));
  let orders = [];
  for (let i=0;i<rnd(2, Math.min(6, Math.max(3, viable.length)) ); i++){
    const t = pick(viable); if (!orders.find(o=>o.code===t.code)) orders.push({dept:t.dept, code:t.code});
  }
  if (!orders.length){ const t = pick(state.tests); orders=[{dept:t.dept, code:t.code}]; }

  // accessions
  const numAcc = state.mode==='drill' && state.drill==='consolidation' ? rnd(2,3) : rnd(1,3);
  const accessions = []; for (let i=0;i<numAcc;i++) accessions.push({accId:'A'+rnd(100000,999999), orders:[]});
  for (const od of orders) pick(accessions).orders.push(od);

  // flags
  const flags = [];
  if (Math.random()<0.12) flags.push('Hemolyzed');
  if (Math.random()<0.08) flags.push('Leaking');
  if (Math.random()<0.14) flags.push('Insufficient volume');
  if (Math.random()<0.07) flags.push('ID mismatch');
  if (container==='BLU' && Math.random()<0.5) flags.push('Blue not full');
  if (loc==='NICU' && specimenType!=='CSF' && Math.random()<0.5) flags.push('Pediatric micro-volume');
  if (state.mode==='drill' && state.drill==='rejection' && Math.random()<0.6) flags.push(pick(['Leaking','ID mismatch','Insufficient volume','Blue not full']));

  const csfTubes = specimenType==='CSF'? rnd(1,4): 0;

  return { patient, location:loc, specimenType, container, priority, collectedAt, accessions, flags, csfTubes };
}

function seedQueue(n=6){
  state.queue = []; for (let i=0;i<n;i++) state.queue.push(genCase($('#biasSTAT').checked));
  state.activeIndex=null; renderQueue(); clearWorkspace();
}

function renderQueue(){
  const box = $('#queueList'); box.innerHTML='';
  state.queue.forEach((c,idx)=>{
    const card = document.createElement('div'); card.className='caseCard';
    const priCls = c.priority==='STAT'?'stat':(c.priority==='ASAP'?'asap':'routine');
    const err = c.flags.length? '<span class="badge err">Flags</span>' : '';
    card.innerHTML = `
      <div class="top">
        <div><b>${c.patient.name}</b> • MRN ${c.patient.mrn}</div>
        <div><span class="badge ${priCls}">${c.priority}</span> ${err}</div>
      </div>
      <div>${c.specimenType} • ${(state.containers[c.container]?.name||c.container)}</div>
      <div>Collected: ${new Date(c.collectedAt).toLocaleString()} • From: ${c.location}</div>
    `;
    card.addEventListener('click', ()=>{ state.activeIndex=idx; openCase(); });
    box.appendChild(card);
  });
}

function clearWorkspace(){
  $('#specHeader').innerHTML=''; $('#flagsBox').innerHTML=''; $('#stabilityBox').innerHTML='';
  $('#containerInfo').innerHTML=''; $('#routingInfo').innerHTML=''; $('#fluidInfo').innerHTML='';
  $('#ordersList').innerHTML=''; $('#consolidatePanel').innerHTML=''; $('#principlesBox').innerHTML='';
  $('#quizBox').innerHTML=''; $('#feedback').textContent=''; $('#userNotes').value=''; $('#policyStatus').textContent='';
  $('#timer').textContent='00:00'; if (state.timerInt) clearInterval(state.timerInt);
}

function openCase(){
  const c = state.queue[state.activeIndex]; if (!c) return;
  switchTab('receive'); state.startTime = now();
  if (state.timerInt) clearInterval(state.timerInt);
  state.timerInt = setInterval(()=>{ const elapsed=(now()-state.startTime)/1000; $('#timer').textContent=fmtTime(elapsed); },250);

  $('#specHeader').innerHTML = `
    <div><b>${c.patient.name}</b> (DOB ${c.patient.dob})</div>
    <div><b>MRN:</b> ${c.patient.mrn}</div>
    <div><b>Type:</b> ${c.specimenType} • <b>Container:</b> ${(state.containers[c.container]?.name||c.container)}</div>
    <div><b>Priority:</b> ${c.priority} • <b>From:</b> ${c.location}</div>
    <div><b>Collected:</b> ${new Date(c.collectedAt).toLocaleString()}</div>
  `;
  const ageH = Math.round((Date.now()-c.collectedAt)/3600000);
  $('#flagsBox').innerHTML = c.flags.length? c.flags.map(f=>`<div>⚠️ ${f}</div>`).join('') : '<div>No flags.</div>';
  $('#stabilityBox').innerHTML = `
    <div>Specimen age: ~${ageH}h</div>
    <div>CSF: ${state.policy.csf.tubeConvention}. Plate ${state.policy.csf.plateTube} for Micro when present.</div>
  `;
  $('#containerInfo').innerHTML = `
    <div><b>${state.containers[c.container]?.name||c.container}</b></div>
    <div>${state.containers[c.container]?.handling||''}</div>`;
  $('#routingInfo').innerHTML = `
    <div><b>Route:</b> ${routeSummary(c)}</div>
    <div class="small">Merge: ${state.policy.consolidate.merge.join(', ')} • Keep separate: ${state.policy.consolidate.keep.join(', ')}</div>`;
  $('#fluidInfo').innerHTML = (c.specimenType==='CSF')? `<div>Tubes received: ${c.csfTubes||'n/a'}.</div>`:'<div>—</div>';

  renderOrders(c);
  $('#consolidatePanel').innerHTML = `
    <div>Select primary accession:</div>
    <label><select id="primaryAcc">${c.accessions.map(a=>`<option>${a.accId}</option>`).join('')}</select></label>
    <div class="small">Compatible departments move per policy; kept separate: ${state.policy.consolidate.keep.join(', ')}.</div>
  `;
  renderPrinciples(c); renderQuiz(c); $('#feedback').textContent='';
}

function routeSummary(c){
  const depts = new Set(); c.accessions.forEach(a=>a.orders.forEach(o=>depts.add(o.dept)));
  const keep=[], merge=[]; depts.forEach(d=> state.policy.consolidate.keep.includes(d)? keep.push(d): merge.push(d));
  return `Merge: ${merge.join(', ')||'—'} • Keep separate: ${keep.join(', ')||'—'}`;
}

function renderOrders(c){
  $('#ordersList').innerHTML = c.accessions.map(a=>{
    const items = a.orders.map(o=>`${o.dept}: <b>${o.code}</b>`).join('<br>');
    return `<div class="card inner"><b>${a.accId}</b><br>${items || '<i>No orders</i>'}</div>`;
  }).join('');
}

function renderPrinciples(c){
  const all = c.accessions.flatMap(a=>a.orders);
  const details = all.map(o=>{
    const t = state.tests.find(tt=>tt.code===o.code);
    if (!t) return `<div><b>${o.code}</b>: (no data)</div>`;
    return `<div><b>${o.code}</b> • <span class="small">${t.dept}</span><br>${t.principle}<br><span class="small">${t.notes||''}</span></div>`;
  }).join('<hr>');
  $('#principlesBox').innerHTML = details || '<div>Open a case to see test principles.</div>';
}

function renderQuiz(c){
  if (!$('#teachMode').checked){ $('#quizBox').innerHTML = '<div>Teach mode is off.</div>'; return; }
  const orders = c.accessions.flatMap(a=>a.orders); if (!orders.length){ $('#quizBox').innerHTML='<div>No orders to quiz.</div>'; return; }
  const od = pick(orders); const t = state.tests.find(tt=>tt.code===od.code);
  if (!t || !t.why){ $('#quizBox').innerHTML='<div>No quiz for this order.</div>'; return; }
  $('#quizBox').innerHTML = `
    <div><b>${od.code}</b> — ${t.why.prompt}</div>
    <form id="quizForm">${t.why.choices.map((ch,i)=>`
      <label class="opt"><input type="checkbox" name="q" value="${i}"> ${ch.text}</label>
    `).join('')}
    <div class="actions"><button type="submit">Check</button></div>
    <div id="quizFeedback" class="small"></div>
    </form>`;
  $('#quizForm').addEventListener('submit',(e)=>{
    e.preventDefault();
    const picks = $$('input[name="q"]:checked').map(x=>parseInt(x.value,10));
    const correctIdx = t.why.choices.map((ch,i)=> ch.correct?i:null).filter(x=>x!==null);
    const correct = new Set(correctIdx); const chosen = new Set(picks);
    const allRight = correctIdx.length===picks.length && picks.every(p=>correct.has(p));
    if (allRight){ addPoints(5); $('#quizFeedback').textContent='✅ Correct (+5 pts)'; }
    else { $('#quizFeedback').textContent='❌ Not quite. Correct shown.'; }
    $$('#quizForm .opt').forEach((lab,i)=>{
      if (correct.has(i)) lab.style.borderColor='#238636';
      if (chosen.has(i) && !correct.has(i)) lab.style.borderColor='#f85149';
    });
  });
}

// Actions
function verifyAction(){
  const c = getCase(); if (!c) return;
  if (c.flags.includes('ID mismatch')){ toast('Verification failed: ID mismatch'); addSkill('verify',false); penalty(5); }
  else { toast('Identifiers verified ✅'); addSkill('verify',true); addPoints(2); }
}
function receiveAction(){
  const c = getCase(); if (!c) return;
  // Check policy reject rules
  if (c.flags.includes('ID mismatch')){ toast('Do not receive: ID mismatch → Reject.'); addSkill('routing',false); penalty(10); finishCase(false); return; }
  if (c.flags.includes('Leaking')){ toast('Leaking specimen → Reject & recollect.'); addSkill('routing',false); penalty(8); finishCase(false); return; }
  if (c.container==='BLU' && c.flags.includes('Blue not full')){ toast('Underfilled blue top → reject.'); addSkill('routing',false); penalty(6); finishCase(false); return; }
  addSkill('routing',true); addPoints(3); toast('Received. Proceed to consolidation / add‑ons.');
}
function rejectAction(){
  const c = getCase(); if (!c) return;
  const legit = ['ID mismatch','Leaking','Insufficient volume','Blue not full'];
  const ok = c.flags.some(f=>legit.includes(f));
  if (ok){ addPoints(3); addSkill('reject',true); toast('Rejected with documentation ✅'); finishCase(true); }
  else { addSkill('reject',false); toast('Unnecessary rejection.'); penalty(6); finishCase(false); }
}
function consolidateAction(){
  const c = getCase(); if (!c) return;
  const primary = $('#primaryAcc').value; const pObj = c.accessions.find(a=>a.accId===primary);
  if (!pObj){ toast('Primary accession not found'); return; }
  let moved=0, blocked=0;
  for (const a of c.accessions){
    if (a.accId===primary) continue;
    const remain=[];
    for (const o of a.orders){
      if (state.policy.consolidate.merge.includes(o.dept)){ pObj.orders.push(o); moved++; }
      else { remain.push(o); blocked++; }
    }
    a.orders=remain;
  }
  renderOrders(c);
  if (moved){ addPoints(4); addSkill('consolidate',true); toast(`Consolidated ${moved}. ${blocked?blocked+' kept separate.':''}`); finishCase(true); }
  else { addSkill('consolidate',false); penalty(2); toast('No compatible orders to consolidate.'); finishCase(false); }
}
function addonAction(){
  const c = getCase(); if (!c) return;
  const ageH = (Date.now()-c.collectedAt)/3600000;
  const windowH = state.policy.addOnWindowsHours.CHEM ?? 8;
  if (['PST','SST'].includes(c.container) && ageH<=windowH){ addPoints(3); addSkill('addon',true); toast('Add‑on accepted (within window).'); finishCase(true); }
  else { penalty(3); addSkill('addon',false); toast('Add‑on rejected (outside window or incompatible).'); finishCase(false); }
}

function getCase(){ const c = state.queue[state.activeIndex]; if (!c) toast('No case open'); return c; }

function finishCase(correct){
  const c = getCase(); if (!c) return;
  const elapsed = (now()-state.startTime)/1000;
  const tgt = state.policy.timeTargetsSec[c.priority] ?? 120;
  if (elapsed<=tgt){ addPoints(3); } else { penalty(1); }
  state.stats.done += 1; state.stats.times.push(elapsed); if (correct) state.stats.correct += 1;
  checkBadges(); saveStats();
  state.queue.splice(state.activeIndex,1); state.activeIndex=null; renderQueue(); clearWorkspace(); renderScore(); renderSkills();
}

function addSkill(name, ok){ if (!state.stats.skills[name]) state.stats.skills[name]={ok:0,err:0}; ok? state.stats.skills[name].ok++ : state.stats.skills[name].err++; renderSkills(); saveStats(); }

function addPoints(p){ state.stats.points += p; renderScore(); saveStats(); }
function penalty(p){ state.stats.points = Math.max(0, state.stats.points-p); renderScore(); saveStats(); }
function toast(msg){ $('#feedback').textContent = msg; setTimeout(()=>{$('#feedback').textContent='';}, 4000); }

function renderScore(){
  $('#points').textContent = state.stats.points;
  $('#sessionPoints').textContent = state.stats.points;
  $('#casesDone').textContent = state.stats.done;
  const acc = state.stats.done ? Math.round(100*(state.stats.correct/state.stats.done)) : 100;
  $('#accuracy').textContent = acc+'%';
  const avg = state.stats.times.length ? (state.stats.times.reduce((a,b)=>a+b,0)/state.stats.times.length) : null;
  $('#avgTime').textContent = avg ? (avg.toFixed(1)+'s') : '–';
  const level = 1 + Math.floor(state.stats.points/50); $('#level').textContent = level;
  $('#badges').textContent = (state.stats.badges.join(', ') || '—');
}
function renderSkills(){
  const s = state.stats.skills;
  const row = (k)=>{
    const ok = s[k]?.ok||0, er = s[k]?.err||0; const tot=ok+er; const pct = tot? Math.round(100*ok/tot): 100;
    return `<div><b>${k}</b>: ${ok}/${tot} correct (${pct}%)</div>`;
  };
  $('#skillsBox').innerHTML = ['verify','reject','consolidate','addon','routing'].map(row).join('');
}
function checkBadges(){
  const acc = state.stats.done ? (state.stats.correct/state.stats.done) : 1;
  if (acc>=0.9 && !state.stats.badges.includes('QA Hawk')) state.stats.badges.push('QA Hawk');
  if (state.stats.times.slice(-3).every(t=>t<60) && !state.stats.badges.includes('Speedy STAT')) state.stats.badges.push('Speedy STAT');
  if (state.stats.done>=10 && !state.stats.badges.includes('Ten Case Streak')) state.stats.badges.push('Ten Case Streak');
}

function switchTab(tab){ $$('.tab').forEach(b=>b.classList.toggle('active', b.dataset.tab===tab)); $$('.tabpage').forEach(p=>p.classList.toggle('active', p.id==='tab-'+tab)); }
function bindUI(){
  $$('.tab').forEach(b=> b.addEventListener('click', ()=> switchTab(b.dataset.tab)));
  $('#newCases').addEventListener('click', ()=> seedQueue());
  $('#helpBtn').addEventListener('click', ()=>{ const cs=$('#cheatsheet'); cs.style.display='block'; });
  $('#resetBtn').addEventListener('click', ()=>{
    if (confirm('Reset saved stats & badges?')){ localStorage.removeItem('labtrainer_stats_v2'); state.stats={ points:0, done:0, correct:0, times:[], badges:[], skills:{ verify:{ok:0,err:0}, reject:{ok:0,err:0}, consolidate:{ok:0,err:0}, addon:{ok:0,err:0}, routing:{ok:0,err:0} } }; renderScore(); renderSkills(); }
  });
  $('#exportStats').addEventListener('click', ()=>{
    const blob = new Blob([JSON.stringify(state.stats,null,2)], {type:'application/json'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='lab_trainer_stats.json'; a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 500);
  });
  $('#teachMode').addEventListener('change', ()=>{ state.teachMode=$('#teachMode').checked; const c=getCase(); if (c) renderQuiz(c); });
  $('#mode').addEventListener('change', ()=>{ state.mode=$('#mode').value; $('#drillWrap').style.display = state.mode==='drill'?'inline-block':'none'; seedQueue(); });
  $('#drillKind').addEventListener('change', ()=>{ state.drill=$('#drillKind').value; seedQueue(); });

  // Actions
  $('#btnVerify').addEventListener('click', verifyAction);
  $('#btnReceive').addEventListener('click', receiveAction);
  $('#btnReject').addEventListener('click', rejectAction);
  $('#btnConsolidate').addEventListener('click', consolidateAction);
  $('#btnAddOn').addEventListener('click', addonAction);

  // Policy importer
  $('#downloadTemplate').addEventListener('click', (e)=>{
    e.preventDefault();
    fetch('policy_template.json').then(r=>r.blob()).then(b=>{
      const url=URL.createObjectURL(b); const a=document.createElement('a'); a.href=url; a.download='policy_template.json'; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),500);
    });
  });
  $('#loadPolicyBtn').addEventListener('click', ()=> $('#policyFile').click());
  $('#policyFile').addEventListener('change', (e)=>{
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = ()=>{
      try{
        const obj = JSON.parse(reader.result);
        state.policy = deepMerge(DEFAULT_POLICY, obj);
        savePolicy(); renderPolicy(); $('#policyStatus').textContent = 'Policy loaded and applied (stored locally).';
      }catch(err){
        $('#policyStatus').textContent = 'Invalid JSON.';
      }
    };
    reader.readAsText(file);
  });
  $('#clearPolicy').addEventListener('click', ()=>{
    localStorage.removeItem('labtrainer_policy'); state.policy = structuredClone(DEFAULT_POLICY);
    renderPolicy(); $('#policyStatus').textContent = 'Policy cleared. Using defaults.';
  });

  // Keyboard
  document.addEventListener('keydown', (e)=>{
    const k = e.key.toLowerCase();
    if (k==='h') $('#helpBtn').click();
    if (k==='n') $('#newCases').click();
    if (k==='v') verifyAction();
    if (k==='r') receiveAction();
    if (k==='j') rejectAction();
    if (k==='c') consolidateAction();
    if (k==='a') addonAction();
  });
}

function renderPolicy(){
  $('#policyView').textContent = JSON.stringify(state.policy, null, 2);
}

window.addEventListener('load', async ()=>{
  $('#year').textContent = new Date().getFullYear();
  loadStats(); loadPolicy();
  await loadData(); seedQueue(); bindUI();
});

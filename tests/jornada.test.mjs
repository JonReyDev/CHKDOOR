import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateJourneys,weeklyLimit,doubleLimit,weekStart,scheduleFor} from '../src/lib/jornada.ts';
const zone='America/Mexico_City';
const punch=(id,type,timestamp,extra={})=>({id,employee_id:'e',type,timestamp,...extra});
const calc=(p,s=[],a=[])=>calculateJourneys(p,s,a,zone);
const day=(date,start,end,extra=[])=>[punch(`${date}-in`,'in',`${date}T${start}:00-06:00`),...extra,punch(`${date}-out`,'out',`${date}T${end}:00-06:00`)];
const sum=(rows,key)=>rows.reduce((a,r)=>a+(r[key]??0),0);
test('gradual weekly and double limits and Monday anchor',()=>{assert.deepEqual([2026,2027,2028,2029,2030].map(weeklyLimit),[48,46,44,42,40]);assert.deepEqual([2026,2027,2028,2029,2030].map(doubleLimit),[9,9,10,11,12]);assert.equal(weekStart('2026-10-25'),'2026-10-19');});
test('planned lunch is never automatically deducted',()=>{const s={name:'A',weekday:1,starts_at:'08:00',ends_at:'17:00',grace_minutes:10,lunch_minutes:60,lunch_paid:false,active:true};const [r]=calc(day('2026-10-19','08:00','17:00'),[s]);assert.equal(r.worked,9);assert.equal(r.overtime,1);});
test('only explicitly unpaid real breaks are deducted',()=>{const pause=[punch('pause','break_start','2026-10-19T12:00:00-06:00',{break_paid:false}),punch('resume','break_end','2026-10-19T13:00:00-06:00')];const [r]=calc(day('2026-10-19','08:00','17:00',pause));assert.equal(r.worked,8);assert.equal(r.breakHours,1);pause[0].break_paid=true;assert.equal(calc(day('2026-10-19','08:00','17:00',pause))[0].worked,9);});
test('meal time pauses work counting until the employee returns',()=>{const pause=[punch('meal','break_start','2026-10-19T12:00:00-06:00',{break_paid:false}),punch('return','break_end','2026-10-19T13:00:00-06:00')];const [r]=calc(day('2026-10-19','08:00','17:00',pause));assert.equal(r.worked,8);assert.equal(r.breakHours,1);});
test('unclosed or duplicated breaks block totals',()=>{assert.equal(calc(day('2026-10-19','08:00','17:00',[punch('p','break_start','2026-10-19T12:00:00-06:00')]))[0].worked,null);assert.equal(calc([punch('a','in','2026-10-19T08:00:00-06:00')])[0].worked,null);});
test('night >= 3.5h uses 7h, mixed uses 7.5h, day 8h',()=>{let r=calc([punch('a','in','2026-10-19T22:00:00-06:00'),punch('b','out','2026-10-20T06:00:00-06:00')])[0];assert.equal(r.kind,'nocturna');assert.equal(r.overtime,1);r=calc(day('2026-10-19','14:00','22:00'))[0];assert.equal(r.kind,'mixta');assert.equal(r.overtime,.5);assert.equal(calc(day('2026-10-19','08:00','16:00'))[0].kind,'diurna');});
test('weekly cap allocates ordinary hours without double counting daily overtime',()=>{const p=[];for(let d=19;d<=24;d++)p.push(...day(`2026-10-${d}`,'08:00','16:00'));assert.equal(sum(calc(p),'overtime'),0);const p30=[];for(let d=14;d<=19;d++)p30.push(...day(`2030-10-${d}`,'08:00','16:00'));assert.equal(sum(calc(p30),'ordinary'),40);assert.equal(sum(calc(p30),'overtime'),8);});
test('double/triple apply to computed weekly overtime, not just approved time',()=>{const p=[];for(let d=19;d<=22;d++)p.push(...day(`2026-10-${d}`,'08:00','19:00'));const rows=calc(p);assert.equal(sum(rows,'overtime'),12);assert.equal(sum(rows,'double'),9);assert.equal(sum(rows,'triple'),3);});
test('demo entries never enter the calculation',()=>{assert.equal(calc(day('2026-10-19','08:00','18:00').map(p=>({...p,is_demo:true}))).length,0);assert.equal(calc(day('2026-10-19','08:00','18:00').map(p=>({...p,raw_message:'[SIMULACIÓN] test'}))).length,0);});
test('multiple turn candidates are never guessed; assignment selects one',()=>{const s=['A','B'].map(name=>({name,weekday:1,starts_at:'08:00',ends_at:'16:00',grace_minutes:10,lunch_minutes:0,active:true}));assert.equal(scheduleFor('e','2026-10-19',s,[]),undefined);assert.equal(scheduleFor('e','2026-10-19',s,[{employee_id:'e',schedule_name:'B',starts_on:'2026-10-01',ends_on:null}]).name,'B');});
test('historical schedule version is selected by effective date',()=>{const base={name:'A',weekday:1,starts_at:'08:00',ends_at:'16:00',grace_minutes:10,lunch_minutes:0,active:true};const rows=[{...base,effective_from:'2026-10-01'},{...base,starts_at:'09:00',effective_from:'2026-11-01'}];assert.equal(scheduleFor('e','2026-10-19',rows,[]).starts_at,'08:00');});
test('timezone matters and midnight shifts stay on their starting work date',()=>{const p=[punch('a','in','2026-10-20T05:30:00Z'),punch('b','out','2026-10-20T13:30:00Z')];assert.equal(calc(p)[0].date,'2026-10-19');assert.equal(calculateJourneys(p,[],[],'America/Tijuana')[0].worked,8);});
test('split night shifts share the correct daily classification',()=>{const r=calc([...day('2026-10-19','00:00','02:00'),...day('2026-10-19','03:00','09:00')]);assert.equal(r[1].kind,'nocturna');assert.equal(sum(r,'ordinary'),7);assert.equal(sum(r,'overtime'),1);});
test('small overtime is retained without a 15-minute cutoff',()=>{assert.ok(calc(day('2026-10-19','08:00','16:05'))[0].overtime>0);});
test('Sunday overnight allocates actual time across the weekly boundary',()=>{
 const rows=calc([punch('a','in','2026-10-25T22:00:00-06:00'),punch('b','out','2026-10-26T06:00:00-06:00')]);
 assert.deepEqual(rows[0].segments,[{date:'2026-10-25',hours:2},{date:'2026-10-26',hours:6}]);assert.equal(rows[0].ordinary,7);assert.equal(rows[0].overtime,1);
});
test('latest snapshot wins when two versions share an effective timestamp',()=>{
 const base={name:'A',weekday:1,starts_at:'08:00',ends_at:'16:00',grace_minutes:10,lunch_minutes:0,active:true,effective_from:'2026-10-01',captured_at:'2026-10-01T00:00:00Z'};
 assert.equal(scheduleFor('e','2026-10-19',[base,{...base,starts_at:'09:00'}],[]).starts_at,'09:00');
});
test('open shift can still be counted as a late arrival',()=>{
 const s={name:'A',weekday:1,starts_at:'08:00',ends_at:'16:00',grace_minutes:10,lunch_minutes:0,active:true};
 const [r]=calc([punch('a','in','2026-10-19T08:11:00-06:00')],[s]);assert.equal(r.late,true);assert.equal(r.worked,null);
});

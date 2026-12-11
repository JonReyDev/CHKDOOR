import test from 'node:test';
import assert from 'node:assert/strict';
import {currentPresence,pendingLateCount} from '../src/lib/dashboard-presence.ts';
import {allRows} from '../src/lib/query.ts';
import {isValidMexicanPhone, normalizePhoneNumber} from '../src/lib/utils.ts';
const journey=(employeeId,checkIn,checkOut='')=>({employeeId,checkIn,checkOut});
test('US country code is not rewritten into a Mexican employee phone key',()=>{
 assert.equal(normalizePhoneNumber('+1 415 234 5678'),'14152345678');
 assert.equal(isValidMexicanPhone('+1 415 234 5678'),false);
 assert.equal(normalizePhoneNumber('5215512345678'),'525512345678');
});
test('night shift remains present after local midnight, but not after checkout',()=>{
 const open=journey('night','2026-11-14T04:00:00Z');const now=new Date('2026-11-14T07:00:00Z');
 assert.equal(currentPresence([open],now).length,1);
 assert.equal(currentPresence([{...open,checkOut:'2026-11-14T06:30:00Z'}],now).length,0);
});
test('old orphan entry never overrides a newer completed shift or a future entry',()=>{
 const now=new Date('2026-11-14T07:00:00Z');
 assert.equal(currentPresence([journey('a','2026-11-14T01:00:00Z'),journey('a','2026-11-14T02:00:00Z','2026-11-14T03:00:00Z')],now).length,0);
 assert.equal(currentPresence([journey('old','2026-11-12T01:00:00Z'),journey('future','2026-11-15T01:00:00Z')],now).length,0);
});
test('accepted tardiness is excluded from pending dashboard review count',()=>{
 const entries=[{employeeId:'accepted',late:true},{employeeId:'pending',late:true},{employeeId:'accepted',late:true},{employeeId:'on-time',late:false}];
 assert.equal(pendingLateCount(entries,new Set(['accepted'])),1);
});
test('allRows retrieves 1203 employees even when the API caps each response at 100',async()=>{
 const source=Array.from({length:1203},(_,id)=>({id,name:'Repeated name'}));const offsets=[];
 const result=await allRows(async(from,to)=>{offsets.push(from);return {data:source.slice(from,Math.min(to+1,from+100)),error:null};});
 assert.deepEqual(result,source);assert.equal(new Set(result.map(x=>x.id)).size,1203);assert.equal(offsets.at(-1),1203);
});
test('allRows rejects a partial export if any subsequent page fails',async()=>{
 await assert.rejects(allRows(async(from)=>from===0?{data:[{id:1}],error:null}:{data:null,error:{message:'page unavailable'}}),/page unavailable/);
});

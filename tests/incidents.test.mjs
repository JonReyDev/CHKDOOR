import test from 'node:test';
import assert from 'node:assert/strict';
import { detectIncidents } from '../src/lib/incidents.ts';
const zone = 'America/Mexico_City';
const employee = { id: 'e', active: true, hired_on: '2026-11-05' };
const schedule = { name: 'A', weekday: 4, active: true, starts_at: '08:00', ends_at: '16:00', grace_minutes: 10, lunch_minutes: 0, lunch_paid: true, effective_from: '2026-01-01' };
const punch = (id, type, time, extra={}) => ({ id, employee_id: 'e', type, timestamp: `2026-11-05T${time}:00-06:00`, ...extra });
const snapshot = (extra={}) => ({ revision: '0', now: '2026-11-05T18:00:00-06:00', time_zone: zone, employees: [employee], schedules: [schedule], assignments: [], entries: [], incidents: [], ...extra });

test('absence is detected only after tolerance and never before hire date', () => {
  assert.equal(detectIncidents(snapshot({ now: '2026-11-05T08:10:00-06:00' })).desired.length, 0);
  assert.deepEqual(detectIncidents(snapshot()).desired.map((i)=>i.incident_type), ['missing_check_in']);
  assert.equal(detectIncidents(snapshot({ employees: [{...employee,hired_on:'2026-11-06'}] })).desired.length, 0);
});
test('corrected punctual entry clears a late incident from the desired set', () => {
  const late = detectIncidents(snapshot({entries:[punch('in','in','08:11'),punch('out','out','16:00')]}));
  assert.deepEqual(late.desired.map((i)=>i.incident_type), ['late_arrival']);
  const corrected = detectIncidents(snapshot({entries:[punch('correction','in','08:00'),punch('out','out','16:00')]}));
  assert.equal(corrected.desired.length,0);
  assert.deepEqual(corrected.covered,[{employee_id:'e',incident_date:'2026-11-05'}]);
});
test('pauses do not close a shift; next shift departure cannot close the earlier one', () => {
  const entries=[punch('in','in','08:00'),punch('pause','break_start','12:00'),punch('resume','break_end','13:00')];
  assert.deepEqual(detectIncidents(snapshot({entries})).desired.map((i)=>i.incident_type),['missing_check_out']);
  entries.push({id:'tomorrow-in',employee_id:'e',type:'in',timestamp:'2026-11-06T08:00:00-06:00'},{id:'tomorrow-out',employee_id:'e',type:'out',timestamp:'2026-11-06T16:00:00-06:00'});
  assert.ok(detectIncidents(snapshot({entries, now:'2026-11-06T18:00:00-06:00'})).desired.some((i)=>i.incident_date==='2026-11-05'&&i.incident_type==='missing_check_out'));
});
test('overnight shift awaits its next-day deadline and closes with the real departure', () => {
  const night={...schedule,starts_at:'22:00',ends_at:'06:00'};
  const entries=[punch('in','in','22:00')];
  assert.equal(detectIncidents(snapshot({schedules:[night],entries,now:'2026-11-06T05:00:00-06:00'})).desired.length,0);
  assert.equal(detectIncidents(snapshot({schedules:[night],entries,now:'2026-11-06T07:00:00-06:00'})).desired[0].incident_type,'missing_check_out');
  entries.push({id:'out',employee_id:'e',type:'out',timestamp:'2026-11-06T06:00:00-06:00'});
  assert.equal(detectIncidents(snapshot({schedules:[night],entries,now:'2026-11-06T07:00:00-06:00'})).desired.length,0);
});
test('approved leave, inactive employees and demos never create false attendance', () => {
  assert.equal(detectIncidents(snapshot({incidents:[{employee_id:'e',incident_date:'2026-11-05',source:'manual',incident_type:'vacation',status:'excused'}]})).desired.length,0);
  assert.equal(detectIncidents(snapshot({employees:[{...employee,active:false}]})).desired.length,0);
  assert.equal(detectIncidents(snapshot({entries:[punch('demo','in','08:00',{is_demo:true})]})).desired[0].incident_type,'missing_check_in');
});
test('ambiguous shifts require assignment and large inputs retain the last employee', () => {
  const b={...schedule,name:'B',starts_at:'09:00'};
  assert.equal(detectIncidents(snapshot({schedules:[schedule,b]})).desired.length,0);
  assert.equal(detectIncidents(snapshot({schedules:[schedule,b],assignments:[{employee_id:'e',schedule_name:'B',starts_on:'2026-01-01'}]})).desired[0].scheduled_at,'2026-11-05T15:00:00.000Z');
  const employees=Array.from({length:1100},(_,i)=>({...employee,id:`e${i}`}));
  const result=detectIncidents(snapshot({employees}));
  assert.equal(result.desired.length,1100);
  assert.equal(result.desired.at(-1).employee_id,'e1099');
});

test('WhatsApp vacation requests excuse attendance only after approval', () => {
 const leave={employee_id:'e',incident_date:'2026-11-05',source:'whatsapp',incident_type:'vacation'};
 assert.equal(detectIncidents(snapshot({incidents:[{...leave,status:'open'}]})).desired[0].incident_type,'missing_check_in');
 assert.equal(detectIncidents(snapshot({incidents:[{...leave,status:'excused'}]})).desired.length,0);
 assert.equal(detectIncidents(snapshot({incidents:[{...leave,status:'resolved'}]})).desired[0].incident_type,'missing_check_in');
});

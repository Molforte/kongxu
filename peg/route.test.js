const {test} = require('node:test');
const assert = require('node:assert/strict');
require('./route.js');
const make = (pins,nets,manual=[]) => ({w:5,h:5,parts:[{id:'U',x:0,y:0,pins,nets}],manual});
const line = (points,jump=false,net='A') => ({net,points,jump});
test('compresses straight traces and preserves input', () => {
  const b = make([[0,0],[4,0]],['A','A']);
  const before = structuredClone(b);
  assert.deepEqual(routeBoard(b),[line([[0,0],[4,0]])]);
  assert.deepEqual(b,before);
});
test('avoids unassigned pins without jumping', () => {
  const [r] = routeBoard(make([[0,0],[4,0],[2,0]],['A','A','']));
  assert.equal(r.jump,false);
  assert.ok(r.points.some(([,y]) => y > 0));
});
test('opposite board edges force exactly one insulated crossing', () => {
  const b = make([[0,2],[4,2],[2,0],[2,4]],['A','A','B','B']);
  assert.equal(routeBoard(b).filter(r=>r.jump).length,1);
});
test('manual bare wire blocks; insulation only reserves endpoints', () => {
  for (const jump of [false,true]) {
    const b = make([[0,2],[4,2]],['A','A'],[line([[2,0],[2,4]],jump,'B')]);
    assert.deepEqual(routeBoard(b),[line([[0,2],[4,2]],!jump)]);
  }
});
test('manual intersections and intermediate pins become one island', () => {
  const b = make([[0,2],[2,2],[2,4],[4,2]],Array(4).fill('A'),
    [line([[0,2],[4,2]]),line([[2,0],[2,4]])]);
  assert.deepEqual(routeBoard(b),[]);
  b.manual[0].jump = true;
  assert.equal(routeBoard(b).length,1);
});
test('rejects shorts and invalid coordinates', () => {
  assert.throws(()=>routeBoard(make([[1,1]],[''],[line([[0,1],[3,1]])])),/冲突/);
  assert.throws(()=>routeBoard(make([[5,0]],['A'])),/越界/);
});

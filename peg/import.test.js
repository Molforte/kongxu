const test = require('node:test');
const assert = require('node:assert/strict');
require('./import.js');
const parse = globalThis.parseEDA;
const component = () => ({props:{Designator:'R1',Value:'10K',FootprintName:'RES-TH_L6.3-D2.5-P10.16'},pinInfoMap:{2:{number:'2',net:''},1:{number:'1',net:'$1N2'}}});
const enet = (...parts) => JSON.stringify({version:'2.0.0',components:{...parts}});
const bom = s => parse('Designator,Footprint\n'+s,'test.csv');
test('专业版网表按物理脚号映射，跳过非 PCB 器件',()=>{
  const x = parse(enet(component(),{props:{'Convert to PCB':'no'}}),'test.enet');
  assert.deepEqual(x,[{id:'R1',label:'10K',pins:[[0,0],[4,0]],nets:['$1N2','']}]);
});
test('拒绝缺失、冲突、歧义',()=>{
  for (const change of [p=>delete p.pinInfoMap[1],p=>p.pinInfoMap[1].number='2',p=>delete p.pinInfoMap[2].net,p=>p.pinInfoMap=null]) {
    const p=component(); change(p); assert.throws(()=>parse(enet(p)),/R1/);
  }
  assert.throws(()=>parse(enet(component(),component())),/重复/);
  assert.throws(()=>parse('{bad'),/解析/);
  assert.throws(()=>parse('{}'),/2.0.0/);
});
test('中文 CSV、BOM 字节标记、合并位号、转义引号与换行',()=>{
  const x=parse('\ufeff位号,值,封装\r\n"R1, R2","10""K,\n1%",AXIAL-P7.62\r\n');
  assert.deepEqual(x.map(p=>p.id),['R1','R2']);
  assert.equal(x[0].label,'10"K,\n1%'); assert.deepEqual(x[1].nets,['','']);
});
test('DIP 顶视逆时针、排针及自定义坐标',()=>{
  const [u,j,k]=bom('U1,DIP-40\nJ1,HDR-TH_1x03_P2.54\nK1,"PINS:0,0;2,3;1,0"');
  assert.deepEqual([0,19,20,39].map(i=>u.pins[i]),[[0,0],[0,19],[6,19],[6,0]]);
  assert.deepEqual(j.pins,[[0,0],[1,0],[2,0]]);assert.deepEqual(k.pins,[[0,0],[2,3],[1,0]]);
  assert.deepEqual(bom('U2,DIP-28_LS7.62')[0].pins[27],[3,0]);
});
test('不以位号猜封装，不取整错位，不静默丢行',()=>{
  for(const line of ['R1,R0603','C1,CAP-TH_P5','U1,DIP28','J1,HDR-TH_1x02_P2.00','K1,"PINS:0,0;0,0"','U1,DIP-8\nu1,DIP-8','R1,R2,R-P7.62','"R1,R-P7.62','R1-R3,R-P7.62']) assert.throws(()=>bom(line));
});

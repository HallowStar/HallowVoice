const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../Web/planner.js'),'utf8');
const {plan,joinWav} = new Function('local','languageOdds',source+'\nreturn {plan,joinWav}')(
    {names:['Ava','Rani']}, {}
);
const lines = plan('[Ava] Selamat pagi. [pause 0.5] I hope you enjoy it!\n[Rani] [en] Welcome back.', 'ava','auto',1.2);
assert.deepEqual(lines.map(p=>p.language),['id','en','en']);
assert.deepEqual(lines.map(p=>p.speaker),['ava','ava','rani']);
assert.equal(lines[1].gap,0.5);
assert.equal(plan('Hello [pause 200ms]','ava')[0].after,0.2);
assert.equal(plan('Dr. Khan paid 3.50 today.','ava').length,1);
assert.throws(()=>plan('[unknown] Hi','ava'),/Unknown voice/);
assert.throws(()=>plan('[pause 100] Hi','ava'),/seconds/);
assert.throws(()=>plan('a'.repeat(50001),'ava'),/50,000/);
const parts = plan('word '.repeat(10000),'ava','en');
assert(parts.every(p=>p.text.length<=152));
assert.equal(parts.map(p=>p.text).join(' ').split(' ').length,10000);
async function testWav(){
    const clip = {audio:new Int16Array(24000),lead:0,tail:0,gap:0};
    const binary = await joinWav([clip,{...clip,gap:0.5}]).arrayBuffer();
    const view = new DataView(binary);
    assert.equal(view.getUint32(40,true),120000);
    assert.equal(view.getUint32(4,true),binary.byteLength-8);
    assert(Buffer.from(binary).includes('AI-generated speech'));
    console.log('Planner and WAV tests passed');
}
testWav().catch(e=>{console.error(e);process.exitCode=1});

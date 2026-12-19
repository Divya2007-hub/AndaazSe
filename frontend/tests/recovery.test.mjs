import {test} from 'node:test'
import assert from 'node:assert/strict'
import {AmazonSpeech} from '../src/services/transcribe.ts'

function harness(registration=Promise.resolve()){
 const sockets=[],errors=[],finals=[],packets=[]
 let port
 globalThis.window=globalThis
 globalThis.location={protocol:"https:",host:"localhost"}
 globalThis.MediaStream=class {}
 globalThis.AudioWorkletNode=class {constructor(){this.port=port={}} connect(){}}
 globalThis.WebSocket=class {
 static OPEN=1
 readyState=0
 constructor(){sockets.push(this)}
 open(){this.readyState=1;this.onopen()}
 send(data){if(typeof data!=="string")packets.push(data)}
 close(){this.readyState=3}
 emit(data){this.onmessage({data:JSON.stringify(data)})}
 }
 const ctx={resume:async()=>{},close:async()=>{},createMediaStreamSource:()=>({connect(){}})}
 const engine=new AmazonSpeech('/audio',{},()=>{},registration,ctx)
 engine.start('en-IN',()=>{},(s,m)=>finals.push([s,m.start_seconds]),e=>errors.push(e))
 return {engine,sockets,errors,finals,packets,send:data=>port.onmessage({data})}
}
const tick=()=>new Promise(r=>setImmediate(r))
test('slow registration, duplicate finals, disconnect and graceful pause',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 let ready
 const h=harness(new Promise(r=>ready=r))
 try{
 await tick()
 for(let i=0;i<20;i++)h.send(i)
 assert.deepEqual(h.errors,[])
 ready();await tick()
 const a=h.sockets[0];a.open()
 const m={type:'final',id:'one',text:'rice',start_seconds:0}
 a.emit(m);a.emit(m)
 a.onclose({code:1006});h.send(20)
 t.mock.timers.tick(600)
 const b=h.sockets[1];b.open()
 b.emit(m);a.emit({...m,id:'stale'});b.emit({...m,id:'two'})
 assert.deepEqual(h.packets,Array.from({length:21},(_,i)=>i))
 assert.equal(h.finals.length,2)
 assert.ok(h.finals[1][1]>1)
 const done=h.engine.stop()
 b.emit({type:'ended'});await done
 assert.deepEqual(h.errors,[])
 }finally{await h.engine.stop(true)}
})
test('three reconnects maximum, never retry a budget or AWS access denial',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 for(const reason of ['RecordingLimit','SessionLimit','AccessDeniedException','network']){
 const h=harness();await tick()
 if(reason==='network')for(let i=0;i<4;i++){
 h.sockets[i].onclose({code:1006});t.mock.timers.tick(5000)
 }else h.sockets[0].emit({type:'error',code:reason})
 assert.deepEqual(h.errors,[reason])
 assert.equal(h.sockets.length,reason==='network'?4:1)
 await h.engine.stop(true)
 }
})
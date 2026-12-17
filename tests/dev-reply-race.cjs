const fs = require('node:fs');
const path = require('node:path');
async function runReplyRaceTests(source) {
  const section = (a,b) => {
    const i=source.indexOf(a), j=source.indexOf(b,i);
    if(i<0||j<i) throw Error("Missing test boundaries: "+a);
    return source.slice(i,j);
  };
  const code=section("const compose = { mode: null, target: null };","function msgPath(")
    +section("function startReply(m) {","async function saveEdit(")
    +section("async function send(override) {","// Let supporting browsers size")
    +section("async function handlePictureFile(file) {","/* ---------- reply & edit ---------- */");
  const eq=(a,b,label)=>{if(a!==b)throw Error(label+": "+String(a)+" !== "+String(b));};
  const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
  const fixture=(view="room")=>{
    const input={value:"",focus(){}}, state={uid:"me",authUid:"auth",name:"Me",ready:true,view,openThread:view==="thread"?{uid:"peer",name:"Peer"}:null};
    const pushes=[],updates=[],notices=[],images=[];
    const dbfns={ref:(_,path)=>path,push(path,payload){const d=deferred();pushes.push({path,payload,...d});return d.promise;},update(path,payload){const d=deferred();updates.push({path,payload,...d});return d.promise;}};
    const env={state,dbfns,$:id=>id==="ycInput"?input:null,sessionStarted:true,db:{},ROOT:"chat",shortcodeToEmoji:x=>x,autoGrow(){},closeMentionPop(){},stopTyping(){},findMentions:()=>[],nameFor:x=>x,excerptOf:m=>m.text,paintComposeChip(){},say:m=>notices.push(m),previewText:x=>x,threadId:(a,b)=>a+"-"+b,msgsPath:x=>"messages/"+x,bumpThreadMeta(){},isGroupId:()=>false,touchGroup:async()=>{},markThreadRead(){},setUploading(on){state.sending=on;},prepareImage(){const d=deferred();images.push(d);return d.promise;},IMG_MAX_DIM:100,IMG_MAX_BYTES:100,GIF_MAX_BYTES:100,console:{error(){}},saveEdit:async()=>{}};
    const api=new Function(...Object.keys(env),code+"\nreturn {send,startReply,cancelCompose,handlePictureFile,compose};")(...Object.values(env));
    return {...api,input,state,pushes,updates,notices,images};
  };
  const a={key:"a",uid:"peer",name:"Peer",text:"A"},b={...a,key:"b",text:"B"};
  const tick=async()=>{await Promise.resolve();await Promise.resolve();};
  {
    const f=fixture();f.startReply(a);f.input.value="first";const one=f.send();
    eq(f.compose.mode,null,"reply clears before network");eq(f.pushes[0].payload.replyTo.key,"a","first reply target");
    f.input.value="next";const two=f.send();eq(f.pushes[1].payload.replyTo,undefined,"next message plain");
    f.startReply(b);f.input.value="new draft";f.pushes[1].resolve({key:"2"});f.pushes[0].resolve({key:"1"});await Promise.all([one,two]);
    eq(f.compose.target,b,"late completion keeps newer reply");eq(f.input.value,"new draft","late completion keeps newer draft");
  }
  {
    const f=fixture();f.startReply(a);f.input.value="retry";const p=f.send();f.pushes[0].reject(Error("offline"));await p;
    eq(f.compose.target,a,"failure restores original reply");eq(f.input.value,"retry","failure restores text");
    f.input.value="again";const q=f.send();f.startReply(b);f.input.value="new";f.pushes[1].reject(Error("offline"));await q;
    eq(f.compose.target,b,"late failure keeps new reply");eq(f.input.value,"new","late failure keeps new draft");
  }
  {
    const f=fixture("thread");f.startReply(a);f.input.value="dm";const p=f.send();f.pushes[0].resolve({key:"1"});await tick();
    eq(f.compose.mode,null,"reply clears during metadata write");f.startReply(b);f.input.value="new";
    f.updates[0].reject(Error("metadata"));await p;
    eq(f.compose.target,b,"metadata error keeps new reply");eq(f.input.value,"new","metadata error keeps new draft");eq(f.notices.at(-1),"Message sent, but thread preview couldn't update.","no false send failure");
  }
  {
    const f=fixture();f.startReply(a);const staging=f.handlePictureFile({});
    eq(f.compose.mode,"reply","staging a picture keeps the reply open");
    f.images[0].resolve({dataUrl:"image",gif:false});await staging;eq(f.pushes.length,0,"staged picture waits for send");
    f.input.value="look";const sent=f.send();eq(f.compose.mode,null,"sending the picture consumes the reply");
    eq(f.pushes[0].payload.image,"image","picture payload");eq(f.pushes[0].payload.caption,"look","caption rides along");eq(f.pushes[0].payload.replyTo.key,"a","picture keeps reply snapshot");
    f.input.value="next";const text=f.send();eq(f.pushes[1].payload.replyTo,undefined,"text after picture plain");eq(f.pushes[1].payload.image,undefined,"text after picture has no image");
    f.startReply(b);f.pushes[1].resolve({key:"2"});f.pushes[0].resolve({key:"1"});await Promise.all([sent,text]);eq(f.compose.target,b,"picture completion keeps newer reply");
  }
  {
    const f=fixture();f.startReply(a);const staging=f.handlePictureFile({});f.images[0].resolve({dataUrl:"img",gif:false});await staging;
    f.input.value="cap";const p=f.send();f.pushes[0].reject(Error("offline"));await p;
    eq(f.compose.target,a,"failed picture restores reply");eq(f.input.value,"cap","failed picture restores caption");
    f.input.value="";const again=f.send();eq(f.pushes[1].payload.image,"img","failed picture stays parked for a retry");f.pushes[1].resolve({key:"1"});await again;
  }
  {
    const f=fixture();const staging=f.handlePictureFile({});f.images[0].resolve({dataUrl:"img",gif:false});await staging;
    f.state.view="thread";f.state.openThread={uid:"peer",name:"Peer"};f.input.value="hi";const p=f.send();
    eq(f.pushes[0].payload.image,undefined,"parked picture never jumps conversations");eq(f.pushes[0].payload.text,"hi","text still sends after switching");f.pushes[0].resolve({key:"1"});void p;
  }
  {
    const f=fixture();f.startReply(a);const card=f.send("card");eq(f.pushes[0].payload.replyTo.key,"a","card owns reply");eq(f.compose.mode,null,"card consumes reply");
    f.cancelCompose();f.state.view="thread";f.state.openThread={uid:"other"};f.pushes[0].reject(Error("offline"));await card;eq(f.compose.mode,null,"failure cannot restore across conversation");
  }
  return 7;
}
runReplyRaceTests(fs.readFileSync(path.join(__dirname, '..', 'app-main-dev.js'), 'utf8')).then(n => console.log(n + ' reply race regression checks passed')).catch(error => { console.error(error); process.exitCode = 1; });

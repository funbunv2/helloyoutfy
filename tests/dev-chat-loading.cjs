const fs=require('node:fs');
const path=require('node:path');
async function runChatLoadingTests(source) {
  const section=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);if(i<0||j<i)throw Error("Missing section "+a);return source.slice(i,j);};
  const eq=(a,b,m)=>{if(a!==b)throw Error(m+": "+a+" != "+b);};
  const state={uid:"me",authUid:"auth",openThread:{uid:"peer"},groups:{}};
  const saved=[];
  const cacheCode=section("const CACHE_PREVIEW_ROWS","/* Written by whoever");
  const cache=new Function("state","cacheDb","CACHE_STORE",cacheCode+"\nreturn {cacheScope,previewMessages,cacheWrite};")(state,async()=>({transaction:()=>({objectStore:()=>({put:v=>saved.push(v),delete:k=>saved.push(k)})})}),"dm");
  const photo={key:"b",kind:"image",image:"data:image/jpeg;base64,"+"x".repeat(70000)};
  await cache.cacheWrite(cache.cacheScope("tid"),[{key:"a",text:"old"},photo]);
  eq(saved[0].msgs[1].image,photo.image,"large image retained");
  eq(cache.previewMessages(Array.from({length:60},(_,i)=>({key:String(i)}))).length,30,"bounded row cache");
  const heavy=Array.from({length:30},(_,i)=>({key:String(i),image:"x".repeat(1400000)}));
  eq(cache.previewMessages(heavy).length,2,"byte budget preserves newest contiguous suffix");
  eq(cache.previewMessages(heavy).at(-1).key,"29","newest preserved");
  const first=cache.cacheScope("tid");state.authUid="other";eq(first===cache.cacheScope("tid"),false,"account scope");state.authUid="auth";
  await cache.cacheWrite(first,[],()=>false);eq(saved.length,1,"stale write blocked");
  await cache.cacheWrite(first,[]);eq(saved[1],first,"empty conversation clears cache");

  const code=section("const THREAD_PAGE = 30;","function openThread(uid, name) {")
    +section("async function openThreadSynced(tid, uid) {","const cacheTimers =");
  const rows=(keys)=>keys.map(key=>({key,ts:Number(key),text:"message "+key}));
  const snapshot=messages=>({forEach(cb){messages.forEach(m=>cb({key:m.key,val:()=>m}));}});
  const watches=[],gets=[],painted=[],cached=[];
  let resolveDisk; const disk=new Promise(r=>resolveDisk=r);
  const box={dataset:{},innerHTML:"",inert:false,children:[],appendChild(e){this.children.push(e);},get scrollHeight(){return 100;},scrollTop:0};
  const dbfns={ref:(_,p)=>p,query:(...args)=>args,orderByKey:()=>"key",limitToLast:n=>["limit",n],startAt:k=>["start",k],endBefore:k=>["before",k],
    onValue(q,cb,fail){const item={q,cb,fail,active:true};watches.push(item);return ()=>item.active=false;},
    get(q){return new Promise(resolve=>gets.push({q,resolve}));}};
  const env={state,db:{},dbfns,msgsPath:x=>x,$:id=>id==="ycThreadScroll"?box:null,canSee:()=>true,renderMessages:(_,m)=>painted.push(m),markThreadRead(){},recountUnread(){},cacheThread:(id,m)=>cached.push(m),cacheScope:()=>first,cacheRead:()=>disk,CACHE_MAX_AGE:1e6,isGroupId:()=>false,Date,console:{debug(){},error(){}},document:{createElement:()=>({classList:{contains:()=>false,toggle(){}}})},schedule:(_,fn)=>fn()};
  // The real pagination marker needs DOM insertion; replace only that visual helper.
  const markerStart=code.indexOf("function paintThreadTop() {"),markerEnd=code.indexOf("// Each loaded older page",markerStart);
  const api=new Function(...Object.keys(env),code.slice(0,markerStart)+"function paintThreadTop() {}\n"+code.slice(markerEnd)+"\nlet lastThreadMsgs=null; return {openThreadSynced,loadOlderThread,mergeThreadPages,init(){threadPage={tid:'tid',uid:'peer',ranges:[],offs:[],older:[],live:[],deleted:new Map(),initialized:false,loading:false,hasMore:true,cursor:null};return threadPage;}};")(...Object.values(env));
  const tp=api.init();const opening=api.openThreadSynced("tid","peer");
  eq(watches.length,1,"network starts before disk");
  await api.loadOlderThread();eq(gets.length,0,"no early pagination");
  const initial=rows(Array.from({length:30},(_,i)=>String(100+i)));
  watches[0].cb(snapshot(initial));eq(tp.hasMore,true,"complete 30-row page has more");eq(watches.length,2,"fixed tail listener");
  resolveDisk({msgs:[{key:"stale"}],savedAt:Date.now()});await opening;
  eq(api.mergeThreadPages().length,30,"late cache cannot replace network");
  watches[1].cb(snapshot(initial.map(m=>m.key==="100"?{...m,text:"edited"}:m)));
  eq(api.mergeThreadPages()[0].text,"edited","loaded older tail edit visible");
  const page=api.loadOlderThread();const older=rows(["097","098","099"]);gets[0].resolve(snapshot(older));await page;
  eq(api.mergeThreadPages().length,33,"older page merged");eq(tp.hasMore,false,"short complete older page ends history");
  watches[2].cb(snapshot(older.filter(m=>m.key!=="098")));eq(api.mergeThreadPages().some(m=>m.key==="098"),false,"hard delete in older page removed");
  watches[1].cb(snapshot(initial.filter(m=>m.key!=="101")));eq(api.mergeThreadPages().some(m=>m.key==="101"),false,"hard delete in tail removed");
  state.unsubThread();eq(watches.every(w=>!w.active),true,"all page listeners disposed");
  const denied=api.init();
  const deniedOpen=api.openThreadSynced("tid","peer");
  watches.at(-1).fail({code:"unavailable"});
  await deniedOpen;
  eq(denied.initialized,false,"failed query not initialized");
  eq(box.inert,false,"failed query cannot restore stale preview");
  const workerSource=section("async function shrinkImage(file, options)","async function shrinkImageOnMain(");
  let workers=0;
  class WorkerMock {
    constructor(){workers++;}
    postMessage(){this.onmessage({data:{dataUrl:"data:image/jpeg;base64,YQ=="}});}
    terminate(){}
  }
  const compress=new Function("Worker","OffscreenCanvas","createImageBitmap","RAW_MAX_BYTES","URL","document","setTimeout","clearTimeout","approxBytes","shrinkImageOnMain","console",workerSource+"\nreturn shrinkImage;")(WorkerMock,function(){},function(){},100,function URL(){},{baseURI:"https://example.invalid/"},()=>1,()=>{},()=>1,()=>{throw Error("unexpected fallback")},{debug(){}});
  eq(await compress({size:10,type:"image/jpeg"},{maxBytes:100}),"data:image/jpeg;base64,YQ==","worker receives valid image");
  eq(workers,1,"worker capability check executes");
  const eventFns={};
  const fakeDb={onValue(q,cb){eventFns.value=cb;return ()=>{};},onChildAdded(q,cb){eventFns.add=cb;return ()=>{};},onChildChanged(q,cb){eventFns.change=cb;return ()=>{};},onChildRemoved(q,cb){eventFns.remove=cb;return ()=>{};}};
  const observed=[];
  const observe=new Function("dbfns",section("function threadSnapshotMessages(","function refreshLoadedThread(")+section("function observeThreadRange(","function watchOlderRange(")+"\nreturn observeThreadRange;")(fakeDb);
  const off=observe("q",m=>observed.push(m),()=>{});
  const child=m=>({key:m.key,val:()=>m});
  eventFns.add(child({key:"a",text:"old"}));eq(observed.length,0,"partial child stream not authoritative");
  eventFns.value(snapshot([{key:"a",text:"old"}]));eq(observed.length,1,"initial barrier publishes once");
  eventFns.change(child({key:"a",text:"new"}));eq(observed.at(-1)[0].text,"new","incremental edit");
  eventFns.remove(child({key:"a"}));eq(observed.at(-1).length,0,"incremental delete");
  off();eventFns.add(child({key:"b"}));eq(observed.at(-1).length,0,"late event ignored after teardown");
  return 22;
}
runChatLoadingTests(fs.readFileSync(path.join(__dirname,'..','app-main-dev.js'),'utf8')).then(n=>console.log(n+' chat loading checks passed')).catch(err=>{console.error(err);process.exitCode=1;});

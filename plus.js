let view=0,token=0,bodyPromise,scope=0,chat=null,ids=[],words='',type='',speaker='',page=0,person=0,focusRow=null
const el=s=>document.getElementById(s), kinds='文字 图片 表情 语音 视频 分享及文件 通话 名片 位置 系统 其他 引用回复'.split(' ')
const stamp=i=>records.getUint32(i,true),cid=i=>records.getUint16(i+4,true),who=i=>records.getUint16(i+6,true),kindAt=i=>records.getUint8(i+8)
const clock=t=>new Date((t+28800)*1000).toISOString().slice(0,19).replace('T',' ')
const dateAt=i=>dates[day(stamp(i))]
const tick=()=>new Promise(r=>setTimeout(r,0))
const clear=s=>{const e=el(s);e.replaceChildren();return e}
function btn(parent,s,f){return add(parent,'button',s,f)}
function pick(parent,labels,value,cb){
 const s=add(parent,'select','')
 labels.forEach((l,i)=>s.add(new Option(l,i)));s.value=value;s.onchange=()=>cb(+s.value);return s
}
function save(name,lines){
 const a=document.createElement('a');a.download=name
 a.href=URL.createObjectURL(new Blob(lines,{type:'text/plain;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
async function loadBodies(){
 const bytes=Uint8Array.from(atob(archive[3]),v=>v.charCodeAt(0))
 const data=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
 if(data.length*9!==records.byteLength)throw Error('记录与正文数量不匹配')
 return data
}
function syncPanel(){
 const y=el('year').value
 scope=mode<4?mode:0;chat=id
 el('from').value=y?y+'-01-01':'';el('to').value=y?y+'-12-31':''
 el('find').value=''
 const sc=clear('scope')
 ;['全部类型','私聊','群聊','其他'].forEach((s,i)=>sc.add(new Option(s,i)))
 sc.value=scope
 sc.onchange=()=>{scope=+sc.value;chat=null;el('find').value='';options();resetView()}
 el('find').oninput=options
 el('chat').onchange=()=>{chat=el('chat').value===''?null:+el('chat').value;resetView()}
 el('from').onchange=el('to').onchange=()=>{el('year').value='';refresh()}
 el('reset').onclick=()=>{el('year').value='';el('from').value=el('to').value='';refresh()}
 options()
 for(const k of ['trend','calendar']){
  charts[k].off('click')
  charts[k].on('click',p=>{
   const d=k==='trend'?p.name:p.value[0]
   if(!d)return
   el('from').value=d.length===7?d+'-01':d
   el('to').value=d.length===7?iso(Date.UTC(+d.slice(0,4),+d.slice(5),0)/86400000):d
   openView(1)
  })
 }
 openView(view)
}
function options(){
 const s=clear('chat'),q=el('find').value.trim().toLowerCase()
 s.add(new Option('全部会话',''))
 for(const [k,name,g] of chats)if((!scope||scope===g)&&(!q||name.toLowerCase().includes(q)||k===chat))s.add(new Option(name,k))
 s.value=chat??''
 if(el('contactList'))contactList()
}
function openView(v,saved=null){
 $('.filters').hidden=el('year').hidden=v===5
 if(v!==5&&location.hash==='#reports')history.replaceState(null,'',location.pathname)
 if(v!==4&&location.hash.startsWith('#analysis='))history.replaceState(null,'',location.pathname)
 view=v;token++
 el('dashboard').hidden=!!v;el('plus').hidden=!v;el('detail').hidden=!!v
 const tabs=clear('tabs')
 ;['统计概览','聊天记录','词云与词频','双人互动','AI 分析','历史分析'].forEach((s,i)=>btn(tabs,s,()=>{if(i===0){go(scope,chat);return}openView(i)}).className=i===v?'on':'')
 if(!v){clear('output');return}
 if(v===3&&(chat===null||chats[chat][2]!==1)){
  scope=1;el('scope').value=1;el('find').value=''
  chat=ranking?.find(a=>id===null&&chats[a[0]]?.[2]===1)?.[0]??null
  options()
 }
 resetView(saved);scrollTo(0,0)
}
function resetView(saved=null){words=type=speaker='';person=0;focusRow=null;refresh(saved)}
function refresh(saved=null){
 const seq=++token
 page=0;ids=[]
 for(const e of el('output').querySelectorAll('[_echarts_instance_]'))echarts.dispose(e)
 el('output').className=''
 clear('extra');const out=clear('output')
 const a=el('from').value,b=el('to').value
 $('h1').textContent=['','聊天记录','词云与词频','双人互动','AI 分析','历史分析'][view]
 if(view===5)return reportLibrary(out,seq)
 el('period').textContent=(chat===null?el('scope').selectedOptions[0].text:chats[chat][1])+' · '+(a||'最早')+' — '+(b||'最新')
 if(a&&b&&a>b){out.textContent='请把开始日期调到结束日期之前';return}
 if(view===3&&(chat===null||chats[chat][2]!==1)){out.textContent='请选择一位私聊联系人';return}
 if(view===4){
  const target=document.querySelector('meta[name=model]')
  if(!target){out.textContent='请双击「启动AI分析.command」或运行 python3 analyze.py 配置模型。当前离线页面不会发送消息。';return}
  if(chat===null){out.textContent='请在上方选择一个会话。只分析该会话中选定日期的文字与引用回复。';return}
 }
 for(let i=0;i<records.byteLength;i+=9){
  if(chat!==null?cid(i)!==chat:scope&&chats[cid(i)][2]!==scope)continue
  if((a&&dateAt(i)<a)||(b&&dateAt(i)>b))continue
  ids.push(i)
 }
 if(view===3){interaction();return}
 out.textContent='正在本机读取正文…'
 ;(bodyPromise??=loadBodies()).then(data=>{
  if(seq!==token)return
  return view===4?analysisPane(data,undefined,saved,seq):view===1?browserPane(data):cloudPane(data,seq)
 }).catch(e=>{out.textContent='加载失败，请运行更新统计.command。'+e.message})
}
function contactList(){
 const list=clear('contactList')
 for(const option of el('chat').options){
  const b=btn(list,option.text,()=>{el('chat').value=option.value;el('chat').onchange()})
  if(option.selected)b.className='on'
 }
}
function browserPane(data){
 const tools=clear('extra'),q=add(tools,'input','')
 q.placeholder='搜索正文，回车查找';q.value=words
 const show=i=>{
  const k=kindAt(i),text=data[i/9]
  return k===0?text||'[空文字]':'['+kinds[k]+'] '+(k===2?'':text)
 }
 let hits=[],size=60
 function search(){
  words=q.value.trim();const key=words.toLowerCase()
  hits=ids.filter(i=>(type===''||kindAt(i)===type)&&(!speaker||(speaker===1)===(who(i)===0))&&(!key||data[i/9].toLowerCase().includes(key)))
  const pos=focusRow===null?-1:hits.indexOf(focusRow)
  page=pos<0?Math.max(0,Math.ceil(hits.length/size)-1):Math.floor(pos/size)
  draw()
 }
 q.onkeydown=e=>{if(e.key==='Enter')search()}
 pick(tools,['全部类型',...kinds],type===''?0:type+1,n=>{type=n?n-1:'';search()})
 pick(tools,['双方','我发送','其他发送'],speaker||0,n=>{speaker=n;search()})
 btn(tools,'搜索',search)
 btn(tools,'清空',resetView)
 btn(tools,'导出结果 TXT',()=>save('聊天记录.txt',hits.map(i=>clock(stamp(i))+'  '+chats[cid(i)][1]+'  '+people[who(i)]+'\n'+show(i)+'\n\n')))
 function draw(){
  const wrapper=clear('output'),left=add(wrapper,'div',''),out=add(wrapper,'div','')
  wrapper.className='reader';left.id='contactList';contactList()
  const bar=add(out,'div','');bar.className='pager'
  const last=Math.max(0,Math.ceil(hits.length/size)-1)
  for(const [s,n] of [['最早',0],['上一页',page-1],['下一页',page+1],['最新',last]])btn(bar,s,()=>{page=n;draw()}).disabled=n===page||n<0||n>last
  add(bar,'label',fmt(hits.length)+' 条 · 第 '+(page+1)+' / '+(last+1)+' 页')
  const box=add(out,'div','');box.className='bubbles'
  let mark
  for(const i of hits.slice(page*size,(page+1)*size)){
   const r=add(box,'div','');r.className=who(i)===0?'mine':''
   add(r,'label',(chat===null?chats[cid(i)][1]+' · ':'')+people[who(i)]+'　'+clock(stamp(i)))
   const msg=add(r,'div',show(i))
   if(focusRow===i){mark=msg;msg.className='target'}
   if(words||chat===null||type!==''||speaker)btn(r,'查看上下文',()=>{chat=cid(i);options();words=type=speaker='';focusRow=i;refresh()})
  }
  focusRow=null
  if(mark)box.scrollTop=mark.offsetTop-box.clientHeight/2
  else if(page===last)box.scrollTop=box.scrollHeight
  if(!hits.length)box.textContent='没有匹配的消息，请调整日期或搜索条件。'
 }
 search()
}
function locate(i){
 view=1;openView(1);focusRow=i
}
function plot(container,labels,sets){
 const box=add(container,'div','');box.style.height='245px'
 const c=echarts.init(box)
 const observer=new ResizeObserver(()=>{if(!box.isConnected||c.isDisposed())observer.disconnect();else c.resize()});observer.observe(box)
 c.setOption({...axes(labels),color:[green,orange],animation:false,legend,tooltip:{trigger:'axis',renderMode:'richText'},series:sets.map(([name,data])=>({name,data,type:'bar',barMaxWidth:20}))})
 return c
}
async function cloudPane(data,seq){
 const peer=chat!==null&&chats[chat][2]===1?(chats[chat][1]||'对方'):'其他'
 const bar=clear('extra'),out=clear('output')
 pick(bar,['全部词汇','我常用','对方常用','双方共同','仅我使用','仅对方使用'],person,n=>{person=n;draw()})
 const info=add(bar,'label','分析中…'),map=new Map(),stickers=new Map(),phrases=new Map()
 const stop=new Set('我们 你们 他们 她们 自己 就是 这个 那个 还是 什么 怎么 一个 没有 可以 但是 然后 现在 已经 所以 因为 时候 觉得 这样 知道 不是 如果 还有 真的 这么 那么 不要 不会 也是 一下 那些 这些 可能 只是 比较'.split(' '))
 const seg=new Intl.Segmenter('zh-CN',{granularity:'word'})
 function count(m,k,i){
  if(!m.has(k))m.set(k,[0,0,i])
  m.get(k)[who(i)===0?0:1]++
 }
 let j=0,last=performance.now(),done=false
 for(const i of ids){
  if(++j%2000===0&&performance.now()-last>60){
   info.textContent='本地分词 '+pct(j,ids.length);await tick();if(token!==seq)return;last=performance.now()
  }
  const s=data[i/9]
  if(!s)continue
  if(kindAt(i)===2){count(stickers,s,i);continue}
  if(![0,11].includes(kindAt(i)))continue
  if(s.length<=14)count(phrases,s,i)
  for(const m of s.matchAll(/\[[^\[\]\n]{1,8}\]|\p{Extended_Pictographic}/gu))count(stickers,m[0],i)
  for(const part of seg.segment(s.toLowerCase().replace(/https?:\/\/\S+|\[[^\]]{1,8}\]/g,' '))){
   const w=part.segment
   if(part.isWordLike&&w.length>=2&&w.length<=20&&!stop.has(w)&&!/^\d+$/.test(w))count(map,w,i)
  }
 }
 done=true;draw()
 function draw(){
  if(!done)return
  for(const e of out.querySelectorAll('[_echarts_instance_]'))echarts.dispose(e)
  out.replaceChildren()
  const score=([a,b])=>person===1?a:person===2?b:person===3?a&&b?a+b:0:person===4?b?0:a:person===5?a?0:b:a+b
  const order=m=>[...m].filter(r=>score(r[1])).sort((a,b)=>score(b[1])-score(a[1]))
  const sorted=order(map)
  info.textContent=fmt(sorted.length)+' 个词 · 点击查看月趋势和首次出现'
  const cloud=add(out,'section','');cloud.className='cloud'
  const detail=add(out,'section','')
  const pair=add(out,'div','');pair.className='pair'
  const norm=sorted.length?Math.sqrt(score(sorted[0][1])):1
  for(const [w,v] of sorted.slice(0,72).sort((a,b)=>a[0].localeCompare(b[0]))){
   const b=btn(cloud,w,()=>inspect(w,v));b.style.fontSize=(13+37*Math.sqrt(score(v))/norm)+'px'
   b.title=w+' · '+score(v)
  }
  if(!sorted.length){cloud.textContent='此范围下没有符合条件的词';detail.hidden=true}
  function inspect(w,v){
   for(const e of detail.querySelectorAll('[_echarts_instance_]'))echarts.dispose(e)
   detail.replaceChildren()
   const m=new Map(),first=firstOf(w)
   function firstOf(word){
    let first
    for(const i of ids){
     if(![0,11].includes(kindAt(i))||!data[i/9].toLowerCase().includes(word))continue
     const k=dateAt(i).slice(0,7)
     for(const p of seg.segment(data[i/9].toLowerCase().replace(/https?:\/\/\S+|\[[^\]]{1,8}\]/g,' '))){
      if(p.segment!==word)continue
      if(!m.has(k))m.set(k,[0,0])
      m.get(k)[who(i)===0?0:1]++
      if(first===undefined&&(person!==1||who(i)===0)&&(person!==2||who(i)!==0))first=i
     }
    }
    return first??v[2]
   }
   add(detail,'h2',w+'　我 '+fmt(v[0])+' 次 · '+peer+' '+fmt(v[1])+' 次')
   btn(detail,'首次出现 '+clock(stamp(first))+' ↗',()=>locate(first))
   btn(detail,'搜索相关消息',()=>{openView(1);words=w})
   plot(detail,[...m.keys()],[['我',[...m.values()].map(a=>a[0])],[peer,[...m.values()].map(a=>a[1])]])
  }
  function table(parent,title,rows,mode){
   const box=add(parent,'section','');add(box,'h2',title+'　·　我 / '+peer)
   const list=add(box,'div','');list.className='scrollList'
   for(const [w,v] of rows.slice(0,150)){
    const label=mode===2&&w.length===32?'表情包 '+w.slice(0,7):w
    const b=btn(list,'',()=>mode?locate(v[2]):inspect(w,v))
    add(b,'span',label);add(b,'b',fmt(v[0])+' / '+fmt(v[1]))
   }
   if(!rows.length)list.textContent='暂无记录'
  }
  table(pair,'词频排行',sorted,0)
  const right=add(pair,'div','')
  table(right,'常发短句',order(phrases).filter(r=>score(r[1])>1),1)
  table(right,'表情排行',order(stickers),2)
  if(sorted.length)inspect(...sorted[0])
 }
}
let gap=30
function interaction(){
 const bar=clear('extra'),out=clear('output')
 add(bar,'label','超过以下间隔算新对话')
 pick(bar,['15 分钟','30 分钟','1 小时','3 小时','6 小时'],[15,30,60,180,360].indexOf(gap),n=>{gap=[15,30,60,180,360][n];interaction()})
 const valid=ids.filter(i=>kindAt(i)!==9&&who(i)!==1)
 if(!valid.length){out.textContent='暂无可统计的双方消息';return}
 const months=new Map(),daily=new Map(),both=[0,1].map(()=>({start:0,reply:[],text:0,len:0,long:0,morning:0,night:0,greet:0,sleep:0}))
 let prev=null,longest=0,after=null,minutes=0,span=0,maxSpan=0
 for(const i of valid){
  const date=dateAt(i),mo=date.slice(0,7),t=stamp(i),n=who(i)===0?0:1,h=Math.floor(t/3600+8)%24
  if(!months.has(mo))months.set(mo,[0,0,0,0])
  if(!daily.has(date))daily.set(date,0)
  const m=months.get(mo),s=both[n];m[n]++
  if(h>=5&&h<9)s.morning++
  if(h>=23||h<5)s.night++
  const delta=prev===null?Infinity:t-stamp(prev)
  if(prev!==null&&delta>longest){longest=delta;after=[prev,i]}
  if(delta>gap*60){s.start++;m[n+2]++;span=0}
  else{
   if(who(i)!==who(prev))s.reply.push(delta)
   minutes+=delta/60;span+=delta;maxSpan=Math.max(maxSpan,span)
   const today=Math.min(delta,(t+28800)%86400)
   daily.set(date,daily.get(date)+today/60)
   if(today<delta){const d=dateAt(prev);daily.set(d,daily.get(d)+(delta-today)/60)}
  }
  prev=i
 }
 const pair=add(out,'div','');pair.className='pair'
 const summary=add(pair,'section',''),marks=add(pair,'section','')
 add(summary,'h2','对话节奏')
 const duration=t=>t>=86400?(t/86400).toFixed(1)+' 天':t>=3600?(t/3600).toFixed(1)+' 小时':t>=60?(t/60).toFixed(1)+' 分钟':t+' 秒'
 function line(p,...values){const r=add(p,'div','');r.className='statline';values.forEach(v=>add(r,'span',v))}
 line(summary,'对话段数',fmt(both[0].start+both[1].start))
 line(summary,'估算交流时长',duration(Math.round(minutes*60)))
 line(summary,'每个活跃日平均',duration(Math.round(minutes*60/daily.size)))
 line(summary,'最长连续对话',duration(maxSpan))
 if(after){line(summary,'最长消息间隔',duration(longest));btn(summary,clock(stamp(after[0]))+' → '+clock(stamp(after[1])),()=>locate(after[1]))}
 add(marks,'h2','消息里程碑 · 所选时段')
 for(const n of new Set([1,100,1000,10000,50000,100000,200000,300000,400000,500000,valid.length])){
  if(n<=valid.length)btn(marks,'第 '+fmt(n)+' 条　'+clock(stamp(valid[n-1])),()=>locate(valid[n-1]))
 }
 const stats=add(out,'section','')
 function statsTable(){
  stats.replaceChildren();add(stats,'h2','双方对比')
  line(stats,'指标','我','对方')
  function row(name,fn){line(stats,name,...both.map(fn))}
  row('发起对话',s=>fmt(s.start)+' 次 · '+pct(s.start,both[0].start+both[1].start))
  row('回复次数',s=>fmt(s.reply.length))
  row('回复中位数',s=>{const a=s.reply.sort((a,b)=>a-b),j=a.length>>1;return a.length?duration(a.length%2?a[j]:(a[j]+a[j-1])/2):'—'})
  row('10 秒内回复',s=>s.reply.length?pct(s.reply.filter(t=>t<=10).length,s.reply.length):'—')
  row('清晨 05–09 时',s=>fmt(s.morning)+' 条')
  row('深夜 23–05 时',s=>fmt(s.night)+' 条')
  row('早安 / 晚安',s=>s.greet+' / '+s.sleep)
  row('文字平均长度',s=>s.text?(s.len/s.text).toFixed(1)+' 字':'—')
  row('长消息 ≥50 字',s=>s.text?pct(s.long,s.text):'—')
 }
 add(stats,'label','正在统计文字…')
 ;(bodyPromise??=loadBodies()).then(data=>{
  if(!stats.isConnected)return
  for(const i of valid){
   if(![0,11].includes(kindAt(i))||!data[i/9])continue
   const s=both[who(i)===0?0:1],text=data[i/9],len=Array.from(text.trim()).length
   s.text++;s.len+=len;s.long+=len>=50;s.greet+=/早安|早上好/.test(text);s.sleep+=/晚安/.test(text)
  }
  statsTable()
 }).catch(()=>stats.textContent='正文读取失败')
 const cols=add(out,'div','');cols.className='pair'
 for(const n of [0,2]){
  const box=add(cols,'section','');add(box,'h2',n?'每月主动发起次数':'每月消息数')
  plot(box,[...months.keys()],[['我',[...months.values()].map(m=>m[n])],['对方',[...months.values()].map(m=>m[n+1])]])
 }
 const time=add(out,'section','');add(time,'h2','每天估算交流时长 · 分钟')
 plot(time,[...daily.keys()],[['分钟',[...daily.values()].map(t=>+t.toFixed(1))]])
 add(out,'p','排除系统和未知发送者。段内换人时用相邻消息的时间差估算回复速度。时长为各段首末消息跨度之和，含等待时间，单条记零。图表只显示有记录的日期和月份。早晚安按文字匹配，间隔可能受记录缺失影响。')
}

// [message count, total text, per-message text] in UTF-16 units
const analysisSizes=[[10,500,800],[40,2000,800],[120,6000,800],
                     [500,20000,4000],[1500,50000,8000],[4000,80000,12000]]
let analysisChoice

// Older local servers return plain Markdown. Build elements directly so that
// text from the model or an imported report cannot introduce HTML.
function renderPlainReport(parent,text){
 function inline(node,value){
  for(const part of value.split(/(\*\*[^*]+\*\*|\[\d+\])/g)){
   if(/^\*\*[^*]+\*\*$/.test(part))inline(add(node,'b',''),part.slice(2,-2))
   else if(/^\[\d+\]$/.test(part))add(node,'i',part)
   else node.append(part)
  }
 }
 const lines=text.split(/\r?\n/).map(line=>line.trim())
 for(let n=0;n<lines.length;n++){
  const line=lines[n]
  if(!line||line==='---')continue
  if(line.startsWith('|')&&/^\|[-: |]*-[-: |]*$/.test(lines[n+1]||'')){
   const table=add(parent,'table','')
   function row(section,tag,source){
    const tr=add(section,'tr','')
    for(const cell of source.slice(1).replace(/\|$/,'').split('|'))inline(add(tr,tag,''),cell.trim())
   }
   row(add(table,'thead',''),'th',line)
   const body=add(table,'tbody','')
   n++
   while(lines[n+1]?.startsWith('|'))row(body,'td',lines[++n])
  }else{
   const tag=/^#{1,2} /.test(line)?'h2':line.startsWith('### ')?'h3':'p'
   inline(add(parent,tag,''),line.replace(/^#{1,3} /,'').replace(/^- /,'• '))
  }
 }
}

async function sampleHash(key){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
 return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}

async function reportLibrary(out,seq){
 const model=document.querySelector('meta[name=model]')
 el('period').textContent=model?.content||'离线存档'
 if(!model){out.textContent='请使用「启动Codex分析.command」或「启动AI分析.command」打开本机历史。';return}
 history.replaceState(null,'','#reports')
 out.className='library'
 const query=add(out,'input','')
 query.type='search';query.placeholder='搜索会话名或最近的问题'
 query.setAttribute('aria-label','搜索历史分析')
 const info=add(out,'p','正在读取本机历史…')
 const list=add(out,'div','')
 try{
  const res=await fetch('catalog',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  if(!res.ok)throw Error()
  const reports=await res.json()
  if(seq!==token)return
  function draw(){
   list.replaceChildren()
   const search=query.value.toLowerCase().trim()
   const matches=reports.filter(r=>(r.name+' '+r.question).toLowerCase().includes(search))
   info.textContent=!reports.length?'当前模型还没有已索引的报告。旧版缓存首次按原筛选打开后会加入这里。':
    matches.length?'共 '+matches.length+' 份 · 按最近提问排序 · 查看不调用模型':'没有匹配的分析，试试其他关键词。'
   for(const r of matches){
    const entry=btn(list,'',()=>restore(r))
    add(entry,'b',r.name)
    add(entry,'span',r.period+' · '+r.rounds+' 轮问答')
    add(entry,'div',r.question)
    add(entry,'em','打开报告 ›')
   }
  }
  query.oninput=draw
  draw()
 }catch{if(seq===token)info.textContent='当前服务无法读取历史列表，请重新启动新版分析服务。'}
 function restore(r){
  scope=0;el('scope').value=0;el('find').value=el('year').value=''
  if(!chats[r.chat]||chats[r.chat][1]!==r.name||!analysisSizes[r.choice]){
   archivedReport(r,seq)
   return
  }
  chat=r.chat;analysisChoice=r.choice
  el('from').value=r.from;el('to').value=r.to
  options();openView(4,r)
 }
}

async function archivedReport(r,seq){
 if(seq!==token)return
 const out=clear('output')
 out.className='library'
 el('period').textContent=r.name+' · '+r.period
 btn(out,'‹ 返回历史分析',()=>openView(5))
 add(out,'p','原样本与当前数据不一致，正在只读查看旧回答。已停用追问和引用跳转。')
 const log=add(out,'div','')
 log.className='reportText'
 try{
  const res=await fetch('history',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fingerprint:r.fingerprint})})
  if(!res.ok)throw Error()
  const turns=await res.json()
  if(!turns.length)log.textContent='此报告已清除。'
  for(const turn of turns){
   add(log,'h3',turn.question).className='asked'
   const answer=add(log,'div','')
   if(turn.markup)answer.innerHTML=turn.markup
   else renderPlainReport(answer,turn.answer||'')
  }
 }catch{log.textContent='无法读取旧回答，请返回历史分析后重试。'}
}

async function analysisPane(data,priorQuestion,saved=null,seq=token){
 const out=clear('output')
 out.className='analysis'
 const rows=[],aliases=new Map([[0,'我']])
 const model=document.querySelector('meta[name=model]')
 analysisChoice??=model.dataset.provider==='codex'?3:1
 history.replaceState(null,'','#analysis='+[chat,analysisChoice,el('from').value,el('to').value].join(','))
 const [count,capacity,perMessage]=analysisSizes[analysisChoice]
 let total=0,budget=capacity,truncated=0
 for(let n=ids.length-1;n>=0;n--){
  const i=ids[n],text=data[i/9]
  if(![0,11].includes(kindAt(i))||!text?.trim())continue
  total++
  if(rows.length>=count||budget<=0)continue
  let end=Math.min(text.length,perMessage,budget)
  if(end<text.length&&/[\uD800-\uDBFF]/.test(text[end-1]))end--
  if(!end){budget=0;continue}
  const cut=end<text.length
  if(cut)truncated++
  rows.push({i,excerpt:text.slice(0,end)+(cut?'…（截断）':'')})
  budget-=end
 }
 if(!total&&saved)return archivedReport(saved,seq)
 if(!total){out.textContent='这段时间没有文字或引用回复，请调整日期。';return}
 const messages=rows.reverse().map(({i,excerpt},n)=>{
  if(!aliases.has(who(i)))aliases.set(who(i),'成员'+aliases.size)
  return [n+1,clock(stamp(i)),aliases.get(who(i)),excerpt]
 })
 const fingerprint=await sampleHash(JSON.stringify([chat,chats[chat][1],messages]))
 if(seq!==token)return
 if(saved&&saved.fingerprint!==fingerprint)return archivedReport(saved,seq)
 const setup=add(out,'div','')
 add(setup,'h2','分析哪些内容？')
 const tasks=['归纳主要话题、分歧和讨论结果。','按时间梳理语气变化及对应事件。','整理明确的约定、负责人、期限和未决事项。']
 const question=add(setup,'textarea','')
 question.value=priorQuestion??tasks[0];question.maxLength=500;question.placeholder='输入你想了解的问题'
 question.setAttribute('aria-label','分析问题')
 const choices=add(setup,'div','')
 ;['话题摘要','语气变化','约定与待办'].forEach((name,n)=>btn(choices,name,()=>{question.value=tasks[n]}))
 add(setup,'p',model.content)
 add(setup,'p','提交后，问题、时间、发言代号及预览中的正文将发往上述接口，可能计费。正文可能含姓名等隐私，请先核对。')
 const size=pick(setup,analysisSizes.map(([n,cap])=>'最多 '+n+' 条 · '+cap+' 字符'),analysisChoice,n=>{
  analysisChoice=n
  analysisPane(data,question.value)
 })
 size.setAttribute('aria-label','样本上限')
 add(setup,'p',messages[0][1]+' 至 '+messages[messages.length-1][1]+
  ' · 未纳入 '+(total-rows.length)+' 条 · 截断 '+truncated+' 条')
 if(count>120)add(setup,'p','长上下文消耗更多额度。若模型输入超限，请减小档位或缩短日期范围。')
 const preview=add(setup,'details','')
 add(preview,'summary',`查看将发送的最近 ${rows.length} 条 / 共 ${total} 条文字与引用回复`)
 add(preview,'pre',messages.map(m=>JSON.stringify(m)).join('\n'))
 const report=add(out,'article','')
 add(report,'h2','分析结果')
 const status=add(report,'p','正在读取本机记录…')
 status.setAttribute('role','status')
 const title=chats[chat][1]+' · 对话分析'
 const period=messages[0][1].slice(0,10)+' — '+messages.at(-1)[1].slice(0,10)+'　 /　'+rows.length+' 条消息'
 const toolbar=add(report,'div','')
 toolbar.className='reportTools'
 const font=pick(toolbar,['小号 15','标准 17','大号 19'],1,n=>log.style.fontSize=[15,17,19][n]+'px')
 font.setAttribute('aria-label','正文字号')
 const pdfButton=btn(toolbar,'PDF 预览',()=>showPDF(false))
 const download=btn(toolbar,'下载 PDF',()=>showPDF(true))
 const printReport=btn(toolbar,'打印 / 存为 PDF',()=>window.print())
 const frame=add(report,'iframe','')
 frame.title='分析报告 PDF'
 frame.hidden=true
 const log=add(report,'div','')
 log.className='reportText'
 let pdfURL,version=0
 function resetPDF(){
  version++
  if(pdfURL)URL.revokeObjectURL(pdfURL)
  pdfURL=null
  frame.removeAttribute('src')
  frame.hidden=true;log.hidden=font.hidden=false
  pdfButton.textContent='PDF 预览'
  pdfButton.disabled=download.disabled=false
 }
 const observer=new MutationObserver(()=>{
  if(!report.isConnected){resetPDF();observer.disconnect()}
 })
 observer.observe(out,{childList:true})
 async function showPDF(save){
  if(!save&&!frame.hidden){
   frame.hidden=true;log.hidden=font.hidden=false
   pdfButton.textContent='PDF 预览'
   return
  }
  const seq=version
  pdfButton.disabled=download.disabled=true
  try{
   if(!pdfURL){
    pdfButton.textContent='生成中…'
    const res=await fetch('pdf',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({fingerprint,revision:turns.at(-1).id,title,period})})
    if(!res.ok)throw Error(await res.text())
    const blob=await res.blob()
    if(seq!==version)return
    pdfURL=URL.createObjectURL(blob)
   }
   if(save){
    const a=add(toolbar,'a','')
    a.href=pdfURL;a.download=title+'.pdf';a.click();a.remove()
   }else{
    frame.src=pdfURL
    frame.hidden=false;log.hidden=font.hidden=true
   }
  }catch(e){status.textContent=e.message||'PDF 生成失败。'}
  finally{
   if(seq===version){
    pdfButton.textContent=frame.hidden?'PDF 预览':'查看正文'
    pdfButton.disabled=download.disabled=false
   }
  }
 }
 toolbar.hidden=true
 const send=btn(setup,'确认发送并分析',()=>request('analyze'))
 send.className='submitAI'
 const reload=btn(setup,'刷新本组问答',()=>request('history'))
 const erase=btn(setup,'清除本组问答',()=>{
  if(confirm('删除本机当前样本的全部问答？聊天原文不受影响。'))request('clear')
 })
 const legacy=add(setup,'details','')
 add(legacy,'summary','导入旧回答')
 add(legacy,'p','请核对会话、日期与样本档位，并在上方填入原问题。导入仅保存在本机，引用编号取决于样本是否一致。')
 const pasted=add(legacy,'textarea','')
 pasted.placeholder='粘贴旧页面的分析结果'
 const store=btn(legacy,'仅保存到本机',()=>request('import'))
 let turns=[],ready=false
 const metadata={chat,name:chats[chat][1],choice:analysisChoice,from:el('from').value,to:el('to').value,period}
 function render(){
  resetPDF()
  toolbar.hidden=!turns.length
  const legacyServer=turns.some(t=>!t.markup&&typeof t.answer==='string')
  pdfButton.hidden=download.hidden=legacyServer
  printReport.hidden=!legacyServer
  log.replaceChildren()
  for(const [n,turn] of turns.entries()){
   const item=add(log,'div','')
   add(item,'h3',(n+1)+' · '+(turn.question||'分析问题')+(turn.imported?'（导入）':'')).className='asked'
   // The local server escapes model text and emits only fixed formatting tags.
   const body=add(item,'div','')
   if(typeof turn.markup==='string'&&turn.markup.trim())body.innerHTML=turn.markup
   else if(typeof turn.answer==='string'&&turn.answer.trim())renderPlainReport(body,turn.answer)
   else body.textContent='没有可显示的回答，请重新读取或重启分析服务。'
   for(const cite of body.querySelectorAll('i')){
    const row=rows[Number(cite.textContent.slice(1,-1))-1]
    if(!row)continue
    const link=btn(cite,cite.textContent,()=>locate(row.i))
    link.title=row.excerpt
    cite.replaceWith(link)
   }
  }
  legacy.hidden=!!turns.length
  erase.hidden=!turns.length
  send.textContent=turns.length?'确认发送并追问':'确认发送并分析'
  question.placeholder=turns.length?'继续追问，例如“第二点有哪些原文依据？”':'输入你想了解的问题'
  status.textContent=turns.length?
   '本机已保存 '+turns.length+' 轮。追问会再次发送样本和最近 '+Math.min(6,turns.length)+' 轮问答。请点击引用核对原文。':
   '问答将以明文保存在本机。模型可能误读对话，请点击引用核对原文。'
 }
 async function request(action){
  const q=question.value.trim()
  if(['import','analyze'].includes(action)&&!q){question.focus();return}
  if(action==='import'&&!pasted.value.trim()){pasted.focus();return}
  const controls=[size,send,question,reload,erase,store,pasted,...choices.children]
  for(const control of controls)control.disabled=true
  status.textContent=action==='analyze'?'正在分析…':'正在更新本机记录…'
  try{
   const payload={fingerprint,metadata,revision:turns.at(-1)?.id??0}
   if(action==='analyze')Object.assign(payload,{question:q,messages})
   if(action==='import')Object.assign(payload,{question:q,answer:pasted.value})
   const res=await fetch(action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
   if(!res.ok){
    if(res.status===409)ready=false
    status.textContent=res.status===403?'此服务版本过旧，请重新启动分析服务。':await res.text()||'请重新启动新版分析服务。'
    return
   }
   turns=await res.json()
   ready=true
   if(action==='clear')question.value=tasks[0]
   else if(action!=='history'||(turns.length&&question.value===tasks[0]))question.value=''
   pasted.value=''
   render()
  }catch{status.textContent='无法连接本机服务，请检查启动器并重新读取。'}
  finally{
   for(const control of controls)control.disabled=false
   send.disabled=store.disabled=erase.disabled=!ready
  }
 }
 legacy.hidden=erase.hidden=true
 request('history')
}

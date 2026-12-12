const $=s=>document.querySelector(s), fmt=n=>n.toLocaleString('en-US'), pct=(n,t)=>(100*n/(t||1)).toFixed(1)+'%'
const green='#15816a',orange='#edab60',charts={},tabs=['消息总览','私聊分析','群聊分析','其他会话','年度报告']
let mode=0,id=null,records,chats,people,dates=[],years,ranking,visible
const day=t=>Math.floor((t+28800)/86400),iso=d=>new Date(d*86400000).toISOString().slice(0,10)
function add(parent,tag,text,click){
 const el=document.createElement(tag);el.textContent=text;parent.append(el);if(click)el.onclick=click;return el
}
function chart(key,option){
 const el=$('#'+key)
 const c=charts[key]??=echarts.init(el,null,{renderer:'canvas'})
 c.resize();c.setOption({animation:false,color:[green,orange,'#7ba5c0','#aec676','#ad91be','#e28676','#638e85','#bdaf88','#91d8c9','#acbbc1','#627b92'],textStyle:{fontFamily:'system-ui',color:'#607671'},tooltip:{trigger:'axis',renderMode:'richText',confine:true},...option},true)
}
function axes(labels){
 return {grid:{left:5,right:15,top:45,bottom:6,containLabel:true},xAxis:{type:'category',data:labels,axisTick:{show:false},axisLine:{show:false},axisLabel:{hideOverlap:true}},yAxis:{type:'value',splitNumber:4,splitLine:{lineStyle:{color:'#edf1ee'}}}}
}
const legend={top:9,left:0,icon:'circle',itemWidth:8,itemHeight:8,selectedMode:false}
function go(m,k=null){
 view=0
 mode=m;id=k
 if(m===4&&!$('#year').value)$('#year').value=years.at(-1)
 $('#side input').value='';render();scrollTo(0,0)
}
function render(){
 const year=$('#year').value, selected=chats[id],group=selected?.[2]===2
 $('h1').textContent=selected?selected[1]+' · '+(group?'群聊画像':selected[2]===1?'双人报告':'会话报告'):tabs[mode]
 document.querySelectorAll('nav button').forEach((b,i)=>b.className=i===mode?'on':'')
 const counts=new Map(),active=new Set(),days=new Map(),hours=new Array(24).fill(0),week=new Array(7).fill(0),types=new Array(12).fill(0)
 let previous=0,night=0,earliest=Infinity,latest=0
 const starters=new Map()
 let first=Infinity,last=0,total=0,sent=0,unknown=0
 const lo=year?Date.UTC(+year,0,1)/86400000:0,hi=year?Date.UTC(+year+1,0,1)/86400000:100000
 const prior=Date.UTC(+year-1,0,1)/86400000
 for(let i=0;i<records.byteLength;i+=9){
  const k=records.getUint16(i+4,true)
  if(selected?k!==id:mode>0&&mode<4&&chats[k][2]!==mode)continue
  const t=records.getUint32(i,true),d=day(t)
  if(year&&d>=prior&&d<lo)previous++
  if(d<lo||d>=hi)continue
  const sender=records.getUint16(i+6,true),who=selected?sender:k
  if(selected?.[2]===1&&sender!==1&&records.getUint8(i+8)!==9&&(!starters.has(d)||t<starters.get(d)[0]))starters.set(d,[t,sender])
  if((Math.floor(t/3600)+8)%24<6)night++
  earliest=Math.min(earliest,t);latest=Math.max(latest,t)
  counts.set(who,(counts.get(who)||0)+1)
  active.add(k);total++;sent+=sender===0;unknown+=sender===1
  first=Math.min(first,d);last=Math.max(last,d)
  hours[(Math.floor(t/3600)+8)%24]++;week[(d+3)%7]++;types[records.getUint8(i+8)]++
  if(!days.has(d))days.set(d,[0,0])
  days.get(d)[sender===0?0:1]++
 }
 const other=total-sent,peak=hours.indexOf(Math.max(...hours))
 const detail=$('#detail');detail.replaceChildren()
 if(selected)add(detail,'button','← 返回排行',()=>go(mode))
 $('#period').textContent=total?iso(first)+'  —  '+iso(last):'所选年份暂无记录'
 if(!total)add(detail,'button','查看全部年份',()=>{$('#year').value='';if(mode===4)mode=0;render()})
 const sum=a=>a[0]+a[1]
 const best=[...days].sort((a,b)=>sum(b[1])-sum(a[1]))[0]
 $('#best').textContent=best?'峰值 '+iso(best[0])+' · '+fmt(sum(best[1]))+' 条':''
 $('#peak').textContent=total?'最活跃 '+peak+':00 – '+(peak+1)+':00':''
 ranking=[...counts].sort((a,b)=>b[1]-a[1]).map(([k,n])=>[k,selected?people[k]:chats[k][1],n])
 if(total&&(selected||mode===4)){
  let streak=0,max=0
  for(let d=first;d<=last;d++){streak=days.has(d)?streak+1:0;max=Math.max(max,streak)}
  add(detail,'span',(year||'历年')+' · 最长连续活跃 '+max+' 天，最常在 '+peak+' 点交流。'+(selected?'发言最多的是':'消息最多的会话是')+ranking[0][1]+'，共 '+fmt(ranking[0][2])+' 条。')
 }
 if(total&&selected){
  const clock=t=>new Date((t+28800)*1000).toISOString().slice(0,19).replace('T',' ')
  $('#period').textContent=clock(earliest)+'  —  '+clock(latest)
  if(starters.size){
   const mine=[...starters.values()].filter(a=>a[1]===0).length
   add(detail,'span','每日第一条非系统消息 · 我先发 '+mine+' 天，对方先发 '+(starters.size-mine)+' 天')
  }
 }
 if(total&&mode===4)add(detail,'span','凌晨 0–6 点共 '+fmt(night)+' 条（'+pct(night,total)+'）'+(previous?' · 上一自然年共 '+fmt(previous)+' 条':''))
 const metrics=$('#metrics');metrics.replaceChildren()
 for(const [name,value,hint] of [['消息总量',total,selected?(group?counts.size+' 个发言标识':'当前会话'):fmt(active.size)+' 个会话'],['我发送的',sent,'占比 '+pct(sent,total)],['其他消息',other,unknown?'含 '+fmt(unknown)+' 条未知发送者':'占比 '+pct(other,total)],['活跃天数',days.size,'活跃日均 '+fmt(Math.round(total/(days.size||1)))+' 条']]){
  let el=add(metrics,'article','');add(el,'label',name);add(el,'div',fmt(value));add(el,'span',hint)
 }
 const daily=$('#step').selectedIndex===1, series=new Map()
 for(let d=year?lo:first;d<(year?hi:last+1);d++){
  const key=dates[d].slice(0,daily?10:7)
  if(!series.has(key))series.set(key,[0,0])
  if(days.has(d))days.get(d).forEach((n,j)=>series.get(key)[j]+=n)
 }
 chart('trend',{...axes([...series.keys()]),legend,series:['我发送的','其他消息'].map((name,j)=>({name,type:'line',smooth:.22,showSymbol:false,lineStyle:{width:2},areaStyle:{opacity:.09},data:[...series.values()].map(a=>a[j])}))})
 for(const [key,labels,data] of [['hours',hours.map((_,i)=>i+'时'),hours],['week',Array.from('一二三四五六日',s=>'周'+s),week]]){
  chart(key,{...axes(labels),series:[{type:'bar',barMaxWidth:36,itemStyle:{borderRadius:[4,4,0,0],color:p=>p.value===Math.max(...data)?orange:green},data}]})
 }
 chart('types',{tooltip:{trigger:'item',renderMode:'richText',formatter:'{b}  {c} 条 ({d}%)'},legend:{...legend,orient:'vertical',left:'58%',top:'center',type:'scroll',height:210},series:[{type:'pie',center:['28%','50%'],radius:['43%','66%'],label:{show:false},data:'文字 图片 表情 语音 视频 分享及文件 通话 名片 位置 系统 其他 引用回复'.split(' ').map((name,i)=>({name,value:types[i]})).filter(a=>a.value)}]})
 const ys=year?[year]:years.filter(y=>total&&y>=dates[first].slice(0,4)&&y<=dates[last].slice(0,4))
 $('#calendar').style.height=(ys.length*116+50)+'px'
 const values=[...days].map(([d,a])=>[dates[d],sum(a)])
 chart('calendar',{tooltip:{trigger:'item',renderMode:'richText',formatter:p=>p.value.join(' · ')+' 条'},visualMap:{min:0,max:best?sum(best[1]):1,show:false,inRange:{color:['#c4e7da','#5bb494','#086751']}},calendar:ys.map((y,i)=>({range:y,left:55,right:8,top:34+i*116,cellSize:['auto',12],splitLine:{show:false},dayLabel:{show:false,firstDay:1},monthLabel:{nameMap:'cn',fontSize:10},yearLabel:{rotate:0,fontSize:13},itemStyle:{color:'#f1f4f2',borderWidth:1,borderColor:'#fff'}})),series:ys.map((y,i)=>({type:'heatmap',coordinateSystem:'calendar',calendarIndex:i,data:values.filter(a=>a[0].startsWith(y))}))})
 $('#rankTitle').textContent=selected?'发言排行':'会话排行'
 $('#side input').placeholder=selected?'搜索发言者':'搜索会话，点击查看报告'
 syncPanel()
 showList()
}
function showList(){
 const list=$('#list');list.replaceChildren();list.scrollTop=0
 visible=ranking.filter(a=>a[1].toLowerCase().includes($('#side input').value.trim().toLowerCase()))
 if(!visible.length)list.textContent='没有匹配的记录'
 visible.forEach(([k,name,n],i)=>{
  const b=add(list,'button','',()=>{$('#side input').value='';go(mode,k)})
  b.disabled=id!==null;b.title=name
  add(b,'i',String(i+1).padStart(2,'0'));add(add(b,'span',name),'em','').style.width=(100*n/visible[0][2])+'%';add(b,'b',fmt(n))
 })
}
$('#csv').onclick=()=>{
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob(['\ufeff名称,消息数\n'+visible.map(([,s,n])=>'"'+s.replace(/^[\s=+@-]/,"'$&").replaceAll('"','""')+'",'+n).join('\n')]))
 link.download='消息排行.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
async function start(){
 const raw=Uint8Array.from(atob(archive[2]),s=>s.charCodeAt(0))
 records=new DataView(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
 ;[chats,people]=archive
 let low=Infinity,high=0
 for(let i=0;i<records.byteLength;i+=9){let d=day(records.getUint32(i,true));low=Math.min(low,d);high=Math.max(high,d)}
 for(let d=low-366;d<=high+366;d++)dates[d]=iso(d)
 years=Array.from(new Set(dates.slice(low,high+1).map(s=>s.slice(0,4))))
 $('#year').add(new Option('全部年份',''))
 years.slice().reverse().forEach(y=>$('#year').add(new Option(y+' 年',y)))
 tabs.forEach((s,i)=>{const b=add($('nav'),'button',s,()=>go(i));b.prepend(add(b,'b',['◫','◌','◎','▤','◷'][i]))})
 $('#year').onchange=()=>{
  if(view){
   const y=el('year').value
   el('from').value=y?y+'-01-01':''
   el('to').value=y?y+'-12-31':''
   refresh();return
  }
  if(mode===4&&!$('#year').value)mode=0;render()}
 $('#step').onchange=render;$('#side input').oninput=showList;$('#print').onclick=()=>window.print()
 window.onresize=()=>Object.values(charts).forEach(c=>c.resize())
 const library=location.hash==='#reports'
 const resume=location.hash.match(/^#analysis=(\d+),(\d+),([\d-]*),([\d-]*)$/)
 render()
 if(library)openView(5)
 if(resume&&document.querySelector('meta[name=model]')&&chats[+resume[1]]&&analysisSizes[+resume[2]]){
  chat=+resume[1];analysisChoice=+resume[2]
  el('from').value=resume[3];el('to').value=resume[4]
  options();openView(4)
 }
}
start().catch(e=>{$('#period').textContent='加载失败，请重新生成数据并使用新版 Chrome 打开';console.error(e)})

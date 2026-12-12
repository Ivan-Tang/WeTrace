"""Generate standalone demo using only synthetic conversations and public UI assets."""
from pathlib import Path
import datetime as dt, random, json, struct, gzip, base64, re
root=Path(__file__).resolve().parent
rng=random.Random(24680)
names=['我','未知','小满','阿岚','林舟','小鹿','桔子','小夏','程朵','周白','小北','江月']
chats=[[i,name,1] for i,name in enumerate(names[2:])]+[[10,'周末骑行社',2],[11,'岛屿读书会',2],[12,'咖啡集市',2],[13,'城市图书馆',3]]
topics=['晚霞 日落 海边 在码头等你','咖啡 拿铁 手冲 记得留一杯','散步 公园 小狗 刚刚下雨了','电影 影院 周六 我订票啦','早餐 面包 草莓 你喜欢哪种','旅行 火车 海岛 我来做攻略','照片 镜头 摄影 太喜欢这张了','音乐 新歌 演唱会 下次一起去','排练 乐队 吉他 明天下午见','星星 月亮 银河 天气晴朗','骑行 单车 路线 从湖边出发','读书 小说 书店 一起交换吧','咖啡 摊位 豆子 这批好香','图书馆 新书 推荐 欢迎借阅']
items=[]
for day in range(703):
    for k,name,g in chats:
        if rng.random()>[.94,.73,.53,.24,.28,.33,.17,.12,.4,.19,.61,.5,.35,.12][k]:continue
        for _ in range(rng.randint(1,3 if k<3 else 2)):
            hour=rng.choice([7,8,11,12,15,17,18,19,20,21,22,23])
            t=int(dt.datetime(2025,1,1,tzinfo=dt.timezone(dt.timedelta(hours=8))).timestamp())+day*86400+hour*3600+rng.randrange(3000)
            a=rng.choice([0,k+2])
            x,y,z,end=topics[k].split()
            for j in range(rng.randint(4,20) if g!=3 else 1):
                if g==3:a=12
                elif g==2:a=rng.choice([0,*range(2,12)])
                elif rng.random()<.76:a=k+2-a
                typ=rng.choices([0,1,2,3,4,5,6],[82,6,5,3,1,2,1])[0]
                txt=rng.choice([x+'！',y+'怎么样？',z+'计划安排好了',end,'哈哈哈','没问题','收到[太阳]','明天见','周末一起去吧','我也喜欢'+x,'这次的'+y+'真的好棒'])
                if hour<=8 and j==0:txt='早安，今天也要开心！'
                if hour==23 and j>3:txt='晚安，明天见'
                if g==3:txt=end+'，本周新书已上架。';typ=0
                items.append((t,k,a,typ,txt if typ==0 else x+'分享' if typ==5 else ''))
                t+=rng.choice([4,8,20,37,69,120,185])
items.sort()
def pack(raw):return base64.b64encode(gzip.compress(raw,mtime=0)).decode()
def dump(x):return json.dumps(x,ensure_ascii=False)
data='const archive='+dump([chats,names+['城市图书馆'],pack(b''.join(struct.pack('<IHHB',*it[:4]) for it in items)),pack(dump([it[-1] for it in items]).encode())])
(root/'demo-data.js').write_text(data)
page=(root/'index.html').read_text().replace('离线存档','虚构演示').replace('WeTrace','WeTrace DEMO').replace('●　虚构演示','●　虚构演示').replace('<main>','<main><div class="demo">演示模式 · 所有联系人和消息均为虚构</div>').replace("default-src 'self'","default-src 'none'; script-src 'unsafe-inline'").replace('<link rel=stylesheet href=style.css>','<style>'+(root/'style.css').read_text()+'</style>')
for src in ['vendor/echarts.min.js','data.js','plus.js','app.js']:
    code=data if src=='data.js' else (root/src).read_text()
    page=page.replace('<script src='+src+'></script>','<script>'+code.replace('</script','<\\/script')+'</script>')
page+='\n<!-- '+(root/'vendor/NOTICE').read_text()+'\n'+(root/'vendor/LICENSE').read_text()+' -->'
(root/'demo.html').write_text(page)
print('demo',len(items))

from pathlib import Path
import sqlite3,json,hashlib,re,struct,gzip,base64,os,tempfile,collections
os.umask(0o077)
root=Path(__file__).resolve().parent
src=Path(os.getenv('WECHAT_EXPORT',Path.home()/'wechat-export-macos'))
db=src/'decrypted'
def connect(p):
    return sqlite3.connect(p.resolve().as_uri()+'?mode=ro',uri=True)
account=Path(json.loads((src/'config.json').read_text())['db_dir']).parent.name
me=os.getenv('WECHAT_SELF') or re.sub('_[a-f0-9]{4}$','',account)
people={me:0,'':1}
names={u:r or n or u for u,r,n in connect(db/'contact/contact.db').execute('select username,remark,nick_name from contact') if u}
names.update({me:'我','':'未知发送者'})
files=sorted(p for p in (db/'message').glob('*.db') if re.fullmatch(r'(biz_)?message_\d+\.db',p.name))
def digest(u):return hashlib.md5(u.encode()).hexdigest()
lookup={digest(u):u for u in names}
biz=set()
for p in files:
    c=connect(p)
    for u, in c.execute('select user_name from Name2Id where user_name is not null'):
        lookup[digest(u)]=u
    if p.name.startswith('biz'):
        biz.update(t[4:] for t, in c.execute("select name from sqlite_master where type='table' and name glob 'Msg_*'"))
    c.close()
skip=tuple('gh_ qqmail fmessage medianote floatbottle newsapp brandsessionholder brandservicesessionholder notifymessage opencustomerservicemsg notification_messages userexperience_alarm helper_folders placeholder_foldgroup @helper_folders @placeholder_foldgroup'.split())
def kind(u,h):
    if u.endswith('@chatroom'):return 2
    if h in biz or u.startswith(skip) or u in (me,'weixin','filehelper','exmail_tool') or '@' in u or 'service_' in u or u==h:return 3
    return 1
types={1:0,3:1,47:2,34:3,43:4,49:5,50:6,42:7,48:8,10000:9,10002:9}
chats={}
from body import extract,stats
items=[]
counts=collections.Counter()
for p in files:
    c=connect(p)
    users={i:people.setdefault(u or '',len(people)) for i,u in c.execute('select rowid,user_name from Name2Id')}
    for t, in c.execute("select name from sqlite_master where type='table' and name glob 'Msg_*'"):
        if not re.fullmatch('Msg_[a-f0-9]{32}',t):continue
        h=t[4:]
        u=lookup.get(h,h)
        for ts,s,k,seq,raw,flag in c.execute(f'select create_time,real_sender_id,local_type,sort_seq,cast(message_content as blob),WCDB_CT_message_content from {t}'):
            if u not in chats:chats[u]=[len(chats),names.get(u,u),kind(u,h)]
            i,_,g=chats[u]
            a=users.get(s,1)
            counts[g,a==0]+=1
            typ=types.get(k&65535,10)
            if k==244813135921:typ=11
            items.append((ts,seq or 0,i,a,typ,extract(raw,5 if typ==11 else typ,g==2,flag)))
    
    c.close()
if not counts[1,True]:raise ValueError('无法确认本人账号，请核对 WECHAT_SELF')
items.sort(key=lambda r:r[:2])
rows=bytearray()
for ts,seq,i,a,typ,txt in items:rows.extend(struct.pack('<IHHB',ts,i,a,typ))
print(stats)
used=set(struct.unpack_from('<H',rows,i)[0] for i in range(6,len(rows),9))
payload=[list(chats.values()),[names.get(u,u) if i in used else '' for u,i in people.items()],base64.b64encode(gzip.compress(rows,5)).decode()]
payload.append(base64.b64encode(gzip.compress(json.dumps([v[-1] for v in items],ensure_ascii=False).encode(),4)).decode())
with tempfile.NamedTemporaryFile('w',dir=root,delete=False) as f:
    f.write('const archive='+json.dumps(payload,ensure_ascii=False))
os.replace(f.name,root/'data.js')
print(len(files),len(chats),len(rows)//9,counts)

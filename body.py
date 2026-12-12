import re,html,zstandard
from collections import Counter
stats=Counter()
decoder=zstandard.ZstdDecompressor()
def extract(raw,typ,group,flag):
    if not raw:return ''
    if flag==4 or raw.startswith(b'\x28\xb5\x2f\xfd'):
        try:raw=decoder.decompress(raw,max_output_size=16777216)
        except zstandard.ZstdError:
            stats['failed']+=1
            return ''
    txt=raw.decode('utf8','replace').replace('\x00','').strip()
    if group:txt=re.sub(r'^[\w@.-]+:\r?\n','',txt)
    if typ==0:
        stats['text']+=1
        return txt
    def tag(name):
        v=re.search('<'+name+r'(?:\s[^>]*)?>(.*?)</'+name+'>',txt,re.S|re.I)
        return html.unescape(v[1].removeprefix('<![CDATA[').removesuffix(']]>').strip()) if v else ''
    if typ==2:
        m=re.search(r'\bmd5="([0-9a-fA-F]{32})"',txt)
        return m[1].lower() if m else ''
    if typ==5:
        title=tag('title')
        if tag('type')=='57' and title:stats['reply']+=1
        return title
    if typ==9 and not txt.startswith('<'):return txt
    return tag('plain') or tag('content')[:180] if typ==9 else ''

"""Render trusted layout and escaped report text locally with Chromium."""
import html
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

STYLE = """
@page{size:A4;margin:18mm 17mm 18mm;
 @top-left{content:"WeTrace    /    语迹";color:#146456;font:600 9pt system-ui}
 @top-right{content:"会话分析    ·    私人存档";color:#57716b;font:9pt system-ui}
 @bottom-left{content:"AI 分析仅供参考    ·    方括号对应样本消息编号";color:#57716b;font:8.5pt system-ui}
 @bottom-right{content:counter(page)"   /   "counter(pages);color:#146456;font:10pt system-ui}}
*{box-sizing:border-box;-webkit-print-color-adjust:exact}
body{margin:0;color:#1b3232;font:11.5pt/1.65 "PingFang SC",system-ui;overflow-wrap:anywhere}
header{border-top:3px solid #126954;padding:12px 0 8px}
h1{font:600 23pt/1.4 "PingFang SC",system-ui;margin:0 0 4px}
small{color:#506b67;font-size:10pt}
h2,h3{break-after:avoid;color:#105e50;margin:16px 0 7px;line-height:1.4}
h2{font-size:16pt}h3{font-size:13pt}p{margin:6px 0;orphans:3;widows:3}
b{font-weight:600;color:#142f2c}
i{color:#167562;font:8.5pt/1.4 system-ui;white-space:nowrap;margin-left:2px}
table{border-collapse:collapse;width:100%;font-size:10.4pt;line-height:1.53;margin:9px 0 13px}
tr{break-inside:avoid}th,td{padding:6px 8px;text-align:left;vertical-align:top;border-bottom:1px solid #d6e3df}
th{background:#195b51;color:white;font-weight:500}
tbody tr:nth-child(even){background:#f0f6f4}
td:first-child{font-weight:600;color:#15594e;width:20%}
table.four td:nth-child(2){width:15%}table.four td:nth-child(3){width:21%}
.newpage{break-before:page}
"""

def inline(text):
    text = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', html.escape(text))
    return re.sub(r'\[(\d+)\]', r'<i>[\1]</i>', text)


def markup(text, breaks=()):
    lines = text.splitlines()
    parts = []
    n = 0
    while n < len(lines):
        line = lines[n].strip()
        n += 1
        if not line or line == '---':
            continue
        cls = ' class="newpage"' if line in breaks else ''
        if line.startswith('|') and n<len(lines) and re.fullmatch(r'[| :\-]+', lines[n]) and '-' in lines[n]:
            def row(value, tag):
                return '<tr>'+''.join(f'<{tag}>{inline(c.strip())}</{tag}>' for c in value.strip().strip('|').split('|'))+'</tr>'
            typ = 'four' if line.count('|') == 5 else 'three'
            parts.append(f'<table class="{typ}"><thead>'+row(line,'th')+'</thead><tbody>')
            n += 1
            while n<len(lines) and lines[n].strip().startswith('|'):
                parts.append(row(lines[n],'td'))
                n += 1
            parts.append('</tbody></table>')
        else:
            tag = 'h2' if line.startswith(('# ', '## ')) else 'h3' if line.startswith('### ') else 'p'
            content = re.sub(r'^#{1,3} ', '', line)
            if content.startswith('- '):
                content = '• '+content[2:]
            parts.append(f'<{tag}{cls}>'+inline(content)+f'</{tag}>')
    return ''.join(parts)


def pdf(title, subtitle, text, breaks=()):
    browser = next((shutil.which(p) for p in ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                    'google-chrome','chromium','chrome','chromium-browser'] if shutil.which(p)), None)
    if not browser:
        raise FileNotFoundError('Chrome')
    page = """<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
    <title>WeTrace</title><style>"""+STYLE+'</style><body><header><h1>'+html.escape(title)+'</h1><small>'+html.escape(subtitle)+'</small></header>'+markup(text,breaks)+'</body></html>'
    with tempfile.TemporaryDirectory() as directory:
        src = Path(directory)/'report.html'
        src.write_text(page, encoding='utf-8')
        dest = src.with_suffix('.pdf')
        subprocess.run([browser, '--headless', '--disable-background-networking', '--disable-extensions',
                        '--no-first-run','--no-pdf-header-footer','--user-data-dir='+directory+'/profile',
                        '--print-to-pdf='+str(dest),src.as_uri()], capture_output=True, check=True, timeout=45)
        return dest.read_bytes()

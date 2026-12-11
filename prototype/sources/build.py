"""把 hub.html + a.html + b.html 打包成自包含的 index.html（样式、脚本、Logo 全内联，A/B 用 srcdoc 嵌入）。
改完源文件后运行：python3 prototype/sources/build.py"""
import base64, json, os, re
D = os.path.dirname(os.path.abspath(__file__))
rd = lambda p: open(os.path.join(D, p), encoding='utf-8').read()

def inline(html):
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: '<style>' + rd(m.group(1)) + '</style>', html)
    html = re.sub(r'<script src="([^"]+)"></script>', lambda m: '<script>' + rd(m.group(1)).replace('</script', '<\\/script') + '</script>', html)
    def img(m):
        data = base64.b64encode(open(os.path.join(D, m.group(1)), 'rb').read()).decode()
        return 'src="data:image/svg+xml;base64,' + data + '"'
    return re.sub(r'src="(\.\./[^"]+\.svg)"', img, html)

pages = {v: inline(rd(v + '.html')) for v in ('a', 'b')}
hub = inline(rd('hub.html'))
# iframe 改成 srcdoc：参数通过 window.__Q 传给 shared.js
hub = hub.replace("if ($('#frame').getAttribute('src') !== src) $('#frame').src = src;",
  "if ($('#frame').dataset.k !== src) { $('#frame').dataset.k = src; $('#frame').srcdoc = PAGES[st.v].replace('<head>', '<head><script>window.__Q=' + JSON.stringify(src.split('?')[1]) + '<\\/script>'); }")
hub = hub.replace("$('#open').href = src;", "$('#open').onclick = (e) => { e.preventDefault(); const w = window.open(); w.document.write($('#frame').srcdoc); w.document.close(); };")
hub = hub.replace('<script>\nconst V = {', '<script>\nconst PAGES = ' + json.dumps(pages, ensure_ascii=False).replace('</script', '<\\/script') + ';\nconst V = {', 1)
open(os.path.join(D, 'index.html'), 'w', encoding='utf-8').write(hub)
print('index.html', len(hub) // 1024, 'KB')

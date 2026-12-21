from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
web=Path(__file__).resolve().parent
public=web.parent
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):
        super().__init__(*a,directory=str(public),**kw)
    def end_headers(self):
        self.send_header("Cache-Control","no-store")
        super().end_headers()
    def do_GET(self):
        url=urlsplit(self.path).path
        if url in ['/play/after']:
            name='game'
            data=(public/'play/index.html').read_bytes().replace(b'./flight.js',('./'+name+'.test.js').encode())
            typ='text/html'
        elif url in ['/play/game.test.js']:
            data=(web/Path(url).name).read_bytes()
            typ='application/javascript'
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type',typ)
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
ThreadingHTTPServer(('127.0.0.1',18766),Handler).serve_forever()

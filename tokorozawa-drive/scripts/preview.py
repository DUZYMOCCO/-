"""Standalone local game preview. No hub SW, no external listener."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
import sys
import webbrowser
game=Path(__file__).resolve().parents[1]
class Preview(SimpleHTTPRequestHandler):
 def __init__(self,*a,**kwargs):super().__init__(*a,directory=game.parent,**kwargs)
 def log_message(self,*args):pass
 def send_head(self):
  target=Path(self.translate_path(urlsplit(self.path).path)).resolve()
  if not target.is_file() or not (target.is_relative_to(game) or target.is_relative_to(game.parent/'common')):
   return self.send_error(404)
  return super().send_head()
 def end_headers(self):
  self.send_header('Cache-Control','no-cache')
  super().end_headers()
if __name__=='__main__':
 with ThreadingHTTPServer(('127.0.0.1',0),Preview) as server:
  address=f'http://127.0.0.1:{server.server_port}/{game.name}/preview.html'
  if '--yura' in sys.argv: address += '#yura'
  print(address,'\n終了は Ctrl+C またはこのウィンドウを閉じてください。')
  webbrowser.open(address)
  try:server.serve_forever()
  except KeyboardInterrupt:pass

# Run after build with Python Playwright and Chromium installed, from repository root.
import os
from pathlib import Path
import subprocess,time
from playwright.sync_api import sync_playwright
servers=[subprocess.Popen(cmd,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) for cmd in [['python','-m','http.server','4718','--bind','127.0.0.1','-d','dist'],['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4719']]]
try:
 with sync_playwright() as w:
  b=w.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox'])
  c=b.new_context()
  c.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:') else r.abort())
  p=c.new_page()
  p.on('pageerror',lambda e:print('error',e))
  p.goto('http://127.0.0.1:4718/',wait_until='domcontentloaded')
  p.wait_for_function("navigator.serviceWorker.controller!==null",timeout=7000)
  p.close()
  c.set_offline(True)
  p=c.new_page()
  p.goto('http://127.0.0.1:4718/',wait_until='domcontentloaded')
  p.wait_for_selector('#root > *',timeout=5000)
  print('Offline:',p.locator('body').inner_text()[:65])
  c.set_offline(False)
  p.goto('http://127.0.0.1:4719/src/index.css',wait_until='domcontentloaded')
  print(p.evaluate(Path(__file__).with_name('ov008.browser.js').read_text()))
  p.reload()
  print(p.evaluate(Path(__file__).with_name("ov009.browser.js").read_text()))
  print(p.evaluate(Path(__file__).with_name("ov012.browser.js").read_text()))
  from ov010 import swap_test
  swap_test(c,"http://127.0.0.1:4719/src/index.css")
finally:
 for s in servers:s.terminate()

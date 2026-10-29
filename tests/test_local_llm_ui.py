"""Offline LLM UI regressions using a fake native engine (no model binary)."""
import base64
from pathlib import Path
import unittest
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'app/src/main/assets'

def render_with_inline_scripts(page):
    html=(ASSETS/'index.html').read_text(encoding='utf-8')
    for name in ('assistant.js','finance-facts.js','monthly-budget.js','category-budget.js','savings-goals.js','savings-forecast.js','fixed-reminders.js'):
        html=html.replace('<script src="'+name+'"></script>',
            '<script>'+(ASSETS/name).read_text(encoding='utf-8')+'</script>')
    icon=base64.b64encode((ASSETS/'app_icon.png').read_bytes()).decode()
    html=html.replace('src="app_icon.png"','src="data:image/png;base64,'+icon+'"')
    page.set_content(html,wait_until='load')

class LocalLlmUiTests(unittest.TestCase):
    def test_fallback_and_no_unverified_amounts(self):
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                errors=[];requests=[]
                page.on('pageerror',lambda e: errors.append(str(e)))
                page.on('request',lambda request: requests.append(request.url))
                page.goto('about:blank')
                page.evaluate("""() => {
                  const memory=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,String(v)),
                    removeItem:k=>memory.delete(k)
                  }});
                  window.__asked=[];
                  window.HaushaltsLLM={
                    status:()=>JSON.stringify({installed:true,bytes:131072000,backend:'CPU'}),
                    ask:(q,facts)=>{
                      window.__asked.push({q,facts});
                      setTimeout(()=>onLocalModelAnswer(true,
                        'Eine Reserve schützt vor ungeplanten Ausgaben.'),0);
                    },
                    selectModel:()=>{},removeModel:()=>{}
                  };
                }""")
                render_with_inline_scripts(page)
                page.locator('#nav [data-page="ai"]').click()
                page.locator('#aiInput').fill('Was ist der Unterschied zwischen Budget und Reserve?')
                page.locator('#aiForm button').click()
                page.get_by_text('Lokale KI-Erklärung (nicht geprüft):',exact=False).wait_for()
                asked=page.evaluate('window.__asked')
                self.assertEqual(len(asked),1)
                self.assertIn('Budget',asked[0]['q'])
                self.assertNotIn('iban',asked[0]['facts'].lower())
                self.assertNotIn('transactions',asked[0]['facts'].lower())
                self.assertIn('Eine Reserve schützt',page.locator('#aiMessages').inner_text())
                # Generated monetary numbers are refused, not displayed as facts.
                page.evaluate("onLocalModelAnswer(true,'Du hast 3.000 Euro verfügbar.')")
                chat=page.locator('#aiMessages').inner_text()
                self.assertIn('unterdrückt',chat)
                self.assertNotIn('3.000 Euro',chat)
                page.evaluate("onLocalModelAnswer(true,'Du hast ٥٠٠ Euro verfügbar.')")
                self.assertNotIn('٥٠٠ Euro',page.locator('#aiMessages').inner_text())
                self.assertEqual(requests,[])
                self.assertEqual(errors,[])
            finally:
                browser.close()

    def test_no_model_keeps_rule_based_chat(self):
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                page.goto('about:blank')
                page.evaluate("""() => {
                  const memory=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,String(v)),
                    removeItem:k=>memory.delete(k)
                  }});
                }""")
                render_with_inline_scripts(page)
                page.locator('#nav [data-page="ai"]').click()
                self.assertIn('Kein KI-Modell',page.locator('#localModelStatus').inner_text())
                page.locator('#aiInput').fill('Was kannst du?')
                page.locator('#aiForm button').click()
                self.assertIn('regelbasierter Finanzassistent',
                    page.locator('.chat-assistant').last.inner_text())
            finally:
                browser.close()


    def test_model_dialogs_and_private_inputs(self):
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                page.goto('about:blank')
                page.evaluate("""() => {
                  const mem=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>mem.get(k)||null,setItem:(k,v)=>mem.set(k,String(v)),
                    removeItem:k=>mem.delete(k)
                  }});
                  window.__importCalls=0;window.__removeCalls=0;window.__asked=[];
                  window.HaushaltsLLM={
                    status:()=>JSON.stringify({installed:true,bytes:131072000,backend:'CPU'}),
                    ask:(q,f)=>window.__asked.push({q,f}),
                    selectModel:()=>window.__importCalls++,
                    removeModel:()=>window.__removeCalls++
                  };
                }""")
                render_with_inline_scripts(page)
                page.locator('#nav [data-page="ai"]').click()
                page.get_by_role('button',name='Lokales .litertlm-Modell auswählen').click()
                self.assertEqual(page.evaluate('window.__importCalls'),0)
                page.get_by_role('button',name='Abbrechen').click()
                self.assertEqual(page.evaluate('window.__importCalls'),0)
                page.get_by_role('button',name='Lokales .litertlm-Modell auswählen').click()
                page.get_by_role('button',name='Datei auswählen').click()
                self.assertEqual(page.evaluate('window.__importCalls'),1)
                page.get_by_role('button',name='Lokales Modell entfernen').click()
                self.assertEqual(page.evaluate('window.__removeCalls'),0)
                page.locator('#modelRemoveConfirm').click()
                self.assertEqual(page.evaluate('window.__removeCalls'),1)
                # A previous bug removed ALL spaces before testing for word
                # boundaries: a preceding word swallowed the IBAN prefix.
                for question in (
                    'Wie ist meine IBAN DE89 3704 0044 0532 0130 00?',
                    'Prüfe IBAN DE89370400440532013000',
                    'Prüfe IBAN DE89-3704-0044-0532-0130-00'
                ):
                    page.locator('#aiInput').fill(question)
                    page.locator('#aiForm button').click()
                    self.assertEqual(page.evaluate('window.__asked'),[])
                self.assertIn('Sensible Konto-',page.locator('#aiMessages').inner_text())
            finally:
                browser.close()


    def test_native_rejection_clears_busy_and_allows_next_question(self):
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                errors=[]
                page.on('pageerror',lambda error: errors.append(str(error)))
                page.goto('about:blank')
                page.evaluate("""() => {
                  const mem=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>mem.get(k)||null,setItem:(k,v)=>mem.set(k,String(v)),
                    removeItem:k=>mem.delete(k)
                  }});
                  window.__asked=[];
                  window.HaushaltsLLM={
                    status:()=>JSON.stringify({installed:true,bytes:131072000,backend:'CPU'}),
                    ask:(question,facts)=>window.__asked.push({question,facts}),
                    selectModel:()=>{},removeModel:()=>{}
                  };
                }""")
                render_with_inline_scripts(page)
                page.locator('#nav [data-page="ai"]').click()
                page.locator('#aiInput').fill('Kannst du meine Ausgaben erklären?')
                page.locator('#aiForm button').click()
                self.assertTrue(page.evaluate('llmRequestPending'))
                self.assertEqual(len(page.evaluate('window.__asked')),1)
                page.evaluate("onLocalModelAnswer(false,'Entsperren erforderlich')")
                self.assertFalse(page.evaluate('llmRequestPending'))
                self.assertIn('nicht verfügbar',page.locator('#aiMessages').inner_text())
                page.locator('#aiInput').fill('Kannst du meine Einnahmen erklären?')
                page.locator('#aiForm button').click()
                self.assertTrue(page.evaluate('llmRequestPending'))
                self.assertEqual(len(page.evaluate('window.__asked')),2)
                page.evaluate("onLocalModelAnswer(true,'Deine Rücklagen lassen sich stärken.')")
                self.assertFalse(page.evaluate('llmRequestPending'))
                self.assertIn('Lokale KI-Erklärung (nicht geprüft)',page.locator('#aiMessages').inner_text())
                self.assertEqual(errors,[])
            finally:
                browser.close()

if __name__=='__main__':
    unittest.main()

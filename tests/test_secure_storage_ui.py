"""Browser/UI contract tests with mocked Android bridges (not native crypto tests)."""
import base64
import os
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ASSETS=Path(__file__).resolve().parents[1]/'app/src/main/assets'

def load_app(page):
    html=(ASSETS/'index.html').read_text(encoding='utf-8')
    html=html.replace('<script src="assistant.js"></script>',
        '<script>'+(ASSETS/'assistant.js').read_text(encoding='utf-8')+'</script>')
    html=html.replace('<script src="finance-facts.js"></script>',
        '<script>'+(ASSETS/'finance-facts.js').read_text()+'</script>')
    for name in ('monthly-budget.js','category-budget.js','savings-goals.js','savings-forecast.js','fixed-reminders.js'):
        html=html.replace('<script src="'+name+'"></script>',
            '<script>'+(ASSETS/name).read_text(encoding='utf-8')+'</script>')
    logo=base64.b64encode((ASSETS/'app_icon.png').read_bytes()).decode('ascii')
    html=html.replace('src="app_icon.png"', 'src="data:image/png;base64,'+logo+'"')
    page.set_content(html, wait_until='load')

class SecureStorageUiTests(unittest.TestCase):
    def test_legacy_data_migrates_once_into_android_store(self):
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,
                executable_path='/usr/bin/chromium' if os.path.isfile('/usr/bin/chromium') else None,
                args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                page.goto('about:blank')
                page.evaluate("""() => {
                  const old={schema:2,entries:[{id:'abc',date:'2026-10-01',type:'expense',
                    category:'Lebensmittel',amount:35}],
                    fixedExpenses:[],fixedIncome:[],accounts:[]};
                  const map=new Map([['de.haushaltsbuch.v1', JSON.stringify(old)]]);
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>map.get(k)||null,
                    setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)
                  }});
                  window.__nativeValue=null; window.__writes=0;
                  window.HaushaltsSecureStore={
                    read:()=>window.__nativeValue===null?'EMPTY':'OK:'+window.__nativeValue,
                    write:json=>{window.__writes++;window.__nativeValue=json;return true}
                  };
                }""")
                load_app(page)
                result=page.evaluate("""() => ({
                  entries:data.entries.length,amount:data.entries[0].amount,
                  legacy:localStorage.getItem('de.haushaltsbuch.v1'),
                  marker:localStorage.getItem('de.haushaltsbuch.secure.migrated'),
                  writes:window.__writes,blocked:storageBlocked
                })""")
                self.assertEqual(result,dict(entries=1,amount=35,legacy=None,
                                             marker='1',writes=1,blocked=False))
            finally:
                browser.close()

    def test_unreadable_storage_blocks_writes_and_empty_fallback(self):
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,
                executable_path='/usr/bin/chromium' if os.path.isfile('/usr/bin/chromium') else None,
                args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                page.goto('about:blank')
                page.evaluate("""() => {
                  const map=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>map.get(k)||null,
                    setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)
                  }});
                  window.__writes=0;
                  window.HaushaltsSecureStore={
                    read:()=> 'ERR:unreadable',
                    write:()=>{window.__writes++;return true}
                  };
                }""")
                load_app(page)
                result=page.evaluate("""() => ({
                  blocked:storageBlocked,
                  saved:transaction(()=>data.entries.push({id:'no',amount:5})),
                  writes:window.__writes,
                  error:document.getElementById('errorMessage').textContent
                })""")
                self.assertTrue(result['blocked'])
                self.assertFalse(result['saved'])
                self.assertEqual(result['writes'],0)
                self.assertIn('Speichern gesperrt',result['error'])
            finally:
                browser.close()

    def test_encrypted_backup_dialog_never_shows_plaintext(self):
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,
                executable_path='/usr/bin/chromium' if os.path.isfile('/usr/bin/chromium') else None,
                args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                page.goto('about:blank')
                page.evaluate("""() => {
                  const map=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>map.get(k)||null,
                    setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)
                  }});
                  window.__encrypted='';window.__saved='';
                  window.HaushaltsBackup={
                    encrypt:(plain,pw)=>{window.__secretPlain=plain;window.__encrypted='HBK1:TESTONLY';return window.__encrypted},
                    decrypt:(raw,pw)=>raw==='HBK1:TESTONLY'?'OK:'+window.__secretPlain:'ERR:wrong-password-or-corrupt',
                    saveEncrypted:raw=>window.__saved=raw,
                    openEncrypted:()=>{}
                  };
                }""")
                load_app(page)
                page.evaluate("""() => transaction(()=>data.entries.push({
                  id:'food',date:'2026-10-01',type:'expense',category:'Lebensmittel',amount:35}))""")
                page.locator('#nav [data-page="more"]').click()
                page.get_by_role('button',name='Verschlüsselte Sicherung erstellen').click()
                page.locator('#bkPassword').fill('mEinSehrLangesTestPasswort')
                page.locator('#bkRepeat').fill('mEinSehrLangesTestPasswort')
                page.locator('#encryptBackupForm button').click()
                self.assertEqual(page.locator('#backupText').input_value(),'HBK1:TESTONLY')
                self.assertNotIn('Lebensmittel',page.locator('#backupText').input_value())
                page.get_by_role('button',name='Als Datei speichern').click()
                self.assertEqual(page.evaluate('window.__saved'),'HBK1:TESTONLY')
                page.get_by_role('button',name='Schließen').click()
                page.get_by_role('button',name='Verschlüsselte Sicherung wiederherstellen').click()
                page.locator('#encryptedImportText').fill('HBK1:TESTONLY')
                page.locator('#encryptedImportPassword').fill('mEinSehrLangesTestPasswort')
                page.get_by_role('button',name='Entschlüsseln und prüfen').click()
                self.assertIn('1 Buchungen',page.locator('#sheet').inner_text())
                page.get_by_role('button',name='Ja, ersetzen').click()
                self.assertEqual(page.evaluate('data.entries.length'),1)
            finally:
                browser.close()


    def test_automatic_backup_schedule_and_disable_ui(self):
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,
                executable_path='/usr/bin/chromium' if os.path.isfile('/usr/bin/chromium') else None,
                args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                errors=[]
                page.on('pageerror', lambda e: errors.append(str(e)))
                page.goto('about:blank')
                page.evaluate("""() => {
                  const map=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,String(v)),
                    removeItem:k=>map.delete(k)
                  }});
                  window.__scheduled=null;window.__disabled=false;
                  window.__status={enabled:false,frequency:'off',weekday:1,hour:20,minute:0,keep:14,
                    lastSuccess:0,lastError:''};
                  window.HaushaltsBackup={
                    automaticStatus:()=>JSON.stringify(window.__status),
                    chooseAutomaticFolder:(frequency,weekday,hour,minute,keep,password)=>{
                      window.__scheduled={frequency,weekday,hour,minute,keep,password};
                    },
                    disableAutomatic:()=>{window.__disabled=true;
                      window.__status.enabled=false;return 'OK';}
                  };
                }""")
                load_app(page)
                page.locator('#nav [data-page="more"]').click()
                page.get_by_role('button',name='Automatische Sicherung einstellen').click()
                self.assertEqual(page.locator('#autoEnableFields').evaluate(
                    "(el)=>getComputedStyle(el).display"),'none')
                page.locator('#autoFrequency').select_option('weekly')
                page.locator('#autoWeekday').select_option('1')  # Sunday
                page.locator('#autoTime').fill('21:30')
                page.locator('#autoKeep').select_option('7')
                # Short password is rejected before opening Android's folder picker.
                page.locator('#autoPassword').fill('short')
                page.locator('#autoPasswordRepeat').fill('short')
                page.locator('#autoSave').click()
                self.assertIsNone(page.evaluate('window.__scheduled'))
                page.locator('#autoPassword').fill('StrongPassphrase123')
                page.locator('#autoPasswordRepeat').fill('StrongPassphrase123')
                page.locator('#autoSave').click()
                self.assertEqual(page.evaluate('window.__scheduled'),
                    dict(frequency='weekly',weekday=1,hour=21,minute=30,keep=7,
                         password='StrongPassphrase123'))
                self.assertNotIn('StrongPassphrase123',
                    page.evaluate("JSON.stringify(localStorage)"))
                # The password fields disappear immediately after the native request.
                self.assertEqual(page.locator('#autoPassword').count(),0)
                page.get_by_role('button',name='Automatische Sicherung einstellen').click()
                page.locator('#autoFrequency').select_option('off')
                page.locator('#autoSave').click()
                self.assertTrue(page.evaluate('window.__disabled'))
                self.assertIn('ausgeschaltet',page.locator('#autoBackupStatus').inner_text())
                self.assertEqual(errors,[])
            finally:
                browser.close()

if __name__=='__main__':
    unittest.main()

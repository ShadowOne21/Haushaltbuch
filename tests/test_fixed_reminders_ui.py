"""Offline recurring fixed-cost reminder browser regression.
No Android notification permission or system alarm is used by this feature.
"""
import base64
import json
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ASSETS=Path(__file__).resolve().parents[1]/'app/src/main/assets'

class FixedReminderUiTests(unittest.TestCase):
    def test_due_day_monthly_ack_and_legacy_restore(self):
        html=(ASSETS/'index.html').read_text(encoding='utf-8')
        for name in ('assistant.js','finance-facts.js','monthly-budget.js',
                     'category-budget.js','savings-goals.js','savings-forecast.js',
                     'fixed-reminders.js'):
            html=html.replace('<script src="'+name+'"></script>',
                '<script>'+(ASSETS/name).read_text(encoding='utf-8')+'</script>')
        logo=base64.b64encode((ASSETS/'app_icon.png').read_bytes()).decode()
        html=html.replace('src="app_icon.png"','src="data:image/png;base64,'+logo+'"')
        with sync_playwright() as playwright:
            browser=playwright.chromium.launch(headless=True,args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                errors=[]; requests=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.on('request',lambda r:requests.append(r.url))
                page.goto('about:blank')
                page.evaluate("""() => {
                  const memory=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>memory.get(k)||null,
                    setItem:(k,v)=>memory.set(k,String(v)),
                    removeItem:k=>memory.delete(k)
                  }});
                }""")
                page.set_content(html,wait_until='load')
                clock=page.evaluate("""() => ({
                    year:new Date().getFullYear(),
                    month:new Date().getMonth()+1,
                    day:new Date().getDate()
                })""")
                # One legacy scheduled expense already contributes to totals.
                page.evaluate("""(y) => {
                    transaction(()=>data.fixedExpenses.push({
                      id:'legacy',year:y,name:'Alte Miete',
                      category:'Wohnen',amount:700,startMonth:1,endMonth:12
                    }));
                    renderOverview();
                }""",clock['year'])
                self.assertIn('keine fälligen Erinnerungen',
                    page.locator('#overviewReminders').inner_text())
                page.locator('#nav [data-page="fixed"]').click()
                page.locator('#fixedExpenses').locator('button').count() # legacy edit button
                page.locator('#pg-fixed button:has-text("+ Neu")').first.click()
                page.locator('#fxName').fill('Strom')
                page.locator('#fxAmount').fill('60')
                page.locator('#fxDueDay').select_option(str(clock['day']))
                page.locator('#fxReminderDays').select_option('7')
                page.locator('#fixedForm button[type="submit"]').click()
                self.assertIn('Heute fällig',
                    page.locator('#fixedRemindersStatus').inner_text())
                due=page.evaluate("""(month) => ({
                    fixed:data.fixedExpenses.find(x=>x.name==='Strom'),
                    total:metric(new Date().getFullYear(),month-1).fe,
                    entries:data.entries.length,
                    acknowledgements:data.fixedReminders.length
                })""",clock['month'])
                self.assertEqual(due['fixed']['dueDay'],clock['day'])
                self.assertEqual(due['fixed']['reminderDays'],7)
                self.assertEqual(due['total'],760)
                self.assertEqual(due['entries'],0)
                self.assertEqual(due['acknowledgements'],0)
                fid=due['fixed']['id']
                selector='#fixedRemindersStatus [data-reminder-fixed="'+fid+'"][data-reminder-month="'+str(clock['month'])+'"]'
                self.assertEqual(page.locator(selector).count(),1)
                page.locator(selector).click()
                self.assertEqual(page.evaluate('data.fixedReminders.length'),1)
                self.assertEqual(page.evaluate('data.entries.length'),0)
                self.assertEqual(page.evaluate('(m) => metric(new Date().getFullYear(),m-1).fe',clock['month']),760)
                self.assertIn('Abgehakt',page.locator('#fixedRemindersStatus').inner_text())
                self.assertIn('"fixedReminders"',page.evaluate('backupJSON()'))
                # Uncheck the reminder without inserting or deleting payments.
                page.locator(selector).click()
                self.assertEqual(page.evaluate('data.fixedReminders.length'),0)
                self.assertEqual(page.evaluate('data.entries.length'),0)
                page.locator(selector).click()
                current=json.loads(page.evaluate('backupJSON()'))
                self.assertEqual(current['fixedReminders'][0]['month'],clock['month'])
                # An invalid due date in an imported backup must be rejected.
                corrupt=json.loads(json.dumps(current))
                corrupt['fixedExpenses'][1]['dueDay']=33
                page.evaluate('(raw) => verifyImport(raw)',json.dumps(corrupt))
                self.assertEqual(page.evaluate('data.fixedReminders.length'),1)
                self.assertEqual(page.evaluate("data.fixedExpenses.find(x=>x.name==='Strom').dueDay"),clock['day'])
                # An old backup with no due day or acknowledgement list still works.
                old={'schema':2,'fixedExpenses':[{
                     'id':'legacy','year':clock['year'],'name':'Alte Miete',
                     'category':'Wohnen','amount':700,'startMonth':1,'endMonth':12
                    }],'fixedIncome':[],'entries':[],'accounts':[]}
                page.evaluate('(raw) => verifyImport(raw)',json.dumps(old))
                self.assertIn('0 abgehakte Erinnerungen',page.locator('#sheet').inner_text())
                page.locator('#sheet button:has-text("Ja, ersetzen")').click()
                self.assertEqual(page.evaluate('data.fixedReminders.length'),0)
                self.assertEqual(page.evaluate('data.fixedExpenses.length'),1)
                self.assertEqual(page.evaluate('(m) => metric(new Date().getFullYear(),m-1).fe',clock['month']),700)
                self.assertEqual(page.evaluate('data.entries.length'),0)
                self.assertEqual(errors,[])
                self.assertEqual(requests,[])
            finally:
                browser.close()

if __name__=='__main__':
    unittest.main()

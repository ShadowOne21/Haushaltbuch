"""Offline savings goals: creation, persistence, edit, adjustments, old backup and delete."""
import base64
import json
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ASSETS=Path(__file__).resolve().parents[1]/'app/src/main/assets'

class SavingsGoalsUiTests(unittest.TestCase):
    def test_goals_and_old_backup(self):
        html=(ASSETS/'index.html').read_text(encoding='utf-8')
        for name in ('assistant.js','finance-facts.js','monthly-budget.js',
                     'category-budget.js','savings-goals.js','savings-forecast.js','fixed-reminders.js'):
            html=html.replace('<script src="'+name+'"></script>',
                '<script>'+(ASSETS/name).read_text(encoding='utf-8')+'</script>')
        logo=base64.b64encode((ASSETS/'app_icon.png').read_bytes()).decode('ascii')
        html=html.replace('src="app_icon.png"','src="data:image/png;base64,'+logo+'"')
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                errors=[]; requests=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.on('request',lambda r:requests.append(r.url))
                page.goto('about:blank')
                page.evaluate("""() => {
                  const map=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>map.get(k)||null,
                    setItem:(k,v)=>map.set(k,String(v)),
                    removeItem:k=>map.delete(k)
                  }});
                }""")
                page.set_content(html,wait_until='load')
                page.locator('#nav [data-page="more"]').click()
                page.locator('#pg-more button:has-text("Öffnen")').click()
                page.locator('#pg-goals button:has-text("Neues Sparziel")').click()
                page.locator('#savingsGoalName').fill('Notreserve')
                page.locator('#savingsGoalTarget').fill('1000,00')
                page.locator('#savingsGoalDate').fill('2027-12-31')
                page.locator('#savingsGoalForm button[type="submit"]').click()
                self.assertIn('Notreserve',page.locator('#savingsGoalsList').inner_text())
                self.assertIn('1.000,00',page.locator('#savingsGoalsList').inner_text())
                self.assertIn('Noch keine monatliche Sparrate',page.locator('#savingsGoalsList').inner_text())
                page.locator('[data-goal-action="plan"]').click()
                page.locator('#savingsPlanAmount').fill('100,00')
                page.locator('#savingsPlanForm button[type="submit"]').click()
                self.assertIn('Geplante Sparrate: 100,00',page.locator('#savingsGoalsList').inner_text())
                self.assertIn('Voraussichtlich erreicht:',page.locator('#savingsGoalsList').inner_text())
                self.assertIn('10 Monate',page.locator('#savingsGoalsList').inner_text())
                page.locator('[data-goal-action="adjust"]').click()
                page.locator('#savingsAdjustAmount').fill('250,25')
                page.locator('#savingsAdjustDate').fill('2026-10-10')
                page.locator('#savingsAdjustNote').fill('Zur Seite gelegt')
                page.locator('#savingsAdjustForm button[type="submit"]').click()
                self.assertIn('250,25',page.locator('#savingsGoalsList').inner_text())
                self.assertIn('749,75',page.locator('#savingsGoalsList').inner_text())
                page.locator('[data-goal-action="adjust"]').click()
                page.locator('#savingsAdjustType').select_option('withdraw')
                page.locator('#savingsAdjustAmount').fill('50,25')
                page.locator('#savingsAdjustDate').fill('2026-10-13')
                page.locator('#savingsAdjustNote').fill('Teilbetrag entnommen')
                page.locator('#savingsAdjustForm button[type="submit"]').click()
                self.assertIn('200,00',page.locator('#savingsGoalsList').inner_text())
                page.locator('[data-goal-action="edit"]').click()
                page.locator('#savingsGoalTarget').fill('2000,00')
                page.locator('#savingsGoalForm button[type="submit"]').click()
                self.assertIn('1.800,00',page.locator('#savingsGoalsList').inner_text())
                self.assertIn('Historie: 2 datierte Einträge',page.locator('#savingsGoalsList').inner_text())
                page.locator('[data-goal-action="history"]').click()
                history_text=page.locator('#sheet').inner_text()
                self.assertIn('10.10.2026',history_text)
                self.assertIn('13.10.2026',history_text)
                self.assertIn('Zur Seite gelegt',history_text)
                self.assertIn('Teilbetrag entnommen',history_text)
                self.assertIn('−50,25',history_text)
                page.locator('#sheet button:has-text("Schließen")').click()
                saved=page.evaluate("""() => ({
                   goal:data.savingsGoals[0],entryCount:data.entries.length,
                   backup:backupJSON()
                })""")
                self.assertEqual(saved['goal']['savedCents'],20000)
                self.assertEqual(saved['goal']['targetCents'],200000)
                self.assertEqual(saved['goal']['monthlyPlanCents'],10000)
                self.assertEqual(saved['goal']['openingCents'],0)
                self.assertEqual(len(saved['goal']['movements']),2)
                self.assertEqual(saved['goal']['movements'][0]['deltaCents'],25025)
                self.assertEqual(saved['goal']['movements'][1]['deltaCents'],-5025)
                self.assertEqual(saved['entryCount'],0)
                self.assertIn('"savingsGoals"',saved['backup'])
                self.assertTrue(page.evaluate(
                    'window.SavingsGoals.validateAll(JSON.parse(backupJSON()).savingsGoals)'))
                # Older schema-2 JSON backups lack savingsGoals and remain recoverable.
                old={'schema':2,'entries':[],'fixedIncome':[],
                     'fixedExpenses':[],'accounts':[]}
                page.evaluate('(raw) => verifyImport(raw)',json.dumps(old))
                self.assertIn('0 Sparziele',page.locator('#sheet').inner_text())
                page.locator('#sheet button:has-text("Abbrechen")').click()
                self.assertEqual(page.evaluate('data.savingsGoals.length'),1)
                # Invalid imported values must be rejected without data loss.
                corrupted=json.loads(saved['backup'])
                corrupted['savingsGoals'][0]['targetCents']=-1
                page.evaluate('(raw) => verifyImport(raw)',json.dumps(corrupted))
                self.assertEqual(page.evaluate('data.savingsGoals.length'),1)
                page.locator('[data-goal-action="delete"]').click()
                self.assertIn('Konten und Buchungen bleiben unverändert',
                    page.locator('#sheet').inner_text())
                page.locator('#confirmDeleteSavingsGoal').click()
                self.assertEqual(page.evaluate('data.savingsGoals.length'),0)
                self.assertEqual(page.evaluate('data.entries.length'),0)
                # Older backups with goals but no history keep their saved amount.
                legacy={'schema':2,'entries':[],'fixedIncome':[],'fixedExpenses':[],
                        'accounts':[],'savingsGoals':[{
                          'id':'old-goal','name':'Altes Sparziel','targetCents':100000,
                          'savedCents':18000,'targetDate':''}]}
                page.evaluate('(raw) => verifyImport(raw)',json.dumps(legacy))
                self.assertIn('1 Sparziele',page.locator('#sheet').inner_text())
                page.locator('#sheet button:has-text("Ja, ersetzen")').click()
                self.assertEqual(page.evaluate('data.savingsGoals[0].savedCents'),18000)
                self.assertTrue(page.evaluate('window.SavingsGoals.validateAll(data.savingsGoals)'))
                page.locator('[data-goal-action="history"]').click()
                self.assertIn('Vorher gespart',page.locator('#sheet').inner_text())
                page.locator('#sheet button:has-text("Schließen")').click()
                page.locator('[data-goal-action="adjust"]').click()
                page.locator('#savingsAdjustAmount').fill('20,00')
                page.locator('#savingsAdjustDate').fill('2026-11-02')
                page.locator('#savingsAdjustForm button[type="submit"]').click()
                self.assertEqual(page.evaluate('data.savingsGoals[0].savedCents'),20000)
                self.assertEqual(page.evaluate('data.savingsGoals[0].openingCents'),18000)
                self.assertIn('Noch keine monatliche Sparrate',
                    page.locator('#savingsGoalsList').inner_text())
                page.locator('[data-goal-action="plan"]').click()
                page.locator('#savingsPlanAmount').fill('25,00')
                page.locator('#savingsPlanForm button[type="submit"]').click()
                self.assertEqual(page.evaluate('data.savingsGoals[0].monthlyPlanCents'),2500)
                page.locator('[data-goal-action="plan"]').click()
                page.locator('#removeSavingsPlan').click()
                self.assertEqual(page.evaluate('data.savingsGoals[0].monthlyPlanCents'),0)
                self.assertEqual(page.evaluate('data.savingsGoals[0].savedCents'),20000)
                self.assertEqual(page.evaluate('data.savingsGoals[0].movements.length'),1)
                self.assertEqual(page.evaluate('data.entries.length'),0)
                # Tampered movement totals must be rejected before restoration.
                altered=json.loads(page.evaluate('backupJSON()'))
                altered['savingsGoals'][0]['movements'][0]['deltaCents']=999999
                page.evaluate('(raw) => verifyImport(raw)',json.dumps(altered))
                self.assertEqual(page.evaluate('data.savingsGoals[0].savedCents'),20000)
                self.assertEqual(errors,[])
                self.assertEqual(requests,[])
            finally:
                browser.close()

if __name__=='__main__':
    unittest.main()

"""Run the finance engine in an isolated, network-free browser."""
import base64
import os
from pathlib import Path
import unittest
from playwright.sync_api import sync_playwright

ASSETS=Path(__file__).resolve().parents[1]/'app/src/main/assets'

class FinanceRegressionTests(unittest.TestCase):
    def test_months_accounts_offline_chat_and_date_validation(self):
        html=(ASSETS/'index.html').read_text()
        html=html.replace('<script src="assistant.js"></script>',
            '<script>'+(ASSETS/'assistant.js').read_text()+'</script>')
        html=html.replace('<script src="finance-facts.js"></script>',
            '<script>'+(ASSETS/'finance-facts.js').read_text()+'</script>')
        for name in ('monthly-budget.js','category-budget.js','savings-goals.js','savings-forecast.js','fixed-reminders.js'):
            html=html.replace('<script src="'+name+'"></script>',
                '<script>'+(ASSETS/name).read_text()+'</script>')
        logo=base64.b64encode((ASSETS/'app_icon.png').read_bytes()).decode('ascii')
        html=html.replace('src="app_icon.png"', 'src="data:image/png;base64,'+logo+'"')
        fixture={
            'schema':2,
            'fixedExpenses':[
                {'id':'rent1','name':'Miete','category':'Wohnen','amount':650,'year':2026,'startMonth':1,'endMonth':6},
                {'id':'rent2','name':'Miete','category':'Wohnen','amount':700,'year':2026,'startMonth':7,'endMonth':12}
            ],
            'fixedIncome':[],
            'entries':[
                {'id':'fuel','date':'2026-07-01','type':'expense','category':'Auto','subcategory':'Kraftstoff','amount':80},
                {'id':'refund','date':'2026-07-02','type':'refund','category':'Auto','subcategory':'Kraftstoff','amount':20},
                {'id':'move','date':'2026-07-03','type':'transfer','amount':200,'fromAccountId':'bank','toAccountId':'cash'}
            ],
            'accounts':[
                {'id':'bank','name':'Girokonto','kind':'bank','openingBalance':1000},
                {'id':'cash','name':'Geldtasche','kind':'cash','openingBalance':100}
            ]
        }
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,
                executable_path='/usr/bin/chromium' if os.path.isfile('/usr/bin/chromium') else None,
                args=['--no-sandbox'])
            try:
                page=browser.new_page(locale='de-DE')
                errors=[]; requests=[]
                page.on('pageerror',lambda e: errors.append(str(e)))
                page.on('request',lambda r: requests.append(r.url))
                page.goto('about:blank')
                page.evaluate("""() => {
                  const m=new Map();
                  Object.defineProperty(window,'localStorage',{configurable:true,value:{
                    getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),
                    removeItem:k=>m.delete(k)
                  }});
                }""")
                page.evaluate('(d)=>localStorage.setItem("de.haushaltsbuch.v1",JSON.stringify(d))',fixture)
                page.set_content(html,wait_until='load')
                result=page.evaluate("""() => ({
                    jan:metric(2026,0).fe,
                    jul:metric(2026,6).fe,
                    year:fixedYearSum('expense',2026),
                    other:fixedYearSum('expense',2027),
                    expense:metric(2026,6).exp,
                    cash:data.accounts.reduce((s,a)=>s+accountBalance(a.id),0),
                    fake:validDate('2026-02-30'),
                    leap:validDate('2024-02-29')
                })""")
                self.assertEqual(result,dict(jan=650,jul=700,year=8100,other=0,
                    expense=760,cash=1100,fake=False,leap=True))
                page.locator('#nav [data-page="ai"]').click()
                page.locator('#aiInput').fill('Wie hoch waren meine Fixkosten 2026?')
                page.locator('#aiForm button').click()
                self.assertIn('8.100,00',page.locator('.chat-assistant').last.inner_text())
                # Drill down from annual category totals to included fixed costs.
                page.locator('#nav [data-page="overview"]').click()
                page.evaluate('chooseYear(2026)')
                page.locator('#annualCategories [data-category-detail="Wohnen"]').click()
                detail=page.locator('#sheet').inner_text()
                self.assertIn('8.100,00',detail)
                self.assertIn('Geplante Fixkosten',detail)
                page.locator('#sheet button').last.click()
                # A refund offsets the category's actual expense; transfers do not count.
                page.locator('#nav [data-page="month"]').click()
                page.evaluate('selectedMonth=6;renderMonth()')
                page.locator('#monthCategories [data-category-detail="Auto"]').click()
                detail=page.locator('#sheet').inner_text()
                self.assertIn('60,00',detail)
                self.assertIn('Rückerstattung',detail)
                self.assertIn('80,00',detail)
                self.assertIn('20,00',detail)
                page.locator('#sheet button').last.click()
                # Editing must keep the assigned accounts and therefore the balances.
                accounts=page.evaluate("""() => {
                  data.entries.push({id:'edit',date:'2026-07-04',type:'expense',category:'Auto',
                    subcategory:'Kraftstoff',amount:19.99,accountId:'bank'});
                  const balances=()=>['bank','cash'].map(accountBalance), before=balances();
                  const saveUnchanged=id=>{loadEditTx(id);
                    const chosen=['txAccount','txFromAccount','txToAccount'].map(x=>$(x).value);
                    $('txForm').requestSubmit();return chosen};
                  const expense=saveUnchanged('edit'),transfer=saveUnchanged('move'),after=balances();
                  navigate('add');const fresh=$('txAccount').value;
                  data.entries=data.entries.filter(e=>e.id!=='edit');
                  selectedMonth=6;navigate('month');
                  return {before,after,expense,transfer,fresh};
                }""")
                self.assertEqual(accounts['expense'][0],'bank')
                self.assertEqual(accounts['transfer'][1:],['bank','cash'])
                self.assertEqual(accounts['before'],accounts['after'])
                self.assertEqual(accounts['fresh'],'')
                # Monthly total is 700 planned rent + 80 fuel - 20 refund.
                page.locator('button:has-text("Limit festlegen")').click()
                page.locator('#monthBudgetAmount').fill('900,00')
                page.locator('#monthBudgetForm button[type="submit"]').click()
                self.assertIn('140,00',page.locator('#monthBudgetStatus').inner_text())
                # Category Auto = 60 EUR net; a 50 EUR limit is exceeded by 10.
                page.locator('#addCategoryBudget').click()
                page.locator('#categoryBudgetCategory').select_option('Auto')
                page.locator('#categoryBudgetAmount').fill('50,00')
                page.locator('#categoryBudgetForm button[type="submit"]').click()
                category_text=page.locator('#categoryBudgetStatus').inner_text()
                self.assertIn('Auto',category_text)
                self.assertIn('Überschritten um 10,00',category_text)
                page.locator('#addCategoryBudget').click()
                page.locator('#categoryBudgetCategory').select_option('Wohnen')
                page.locator('#categoryBudgetAmount').fill('800,00')
                page.locator('#categoryBudgetForm button[type="submit"]').click()
                self.assertIn('Achtung: nur 100,00',page.locator('#categoryBudgetStatus').inner_text())
                saved=page.evaluate("""() => JSON.parse(localStorage.getItem('de.haushaltsbuch.v1'))""")
                self.assertEqual(len(saved['budgets']),1)
                self.assertEqual(len(saved['categoryBudgets']),2)
                self.assertEqual(saved['budgets'][0]['limitCents'],90000)
                self.assertEqual(saved['categoryBudgets'][0]['limitCents'],5000)
                self.assertIn('"categoryBudgets"',page.evaluate('backupJSON()'))
                # Other months and years must not inherit any of these limits.
                page.evaluate('selectedMonth=7;renderMonth()')
                self.assertIn('Noch keine Kategorienlimits',page.locator('#categoryBudgetStatus').inner_text())
                page.evaluate('selectedMonth=6;chooseYear(2027)')
                self.assertIn('Noch keine Kategorienlimits',page.locator('#categoryBudgetStatus').inner_text())
                page.evaluate('chooseYear(2026)')
                # Removing a limit never removes a transaction.
                page.locator('#categoryBudgetStatus [data-edit-category-budget="Auto"]').click()
                page.locator('#removeCategoryBudget').click()
                page.locator('#confirmRemoveCategoryBudget').click()
                self.assertEqual(page.evaluate('data.entries.length'),3)
                self.assertEqual(page.evaluate('data.categoryBudgets.length'),1)
                self.assertEqual(requests,[])
                self.assertEqual(errors,[])
            finally:
                browser.close()

if __name__=='__main__':
    unittest.main()

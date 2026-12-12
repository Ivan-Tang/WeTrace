// Run with Playwright installed: node test_report.cjs
// Exercise both history wire formats with only the synthetic demo archive.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')

async function run(){
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage()
  const source=await fs.readFile(__dirname+'/demo.html','utf8')
  const demo=source.replace("connect-src 'none'","connect-src 'self'")
   .replace('<title>','<meta name="model" content="Test"><title>')
  await page.route('http://127.0.0.1/**',route=>{
   const path=new URL(route.request().url()).pathname
   if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:demo})
   if(path==='/history')return route.fulfill({json:turns})
   return route.abort()
  })
  const turns=[
   {id:1,question:'旧版',answer:'## 标题\n**文字** <img src=x> [1]\n|日期|说明|\n|---|---|\n|今天|样本|'},
   {id:2,question:'新版',markup:'<p><b>文字</b> <i>[2]</i></p><table><tr><td>说明</td></tr></table>'},
   {id:3,question:'缺失'}
  ]
  await page.goto('http://127.0.0.1/#analysis=0,1,,')
  const report=page.locator('.reportText')
  await report.locator('table').nth(1).waitFor()
  assert.doesNotMatch(await report.innerText(),/undefined/)
  assert.equal(await report.locator('img').count(),0)
  assert.equal(await report.locator('button').count(),2)
  for(const [index,size] of ['15px','17px','19px'].entries()){
   await page.getByLabel('正文字号').selectOption(String(index))
   for(const width of [390,1100,1512]){
    await page.setViewportSize({width,height:850})
    const fonts=await report.locator('p,td,th,h3,b').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).fontSize))
    assert.deepEqual([...new Set(fonts)],[size])
   }
  }
  console.log('Report rendering checks passed')
 }finally{await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})

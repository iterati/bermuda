// The app boots: served by Vite and loaded in Chrome, it throws nothing on load or as looks and sides change by
// key and as the walk steps and steps back, and its frames-a-second readout counts.
import { execFileSync } from 'node:child_process'
import puppeteer, { type KeyInput } from 'puppeteer-core'
import { createServer } from 'vite'
import { expect, it } from 'vitest'

it('boots and plays through the bank without an error', async () => {
  const server = await createServer({ logLevel: 'silent', server: { port: 5199 } })
  await server.listen()
  // as render.test.ts finds it: CHROME, else Chrome where Windows installs it, else chromium on the path
  const chrome =
    process.env.CHROME ??
    (process.platform === 'win32'
      ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
      : execFileSync('sh', ['-c', 'command -v chromium'], { encoding: 'utf8' }).trim())
  const browser = await puppeteer.launch({
    executablePath: chrome,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  })
  const errors: string[] = []
  const page = await browser.newPage()
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('http://localhost:5199/', { waitUntil: 'networkidle0' })
  await new Promise((r) => setTimeout(r, 2500))
  const fps = await page.$eval('.fps', (e) => e.textContent)
  const title = await page.$eval('.look-title', (e) => (e as HTMLInputElement).value)
  // looks by number, A and B swapped and picked
  // and the walk: on, steps now, back, stay, its pace and steps that change the look
  for (const key of [
    '2',
    '5',
    '9',
    '0',
    'x',
    'a',
    'b',
    'w',
    'n',
    'n',
    'z',
    't',
    '>',
    't',
    'n',
    'n',
    'n',
    'n',
    'n',
    'n',
    'z',
    'z',
    'w',
  ] as KeyInput[]) {
    await page.keyboard.press(key)
    await new Promise((r) => setTimeout(r, 300))
  }
  // a change of look asked for (C) puts a new look on the other side, the knobs with it, and back brings the old
  // one back
  const walking = await browser.newPage()
  walking.on('pageerror', (e) => errors.push(String(e)))
  await walking.evaluateOnNewDocument(() => {
    Math.random = () => 0.01
  })
  await walking.goto('http://localhost:5199/', { waitUntil: 'networkidle0' })
  const titleOf = () => walking.$eval('.look-title', (e) => (e as HTMLInputElement).value)
  const before = await titleOf()
  await walking.keyboard.press('c')
  await new Promise((r) => setTimeout(r, 500))
  const changed = await titleOf()
  await walking.keyboard.press('z')
  await new Promise((r) => setTimeout(r, 500))
  const back = await titleOf()
  // a phone's player (?play): the walk on, next changes the look, the controls fade and a touch brings them back
  const phone = await browser.newPage()
  phone.on('pageerror', (e) => errors.push(String(e)))
  await phone.goto('http://localhost:5199/?play', { waitUntil: 'networkidle0' })
  const named = () => phone.$eval('.player-title', (e) => e.textContent)
  const first = await named()
  await phone.click('button[aria-label="next look"]')
  await new Promise((r) => setTimeout(r, 500))
  const next = await named()
  await phone.click('button[aria-label="nudge"]')
  await phone.click('button[aria-label="back"]')
  await browser.close()
  await server.close()
  expect(next).not.toBe(first)
  expect(changed).not.toBe(before)
  expect(back).toBe(before)
  expect({ errors, title, fps }).toEqual({ errors: [], title: expect.any(String), fps: expect.stringMatching(/\d/) })
}, 60_000)
